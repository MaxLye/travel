import { Hono } from 'hono';
import { DUMMY, Err, checkPass, hashPass, ints, ipOf, limit, loginKey, need, now, password, rows, str } from '../util.ts';
import { PUSH_HOST, push } from '../push.ts';
import { langFor, toLang, translate } from '../../shared/i18n/index.ts';
import { isMap } from '../../shared/maps.ts';
import { config } from '../../shared/config.ts';
import { changed, knows, langOf, num } from '../common.ts';
import { myCircles } from '../circles.ts';
import { clearSid, startSession } from '../session.ts';
import { sharing, stopPlaces } from './places.ts';
import { enter, newStep, twofaOn } from './security.ts';
import type { Contact, Dm, GroupItem, Guest, Me } from '../../shared/types.ts';
import { readSettings } from '../site.ts';
import type { AppEnv, OpenEnv, UserRow } from '../types.ts';

const CONTACT_TYPES = ['phone', 'email', 'whatsapp', 'line', 'wechat', 'facebook', 'instagram', 'telegram', 'xiaohongshu', 'other'];
function readContacts(v: unknown): Contact[] {
  need(Array.isArray(v) && v.length <= 30, 400, '联络方式不正确');
  return v.map(c => {
    need(CONTACT_TYPES.includes(c?.type), 400, '联络方式类型不正确');
    return { type: c.type, label: str(c.label, 30, '名称', c.type === 'other'), value: str(c.value, 200, '联络方式') };
  });
}

// 不用登录就能用
export const open = new Hono<OpenEnv>();
open.post('/register', async c => {
  const { body, db } = c.var, login = str(body.login, 100, '账号'), name = str(body.name, 40, '名字');
  need(!/\s/.test(login) && login.length >= 3, 400, '账号至少 3 个字符，且不能有空格');
  password(body.password, login); const ip = ipOf(c);
  if (ip) await limit(c, 'register:' + ip, 60, 36e5);
  await limit(c, 'register', 1000, 36e5);
  const r = await db.run('INSERT INTO users(login,login_key,name,pass,created_at,lang) VALUES(?,?,?,?,?,?)', login, loginKey(login), name, await hashPass(body.password), now(), langOf(c))
    .catch(e => { throw /UNIQUE|Duplicate entry/.test(e.message) ? new Err(409, '这个账号已经有人使用') : e; });
  await startSession(c, r.meta.last_row_id);
  return c.json({ ok: true });
});
// 登录前的画面与隐私说明要用的
open.get('/site', async c => {
  const { PUBLIC_URL: to, LOCAL_HUB } = c.env, u = new URL(c.req.url); // home：该从哪个 https 网址打开；没有 https 的就是 null。Cloudflare 一定有
  return c.json({ ...await readSettings(c.var.db), config, home: to ? to.startsWith('https:') ? to : null : LOCAL_HUB ? null : 'https://' + u.host } satisfies Guest);
});
open.post('/login', async c => {
  const { body, db, hub } = c.var, login = loginKey(str(body.login, 100, '账号'));
  need(typeof body.password === 'string' && body.password.length <= 200, 400, '请填写密码');
  // 同一个来源试同一个账号 10 次、试任何账号 60 次；不分来源时每个账号 100 次。这样狂试密码没用，也不容易故意把别人锁在门外
  const ip = ipOf(c), key = `login:${login}|${ip}`, all = 'login:' + login;
  if (ip) need(await hub.burst('login-ip:' + ip, 60, 9e5), 429, '尝试太多次，请稍后再试');
  await limit(c, key, 10, 9e5); await limit(c, all, 100, 9e5);
  const u = await db.get<UserRow>('SELECT * FROM users WHERE login_key=? AND is_ward=0 AND deleted_at IS NULL', login), ok = await checkPass(body.password, u ? u.pass : DUMMY);
  need(u && ok, 401, '账号或密码不正确');
  await hub.clearLimit(key); await hub.clearLimit(all);
  need(!u.pass_temp || u.pass_temp > now(), 403, '这组临时密码过期了，请站长再给你一组');
  if (await twofaOn(db, u.id)) return c.json({ twofa: true, step: await newStep(db, 'mfa', u.id) });
  return c.json(await enter(c, u.id));
});
open.post('/logout', async c => {
  const { user, body, db, hub } = c.var;
  if (user) {
    await stopPlaces(c, user.id, ' AND sid=?', user.sid);
    await db.run('DELETE FROM sessions WHERE token_hash=?', user.sid);
    if (body.endpoint) await db.run('DELETE FROM push_subs WHERE endpoint=? AND user_id=?', String(body.endpoint), user.id);
    await hub.dropSession(user.id, user.sid);
  }
  clearSid(c);
  return c.json({ ok: true });
});

