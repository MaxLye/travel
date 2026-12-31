import { Hono } from 'hono';
import { DUMMY, Err, ascii, checkPass, hashPass, ints, ipOf, limit, loginKey, need, now, password, rows, str } from '../util.ts';
import { PUSH_HOST, push } from '../push.ts';
import { langFor, toLang, translate } from '../../shared/i18n/index.ts';
import { isMap } from '../../shared/maps.ts';
import { config } from '../../shared/config.ts';
import { changed, knows, langOf, num } from '../common.ts';
import { myCircles } from '../circles.ts';
import { ext } from '../extend.ts';
import { clearSid, startSession } from '../session.ts';
import { sharing, stopPlaces } from './places.ts';
import { enter, newStep, twofaOn } from './security.ts';
import type { Contact, Dm, GroupItem, Guest, Me, MeUser, MoreGuest, MoreMe, MoreUser } from '../../shared/types.ts';
import { readSettings } from '../site.ts';
import type { AppEnv, OpenEnv, UserRow } from '../types.ts';

const CONTACT_TYPES = ['phone', 'email', 'whatsapp', 'line', 'wechat', 'facebook', 'instagram', 'telegram', 'xiaohongshu', 'other'];
function readContacts(v: unknown): Contact[] {
  need(Array.isArray(v) && v.length <= 30, 400, 'The contact details aren’t valid.');
  return v.map(c => {
    need(CONTACT_TYPES.includes(c?.type), 400, 'That contact type isn’t valid.');
    return { type: c.type, label: str(c.label, 30, 'Name#thing', c.type === 'other'), value: str(c.value, 200, 'Contact details') };
  });
}

// Works without signing in
export const open = new Hono<OpenEnv>();
open.post('/register', async c => {
  const { body, db } = c.var, login = str(body.login, 100, 'Username'), name = str(body.name, 40, 'Name');
  need(!/\s/.test(login) && login.length >= 3, 400, 'The username needs at least 3 characters and no spaces.');
  password(body.password, login); const ip = ipOf(c);
  if (ip) await limit(c, 'register:' + ip, 60, 36e5);
  await limit(c, 'register', 1000, 36e5);
  const r = await db.run('INSERT INTO users(login,login_key,name,pass,created_at,lang) VALUES(?,?,?,?,?,?)', login, loginKey(login), name, await hashPass(body.password), now(), langOf(c))
    .catch(e => { throw /UNIQUE|Duplicate entry/.test(e.message) ? new Err(409, 'This username is already taken.') : e; });
  await startSession(c, r.meta.last_row_id);
  return c.json({ ok: true });
});
// Needed by the pages before sign-in and by the privacy page
open.get('/site', async c => {
  const { PUBLIC_URL: to, LOCAL_HUB } = c.env, u = new URL(c.req.url); // home: the https address to open instead; null if there is none. Cloudflare always has one
  const out = { ...await readSettings(c.var.db), config, home: to ? to.startsWith('https:') ? to : null : LOCAL_HUB ? null : 'https://' + u.host } satisfies Omit<Guest, keyof MoreGuest> as Guest;
  for (const e of ext) await e.guest?.(c, out); return c.json(out);
});
open.post('/login', async c => {
  const { body, db, hub } = c.var, login = loginKey(str(body.login, 100, 'Username'));
  need(typeof body.password === 'string' && body.password.length <= 200, 400, 'Please enter your password.');
  // 10 tries per account and 60 for all accounts from one source; 100 per account from anywhere. Guessing passwords does not work, and it is hard to lock someone out on purpose
  const ip = ipOf(c), key = `login:${login}|${ip}`, all = 'login:' + login;
  if (ip) await limit(c, 'login-ip:' + ip, 60, 9e5); // Not burst: that one forgets everything when the Hub goes to sleep, after a few quiet seconds
  await limit(c, key, 10, 9e5); await limit(c, all, 100, 9e5);
  const u = await db.get<UserRow>('SELECT * FROM users WHERE login_key=? AND is_ward=0 AND deleted_at IS NULL', login), ok = await checkPass(body.password, u ? u.pass : DUMMY);
  need(u && ok, 401, 'Wrong username or password.');
  await hub.clearLimit(key); await hub.clearLimit(all);
  need(!u.pass_temp || u.pass_temp > now(), 403, 'This temporary password has expired. Please ask the site admin for a new one.');
  if (await twofaOn(db, u.id)) return c.json({ twofa: true, step: await newStep(db, 'mfa', u.id) });
  return c.json(await enter(c, u.id));
});
open.post('/logout', async c => {
  const { user, body, db, hub } = c.var;
  if (user) {
    await stopPlaces(c, user.id, ' AND sid=?', user.sid);
    await db.run('DELETE FROM sessions WHERE token_hash=?', user.sid);
    if (body.endpoint) await db.run('DELETE FROM push_subs WHERE endpoint=? AND user_id=?', ascii(body.endpoint), user.id);
    await hub.dropSession(user.id, user.sid);
  }
  clearSid(c);
  return c.json({ ok: true });
});

