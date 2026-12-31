import { Hono } from 'hono';
import { dayOf, photosEnd } from '../../shared/keep.ts';
import { called, spell } from '../../shared/mention.ts';
import { Err, ints, keyOf, limit, need, newId, now, quota, rows as lists, str, token } from '../util.ts';
import { access, activeIds, bytes, flagged, markRead, num, sendFile } from '../common.ts';
import { withPolls } from '../polls.ts';
import { circleOf, circleTitle, type CircleAccess } from '../circles.ts';
import { push, type Nick, type T } from '../push.ts';
import { fileKey, webpSize } from '../webp.ts';
import type { Who } from '../../shared/mention.ts';
import type { Message, MsgKind, MsgState, NoteData, Photo, Photos, Pin, Reply, RoomData } from '../../shared/types.ts';
import type { AppEnv, Ctx, Db, MessageRow } from '../types.ts';

export const chat = new Hono<AppEnv>();
const shareGroup = async (db: Db, a: number, b: number) => !!await db.get("SELECT 1 FROM members x JOIN members y ON x.group_id=y.group_id WHERE x.user_id=? AND y.user_id=? AND x.status='active' AND y.status='active'", a, b);
// Direct messages do not belong to a trip: people who share a trip now can write to each other. Without one, it only continues if the other person has written too (having written to them alone is not enough)
// If either reported the other, neither can send. Returns who: me if I reported, them if they did
const blocked = async (db: Db, me: number, room: string) => { const l = await db.all<{ id: number }>('SELECT DISTINCT reporter_id id FROM room_reports WHERE room=? AND closed_at IS NULL', room); return l.some(r => r.id === me) ? 'me' : l.length ? 'them' : null; };
const canWrite = async (db: Db, me: number, peer: number, room: string) => { const u = await db.get<{ is_ward: number; deleted_at: number | null }>('SELECT is_ward,deleted_at FROM users WHERE id=?', peer); return !!u && !u.is_ward && !u.deleted_at && (await shareGroup(db, me, peer) || !!await db.get('SELECT 1 FROM messages WHERE room=? AND sender_id=? LIMIT 1', room, peer)); };
// Trips have gid and title, direct messages have peer (the other person), groups have circle and since
export interface RoomAccess { users: number[]; gid?: number; title?: string; peer?: number; circle?: CircleAccess; since?: number }
// how is write for posting; leave it out for anything else people inside can do
export async function roomAccess(c: Ctx, room: string, how?: 'write'): Promise<RoomAccess> {
  const { db, user } = c.var, uid = user.id, writing = how === 'write';
  let m;
  if ((m = /^g:([1-9]\d*)$/.exec(room))) { const a = await access(c, +m[1], true); need(!writing || !a.m.muted_at, 403, 'You’re muted. Ask the owner or a member manager to lift it.'); return { gid: a.g.id, title: a.g.name, users: await activeIds(db, a.g.id) }; }
  if ((m = /^d:(\d+):(\d+)$/.exec(room)) && +m[1] < +m[2] && room === `d:${+m[1]}:${+m[2]}` && [+m[1], +m[2]].includes(uid)) {
    const peer = +m[1] === uid ? +m[2] : +m[1];
    need(await canWrite(db, uid, peer, room) || (!writing && await db.get('SELECT 1 FROM messages WHERE room=? LIMIT 1', room)), 403, 'You don’t share a trip and this person hasn’t messaged you, so you can’t send messages.');
    if (writing) { const by = await blocked(db, uid, room); need(!by, 403, by === 'me' ? 'You reported this person. Withdraw the report first to keep talking.' : 'This person isn’t accepting messages from you.'); }
    return { peer, users: [uid, peer] };
  }
  // since: people who joined a group later only see messages from after they joined
  if ((m = /^s:([1-9]\d*)$/.exec(room))) { const a = await circleOf(c, +m[1]); need(!writing || !a.me.muted_at, 403, 'You’re muted. Ask the group owner or an admin to lift it.'); return { circle: a, users: a.users, since: a.me.since }; }
  throw new Err(404, 'Conversation not found.');
}
// Each message with the one it replies to (only the beginning, enough to fit the page)
const SELECT = `SELECT m.id,m.room,m.sender_id,m.kind,CASE WHEN m.deleted_at IS NULL THEN m.body ELSE '' END body,m.duration,m.w,m.h,m.at,m.client_key,u.name sender_name,q.id q_id,q.sender_id q_sender,qu.name q_name,q.kind q_kind,CASE WHEN q.deleted_at IS NULL THEN substr(q.body,1,200) ELSE '' END q_body,m.deleted_at IS NOT NULL deleted,q.deleted_at IS NOT NULL q_deleted,(m.kind='image' AND m.file IS NULL) gone,(q.kind='image' AND q.file IS NULL) q_gone,${flagged('m')} flagged,${flagged('q')} q_flagged
  FROM messages m JOIN users u ON u.id=m.sender_id LEFT JOIN messages q ON q.id=m.reply_to LEFT JOIN users qu ON qu.id=q.sender_id`;
