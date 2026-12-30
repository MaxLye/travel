import { lang, tr } from './i18n.ts';
import { idb } from './idb.ts';
import type { Me } from '../../shared/types.ts';
// The error thrown when a request fails: status is the server's response code, offline means no connection, code is why locating failed
export interface ApiError extends Error { status?: number; offline?: boolean; code?: number }
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
let onUnauthorized: (url: string) => void = () => {}, onReach: (ok: boolean) => void = () => {}, gen = 0, who: number | null = null;
export const setUnauthorized = (fn: typeof onUnauthorized) => { onUnauthorized = fn; }, setReach = (fn: typeof onReach) => { onReach = fn; }, setWho = (id: number | null) => { who = id; }; // onReach(can we reach the server)
// These responses are stored on the device and shown when there is no connection
const KEEP = /^\/(me|groups\/\d+|groups\/\d+\/activity\?(expense=\d+&)?|rooms\/[^/]+\/(messages|photos))$/, old = new WeakSet<object>();
export const isCached = (x: object) => old.has(x);
const keep = (url: string, j: unknown) => { const g = gen; return idb.put('cache', j, url).then(() => { if (g !== gen) return idb.clear('cache'); }).catch(() => {}); };
// Cleared on sign-out, when the sign-in expires, or when the person changes; photos and recordings are stored in files by src/sw.ts
export async function forget() { gen++; await Promise.all([idb.clear('cache').catch(() => {}), globalThis.caches?.delete('files').catch(() => {})]); }
// When another account signs in on this device, nothing of the previous person may stay
export async function ownCache(me: Me) { const id = me.user.id, was = await idb.get<number>('cache', 'owner').catch(() => id); if (was === id) return; if (was !== undefined) { await forget(); await keep('/me', me); } await idb.put('cache', id, 'owner').catch(() => {}); }

// Small notices that must be sent even while the page is closing; do not wait for a response
export const beacon = (url: string) => { fetch('/api' + url, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Lang': lang.value, ...(who && { 'X-User': String(who) }) }, body: '{}' }).catch(() => {}); };
export async function api<T = unknown>(method: Method, url: string, body?: unknown, headers?: Record<string, string> | null, wait?: number): Promise<T> {
  const raw = body instanceof Blob, kept = method === 'GET' && KEEP.test(url), ms = wait || (kept ? 10000 : 0);
  let r: Response | undefined, j: any = null;
  try {
    r = await fetch('/api' + url, { method, signal: ms ? AbortSignal.timeout?.(ms) : undefined, headers: { 'X-Lang': lang.value, ...(who && { 'X-User': String(who) }), ...(raw ? headers : body ? { 'Content-Type': 'application/json' } : {}) }, body: raw ? body : body ? JSON.stringify(body) : undefined });
    j = await r.json();
  } catch { /* offline, timed out, or caught by another page on the way (a hotel Wi-Fi sign-in page, for example) */ }
  if (!j) {
    onReach(false);
    const c = kept && await idb.get<T & object>('cache', url).catch(() => null); if (c) { old.add(c); return c as T; }
    throw Object.assign(new Error(r ? tr('The server isn’t responding right now.') : tr('No connection. Please try again later.')), { offline: true });
  }
  onReach(true);
  if (r!.status === 401) onUnauthorized(url);
  if (r!.status === 412) location.reload();
  if (kept && (r!.status === 403 || r!.status === 404)) idb.del('cache', url).catch(() => {}); // If we may no longer see it, do not keep it on the device either
  if (!r!.ok) throw Object.assign(new Error(j.error || tr('The server isn’t responding right now.')), { status: r!.status });
  if (kept) keep(url, j);
  return j;
}
