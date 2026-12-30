// 存在这台装置里的资料：cache = 看过的资料（离线时拿来显示），outbox = 还没同步的改动
type Store = 'cache' | 'outbox';
let opening: Promise<IDBDatabase> | null = null;
const open = () => opening ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('easy-travel', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('cache'); r.result.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true }); };
  r.onerror = () => { opening = null; no(r.error); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; r.result.onclose = () => { opening = null; }; ok(r.result); };
});
async function run<T>(store: Store, mode: IDBTransactionMode, fn: (o: IDBObjectStore) => IDBRequest): Promise<T> {
  const go = async () => { const t = (await open()).transaction(store, mode), q = fn(t.objectStore(store)); return new Promise<T>((ok, no) => { t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
  try { return await go(); } catch (e) { if ((e as Error | null)?.name !== 'InvalidStateError') throw e; opening = null; return go(); } // iOS 放到背景太久会断开，重开一次
}
export const idb = {
  get: <T = unknown>(s: Store, k: IDBValidKey) => run<T | undefined>(s, 'readonly', o => o.get(k)), all: <T = unknown>(s: Store) => run<T[]>(s, 'readonly', o => o.getAll()),
  put: (s: Store, v: unknown, k?: IDBValidKey) => run<IDBValidKey>(s, 'readwrite', o => o.put(v, k)), del: (s: Store, k: IDBValidKey) => run<undefined>(s, 'readwrite', o => o.delete(k)), clear: (s: Store) => run<undefined>(s, 'readwrite', o => o.clear()),
};