type Row = Omit<Message, 'reply' | keyof MsgState> & { gone: number; deleted: number; flagged: number; q_id: number | null; q_sender: number; q_name: string; q_kind: MsgKind; q_body: string; q_gone: number; q_deleted: number; q_flagged: number }; // If q_id is null it is not a reply, and the other q_ fields are empty too
// gone: the photo expired and only the message is left. flagged: reported, hidden on the page at first. deleted: deleted by the sender, the content is no longer sent out (the database still has it)
const state = (gone: number, deleted: number, flag: number): MsgState => deleted ? { deleted: true } : { ...(gone ? { gone: true } : {}), ...(flag ? { flagged: true } : {}) };
const early = (r: Reply): Reply => ({ id: r.id, sender_id: r.sender_id, sender_name: r.sender_name, kind: 'text', body: '', early: true }), upTo = (m: Message, since: number) => since && m.reply && m.reply.id <= since ? { ...m, reply: early(m.reply) } : m; // It replies to a message from before they joined: say there is one, but not what it said
const shape = ({ q_id, q_sender, q_name, q_kind, q_body, gone, q_gone, deleted, q_deleted, flagged: flag, q_flagged, ...m }: Row): Message => ({ ...m, ...state(gone, deleted, flag), reply: q_id && !deleted ? { id: q_id, sender_id: q_sender, sender_name: q_name, kind: q_kind, body: q_body, ...state(q_gone, q_deleted, q_flagged) } : null });
// Replies must be to a message in the same conversation, or content from another one would leak in
export async function replyOf(c: Ctx, room: string, v: unknown, since = 0) {
  if (v === undefined || v === null || v === '') return null;
  const id = ['number', 'string'].includes(typeof v) ? Number(v) : NaN, q = Number.isSafeInteger(id) && await c.var.db.get<{ id: number; sender_id: number }>('SELECT id,sender_id FROM messages WHERE id=? AND id>? AND room=? AND kind<>\'note\' AND deleted_at IS NULL', id, since, room);
  need(q, 400, 'The message you’re replying to wasn’t found.'); return q;
}
// Messages sent after being offline carry a unique key; if we already have it, return that message
export const sent = async (c: Ctx, key: string | null) => { const m = key && await c.var.db.get<Row>(`${SELECT} WHERE m.sender_id=? AND m.client_key=?`, c.var.user.id, key); return m && c.json((await withPolls(c.var.db, [shape(m)]))[0]); };
// Three kinds of notifications: mentioned, replied to, and everyone else. to is the people not looking at this conversation, mode is their setting (1 all, 0 only mentions, 2 none)
export function audience(to: number[], mode: Map<number, number>, at: Set<Who>, replied?: number) {
  const mine = (u: number) => at.has(u) || (mode.get(u) === 0 && at.has('all')), want = to.filter(u => mode.get(u) !== 2), rest = want.filter(u => !mine(u) && mode.get(u) === 1);
  return { at: want.filter(mine), reply: rest.filter(u => u === replied), other: rest.filter(u => u !== replied) };
}
interface Draft { kind: MsgKind; key: string | null; reply: { id: number; sender_id: number } | null; body?: string; file?: string; mime?: string; duration?: number; w?: number; h?: number; poll?: { options: string[]; multi: boolean; ends_at: number } }
export async function postMessage(c: Ctx, room: string, a: RoomAccess, f: Draft) {
  const { db, user, hub } = c.var, many = !a.peer;
  const res = await db.batch([
    db.q('INSERT INTO messages(room,sender_id,kind,body,file,mime,duration,w,h,at,client_key,reply_to) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', room, user.id, f.kind, f.body || '', f.file || null, f.mime || null, f.duration || null, f.w || null, f.h || null, now(), f.key, f.reply?.id ?? null),
    ...(f.poll ? [db.q('INSERT INTO polls(message_id,options,multi,ends_at) VALUES(?,?,?,?)', newId('messages'), JSON.stringify(f.poll.options), +f.poll.multi, f.poll.ends_at)] : []),
    ...markRead(db, room, user.id, newId('messages')),
    ...(a.peer ? markRead(db, room, a.peer, 0) : []), // The other person needs a row too, or the conversation would not be on their home page
    db.q(`${SELECT} WHERE m.id=?`, newId('messages'))]);
  const [msg] = await withPolls(db, [shape(res.at(-1)!.results[0] as Row)]);
  const late = new Set(a.circle && msg.reply ? a.circle.list.filter(x => x.since >= msg.reply!.id).map(x => x.id) : []);
  await hub.emit(a.users.filter(u => !late.has(u)), { t: 'msg', msg }); if (late.size) await hub.emit([...late], { t: 'msg', msg: upTo(msg, msg.reply!.id) });
  const viewing = new Set(await hub.viewers(room));
  const to = a.users.filter(u => u !== user.id && !viewing.has(u)), at = many && f.kind === 'text' ? called(f.body!) : new Set<Who>(), ids = a.users.filter(u => at.has(u));
  const names = new Map(ids.length ? (await db.all<{ id: number; name: string }>(`SELECT id,name FROM users WHERE id IN (${ints(ids)})`)).map(u => [u.id, u.name]) : []);
  const text = (t: T, nick?: Nick) => f.kind === 'voice' ? `🎤 ${t('Voice message')}` : f.kind === 'image' ? `📷 ${t('Photo')}` : f.kind === 'poll' ? `📊 ${t('Poll: {x}', { x: f.body!.slice(0, 120) })}` : (many ? spell(f.body!, k => k === 'all' ? t('everyone') : names.has(k) && nick!(k, names.get(k)!)) : f.body!).slice(0, 120);
  if (!many) push(c, to, (t, nick) => ({ title: nick(user.id, user.name), body: text(t), url: `/dm/${user.id}`, tag: room }), [user.id]);
  else {
    const s = a.circle, mode = new Map(s ? s.list.map(x => [x.id, x.notify]) : (await db.all<{ user_id: number; notify_chat: number }>('SELECT user_id,notify_chat FROM members WHERE group_id=?', a.gid!)).map(r => [r.user_id, r.notify_chat])), who = audience(to, mode, at, f.reply?.sender_id);
    const tell = (list: number[], key: string) => push(c, list, (t, nick, uid) => ({ title: s ? circleTitle(s, t, nick, uid) : a.title!, body: t(key, { name: nick(user.id, user.name), text: text(t, nick) }), url: s ? `/s/${s.id}` : `/g/${a.gid}/chat`, tag: room }), [user.id, ...ids, ...(s ? a.users : [])]);
    tell(who.at, '{name} mentioned you: {text}'); tell(who.reply, '{name} replied to you: {text}'); tell(who.other, '{name}: {text}');
  }
  return c.json(msg);
}
// Changes in a group (created, people added, left, renamed, muted) appear between messages for everyone in it. by is who it is recorded under; a mute is recorded under the muted person, never the reporter
export async function postNote(c: Ctx, cid: number, users: number[], data: NoteData, by?: number) {
  const { db, user, hub } = c.var, room = 's:' + cid, res = await db.batch([
    db.q("INSERT INTO messages(room,sender_id,kind,body,at) VALUES(?,?,'note',?,?)", room, by || user.id, JSON.stringify(data), now()),
    ...(!by && users.includes(user.id) ? markRead(db, room, user.id, newId('messages')) : []), db.q(`${SELECT} WHERE m.id=?`, newId('messages'))]);
  await hub.emit(users, { t: 'msg', msg: shape(res.at(-1)!.results[0] as Row) }); await hub.emit(users, { t: 'circle', id: cid });
}
// Save the file before the message; if the message cannot be saved, remove the file
async function postFile(c: Ctx, room: string, a: RoomAccess, f: Draft) {
  await c.env.FILES.put(fileKey(f), bytes(c), { httpMetadata: { contentType: f.mime } });
  try { return await postMessage(c, room, a, f); } catch (e) { if (!await c.var.db.get('SELECT 1 FROM messages WHERE file=?', f.file!)) await c.env.FILES.delete(fileKey(f)); throw e; }
}

