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
// 首页与左边名单的一列：私讯或小群
export interface Talk { room: string; to: string; id: number; name: string; n: number; kind: LastKind | null; last: string | null; at: number; small?: boolean; count?: number; called?: boolean; sender_id?: number | null }
type Face = [number, string | null];

// 登录状态、未读数、即时连线
export const useSession = defineStore('session', () => {
  const me = ref<Me | null>(null), reconnects = ref(0); watch(me, v => setWho(v?.user.id ?? null), { flush: 'sync' });
  let ws: WebSocket | null = null, delay = 1000, opened = false, beat: ReturnType<typeof setTimeout> | undefined, heard = 0, room: string | null = null, badge: ReturnType<typeof setTimeout> | undefined;
  let onMsg: ((m: Message) => void) | null = null, onPins: ((l: Pin[]) => void) | undefined, onDel: ((id: number) => void) | undefined, onFlag: ((id: number, on: boolean) => void) | undefined, onPeer: (() => void) | undefined, onPoll: ((id: number, p: Poll) => void) | undefined;
  // 登录失效：装置里看过的资料清掉；还没同步的改动留着，同一个人再登录就会补送
  setUnauthorized(url => { if (me.value || url === '/me') { forget(); getSub().then(s => s?.unsubscribe()).catch(() => {}); } if (me.value) { me.value = null; useGroup().clear(); stop(); } });

  let asked = 0, shown = 0; // 读取的先后：较早送出的比较晚才回来时，不能把新的盖回去
  let langRev = 0, saving = 0; // 正在改语言时，较早送出的读取结果不能把它盖回去
  async function load() {
    const n = ++asked, rev = langRev, put = usePlaces().asks(), v = await api<Me>('GET', '/me'); if (isCached(v) && me.value) return connect(); // 连不上时不用旧资料盖掉画面上的
    if (!isCached(v)) await ownCache(v);
    if (n < shown) return; shown = n;
    setConfig(v.config); me.value = v; useTheme(v.user.theme); hour12.value = v.user.clock === 12; useSync().start(v.user.id);
    // 登录前自己选过语言，或账号还没记过语言：把现在这个画面的存进账号；否则用账号记住的
    const l = toLang(v.user.lang); if (takePicked() || !l) saveLang().catch(() => {}); else if (rev === langRev && !saving) useLang(l);
    connect(); if (!isCached(v)) { put(v.sharing); warm(); keepPush(v).catch(() => {}); }
  }
  // 登录失效时推播会一起停掉；同一个人在这台装置重新登录后，自动接回来
  let pushed = false;
  async function keepPush({ user, vapid }: Me) {
    if (pushed) return; pushed = true;
    const owner = localStorage.push, s = await getSub(); if (s && owner && owner !== String(user.id)) return s.unsubscribe(); // 上一个人留下的
    const now = s || (owner === String(user.id) && vapid && globalThis.Notification?.permission === 'granted' ? await subscribe(vapid) : null);
    if (now) { await api('POST', '/push', now.toJSON()); localStorage.push = String(user.id); }
  }
  // 先把各团的资料存好，之后没网络也打得开；十分钟内不重复
  let warmed = 0;
  function warm() {
    if (Date.now() - warmed < 6e5) return; warmed = Date.now();
    const { groups, user } = me.value!, urls = [...groups.slice(0, 8).flatMap(g => [`/groups/${g.id}`, `/rooms/${encodeURIComponent('g:' + g.id)}/messages`, `/groups/${g.id}/activity?`]), ...talks.value.slice(0, 10).map(t => `/rooms/${encodeURIComponent(t.room)}/messages`)];
    setTimeout(async () => { readyWebp().catch(() => {}); for (const u of urls) { if (me.value?.user.id !== user.id || !useSync().online) return; await api('GET', u).catch(() => {}); } }, 1500);
  }
  async function saveLang() { takePicked(); langRev++; saving++; try { await api('PUT', '/me/lang', { lang: lang.value }); } finally { langRev++; saving--; } }
  // 还没登录好的会拿到 step：有开两步验证的再输入验证码（twofa），用临时密码的要先设新密码（renew）
  async function auth(path: string, data: unknown) { const r = await api<{ twofa?: boolean; renew?: boolean; step?: string }>('POST', path, data); if (r.step) return { step: r.step, renew: !!r.renew }; await load(); }
  async function logout() {
    const s = await getSub().catch(() => null);
    await api('POST', '/logout', { endpoint: s?.endpoint }); await closed(s);
  }
  // 登出或删除账号之后，把这台装置里的资料清干净
  async function closed(s?: PushSubscription | null) {
    s ??= await getSub().catch(() => null); await s?.unsubscribe().catch(() => {}); localStorage.removeItem('push');
    await useSync().wipe(); await forget(); me.value = null; useGroup().clear(); useTheme(null); hour12.value = false; stop(); router.replace('/');
  }
  const nick = <N extends string | undefined>(id: number, name?: N) => (me.value?.aliases?.[id] || name) as string | N; // 自己给对方取的备注名，没有就用原名
  // 小群：没取群名就用其他人的名字
  const circles = computed(() => me.value?.circles || []), circle = (id: number) => circles.value.find(c => c.id === id);
  const titleOf = (c: Circle | undefined) => c && (c.name || c.people.filter(u => u.id !== me.value?.user.id).slice(0, 4).map(u => nick(u.id, u.name)).join(tr('、')) || tr('小群'));
  const mates = computed(() => new Map(circles.value.flatMap(c => [...c.past, ...c.people]).map(u => [u.id, u]))), known = (id: number) => { const u = mates.value.get(id); return u && nick(id, u.name); };
  // 私讯与小群排在一起，最近的在前；unread 是总共几则未读
  const talks = computed<Talk[]>(() => [...(me.value?.dms || []).map(d => ({ room: d.room, to: `/dm/${d.user_id}`, id: d.user_id, name: nick(d.user_id, d.name), n: d.unread, kind: d.kind, last: d.last, at: d.at })),
    ...circles.value.map(c => ({ room: 's:' + c.id, to: `/s/${c.id}`, small: true, id: c.id, name: titleOf(c)!, count: c.people.length, n: c.unread, called: c.called, kind: c.kind, last: c.last, sender_id: c.sender_id, at: c.at }))].sort((a, b) => b.at - a.at));
  const unread = computed(() => talks.value.reduce((n, t) => n + t.n, 0));
  // 头像的编号，没有就是 null。同一个人先看目前这个团给的，那份会跟着即时通知更新
  const faces = computed(() => new Map<number, string | null>([...[...mates.value.values()].map((u): Face => [u.id, u.avatar]), ...(me.value?.dms || []).map((d): Face => [d.user_id, d.avatar]), ...(me.value ? [[me.value.user.id, me.value.user.avatar] as Face] : []), ...(useGroup().raw?.members || []).map((m): Face => [m.id, m.avatar])])), face = (id: number) => faces.value.get(id) || null;
  const refreshSoon = () => { clearTimeout(badge); badge = setTimeout(() => { if (me.value) load().catch(() => {}); }, 300); };

  function stop() { useSync().stop(); usePlaces().reset(); clearInterval(beat); opened = false; warmed = 0; pushed = false; if (ws) { ws.onclose = null; ws.close(); ws = null; } }
  function connect() {
    if (ws && ws.readyState < 2) return;
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`);
    ws.onopen = () => {
      delay = 1000; heard = Date.now(); sendView(); useSync().reach(true);
      clearInterval(beat); beat = setInterval(() => { if (Date.now() - heard > 70000) lost(); else if (ws?.readyState === 1) ws.send('ping'); }, 30000);
      if (opened) { reconnects.value++; load().catch(() => {}); useGroup().refresh().catch(() => {}); } // 断线期间可能漏掉的，重连后补上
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
        if (router.currentRoute.value.params.gid === String(v.id)) { useUi().toast(tr('你已离开这个团')); router.replace('/'); }
        if (group.id === v.id) group.clear();
        refreshSoon();
      }
    };
  }
  function lost() {
    clearInterval(beat); if (ws) { ws.onclose = ws.onmessage = null; ws.close(); ws = null; }
    if (me.value) setTimeout(() => { if (me.value) connect(); }, delay = Math.min(delay * 2, useSync().online ? 30000 : 8000));
  }
  // 告诉后端正在看哪个对话，看着时就不用推播
  function sendView() { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'view', room: document.hidden ? null : room })); }
  function watchRoom(r: string | null, fn: typeof onMsg, pins?: typeof onPins, del?: typeof onDel, flag?: typeof onFlag, peer?: typeof onPeer, poll?: typeof onPoll) { room = r; onMsg = fn; onPins = pins; onDel = del; onFlag = flag; onPeer = peer; onPoll = poll; sendView(); }
  function leaveRoom(r: string) { if (room === r) watchRoom(null, null); }
  const deliver = (msg: Message) => { if (onMsg && msg.room === room) onMsg(msg); else refreshSoon(); };
  document.addEventListener('visibilitychange', () => { sendView(); if (!document.hidden && me.value) { connect(); wake(); } });
  // 网络回来：不等下一次重试，马上连线并补送
  const wake = () => { if (me.value && useSync().left.length) useSync().flush(); };
  addEventListener('online', () => { if (!me.value) return; delay = 1000; connect(); wake(); load().catch(() => {}); });
  return { me, reconnects, unread, talks, circle, titleOf, known, nick, face, load, saveLang, auth, logout, closed, refreshSoon, deliver, watchRoom, leaveRoom };
});
