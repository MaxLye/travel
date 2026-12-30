import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { api, forget, isCached, ownCache, setUnauthorized, setWho } from '../lib/api.ts';
import { getSub, subscribe } from '../lib/device.ts';
import { hour12 } from '../lib/format.ts';
import { readyWebp } from '../lib/photo.ts';
import { useTheme } from '../lib/theme.ts';
import { router } from '../router.ts';
import { useGroup } from './group.ts';
import { usePlaces } from './places.ts';
import { useSync } from './sync.ts';
import { useUi } from './ui.ts';
import { lang, takePicked, tr, useLang } from '../lib/i18n.ts';
import { setConfig } from '../../shared/config.ts';
import { toLang } from '../../shared/i18n/index.ts';
import type { Circle, HubEvent, LastKind, Me, Message, Pin, Poll } from '../../shared/types.ts';
// One row on the home page and in the list on the left: a direct message or a group
export interface Talk { room: string; to: string; id: number; name: string; n: number; kind: LastKind | null; last: string | null; at: number; small?: boolean; count?: number; called?: boolean; sender_id?: number | null }
type Face = [number, string | null];

// Sign-in state, unread counts and the live connection
export const useSession = defineStore('session', () => {
  const me = ref<Me | null>(null), reconnects = ref(0); watch(me, v => setWho(v?.user.id ?? null), { flush: 'sync' });
  let ws: WebSocket | null = null, delay = 1000, opened = false, beat: ReturnType<typeof setTimeout> | undefined, heard = 0, room: string | null = null, badge: ReturnType<typeof setTimeout> | undefined;
  let onMsg: ((m: Message) => void) | null = null, onPins: ((l: Pin[]) => void) | undefined, onDel: ((id: number) => void) | undefined, onFlag: ((id: number, on: boolean) => void) | undefined, onPeer: (() => void) | undefined, onPoll: ((id: number, p: Poll) => void) | undefined;
  // Sign-in expired: clear what was read on this device but keep unsynced changes, which are sent when the same person signs in again
  setUnauthorized(url => { if (me.value || url === '/me') { forget(); getSub().then(s => s?.unsubscribe()).catch(() => {}); } if (me.value) { me.value = null; useGroup().clear(); stop(); } });

  let asked = 0, shown = 0; // Order of reads: an earlier request that returns later must not overwrite newer data
  let langRev = 0, saving = 0; // While the language is being changed, the result of an earlier read must not change it back
  async function load() {
    const n = ++asked, rev = langRev, put = usePlaces().asks(), v = await api<Me>('GET', '/me'); if (isCached(v) && me.value) return connect(); // Without a connection, do not replace what is on the page with old data
    if (!isCached(v)) await ownCache(v);
    if (n < shown) return; shown = n;
    setConfig(v.config); me.value = v; useTheme(v.user.theme); hour12.value = v.user.clock === 12; useSync().start(v.user.id);
    // If a language was chosen before signing in, or the account has none yet, save the current one to the account; otherwise use the account's
    const l = toLang(v.user.lang); if (takePicked() || !l) saveLang().catch(() => {}); else if (rev === langRev && !saving) useLang(l);
    connect(); if (!isCached(v)) { put(v.sharing); warm(); keepPush(v).catch(() => {}); }
  }
  // Notifications stop when the sign-in expires; reconnect them when the same person signs in again on this device
  let pushed = false;
  async function keepPush({ user, vapid }: Me) {
    if (pushed) return; pushed = true;
    const owner = localStorage.push, s = await getSub(); if (s && owner && owner !== String(user.id)) return s.unsubscribe(); // Left by the previous person
    const now = s || (owner === String(user.id) && vapid && globalThis.Notification?.permission === 'granted' ? await subscribe(vapid) : null);
    if (now) { await api('POST', '/push', now.toJSON()); localStorage.push = String(user.id); }
  }
  // Store the data of every trip so they open offline later; not again within ten minutes
  let warmed = 0;
  function warm() {
    if (Date.now() - warmed < 6e5) return; warmed = Date.now();
    const { groups, user } = me.value!, urls = [...groups.slice(0, 8).flatMap(g => [`/groups/${g.id}`, `/rooms/${encodeURIComponent('g:' + g.id)}/messages`, `/groups/${g.id}/activity?`]), ...talks.value.slice(0, 10).map(t => `/rooms/${encodeURIComponent(t.room)}/messages`)];
    setTimeout(async () => { readyWebp().catch(() => {}); for (const u of urls) { if (me.value?.user.id !== user.id || !useSync().online) return; await api('GET', u).catch(() => {}); } }, 1500);
  }
  async function saveLang() { takePicked(); langRev++; saving++; try { await api('PUT', '/me/lang', { lang: lang.value }); } finally { langRev++; saving--; } }
  // If signing in is not finished, we get step: with two-step verification enter a code (twofa), with a temporary password set a new one first (renew)
  async function auth(path: string, data: unknown) { const r = await api<{ twofa?: boolean; renew?: boolean; step?: string }>('POST', path, data); if (r.step) return { step: r.step, renew: !!r.renew }; await load(); }
  async function logout() {
    const s = await getSub().catch(() => null);
    await api('POST', '/logout', { endpoint: s?.endpoint }); await closed(s);
  }
  // After signing out or deleting the account, clear everything on this device
  async function closed(s?: PushSubscription | null) {
    s ??= await getSub().catch(() => null); await s?.unsubscribe().catch(() => {}); localStorage.removeItem('push');
    await useSync().wipe(); await forget(); me.value = null; useGroup().clear(); useTheme(null); hour12.value = false; stop(); router.replace('/');
  }
  const nick = <N extends string | undefined>(id: number, name?: N) => (me.value?.aliases?.[id] || name) as string | N; // The nickname I gave them, or their own name
  // Groups: without a name, use the other people's names
  const circles = computed(() => me.value?.circles || []), circle = (id: number) => circles.value.find(c => c.id === id);
  const titleOf = (c: Circle | undefined) => c && (c.name || c.people.filter(u => u.id !== me.value?.user.id).slice(0, 4).map(u => nick(u.id, u.name)).join(tr(', ')) || tr('Group'));
  const mates = computed(() => new Map(circles.value.flatMap(c => [...c.past, ...c.people]).map(u => [u.id, u]))), known = (id: number) => { const u = mates.value.get(id); return u && nick(id, u.name); };
  // Direct messages and groups together, most recent first; unread is the total
  const talks = computed<Talk[]>(() => [...(me.value?.dms || []).map(d => ({ room: d.room, to: `/dm/${d.user_id}`, id: d.user_id, name: nick(d.user_id, d.name), n: d.unread, kind: d.kind, last: d.last, at: d.at })),
    ...circles.value.map(c => ({ room: 's:' + c.id, to: `/s/${c.id}`, small: true, id: c.id, name: titleOf(c)!, count: c.people.length, n: c.unread, called: c.called, kind: c.kind, last: c.last, sender_id: c.sender_id, at: c.at }))].sort((a, b) => b.at - a.at));
  const unread = computed(() => talks.value.reduce((n, t) => n + t.n, 0));
  // Avatar id, or null. Look in the current trip first, because that one is updated live
  const faces = computed(() => new Map<number, string | null>([...[...mates.value.values()].map((u): Face => [u.id, u.avatar]), ...(me.value?.dms || []).map((d): Face => [d.user_id, d.avatar]), ...(me.value ? [[me.value.user.id, me.value.user.avatar] as Face] : []), ...(useGroup().raw?.members || []).map((m): Face => [m.id, m.avatar])])), face = (id: number) => faces.value.get(id) || null;
  const refreshSoon = () => { clearTimeout(badge); badge = setTimeout(() => { if (me.value) load().catch(() => {}); }, 300); };

  function stop() { useSync().stop(); usePlaces().reset(); clearInterval(beat); opened = false; warmed = 0; pushed = false; if (ws) { ws.onclose = null; ws.close(); ws = null; } }
  function connect() {
    if (ws && ws.readyState < 2) return;
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`);
    ws.onopen = () => {
      delay = 1000; heard = Date.now(); sendView(); useSync().reach(true);
      clearInterval(beat); beat = setInterval(() => { if (Date.now() - heard > 70000) lost(); else if (ws?.readyState === 1) ws.send('ping'); }, 30000);
      if (opened) { reconnects.value++; load().catch(() => {}); useGroup().refresh().catch(() => {}); } // Catch up after reconnecting on anything missed while the connection was down
      opened = true;
    };
    ws.onclose = lost;
    ws.onmessage = e => {
      heard = Date.now(); if (e.data === 'pong') return;
      const v: HubEvent = JSON.parse(e.data), group = useGroup();
      if (v.t === 'msg') { if (onMsg && v.msg.room === room) onMsg(v.msg); else refreshSoon(); }
      if (v.t === 'del') { if (v.room === room) onDel?.(v.id); else refreshSoon(); }
      if (v.t === 'flag' && v.room === room) onFlag?.(v.id, v.on);
      if (v.t === 'peer' && v.room === room) onPeer?.();
      if (v.t === 'pins' && v.room === room) onPins?.(v.pins);
      if (v.t === 'poll' && v.room === room) onPoll?.(v.id, v.poll);
      if (v.t === 'me' || v.t === 'circle') refreshSoon();
      if (v.t === 'place') usePlaces().event(v);
      if (v.t === 'group') { if (group.id === v.id) group.refresh().catch(() => {}); }
      if (v.t === 'gone') {
        if (router.currentRoute.value.params.gid === String(v.id)) { useUi().toast(tr('You are no longer in this trip')); router.replace('/'); }
        if (group.id === v.id) group.clear();
        refreshSoon();
      }
    };
  }
  function lost() {
    clearInterval(beat); if (ws) { ws.onclose = ws.onmessage = null; ws.close(); ws = null; }
    if (me.value) setTimeout(() => { if (me.value) connect(); }, delay = Math.min(delay * 2, useSync().online ? 30000 : 8000));
  }
  // Tell the server which conversation is open, so it does not send notifications for it
  function sendView() { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'view', room: document.hidden ? null : room })); }
  function watchRoom(r: string | null, fn: typeof onMsg, pins?: typeof onPins, del?: typeof onDel, flag?: typeof onFlag, peer?: typeof onPeer, poll?: typeof onPoll) { room = r; onMsg = fn; onPins = pins; onDel = del; onFlag = flag; onPeer = peer; onPoll = poll; sendView(); }
  function leaveRoom(r: string) { if (room === r) watchRoom(null, null); }
  const deliver = (msg: Message) => { if (onMsg && msg.room === room) onMsg(msg); else refreshSoon(); };
  document.addEventListener('visibilitychange', () => { sendView(); if (!document.hidden && me.value) { connect(); wake(); } });
  // The network is back: connect and sync right away instead of waiting for the next try
  const wake = () => { if (me.value && useSync().left.length) useSync().flush(); };
  addEventListener('online', () => { if (!me.value) return; delay = 1000; connect(); wake(); load().catch(() => {}); });
  return { me, reconnects, unread, talks, circle, titleOf, known, nick, face, load, saveLang, auth, logout, closed, refreshSoon, deliver, watchRoom, leaveRoom };
});