export const account = new Hono<AppEnv>();
account.get('/me', async c => {
  const { user, db } = c.var, me = user.id;
  const UNREAD = (room: string) => `(SELECT count(*) FROM messages x WHERE x.room=${room} AND x.deleted_at IS NULL AND x.sender_id<>? AND x.id>coalesce((SELECT last_id FROM room_reads r WHERE r.room=${room} AND r.user_id=?),0))`;
  const CALLED = (room: string) => `EXISTS(SELECT 1 FROM messages x WHERE x.room=${room} AND x.sender_id<>? AND x.id>coalesce((SELECT last_id FROM room_reads r WHERE r.room=${room} AND r.user_id=?),0) AND x.kind='text' AND x.deleted_at IS NULL AND (x.body LIKE ? OR x.body LIKE '%@{all}%'))`; // Whether anything unread mentions me
  const [groups, contacts, dms, aliases] = rows(await db.batch([
    db.q<GroupItem>(`SELECT g.id,g.name,g.start_date,g.end_date,g.owner_id,(SELECT count(*) FROM members WHERE group_id=g.id AND status='active') members,${UNREAD("concat('g:',g.id)")} unread,${CALLED("concat('g:',g.id)")} called,(SELECT due FROM photo_expiry x WHERE x.room=concat('g:',g.id) AND x.base=g.end_date) photos_due
      FROM members m JOIN trip_groups g ON g.id=m.group_id WHERE m.user_id=? AND m.status='active' ORDER BY g.id DESC`, me, me, me, me, `%@{${me}}%`, me),
    db.q<Contact>('SELECT type,label,value FROM contacts WHERE user_id=? ORDER BY id', me),
    db.q<Dm>(`SELECT d.room,${UNREAD('d.room')} unread,CASE WHEN m.deleted_at IS NULL THEN m.kind ELSE 'deleted' END kind,CASE WHEN m.deleted_at IS NULL THEN substr(m.body,1,80) ELSE '' END last,m.at
      FROM room_reads d JOIN messages m ON m.id=(SELECT max(id) FROM messages WHERE room=d.room)
      WHERE d.user_id=? AND d.room LIKE 'd:%' ORDER BY m.id DESC`, me, me, me),
    db.q<{ target_id: number; name: string }>('SELECT target_id,name FROM aliases WHERE user_id=?', me),
  ]));
  // The room is d:small:large, and the one that is not me is the other person; user_id, name and avatar are filled in here
  for (const d of dms) d.user_id = d.room.split(':').slice(1).map(Number).find(x => x !== me)!;
  const names = new Map(dms.length ? (await db.all<{ id: number; name: string; avatar: string | null }>(`SELECT id,name,avatar FROM users WHERE id IN (${ints(dms.map(d => d.user_id))})`)).map(u => [u.id, u]) : []);
  for (const d of dms) { const u = names.get(d.user_id)!; d.name = u?.name; d.avatar = u?.avatar ?? null; if (d.kind !== 'text') d.last = translate(langOf(c), { image: 'Photo', voice: 'Voice message', deleted: 'Message deleted' }[d.kind as 'image' | 'voice' | 'deleted']); }
  const out = { user: { id: me, login: user.login, name: user.name, theme: user.theme, lang: langFor(c.req.header('x-lang'), user.lang), clock: user.clock === 12 ? 12 : 24, map: user.map, look: user.map_look, avatar: user.avatar, admin: !!user.admin }, contacts, groups, dms, circles: await myCircles(db, me, UNREAD, CALLED), aliases: Object.fromEntries(aliases.map(a => [a.target_id, a.name])), sharing: await sharing(db, user), vapid: c.env.VAPID_PUBLIC_KEY || null, gmap: c.env.GOOGLE_MAPS_KEY || null, config } satisfies Omit<Me, keyof MoreMe | 'user'> & { user: Omit<MeUser, keyof MoreUser> } as Me; // The Google Maps key is always visible in the browser; its own restrictions keep others from using it
  for (const e of ext) await e.me?.(c, out); return c.json(out);
});
account.put('/me', async c => {
  const { user, body, db } = c.var, name = str(body.name, 40, 'Name'), list = readContacts(body.contacts);
  await db.batch([
    db.q('UPDATE users SET name=? WHERE id=?', name, user.id),
    db.q('DELETE FROM contacts WHERE user_id=?', user.id),
    ...list.map(x => db.q('INSERT INTO contacts(user_id,type,label,value) VALUES(?,?,?,?)', user.id, x.type, x.label, x.value))]);
  for (const g of await db.all<{ group_id: number }>("SELECT group_id FROM members WHERE user_id=? AND status='active'", user.id)) await changed(c, g.group_id);
  return c.json({ ok: true });
});
// Nicknames: only stored for me; the other person is not told and it is not in the history
account.put('/me/aliases/:uid', async c => {
  const { user, body, db } = c.var, uid = num(c, 'uid'), name = str(body.name, 40, 'Nickname', false), drop = db.q('DELETE FROM aliases WHERE user_id=? AND target_id=?', user.id, uid);
  need(typeof body.name === 'string', 400, '“{@name}” isn’t in the right format.', { name: 'Nickname' }); // Empty restores the original name; a missing field does not count
  need(uid !== user.id, 400, 'You can’t give yourself a nickname.');
  need(await knows(db, user.id, uid), 404, 'Member not found.');
  await limit(c, 'alias:' + user.id, 100, 6e5);
  await db.batch(name ? [drop, db.q('INSERT INTO aliases(user_id,target_id,name) VALUES(?,?,?)', user.id, uid, name)] : [drop]);
  return c.json({ ok: true });
});
account.put('/me/theme', async c => {
  const { user, body, db } = c.var, t = body.theme;
  need(t === null || (typeof t === 'string' && /^#[0-9a-f]{6}$/i.test(t)), 400, 'That colour isn’t valid.');
  await db.run('UPDATE users SET theme=? WHERE id=?', t && t.toLowerCase(), user.id);
  return c.json({ ok: true });
});
account.put('/me/lang', async c => {
  const { user, body, db } = c.var;
  const lang = toLang(body.lang); need(lang, 400, 'This language isn’t supported.');
  await db.run('UPDATE users SET lang=? WHERE id=?', lang, user.id);
  return c.json({ ok: true });
});
account.put('/me/clock', async c => {
  const { user, body, db } = c.var;
  need(body.clock === 12 || body.clock === 24, 400, 'Please choose 12-hour or 24-hour.');
  await db.run('UPDATE users SET clock=? WHERE id=?', body.clock, user.id);
  return c.json({ ok: true });
});
account.put('/me/map', async c => {
  const { user, body, db } = c.var;
  need(body.map === null || isMap(body.map), 400, 'That map isn’t available.'); // null follows the trip's default
  await db.run('UPDATE users SET map=? WHERE id=?', body.map, user.id);
  return c.json({ ok: true });
});
account.put('/me/map-look', async c => {
  const { user, body, db } = c.var; need([null, 'light', 'dark'].includes(body.look as string | null), 400, 'The data isn’t in the right format.'); // null follows the system
  await db.run('UPDATE users SET map_look=? WHERE id=?', body.look as string | null, user.id);
  return c.json({ ok: true });
});
account.put('/me/password', async c => {
  const { user, body, db, hub } = c.var;
  password(body.password, user.login);
  await limit(c, 'pw:' + user.id, 10, 9e5);
  need(await checkPass(String(body.old || ''), (await db.get<{ pass: string }>('SELECT pass FROM users WHERE id=?', user.id))!.pass), 403, 'Your current password is wrong.');
  await db.batch([
    db.q('UPDATE users SET pass=?,pass_temp=NULL WHERE id=?', await hashPass(body.password), user.id),
    db.q('DELETE FROM auth_steps WHERE user_id=?', user.id),
    db.q('DELETE FROM push_subs WHERE user_id=? AND endpoint<>?', user.id, ascii(body.endpoint)), // Devices that were signed out must not get notifications either
    db.q('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', user.id, user.sid)]);
  await hub.dropOthers(user.id, user.sid);
  return c.json({ ok: true });
});

// ---------- Notification devices ----------
account.post('/push', async c => {
  const { user, body, db } = c.var, { endpoint } = body, { p256dh, auth } = (body.keys || {}) as Record<string, unknown>;
  need(typeof endpoint === 'string' && typeof p256dh === 'string' && typeof auth === 'string', 400, 'The notification details aren’t valid.');
  let u; try { u = new URL(endpoint); } catch { throw new Err(400, 'The notification details aren’t valid.'); }
  need(u.protocol === 'https:' && !u.port && PUSH_HOST.test(u.hostname) && endpoint.length < 2000, 400, 'This browser’s notification service isn’t supported.');
  need(/^[\w=+/-]{80,100}$/.test(p256dh) && /^[\w=+/-]{16,32}$/.test(auth), 400, 'The notification details aren’t valid.');
  await db.batch([db.q('DELETE FROM push_subs WHERE endpoint=?', endpoint), db.q('INSERT INTO push_subs(endpoint,user_id,p256dh,auth,at) VALUES(?,?,?,?,?)', endpoint, user.id, p256dh, auth, now())]);
  const extra = (await db.all<{ endpoint: string }>('SELECT endpoint FROM push_subs WHERE user_id=? ORDER BY at DESC,endpoint', user.id)).slice(10); // At most 10 per person, keeping the newest
  if (extra.length) await db.batch(extra.map(x => db.q('DELETE FROM push_subs WHERE endpoint=?', x.endpoint)));
  return c.json({ ok: true });
});
account.post('/push/remove', async c => { await c.var.db.run('DELETE FROM push_subs WHERE endpoint=? AND user_id=?', ascii(c.var.body.endpoint), c.var.user.id); return c.json({ ok: true }); });
account.post('/push/test', async c => {
  await limit(c, 'pt:' + c.var.user.id, 5, 6e4);
  push(c, [c.var.user.id], t => ({ title: t('Notifications are on'), body: t('This is how we’ll tell you about new messages and expenses'), url: '/me', tag: 'test' }));
  return c.json({ ok: true });
});
