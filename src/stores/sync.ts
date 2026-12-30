import { defineStore } from 'pinia';
import { computed, reactive, ref, shallowRef } from 'vue';
import { Err } from '../../shared/check.ts';
import { frozen, merge, readExpense, sameExpense, snap, toBody } from '../../shared/expense.ts';
import { api, isCached, setReach } from '../lib/api.ts';
import { newKey } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { idb } from '../lib/idb.ts';
import { useGroup } from './group.ts';
import { useSession } from './session.ts';
import type { ApiError } from '../lib/api.ts';
import type { Expense, ExpenseCore, GroupData, Message } from '../../shared/types.ts';
import type { Draft, Item, Pending, Sent, Pic } from '../lib/item.ts';
import type { ExpenseBody } from '../../shared/expense.ts';
export type { Draft, Item, Sent, Pic };


// 两边改到同一栏：theirs 是对方的版本，null 表示对方把它删了
class Clash extends Error { theirs: Expense | null; constructor(theirs: Expense | null) { super('clash'); this.theirs = theirs; } }

// 离线与同步。每一项改动先试着直接送；连不上就存进装置，一连上就照顺序补送
//   state：wait 等待中｜conflict 要使用者决定｜error 被拒绝｜done 已送出、等画面更新
export const useSync = defineStore('sync', () => {
  const items = shallowRef<Item[]>([]), online = ref(navigator.onLine), busy = ref(false), ids = reactive(new Map<number | string | undefined, number>()); // ids：离线时的暂时编号 → 正式编号
  let user: number | null = null, timer: ReturnType<typeof setTimeout> | undefined, tries = 0, running: Promise<void> | null = null, again = false;
  const left = computed(() => items.value.filter(i => i.state !== 'done')), waiting = computed(() => left.value.filter(i => i.state === 'wait')), stuck = computed(() => left.value.filter(i => i.state === 'conflict' || i.state === 'error'));
  const tab = globalThis.BroadcastChannel ? new BroadcastChannel('outbox') : null; if (tab) tab.onmessage = e => { if (Array.isArray(e.data)) ids.set(...e.data as [number | string, number]); else read(); };
  const know = (from: number | string | undefined, eid: number) => { ids.set(from, eid); tab?.postMessage([from, eid]); };

  async function read() { const u = user; if (!u) return; const all = await idb.all<Item>('outbox').catch(() => null); if (all && u === user) items.value = all.filter(i => i.user === u); }
  async function start(u: number) { if (user !== u) { user = u; items.value = []; await read(); } if (left.value.length) flush(); }
  function stop() { user = null; items.value = []; clearTimeout(timer); }
  async function put({ file, ...v }: Pending): Promise<Item> {
    const it: Item = { ...JSON.parse(JSON.stringify(v)), ...(file && { file }) }; it.id = await idb.put('outbox', it) as number;
    items.value = items.value.some(x => x.id === it.id) ? items.value.map(x => x.id === it.id ? it : x) : [...items.value, it]; tab?.postMessage(1); return it;
  }
  async function cut(id: number) { items.value = items.value.filter(i => i.id !== id); await idb.del('outbox', id).catch(() => {}); tab?.postMessage(1); }

  // ---------- 送出 ----------
  async function fresh(gid: number) { const d = await api<GroupData>('GET', `/groups/${gid}`); if (isCached(d)) throw Object.assign(new Error(tr('连不上网络，请稍后再试')), { offline: true }); return d; }
  async function push(it: Pending): Promise<unknown> {
    const G = `/groups/${it.gid}/expenses`, R = `/rooms/${encodeURIComponent(it.room!)}`, file = () => new Blob([it.file!], { type: it.mime });
    if (it.kind === 'create') {
      const mine = it.mine!, r = await api<{ id: number; dup?: boolean }>('POST', G, { ...toBody(mine), client_key: it.key }, null, 20000); it.eid = r.id;
      if (!r.dup && !it.gone) return;
      // 上次其实已经送到，只是没收到回应；之后在离线时又改过或删掉的，接着当成修改或删除送出
      const now = r.dup ? (await fresh(it.gid!)).expenses.find(x => x.id === it.eid) : { ...mine, version: 1 };
      if (it.gone) { if (!now) return; Object.assign(it, { kind: 'delete', version: 1, base: mine }); }
      else if (!now) { if (sameExpense(it.tried || mine, mine)) return; throw new Clash(null); }
      else if (sameExpense(now, mine)) return;
      else Object.assign(it, { kind: 'update', version: 1, base: now.version === 1 ? snap(now) : it.tried || mine });
    }
    if (it.kind === 'photo') return api('POST', `${G}/${it.eid}/photos?key=${it.key}`, file(), { 'Content-Type': it.mime! }, 60000);
    if (it.kind === 'msg') return api('POST', `${R}/messages`, { body: it.body, client_key: it.key, reply_to: it.reply?.id }, null, 20000);
    if (it.kind === 'image' || it.kind === 'voice') return api('POST', `${R}/${it.kind}?key=${it.key}${it.sec ? `&sec=${it.sec}` : ''}${it.reply ? `&reply=${it.reply.id}` : ''}`, file(), { 'Content-Type': it.mime! }, 60000);
    for (let i = 0; i < 4; i++) try {
      if (it.kind === 'delete') return await api('DELETE', `${G}/${it.eid}?version=${it.version}`, undefined, null, 20000);
      return await api('PUT', `${G}/${it.eid}`, { ...toBody(it.mine!), version: it.version }, null, 20000);
    } catch (x) {
      const e = x as ApiError; if (e.status !== 409 && e.status !== 404) throw e;
      const now = (await fresh(it.gid!)).expenses.find(x => x.id === it.eid); // 已经不在团里的话，这里会丢出原因
      if (it.kind === 'delete') { if (!now) return; if (it.version !== now.version && it.mine && sameExpense(it.mine, now)) { it.version = now.version; continue; } throw new Clash(now); } // 后面那次是自己改的，不算冲突
      if (!now) throw new Clash(null);
      const theirs = snap(now), m = merge(it.base!, it.mine!, theirs); if (!m) throw new Clash(now);
      Object.assign(it, { version: now.version, base: theirs, mine: m }); if (sameExpense(m, theirs)) return;
    }
    throw Object.assign(new Error(tr('系统暂时没有回应')), { status: 503 });
  }
  function clash<P extends Pending>(it: P, theirs: Expense | null): P { return Object.assign(it, { state: 'conflict', theirs: theirs && { ...snap(theirs), version: theirs.version } }); }
  async function park(v: Draft): Promise<Sent> { let it; try { it = await put({ ...v, user: user!, at: Date.now(), state: 'wait' }); } catch (e) { console.error(e); throw new Error((e as Error | null)?.name === 'QuotaExceededError' ? tr('这台装置的空间不够，没有存下来') : tr('连不上网络，请稍后再试')); } navigator.storage?.persist?.(); schedule(); return { queued: true, it }; }
  // 先直接送；连不上才存起来。回传 { queued } 或 { it, result }
  async function submit(v: Draft): Promise<Sent> {
    const it: Pending = { ...v, user: user!, at: Date.now(), state: 'wait' }, hold = (tried?: boolean) => park(tried && it.kind === 'create' ? { ...it, tried: it.mine } : it);
    if (!navigator.onLine) { online.value = false; return hold(); }
    try { return { it, result: await push(it) }; } catch (e) {
      if (e instanceof Clash) return { conflict: true, it: await put(clash(it, e.theirs)) };
      if ((e as ApiError).offline) return hold(true);
      throw e;
    }
  }
  // 改动待送清单前，先等正在送的那一轮结束（包括别的分页），才不会互相盖掉
  const solo = async <R>(f: () => Promise<R>): Promise<R> => { if (navigator.locks) return navigator.locks.request('outbox', f); while (running) await running; return f(); };
  // 一次只跑一个；多个分页同时开着时，也只有一个在送
  function flush() {
    if (running) { again = true; return running; }
    const lock = (f: () => Promise<void>) => navigator.locks ? navigator.locks.request('outbox', f) : f();
    running = lock(work).catch(e => { console.error(e); }).finally(() => { running = null; busy.value = false; if (again) { again = false; flush(); } else schedule(); });
    return running;
  }
  async function work() {
    await read(); if (!user) return;
    const touched = new Set(items.value.filter(i => i.state === 'done').map(i => i.gid));
    if (waiting.value.length) busy.value = true;
    const skip = new Set<string>();
    for (const { id } of [...waiting.value]) {
      const src = items.value.find(i => i.id === id); if (!src || src.state !== 'wait' || (src.room && skip.has(src.room))) continue;
      const it = { ...src }, save = async (v: Pending) => { if (items.value.some(i => i.id === id)) await put(v); }; // 送到一半时被放弃的，不要又存回去
      if (it.kind === 'photo' && !it.eid) { // 等那笔账目先送出
        const home = items.value.find(i => i.key === it.ref); it.eid = ids.get(it.ref) ?? home?.eid;
        if (!it.eid) { if (!home) await save({ ...it, state: 'error', error: tr('这笔账目不存在或已被删除') }); continue; }
      }
      const link = async () => { if (src.kind !== 'create' || !it.eid) return; know(-id, it.eid); know(it.key, it.eid); for (const x of items.value) if (x.ref === it.key && !x.eid) await put({ ...x, eid: it.eid }); };
      try {
        const r = await push(it); tries = 0;
        if (it.room) { const gone = cut(id); useSession().deliver(r as Message); await gone; continue; }
        await link(); touched.add(it.gid); await save({ ...it, state: 'done' });
      } catch (x) {
        const e = x as ApiError;
        if (e instanceof Clash) { await link(); await save(clash(it, e.theirs)); }
        else if (e.offline || e.status === 429 || e.status === 401) { tries++; if (e.offline && src.kind === 'create' && !src.tried) await save({ ...src, tried: src.mine }); break; }
        else if (e.status! >= 500 && (src.fails || 0) < 4) { tries++; if (src.room) skip.add(src.room); await save({ ...src, fails: (src.fails || 0) + 1 }); } // 先送后面的，这一项等一下再试
        else if (src.gone) await cut(id); // 本来就要放弃的，后端不收就不用再送
        else await save({ ...src, state: 'error', error: e.message });
      }
    }
    // 拿到最新资料后才移除已送出的，画面不会闪一下不见
    for (const gid of touched as Set<number>) try {
      const g = useGroup(), d = await fresh(gid); if (g.id === gid) g.accept(d);
      for (const i of items.value.filter(x => x.gid === gid && x.state === 'done')) await cut(i.id);
    } catch (x) { const e = x as ApiError; if (e.status === 403 || e.status === 404) for (const i of items.value.filter(x => x.gid === gid && x.state === 'done')) await cut(i.id); }
  }
  function schedule() { clearTimeout(timer); if (user && items.value.some(i => i.state === 'wait' || i.state === 'done')) timer = setTimeout(flush, Math.min(3000 * 2 ** Math.min(tries, 4), 30000)); }
  // 连上网络：马上补送，并把画面换成最新资料
  function reach(ok: boolean) {
    if (ok === online.value) return; online.value = ok;
    if (ok && user) { tries = 0; if (left.value.length) flush(); useSession().refreshSoon(); useGroup().refresh().catch(() => {}); }
  }
  setReach(reach);
  addEventListener('offline', () => reach(false));

  // ---------- 账目 ----------
  function check(b: ExpenseBody, old: ExpenseCore | null) {
    const { group: g, me, members } = useGroup().raw!;
    try { return readExpense(b, { base: g.base, rates: g.rates, active: members.filter(m => m.status === 'active').map(m => m.id), wards: new Set(members.filter(m => m.is_ward).map(m => m.id)), uid: me.id, canExp: me.can_expenses, old }); } catch (e) { throw e instanceof Err ? new Error(tr(e.message, e.args)) : e; }
  }
  const unlocked = (e: Pick<ExpenseCore, 'kind'>) => { const { group: g, me } = useGroup().raw!, no = frozen(g, e.kind, me.owner); if (no) throw new Error(tr(no)); }; // 先在这里挡，离线时才不会白排队
  const pending = (eid: number) => items.value.find(i => i.state !== 'done' && !i.gone && ['create', 'update'].includes(i.kind) && (i.eid ?? -i.id) === eid);
  // e 是原本的账目（新增时没有）；key 让重复按也只会入账一次
  async function saveExpense(gid: number, e: Expense | null | undefined, body: ExpenseBody, key: string): Promise<Sent & { it: Pending }> {
    const mine = check(body, e ? snap(e) : null); unlocked(mine);
    if (!e) return submit({ kind: 'create', gid, key, mine }) as Promise<Sent & { it: Pending }>;
    // 还没送出去的那一笔，直接改内容
    const it = (e.id < 0 || pending(e.id)) && await solo(async () => {
      await read(); const old = pending(ids.get(e.id) ?? e.id);
      return old && put({ ...old, mine, ...(old.state === 'conflict' && old.theirs ? { version: old.theirs.version, base: snap(old.theirs), theirs: undefined } : {}), state: 'wait', error: undefined, fails: undefined });
    });
    if (it) { await flush(); const x = items.value.find(i => i.id === it.id); return { it: x || it, queued: x?.state === 'wait', conflict: x?.state === 'conflict' }; }
    const eid = ids.get(e.id) ?? e.id;
    const cur = e.id < 0 ? useGroup().raw?.expenses.find(x => x.id === eid) : e; if (!cur) throw new Error(tr('这笔账目不存在或已被删除'));
    return submit({ kind: 'update', gid, eid, version: cur.version, base: snap(cur), mine }) as Promise<Sent & { it: Pending }>;
  }
  async function removeExpense(gid: number, e: Expense): Promise<Sent> {
    unlocked(e);
    const old = (e.id < 0 || pending(e.id)) && await solo(async () => { await read(); const o = pending(ids.get(e.id) ?? e.id); if (o) await drop(o); return o; });
    if (old?.kind === 'create') { flush(); return {}; }
    const eid = ids.get(e.id) ?? e.id;
    const cur = useGroup().raw?.expenses.find(x => x.id === eid); if (!cur) return {};
    return submit({ kind: 'delete', gid, eid, version: cur.version, base: snap(cur), ...(old && { mine: old.mine }) });
  }
  const addPhoto = async (gid: number, { eid, ref: r }: Pick<Draft, 'eid' | 'ref'>, blob: Blob) => { const file = await blob.arrayBuffer(), v: Draft = { kind: 'photo', gid, key: newKey(), mime: blob.type, file, ref: r, eid: eid ?? ids.get(r) }; return v.eid! > 0 ? submit(v) : park(v); };
  // 表单存好后把选的照片一张张送出；it 是刚存的那一笔。失败的不挡其他张，回传有几张没成功
  async function addPhotos(gid: number, it: Draft, photos: Pic[]) {
    const to = it.eid ? { eid: it.eid } : { ref: it.key }; let bad = 0, queued = false;
    for (const x of photos) try { if ((await addPhoto(gid, to, x.blob)).queued) queued = true; } catch { bad++; }
    return { bad, queued };
  }
  // 同一个对话前面还有没送出的，就一起排队，次序才不会乱
  const send = async (room: string, v: Draft, blob?: Blob | null) => (waiting.value.some(i => i.room === room) ? async (x: Draft) => { const r = await park(x); flush(); return r; } : submit)({ ...v, room, key: newKey(), ...(blob && { mime: blob.type.split(';')[0], file: await blob.arrayBuffer() }) });

  // ---------- 使用者的决定 ----------
  // 不要这个改动；新账目连同它的照片一起放弃
  async function drop(it: Item) {
    if (it.kind === 'create') for (const x of items.value.filter(i => i.kind === 'photo' && i.ref === it.key)) await cut(x.id);
    if (it.kind === 'create' && it.tried && !it.gone) await put({ ...it, gone: true, state: 'wait' }); // 可能已经送到了：补送时确认并删掉，才不会又冒出来
    else await cut(it.id);
  }
  async function retry(it: Item) { await put({ ...it, state: 'wait', error: undefined, fails: undefined }); tries = 0; await flush(); }
  async function useMine(it: Item) {
    const { theirs, ...v } = it;
    await put(theirs ? { ...v, version: theirs.version, base: snap(theirs), state: 'wait' } : { id: v.id, kind: 'create', gid: v.gid, key: newKey(), mine: v.mine, user: user!, at: Date.now(), state: 'wait' }); // 对方删掉了：当成新的一笔
    await flush();
  }
  const wipe = async () => { for (const i of [...items.value]) await cut(i.id); };
  return { items, online, busy, ids, left, waiting, stuck, start, stop, flush, reach, saveExpense, removeExpense, addPhoto, addPhotos, send, drop, retry, useMine, wipe };
});
