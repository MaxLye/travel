// Data stored on this device: cache = what has been read (shown while offline), outbox = changes not synced yet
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
  try { return await go(); } catch (e) { if ((e as Error | null)?.name !== 'InvalidStateError') throw e; opening = null; return go(); } // iOS closes the connection after a long time in the background; open it again
}
export const idb = {
  get: <T = unknown>(s: Store, k: IDBValidKey) => run<T | undefined>(s, 'readonly', o => o.get(k)), all: <T = unknown>(s: Store) => run<T[]>(s, 'readonly', o => o.getAll()),
  put: (s: Store, v: unknown, k?: IDBValidKey) => run<IDBValidKey>(s, 'readwrite', o => o.put(v, k)), del: (s: Store, k: IDBValidKey) => run<undefined>(s, 'readwrite', o => o.delete(k)), clear: (s: Store) => run<undefined>(s, 'readwrite', o => o.clear()),
};
