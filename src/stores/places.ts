import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { BEAT, GAP, PULSE, STEP, metres } from '../../shared/place.ts';
import { api, beacon } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { now, tick } from '../lib/now.ts';
import { useGroup } from './group.ts';
import { useSession } from './session.ts';
import type { Place, PlaceEvent, Sharing } from '../../shared/types.ts';
import type { ApiError } from '../lib/api.ts';
// until: when it ends by this device's clock
export interface Mine { id: number; here: boolean; using: boolean; until: number }
export type Live = Place & { at: number; until: number };
interface Point { lat: number; lng: number; acc: number }


// Live location. mine: the trips I am sharing with; list: who is sharing in the trip being viewed. Positions stay in memory and are never stored on the device
export const usePlaces = defineStore('places', () => {
  const mine = ref<Mine[]>([]), list = ref<Live[]>([]), self = shallowRef<Point | null>(null), problem = ref<'' | 'denied' | 'lost'>(''), geo = navigator.geolocation;
  let gid: number | null = null, seq = 0, busy = false, turn = 0, seen = 0; const late = new Map<number, Live | null>(); // late: live updates that arrived while reading, newer than what was read
  const live = computed(() => mine.value.filter(s => s.using || s.until > now.value)), here = computed(() => live.value.some(s => s.here)); // here: this device sends the position; using: share only while the app is open, and past until means paused
  const using = () => live.value.some(s => s.here && s.using), timed = () => live.value.some(s => s.here && !s.using);
  const local = (p: Place): Live => ({ ...p, at: Date.now() - p.age, until: Date.now() + p.left });
  function take(sharing: Sharing[] | undefined) { tick(); mine.value = (sharing || []).map(s => ({ id: s.id, here: s.here, using: !!s.using, until: Date.now() + s.left })); }
  // Take a number before sending, and ignore responses to earlier requests that arrive late, so it does not go back to sharing after stop was pressed
  const asks = () => { const n = ++turn; return (sharing: Sharing[] | undefined) => { if (n > seen) { seen = n; take(sharing); } }; };
  async function ask(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown) { const put = asks(), r = await api<{ list: Place[]; sharing?: Sharing[] }>(method, url, body, null, 15e3); put(r.sharing); return r; }

  // ---------- Seeing others ----------
  const set = (l: Live[]) => { tick(); list.value = l.sort((a, b) => a.id - b.id); };
  async function load(id: number) {
    if (gid !== id) { gid = id; list.value = []; }
    late.clear(); const n = ++seq, r = await ask('GET', `/groups/${id}/places`); if (n !== seq || gid !== id) return;
    set([...r.list.map(local).filter(p => !late.has(p.id)), ...[...late.values()].filter(p => !!p)]);
  }
  function leave() { gid = null; seq++; list.value = []; }
  // Live update from the server: someone moved, started or stopped
  function event(v: PlaceEvent) {
    if (v.id === gid) { const p = v.place && local(v.place); late.set(v.uid, p); set([...list.value.filter(x => x.id !== v.uid), ...(p ? [p] : [])]); }
    if (v.place) useGroup().glow(v.id, Date.now() + v.place.left);
    if (v.uid !== useSession().me?.user.id) return;
    const own = mine.value.find(s => s.id === v.id); if (own?.using && (v.place?.using || v.paused)) { mine.value = mine.value.map(s => s === own ? { ...s, until: Date.now() + (v.place?.left || 0) } : s); if (v.paused && own.here && !document.hidden) resume(); return; } // Another tab of this browser was closed; this one is still open, so take over
    if (!v.place) mine.value = mine.value.filter(s => s.id !== v.id); // Stop was pressed on another device
    else if (!busy && !live.value.some(s => s.id === v.id)) useSession().refreshSoon();
  }

  // ---------- Sharing mine ----------
  const point = ({ coords: k }: GeolocationPosition): Point => ({ lat: k.latitude, lng: k.longitude, acc: k.accuracy }), once = (opt: PositionOptions) => new Promise<Point>((ok, no) => geo.getCurrentPosition(p => ok(point(p)), no, opt));
  async function locate() {
    if (!geo) throw new Error(tr('This browser doesn’t support location.'));
    const held = watching !== null && !problem.value && self.value; // Already locating and not moving, the browser may never report a new position, so the one we have is it
    // Try the precise one first; indoors without satellites, use the network position
    try { return await once({ enableHighAccuracy: true, timeout: held ? 3000 : 1e4, maximumAge: 1e4 }).catch(e => { if (e.code === 1) throw e; return held || once({ timeout: 15e3, maximumAge: 6e4 }); }); }
    catch (x) { const e = x as ApiError; throw Object.assign(new Error(e.code === 1 ? tr('Location access is blocked. Allow it for this site in your browser or phone settings, then try again.') : tr('Can’t find your location. Check that location is turned on, or try again near a window.')), { code: e.code }); }
  }
  let sent: Point | null = null, tried = 0, spoke = 0, sending = false, watching: number | null = null, beat: ReturnType<typeof setInterval> | undefined; // spoke: when we last told others the page is still open
  const done = (p: Point) => { sent = self.value = p; tried = spoke = Date.now(); problem.value = ''; };
  async function share(id: number, minutes: number | string) {
    const p = await locate(); busy = true;
    try { done(p); await ask('PUT', `/groups/${id}/place`, { minutes, ...p }); } finally { busy = false; }
  }
  const stop = (id?: number) => ask('DELETE', id ? `/groups/${id}/place` : '/places');
  const feed = (pos: GeolocationPosition) => send(point(pos));
  async function send(p: Point) {
    const t = Date.now(); self.value = p; problem.value = '';
    if (sending || !(timed() || using() && !document.hidden) || t - tried < GAP || (sent && t - tried < BEAT && metres(sent, p) < Math.max(STEP, p.acc / 2))) return; // With a large error, jumping around does not count as moving
    sending = true; tried = t;
    try { const open = !document.hidden; await ask('POST', '/places', { ...p, using: open }); sent = p; if (open) spoke = t; } catch { sent = null; /* did not arrive: wait for the next position, old ones are not sent again */ } finally { sending = false; }
  }
  function fail(e: { code?: number }) { problem.value = e.code === 1 ? 'denied' : 'lost'; }
  function resume() { sent = null; tried = 0; locate().then(send, fail); }
  // "While using the app": also report now and then that it is still open. If that reveals it was paused (after losing the connection, for example), send the position again
  async function pulse() {
    if (document.hidden || !using() || sending || Date.now() - spoke < PULSE) return; spoke = Date.now();
    try { await ask('POST', '/places/alive'); } catch { return; } if (live.value.some(s => s.here && s.using && s.until <= Date.now())) resume();
  }
  // Closing the page or switching away stops it; keepalive lets the request go out even after the page is closed
  function pause() { if (!using() || !live.value.some(s => s.here && s.using && s.until > Date.now())) return; mine.value = mine.value.map(s => s.here && s.using ? { ...s, until: Date.now() } : s); beacon('/places/pause'); }
  addEventListener('pagehide', pause);
  function begin() { if (!geo || watching !== null) return; watching = geo.watchPosition(feed, fail, { enableHighAccuracy: true, maximumAge: 1e4 }); beat = setInterval(() => { pulse(); if (Date.now() - tried >= BEAT && (timed() || !document.hidden)) geo.getCurrentPosition(feed, fail, { enableHighAccuracy: true, timeout: 2e4, maximumAge: 3e4 }); }, 1e4); }
  function end() { if (watching !== null) geo.clearWatch(watching); watching = null; clearInterval(beat); }
  watch(here, (on: boolean) => { if (on) begin(); else { end(); sent = self.value = null; problem.value = ''; } }, { flush: 'sync' });
  // Some browsers stop locating after the phone is locked or the app is switched, so start again on return
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); if (!timed()) end(); return; } // When only sharing while using the app, stop locating after switching away
    if (!here.value) return; if (using()) { sent = null; tried = 0; } end(); begin();
  });
  function reset() { leave(); mine.value = []; }
  return { live, here, list, self, problem, asks, load, leave, event, locate, share, stop, reset };
});
