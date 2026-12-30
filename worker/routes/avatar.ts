// 头像：在浏览器裁成正方形、转成 WebP 才上传。换新的就把旧档直接删掉：不像照片会先放进 trash，也不留在备份里
import { Hono } from 'hono';
import { limit, need, now, quota, token } from '../util.ts';
import { bytes, changed, knows, num, sendFile } from '../common.ts';
import { webpSize } from '../webp.ts';
import type { AppEnv, Ctx } from '../types.ts';

export const avatar = new Hono<AppEnv>();
const MAX = 512, key = (v: string) => `avatar/${v}.webp`;
// 删不掉时（例如储存服务刚好没回应）放进 trash，每天的清理会再删一次
export const dropAvatar = (c: Ctx, v: string | null) => v && c.env.FILES.delete(key(v)).catch(e => { console.error('avatar', e); return c.var.db.run('INSERT INTO trash(file,at) VALUES(?,?)', key(v), now()); });
async function swap(c: Ctx, next: string | null) {
  const { db, user, hub } = c.var, old = (await db.get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id=?', user.id))!.avatar;
  if (!next && !old) return;
  await db.run('UPDATE users SET avatar=? WHERE id=?', next, user.id); await dropAvatar(c, old);
  for (const g of await db.all<{ group_id: number }>("SELECT group_id FROM members WHERE user_id=? AND status='active'", user.id)) await changed(c, g.group_id);
  await hub.emit([user.id], { t: 'me' }); // 自己的其他装置也换
}
avatar.post('/me/avatar', async c => {
  const { user } = c.var, body = bytes(c), size = webpSize(body); need(size && size.w === size.h && size.w <= MAX && body.length <= 3e5, 400, '照片格式不正确');
  await limit(c, 'avatar:' + user.id, 30, 36e5); await quota(c, body.length);
  const v = token(); await c.env.FILES.put(key(v), body, { httpMetadata: { contentType: 'image/webp' } });
  try { await swap(c, v); } catch (e) { if ((await c.var.db.get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id=?', user.id))!.avatar !== v) await c.env.FILES.delete(key(v)); throw e; }
  return c.json({ avatar: v });
});
avatar.delete('/me/avatar', async c => { await swap(c, null); return c.json({ ok: true }); });
// 看得到名字的人才看得到头像（knows）。网址带编号，换了头像旧网址就没用了
avatar.get('/avatar/:uid/:ver', async c => {
  const { db, user } = c.var, uid = num(c, 'uid'), u = await db.get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id=?', uid);
  need(u?.avatar && u.avatar === c.req.param('ver') && await knows(db, user.id, uid), 404, '找不到照片');
  return sendFile(c, key(u.avatar), 'image/webp');
});
