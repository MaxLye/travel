// Avatars: cropped to a square and turned into WebP in the browser before uploading. A replaced one is deleted right away: unlike photos it does not go to trash first and is not in backups
import { Hono } from 'hono';
import { limit, need, now, quota, token } from '../util.ts';
import { bytes, changed, knows, num, sendFile } from '../common.ts';
import { webpSize } from '../webp.ts';
import type { AppEnv, Ctx } from '../types.ts';

export const avatar = new Hono<AppEnv>();
const MAX = 512, key = (v: string) => `avatar/${v}.webp`;
// If deleting fails (the storage did not answer, for example), put it in trash and the daily cleanup tries again
export const dropAvatar = (c: Ctx, v: string | null) => v && c.env.FILES.delete(key(v)).catch(e => { console.error('avatar', e); return c.var.db.run('INSERT INTO trash(file,at) VALUES(?,?)', key(v), now()); });
async function swap(c: Ctx, next: string | null) {
  const { db, user, hub } = c.var, old = (await db.get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id=?', user.id))!.avatar;
  if (!next && !old) return;
  await db.run('UPDATE users SET avatar=? WHERE id=?', next, user.id); await dropAvatar(c, old);
  for (const g of await db.all<{ group_id: number }>("SELECT group_id FROM members WHERE user_id=? AND status='active'", user.id)) await changed(c, g.group_id);
  await hub.emit([user.id], { t: 'me' }); // Update my other devices too
}
avatar.post('/me/avatar', async c => {
  const { user } = c.var, body = bytes(c), size = webpSize(body); need(size && size.w === size.h && size.w <= MAX && body.length <= 3e5, 400, 'The photo isn’t in the right format.');
  await limit(c, 'avatar:' + user.id, 30, 36e5); await quota(c, body.length);
  const v = token(); await c.env.FILES.put(key(v), body, { httpMetadata: { contentType: 'image/webp' } });
  try { await swap(c, v); } catch (e) { if ((await c.var.db.get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id=?', user.id))!.avatar !== v) await c.env.FILES.delete(key(v)); throw e; }
  return c.json({ avatar: v });
});
avatar.delete('/me/avatar', async c => { await swap(c, null); return c.json({ ok: true }); });
// Only people who can see the name can see the avatar (knows). The address has an id in it, so the old one stops working after a change
avatar.get('/avatar/:uid/:ver', async c => {
  const { db, user } = c.var, uid = num(c, 'uid'), u = await db.get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id=?', uid);
  need(u?.avatar && u.avatar === c.req.param('ver') && await knows(db, user.id, uid), 404, 'Photo not found.');
  return sendFile(c, key(u.avatar), 'image/webp');
});