export const account = new Hono<AppEnv>();
account.get('/me', async c => {
  const { user, db } = c.var, me = user.id;
  const UNREAD = (room: string) => `(SELECT count(*) FROM messages x WHERE x.room=${room} AND x.deleted_at IS NULL AND x.sender_id<>? AND x.id>coalesce((SELECT last_id FROM room_reads r WHERE r.room=${room} AND r.user_id=?),0))`;
  const CALLED = (room: string) => `EXISTS(SELECT 1 FROM messages x WHERE x.room=${room} AND x.sender_id<>? AND x.id>coalesce((SELECT last_id FROM room_reads r WHERE r.room=${room} AND r.user_id=?),0) AND x.kind='text' AND x.deleted_at IS NULL AND (x.body LIKE ? OR x.body LIKE '%@{all}%'))`; // 未读里有没有 @ 到我
  const [groups, contacts, dms, aliases] = rows(await db.batch([
    db.q<GroupItem>(`SELECT g.id,g.name,g.start_date,g.end_date,g.owner_id,(SELECT count(*) FROM members WHERE group_id=g.id AND status='active') members,${UNREAD("concat('g:',g.id)")} unread,${CALLED("concat('g:',g.id)")} called,(SELECT due FROM photo_expiry x WHERE x.room=concat('g:',g.id) AND x.base=g.end_date) photos_due
      FROM members m JOIN trip_groups g ON g.id=m.group_id WHERE m.user_id=? AND m.status='active' ORDER BY g.id DESC`, me, me, me, me, `%@{${me}}%`, me),
    db.q<Contact>('SELECT type,label,value FROM contacts WHERE user_id=? ORDER BY id', me),
    db.q<Dm>(`SELECT d.room,${UNREAD('d.room')} unread,CASE WHEN m.deleted_at IS NULL THEN m.kind ELSE 'deleted' END kind,CASE WHEN m.deleted_at IS NULL THEN substr(m.body,1,80) ELSE '' END last,m.at
      FROM room_reads d JOIN messages m ON m.id=(SELECT max(id) FROM messages WHERE room=d.room)
      WHERE d.user_id=? AND d.room LIKE 'd:%' ORDER BY m.id DESC`, me, me, me),
    db.q<{ target_id: number; name: string }>('SELECT target_id,name FROM aliases WHERE user_id=?', me),
  ]));
  // 房号 d:小:大，不是自己的那个就是对方；user_id、name、avatar 在这里才补上
  for (const d of dms) d.user_id = d.room.split(':').slice(1).map(Number).find(x => x !== me)!;
  const names = new Map(dms.length ? (await db.all<{ id: number; name: string; avatar: string | null }>(`SELECT id,name,avatar FROM users WHERE id IN (${ints(dms.map(d => d.user_id))})`)).map(u => [u.id, u]) : []);
  for (const d of dms) { const u = names.get(d.user_id)!; d.name = u?.name; d.avatar = u?.avatar ?? null; if (d.kind !== 'text') d.last = translate(langOf(c), { image: '图片', voice: '语音讯息', deleted: '讯息已删除' }[d.kind as 'image' | 'voice' | 'deleted']); }
  return c.json({ user: { id: me, login: user.login, name: user.name, theme: user.theme, lang: langFor(c.req.header('x-lang'), user.lang), clock: user.clock === 12 ? 12 : 24, map: user.map, look: user.map_look, avatar: user.avatar, admin: !!user.admin }, contacts, groups, dms, circles: await myCircles(db, me, UNREAD, CALLED), aliases: Object.fromEntries(aliases.map(a => [a.target_id, a.name])), sharing: await sharing(db, user), vapid: c.env.VAPID_PUBLIC_KEY || null, gmap: c.env.GOOGLE_MAPS_KEY || null, config } satisfies Me); // Google 地图的金钥本来就会出现在浏览器里，靠它自己的限制防止盗用
});
account.put('/me', async c => {
  const { user, body, db } = c.var, name = str(body.name, 40, '名字'), list = readContacts(body.contacts);
  await db.batch([
    db.q('UPDATE users SET name=? WHERE id=?', name, user.id),
    db.q('DELETE FROM contacts WHERE user_id=?', user.id),
    ...list.map(x => db.q('INSERT INTO contacts(user_id,type,label,value) VALUES(?,?,?,?)', user.id, x.type, x.label, x.value))]);
  for (const g of await db.all<{ group_id: number }>("SELECT group_id FROM members WHERE user_id=? AND status='active'", user.id)) await changed(c, g.group_id);
  return c.json({ ok: true });
});
// 备注名：只存在自己这边，不通知对方，也不进时间线
account.put('/me/aliases/:uid', async c => {
  const { user, body, db } = c.var, uid = num(c, 'uid'), name = str(body.name, 40, '备注名', false), drop = db.q('DELETE FROM aliases WHERE user_id=? AND target_id=?', user.id, uid);
  need(typeof body.name === 'string', 400, '{@name}格式不正确', { name: '备注名' }); // 空白是恢复原名，漏送的不算
  need(uid !== user.id, 400, '不能给自己取备注名');
  need(await knows(db, user.id, uid), 404, '找不到这位团员');
  await limit(c, 'alias:' + user.id, 100, 6e5);
  await db.batch(name ? [drop, db.q('INSERT INTO aliases(user_id,target_id,name) VALUES(?,?,?)', user.id, uid, name)] : [drop]);
  return c.json({ ok: true });
});
account.put('/me/theme', async c => {
  const { user, body, db } = c.var, t = body.theme;
  need(t === null || (typeof t === 'string' && /^#[0-9a-f]{6}$/i.test(t)), 400, '颜色格式不正确');
  await db.run('UPDATE users SET theme=? WHERE id=?', t && t.toLowerCase(), user.id);
  return c.json({ ok: true });
});
account.put('/me/lang', async c => {
  const { user, body, db } = c.var;
  const lang = toLang(body.lang); need(lang, 400, '不支援这个语言');
  await db.run('UPDATE users SET lang=? WHERE id=?', lang, user.id);
  return c.json({ ok: true });
});
account.put('/me/clock', async c => {
  const { user, body, db } = c.var;
  need(body.clock === 12 || body.clock === 24, 400, '请选择 12 或 24 小时制');
  await db.run('UPDATE users SET clock=? WHERE id=?', body.clock, user.id);
  return c.json({ ok: true });
});
account.put('/me/map', async c => {
  const { user, body, db } = c.var;
  need(body.map === null || isMap(body.map), 400, '没有这个地图可以选'); // null 是跟着团的预设
  await db.run('UPDATE users SET map=? WHERE id=?', body.map, user.id);
  return c.json({ ok: true });
});
account.put('/me/map-look', async c => {
  const { user, body, db } = c.var; need([null, 'light', 'dark'].includes(body.look as string | null), 400, '资料格式不正确'); // null 是跟随系统
  await db.run('UPDATE users SET map_look=? WHERE id=?', body.look as string | null, user.id);
  return c.json({ ok: true });
});
account.put('/me/password', async c => {
  const { user, body, db, hub } = c.var;
  password(body.password, user.login);
  await limit(c, 'pw:' + user.id, 10, 9e5);
  need(await checkPass(String(body.old || ''), (await db.get<{ pass: string }>('SELECT pass FROM users WHERE id=?', user.id))!.pass), 403, '目前的密码不正确');
  await db.batch([
    db.q('UPDATE users SET pass=?,pass_temp=NULL WHERE id=?', await hashPass(body.password), user.id),
    db.q('DELETE FROM auth_steps WHERE user_id=?', user.id),
    db.q('DELETE FROM push_subs WHERE user_id=? AND endpoint<>?', user.id, String(body.endpoint || '')), // 被登出的装置也不能再收到推播
    db.q('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', user.id, user.sid)]);
  await hub.dropOthers(user.id, user.sid);
  return c.json({ ok: true });
});

// ---------- 推播装置 ----------
account.post('/push', async c => {
  const { user, body, db } = c.var, { endpoint } = body, { p256dh, auth } = (body.keys || {}) as Record<string, unknown>;
  need(typeof endpoint === 'string' && typeof p256dh === 'string' && typeof auth === 'string', 400, '推播资料不正确');
  let u; try { u = new URL(endpoint); } catch { throw new Err(400, '推播资料不正确'); }
  need(u.protocol === 'https:' && !u.port && PUSH_HOST.test(u.hostname) && endpoint.length < 2000, 400, '不支援这个浏览器的推播服务');
  need(/^[\w=+/-]{80,100}$/.test(p256dh) && /^[\w=+/-]{16,32}$/.test(auth), 400, '推播资料不正确');
  await db.batch([db.q('DELETE FROM push_subs WHERE endpoint=?', endpoint), db.q('INSERT INTO push_subs(endpoint,user_id,p256dh,auth,at) VALUES(?,?,?,?,?)', endpoint, user.id, p256dh, auth, now())]);
  const extra = (await db.all<{ endpoint: string }>('SELECT endpoint FROM push_subs WHERE user_id=? ORDER BY at DESC,endpoint', user.id)).slice(10); // 每人最多 10 台，留最新的
  if (extra.length) await db.batch(extra.map(x => db.q('DELETE FROM push_subs WHERE endpoint=?', x.endpoint)));
  return c.json({ ok: true });
});
account.post('/push/remove', async c => { await c.var.db.run('DELETE FROM push_subs WHERE endpoint=? AND user_id=?', String(c.var.body.endpoint), c.var.user.id); return c.json({ ok: true }); });
account.post('/push/test', async c => {
  await limit(c, 'pt:' + c.var.user.id, 5, 6e4);
  push(c, [c.var.user.id], t => ({ title: t('推播已开启'), body: t('有新讯息或新账目时会这样通知你'), url: '/me', tag: 'test' }));
  return c.json({ ok: true });
});
