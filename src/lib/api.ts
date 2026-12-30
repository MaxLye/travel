import { lang, tr } from './i18n.ts';
import { idb } from './idb.ts';
import type { Me } from '../../shared/types.ts';
// 送出失败时丢出的错误：status 是后端的回应码，offline 是连不上网络；code 是定位失败的原因
export interface ApiError extends Error { status?: number; offline?: boolean; code?: number }
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
let onUnauthorized: (url: string) => void = () => {}, onReach: (ok: boolean) => void = () => {}, gen = 0, who: number | null = null;
export const setUnauthorized = (fn: typeof onUnauthorized) => { onUnauthorized = fn; }, setReach = (fn: typeof onReach) => { onReach = fn; }, setWho = (id: number | null) => { who = id; }; // onReach(连得上吗)
// 这些读过的资料会存在装置里，连不上时拿来显示
const KEEP = /^\/(me|groups\/\d+|groups\/\d+\/activity\?(expense=\d+&)?|rooms\/[^/]+\/(messages|photos))$/, old = new WeakSet<object>();
export const isCached = (x: object) => old.has(x);
const keep = (url: string, j: unknown) => { const g = gen; return idb.put('cache', j, url).then(() => { if (g !== gen) return idb.clear('cache'); }).catch(() => {}); };
// 登出、登录失效或换人时清掉；照片与录音由 src/sw.ts 存在 files
export async function forget() { gen++; await Promise.all([idb.clear('cache').catch(() => {}), globalThis.caches?.delete('files').catch(() => {})]); }
// 同一台装置换了账号，前一个人的资料不能留着
export async function ownCache(me: Me) { const id = me.user.id, was = await idb.get<number>('cache', 'owner').catch(() => id); if (was === id) return; if (was !== undefined) { await forget(); await keep('/me', me); } await idb.put('cache', id, 'owner').catch(() => {}); }

// 网页关掉时也要送出去的小通知，不等回应
export const beacon = (url: string) => { fetch('/api' + url, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Lang': lang.value, ...(who && { 'X-User': String(who) }) }, body: '{}' }).catch(() => {}); };
export async function api<T = unknown>(method: Method, url: string, body?: unknown, headers?: Record<string, string> | null, wait?: number): Promise<T> {
  const raw = body instanceof Blob, kept = method === 'GET' && KEEP.test(url), ms = wait || (kept ? 10000 : 0);
  let r: Response | undefined, j: any = null;
  try {
    r = await fetch('/api' + url, { method, signal: ms ? AbortSignal.timeout?.(ms) : undefined, headers: { 'X-Lang': lang.value, ...(who && { 'X-User': String(who) }), ...(raw ? headers : body ? { 'Content-Type': 'application/json' } : {}) }, body: raw ? body : body ? JSON.stringify(body) : undefined });
    j = await r.json();
  } catch { /* 没网络、逾时，或中途被别的页面拦下（例如饭店 Wi-Fi 的登录页） */ }
  if (!j) {
    onReach(false);
    const c = kept && await idb.get<T & object>('cache', url).catch(() => null); if (c) { old.add(c); return c as T; }
    throw Object.assign(new Error(r ? tr('系统暂时没有回应') : tr('连不上网络，请稍后再试')), { offline: true });
  }
  onReach(true);
  if (r!.status === 401) onUnauthorized(url);
  if (r!.status === 412) location.reload();
  if (kept && (r!.status === 403 || r!.status === 404)) idb.del('cache', url).catch(() => {}); // 已经不能看的，装置里也不留
  if (!r!.ok) throw Object.assign(new Error(j.error || tr('系统暂时没有回应')), { status: r!.status });
  if (kept) keep(url, j);
  return j;
}
