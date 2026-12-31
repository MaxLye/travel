// Registers what this extension adds to the server. worker.ts and server/main.ts import it before the core
import './shared.ts';
import './texts.ts';
import { Hono } from 'hono';
import { extend } from '../../worker/extend.ts';
import { note } from '../../worker/routes/admin.ts';
import { need, now } from '../../worker/util.ts';
import type { AppEnv, OpenEnv } from '../../worker/types.ts';
import type { Motto } from './shared.ts';
declare module '../../worker/types.ts' { interface User { motto: string | null } }

const routes = new Hono<AppEnv>(), direct = new Hono<AppEnv>(), open = new Hono<OpenEnv>();
routes.put('/me/motto', async c => {
  const { db, user, body } = c.var, is = String(body.motto ?? '').trim(); need(is.length <= 80, 400, 'Your motto is too long');
  await db.batch([db.q('UPDATE users SET motto=? WHERE id=?', is || null, user.id), db.q('INSERT INTO mottos(user_id,motto,at) VALUES(?,?,?)', user.id, is, now()), note(db, user.id, { act: 'motto', uid: user.id, was: user.motto || '', is })]);
  return c.json({ ok: true });
});
routes.get('/me/mottos', async c => c.json(await c.var.db.all<Motto>('SELECT motto,at FROM mottos WHERE user_id=? ORDER BY id DESC', c.var.user.id)));
// The core has this route too, but ours comes first. next() hands over to the one in the core; without it, ours would replace it
routes.put('/me/clock', async (c, next) => { need(c.var.body.clock !== 12, 400, 'This site always uses 24 hours'); return next(); });
// Waits for something slow without holding up what everyone else is saving
direct.post('/slow/:ms', async c => { await new Promise(ok => setTimeout(ok, Number(c.req.param('ms')))); return c.json({ id: c.var.user.id }); });
// Another service calls this one, so there is no sign-in; it needs the exact bytes to check a signature, for example
open.post('/hook', c => { const b = c.var.body as unknown as Uint8Array; return c.json({ bytes: b.length, first: b[0] }); });
extend({
  routes, direct, open, raw: ['/hook'],
  userColumns: { motto: 'VARCHAR(80)' },
  tables: { mottos: 'id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT NOT NULL, motto VARCHAR(80) NOT NULL, at BIGINT NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id)' },
  me: (c, me) => { me.user.motto = c.var.user.motto; },
  guest: async (c, guest) => { guest.mottos = Number((await c.var.db.get<{ n: number }>('SELECT count(*) n FROM mottos'))!.n); },
  web: async (req, env, home) => {
    const p = new URL(req.url).pathname; if (p === '/hello.txt') return new Response('hello'); if (/\.\w+$/.test(p)) return;
    const r = await home(), h = new Headers(r.headers); h.set('X-Extension', 'yes'); return new Response(r.body, { status: r.status, headers: h });
  },
});
