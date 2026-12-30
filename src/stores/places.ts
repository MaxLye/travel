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
// until：这台装置的时钟几点结束
export interface Mine { id: number; here: boolean; using: boolean; until: number }
export type Live = Place & { at: number; until: number };
interface Point { lat: number; lng: number; acc: number }


// 即时位置。mine：我正在分享给哪些团；list：目前看的那个团有谁在分享。位置只放在记忆体，不存进装置
export const usePlaces = defineStore('places', () => {
  const mine = ref<Mine[]>([]), list = ref<Live[]>([]), self = shallowRef<Point | null>(null), problem = ref<'' | 'denied' | 'lost'>(''), geo = navigator.geolocation;
  let gid: number | null = null, seq = 0, busy = false, turn = 0, seen = 0; const late = new Map<number, Live | null>(); // late：读取途中才收到的即时通知，比读到的新
  const live = computed(() => mine.value.filter(s => s.using || s.until > now.value)), here = computed(() => live.value.some(s => s.here)); // here：由这台装置送位置；using：正在使用的时候才分享，until 过了就是暂停着
  const using = () => live.value.some(s => s.here && s.using), timed = () => live.value.some(s => s.here && !s.using);
  const local = (p: Place): Live => ({ ...p, at: Date.now() - p.age, until: Date.now() + p.left });
  function take(sharing: Sharing[] | undefined) { tick(); mine.value = (sharing || []).map(s => ({ id: s.id, here: s.here, using: !!s.using, until: Date.now() + s.left })); }
  // 送出前先拿号码，较早送出的回应晚到时不采用，按了停止才不会又变回分享中
  const asks = () => { const n = ++turn; return (sharing: Sharing[] | undefined) => { if (n > seen) { seen = n; take(sharing); } }; };
  async function ask(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown) { const put = asks(), r = await api<{ list: Place[]; sharing?: Sharing[] }>(method, url, body, null, 15e3); put(r.sharing); return r; }

  // ---------- 看别人 ----------
  const set = (l: Live[]) => { tick(); list.value = l.sort((a, b) => a.id - b.id); };
  async function load(id: number) {
    if (gid !== id) { gid = id; list.value = []; }
    late.clear(); const n = ++seq, r = await ask('GET', `/groups/${id}/places`); if (n !== seq || gid !== id) return;
    set([...r.list.map(local).filter(p => !late.has(p.id)), ...[...late.values()].filter(p => !!p)]);
  }
  function leave() { gid = null; seq++; list.value = []; }
  // 后端即时通知：有人移动、开始或停止
  function event(v: PlaceEvent) {
    if (v.id === gid) { const p = v.place && local(v.place); late.set(v.uid, p); set([...list.value.filter(x => x.id !== v.uid), ...(p ? [p] : [])]); }
    if (v.place) useGroup().glow(v.id, Date.now() + v.place.left);
    if (v.uid !== useSession().me?.user.id) return;
    const own = mine.value.find(s => s.id === v.id); if (own?.using && (v.place?.using || v.paused)) { mine.value = mine.value.map(s => s === own ? { ...s, until: Date.now() + (v.place?.left || 0) } : s); if (v.paused && own.here && !document.hidden) resume(); return; } // 是同一个浏览器的另一个分页关掉了，这一页还开着就接回来
    if (!v.place) mine.value = mine.value.filter(s => s.id !== v.id); // 在另一台装置按了停止
    else if (!busy && !live.value.some(s => s.id === v.id)) useSession().refreshSoon();
  }

  // ---------- 分享自己的 ----------
  const point = ({ coords: k }: GeolocationPosition): Point => ({ lat: k.latitude, lng: k.longitude, acc: k.accuracy }), once = (opt: PositionOptions) => new Promise<Point>((ok, no) => geo.getCurrentPosition(p => ok(point(p)), no, opt));
  async function locate() {
    if (!geo) throw new Error(tr('这个浏览器不支援定位'));
    const held = watching !== null && !problem.value && self.value; // 已经在定位、人没走动时，浏览器可能一直等不到新的位置，手上这个就是
    // 先用精准的；室内收不到卫星讯号时，改用网络定位
    try { return await once({ enableHighAccuracy: true, timeout: held ? 3000 : 1e4, maximumAge: 1e4 }).catch(e => { if (e.code === 1) throw e; return held || once({ timeout: 15e3, maximumAge: 6e4 }); }); }
    catch (x) { const e = x as ApiError; throw Object.assign(new Error(e.code === 1 ? tr('没有定位权限。请在浏览器或手机的设定里，允许这个网站使用位置，再试一次') : tr('现在定位不到，请确认手机的定位已打开，或到窗边再试一次')), { code: e.code }); }
  }
  let sent: Point | null = null, tried = 0, spoke = 0, sending = false, watching: number | null = null, beat: ReturnType<typeof setInterval> | undefined; // spoke：上次让大家知道画面还开着
  const done = (p: Point) => { sent = self.value = p; tried = spoke = Date.now(); problem.value = ''; };
  async function share(id: number, minutes: number | string) {
    const p = await locate(); busy = true;
    try { done(p); await ask('PUT', `/groups/${id}/place`, { minutes, ...p }); } finally { busy = false; }
  }
  const stop = (id?: number) => ask('DELETE', id ? `/groups/${id}/place` : '/places');
  const feed = (pos: GeolocationPosition) => send(point(pos));
  async function send(p: Point) {
    const t = Date.now(); self.value = p; problem.value = '';
    if (sending || !(timed() || using() && !document.hidden) || t - tried < GAP || (sent && t - tried < BEAT && metres(sent, p) < Math.max(STEP, p.acc / 2))) return; // 误差很大时，跳来跳去的不算走动
    sending = true; tried = t;
    try { const open = !document.hidden; await ask('POST', '/places', { ...p, using: open }); sent = p; if (open) spoke = t; } catch { sent = null; /* 没送到就等下一个位置，旧的不补送 */ } finally { sending = false; }
  }
  function fail(e: { code?: number }) { problem.value = e.code === 1 ? 'denied' : 'lost'; }
  function resume() { sent = null; tried = 0; locate().then(send, fail); }
  // 「正在使用的时候」：没走动也要定时说一声还开着；说了才发现已经暂停（例如刚才断线），就重新送位置
  async function pulse() {
    if (document.hidden || !using() || sending || Date.now() - spoke < PULSE) return; spoke = Date.now();
    try { await ask('POST', '/places/alive'); } catch { return; } if (live.value.some(s => s.here && s.using && s.until <= Date.now())) resume();
  }
  // 画面关掉或切走就停；keepalive 让请求在网页关掉之后也送得出去
  function pause() { if (!using() || !live.value.some(s => s.here && s.using && s.until > Date.now())) return; mine.value = mine.value.map(s => s.here && s.using ? { ...s, until: Date.now() } : s); beacon('/places/pause'); }
  addEventListener('pagehide', pause);
  function begin() { if (!geo || watching !== null) return; watching = geo.watchPosition(feed, fail, { enableHighAccuracy: true, maximumAge: 1e4 }); beat = setInterval(() => { pulse(); if (Date.now() - tried >= BEAT && (timed() || !document.hidden)) geo.getCurrentPosition(feed, fail, { enableHighAccuracy: true, timeout: 2e4, maximumAge: 3e4 }); }, 1e4); }
  function end() { if (watching !== null) geo.clearWatch(watching); watching = null; clearInterval(beat); }
  watch(here, (on: boolean) => { if (on) begin(); else { end(); sent = self.value = null; problem.value = ''; } }, { flush: 'sync' });
  // 手机锁屏或切走之后，有些浏览器会停掉定位，回来时重新开始
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); if (!timed()) end(); return; } // 只有「正在使用的时候」要分享的，切走之后连定位也停
    if (!here.value) return; if (using()) { sent = null; tried = 0; } end(); begin();
  });
  function reset() { leave(); mine.value = []; }
  return { live, here, list, self, problem, asks, load, leave, event, locate, share, stop, reset };
});