// Pins: anyone in the conversation can pin and unpin, newest first
const MAX_PINS = 20, pinsOf = (db: Db, room: string, since = 0) => db.all<Pin>(`SELECT m.id,m.sender_id,u.name sender_name,m.kind,m.body,m.duration,m.w,m.h,m.at,p.user_id by_id,x.name by_name,${flagged('m')} flagged FROM pins p JOIN messages m ON m.id=p.message_id JOIN users u ON u.id=m.sender_id JOIN users x ON x.id=p.user_id WHERE p.room=? AND m.id>? ORDER BY p.at DESC,p.message_id DESC`, room, since);
// People may see different pins (they joined the group at different times)
async function tellPins(c: Ctx, a: RoomAccess, room: string) { const { db, hub } = c.var, by = new Map<number, number[]>(); for (const x of a.circle?.list || a.users.map(id => ({ id, since: 0 }))) by.set(x.since, [...(by.get(x.since) || []), x.id]); for (const [since, ids] of by) await hub.emit(ids, { t: 'pins', room, pins: await pinsOf(db, room, since) }); }
for (const on of [true, false]) chat[on ? 'put' : 'delete']('/rooms/:room/pins/:mid', async c => {
  const { db, user } = c.var, room = c.req.param('room'), a = await roomAccess(c, room, 'write'), mid = num(c, 'mid'); await limit(c, 'pin:' + user.id, 60, 6e4);
  need(await db.get("SELECT 1 FROM messages WHERE id=? AND id>? AND room=? AND deleted_at IS NULL AND (kind IN ('text','poll') OR file IS NOT NULL)", mid, a.since || 0, room), 404, 'That message wasn’t found.');
  if (!on) await db.run('DELETE FROM pins WHERE message_id=?', mid);
  else if (!await db.get('SELECT 1 FROM pins WHERE message_id=?', mid)) {
    need((await db.get<{ n: number }>('SELECT count(*) n FROM pins WHERE room=?', room))!.n < MAX_PINS, 400, 'You can pin up to {n} messages. Unpin some first.', { n: MAX_PINS });
    await db.run('INSERT INTO pins(message_id,room,user_id,at) VALUES(?,?,?,?)', mid, room, user.id, now());
  }
  await tellPins(c, a, room);
  return c.json({ pins: await pinsOf(db, room, a.since) });
});

