// Extension points of the server. A project that uses this one as its core adds its own features through extend() instead of changing files in here, so it can keep taking in updates.
// Nothing uses them in this project itself. How to: docs/extending.md, with a working example in test/extension
import type { Hono } from 'hono';
import type { Guest, Me } from '../shared/types.ts';
import type { AppEnv, Ctx, Env, MaybePromise, OpenCtx, OpenEnv } from './types.ts';

export interface Extension {
  routes?: Hono<AppEnv>; // You have to be signed in. Writes wait in line like all others. With the same method and path as a built-in route, yours runs first: it replaces that one, or hands over to it with next()
  direct?: Hono<AppEnv>; // You have to be signed in, but writes don't wait in line and don't hold up anyone else: for those that wait for an outside service. They must be able to run at the same time
  open?: Hono<OpenEnv>; // Works without signing in. Writes don't wait in line either
  raw?: string[]; // Those of the paths above that need the body exactly as it was sent: c.var.body is then a Buffer (up to 6 MB)
  userColumns?: Record<string, string>; // More columns in users: name → MySQL type (on D1, add them with a migration). They are in c.var.user, and emptied when someone deletes their account, so they must allow NULL
  tables?: Record<string, string>; // More tables, included in backups: name → MySQL columns (on D1, add them with a migration)
  me?(c: Ctx, me: Me): MaybePromise<void>; // Adds to the answer of GET /me
  guest?(c: OpenCtx, guest: Guest): MaybePromise<void>; // Adds to the answer of GET /site, which anyone can see
  web?(req: Request, env: Env, home: (headers?: HeadersInit) => Promise<Response>): MaybePromise<Response | undefined>; // Cloudflare only: answers a page request itself. home() is the home page as it would be sent; return nothing to leave the request alone
}
const list: Extension[] = [], NAME = /^[a-z][a-z_]*$/; let closed = false;
export const ext: readonly Extension[] = list;
export function extend(e: Extension) {
  if (closed) throw new Error('extend() was called too late: import the file that calls it before worker/index.ts or server/main.ts');
  // A wildcard, app.use() or app.all() would open or replace far more than its author meant to
  for (const a of [e.routes, e.direct, e.open]) for (const r of a?.routes ?? []) if (r.method === 'ALL' || r.path.includes('*')) throw new Error(`Extension route ${r.method} ${r.path}: give every route its own method and full path`);
  for (const k of Object.keys({ ...e.userColumns, ...e.tables })) if (!NAME.test(k)) throw new Error(`Extension column or table ${k}: use lowercase letters and _`);
  list.push(e);
}
export const seal = () => { closed = true; }; // app.ts has read the list; anything added now would be ignored
// Whether a request goes to one of these routes
export function matcher(pick: (e: Extension) => { routes: { method: string; path: string }[] } | undefined) {
  const l = list.flatMap(e => pick(e)?.routes ?? []).map(r => [r.method, new RegExp(`^/api${r.path.replace(/\/:\w+(\{[^}]*\})?/g, '/[^/]+')}$`)] as const);
  return (method: string, path: string) => l.some(([m, re]) => m === method && re.test(path));
}
export const userColumns = () => Object.assign({}, ...list.map(e => e.userColumns)) as Record<string, string>;
export const moreTables = () => Object.assign({}, ...list.map(e => e.tables)) as Record<string, string>;