// Reading a conversation, after the check of who may see it. Extensions can call these two after a check of their own
export async function messagesOf(c: Ctx, room: string, a: RoomAccess): Promise<RoomData> {
  const { db, user } = c.var, since = a.since || 0, before = Number(c.req.query('before')) || Number.MAX_SAFE_INTEGER;
  const rows = await db.all<Row>(`${SELECT} WHERE m.room=? AND m.id<? AND m.id>? ORDER BY m.id DESC LIMIT 51`, room, before, since);
  return { more: rows.length > 50, items: await withPolls(db, rows.slice(0, 50).reverse().map(r => upTo(shape(r), since))), pins: c.req.query('before') ? undefined : await pinsOf(db, room, since),
    peer: a.peer ? { id: a.peer, ...(await db.get<{ name: string; avatar: string | null; deleted: number }>('SELECT name,avatar,deleted_at IS NOT NULL deleted FROM users WHERE id=?', a.peer))!, can_send: await canWrite(db, user.id, a.peer, room), blocked: await blocked(db, user.id, room), photos_due: (await db.get<{ due: string }>('SELECT due FROM photo_expiry WHERE room=?', room))?.due ?? null } : null };
}
interface End { end_date: string | null; at: number | null } // Trips only have end_date, the others only at
// Album: the photos of this conversation, newest first. keep is the day they are deleted, soon means the notice period has started
export async function photosOf(c: Ctx, room: string, a: RoomAccess): Promise<Photos> {
  const { db } = c.var, since = a.since || 0, before = Number(c.req.query('before')) || Number.MAX_SAFE_INTEGER;
  const [rows, [due], [t]] = lists(await db.batch([
    db.q<Photo>(`SELECT m.id,m.sender_id,u.name sender_name,m.w,m.h,m.at,${flagged('m')} flagged FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.room=? AND m.kind='image' AND m.file IS NOT NULL AND m.deleted_at IS NULL AND m.id<? AND m.id>? ORDER BY m.id DESC LIMIT 201`, room, before, since),
    db.q<{ base: string; due: string }>('SELECT base,due FROM photo_expiry WHERE room=?', room),
    a.gid ? db.q<End>('SELECT end_date FROM trip_groups WHERE id=?', a.gid) : db.q<End>("SELECT min(at) at FROM messages WHERE room=? AND kind='image' AND file IS NOT NULL AND deleted_at IS NULL AND id>?", room, since)]));
  // Trips go by the end date; in direct messages and groups each photo counts on its own, and keep is the earliest
  const end = (a.gid ? t.end_date : t.at && dayOf(t.at)) as string | null, soon = !!due && (!a.gid || due.base === end);
  return { more: rows.length > 200, items: rows.slice(0, 200), keep: soon ? due.due : end && photosEnd(end), soon };
}
chat.get('/rooms/:room/messages', async c => { const room = c.req.param('room'); return c.json(await messagesOf(c, room, await roomAccess(c, room))); });
chat.get('/rooms/:room/photos', async c => { const room = c.req.param('room'); return c.json(await photosOf(c, room, await roomAccess(c, room))); });
chat.post('/rooms/:room/messages', async c => {
  const room = c.req.param('room');
  const a = await roomAccess(c, room, 'write'), key = keyOf(c.var.body.client_key), dup = await sent(c, key); if (dup) return dup;
  await limit(c, 'msg:' + c.var.user.id, 60, 6e4);
  return postMessage(c, room, a, { kind: 'text', body: str(c.var.body.body, 4000, 'Message'), key, reply: await replyOf(c, room, c.var.body.reply_to, a.since) });
});
chat.post('/rooms/:room/read', async c => {
  const { db, user, body } = c.var, room = c.req.param('room');
  await roomAccess(c, room); need(Number.isSafeInteger(body.id), 400, 'id');
  await db.batch(markRead(db, room, user.id, body.id as number));
  return c.json({ ok: true });
});
// Deleting my own message: everyone just sees "Message deleted", and the content stays in the database until it is due
chat.delete('/rooms/:room/messages/:mid', async c => {
  const { db, user, hub } = c.var, room = c.req.param('room'), a = await roomAccess(c, room), mid = num(c, 'mid'), m = await db.get<{ sender_id: number; deleted_at: number | null; flagged: number }>(`SELECT sender_id,deleted_at,${flagged('m')} flagged FROM messages m WHERE id=? AND id>? AND room=? AND kind<>'note'`, mid, a.since || 0, room);
  need(m, 404, 'That message wasn’t found.'); need(m.sender_id === user.id, 403, 'You can only delete your own messages.'); need(m.deleted_at || !m.flagged, 403, 'This message was reported and can’t be deleted.');
  if (!m.deleted_at) {
    const pinned = await db.get('SELECT 1 FROM pins WHERE message_id=?', mid);
    await db.batch([db.q('UPDATE messages SET deleted_at=? WHERE id=?', now(), mid), db.q('DELETE FROM pins WHERE message_id=?', mid)]);
    await hub.emit(a.users, { t: 'del', room, id: mid });
    if (pinned) await tellPins(c, a, room);
  }
  return c.json({ ok: true });
});
const AUDIO: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };
chat.post('/rooms/:room/voice', async c => {
  const { user } = c.var, body = bytes(c), room = c.req.param('room'), a = await roomAccess(c, room, 'write'), key = keyOf(c.req.query('key')), dup = await sent(c, key); if (dup) return dup;
  await limit(c, 'msg:' + user.id, 60, 6e4); await limit(c, 'file:' + user.id, 100, 6e5);
  const mime = (c.req.header('content-type') || '').split(';')[0].trim();
  need(Object.hasOwn(AUDIO, mime) && body.length > 0, 400, 'This recording format isn’t supported.');
  const reply = await replyOf(c, room, c.req.query('reply'), a.since); await quota(c, body.length);
  return postFile(c, room, a, { key, reply, kind: 'voice', file: `${token()}.${AUDIO[mime]}`, mime, duration: Math.min(Math.max(Math.round(Number(c.req.query('sec')) || 1), 1), 600) });
});
// The browser turns pictures into WebP, so only WebP is accepted here and the original is never uploaded
chat.post('/rooms/:room/image', async c => {
  const { user } = c.var, body = bytes(c), room = c.req.param('room'), a = await roomAccess(c, room, 'write'), key = keyOf(c.req.query('key')), dup = await sent(c, key); if (dup) return dup;
  await limit(c, 'msg:' + user.id, 60, 6e4); await limit(c, 'file:' + user.id, 100, 6e5);
  const size = webpSize(body); need(size && Math.max(size.w, size.h) <= 4096, 400, 'The photo isn’t in the right format.');
  const reply = await replyOf(c, room, c.req.query('reply'), a.since); await quota(c, body.length);
  return postFile(c, room, a, { key, reply, kind: 'image', file: `${token()}.webp`, mime: 'image/webp', ...size });
});
for (const [kind, missing] of [['voice', 'Recording not found.'], ['image', 'Photo not found.']]) chat.get(`/${kind}/:mid`, async c => {
  const m = await c.var.db.get<MessageRow>('SELECT * FROM messages WHERE id=? AND kind=? AND deleted_at IS NULL', num(c, 'mid'), kind);
  need(m, 404, missing);
  const a = await roomAccess(c, m.room); need(m.id > (a.since || 0), 404, missing);
  need(m.file, 404, 'This photo has expired and was deleted automatically');
  return sendFile(c, fileKey(m), m.mime!);
});
