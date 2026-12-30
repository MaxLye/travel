// Polls in chat: only in trip chats and groups. Votes can be changed or taken back until it closes, and everyone sees who voted for what
import { Hono } from 'hono';
import { MAX_ASK, MAX_DAYS, MAX_OPT, MAX_OPTS, MIN_OPTS, isOver } from '../../shared/poll.ts';
import { keyOf, limit, need, now, str } from '../util.ts';
import { num } from '../common.ts';
import { withPolls } from '../polls.ts';
import { postMessage, replyOf, roomAccess, sent, type RoomAccess } from './chat.ts';
import type { Message } from '../../shared/types.ts';
import type { AppEnv, Ctx } from '../types.ts';

export const polls = new Hono<AppEnv>();
polls.post('/rooms/:room/polls', async c => {
  const { user, body } = c.var, room = c.req.param('room'), a = await roomAccess(c, room, 'write'), key = keyOf(body.client_key), dup = await sent(c, key); if (dup) return dup;
  need(!a.peer, 400, 'Polls aren’t available in direct messages.'); await limit(c, 'msg:' + user.id, 60, 6e4); await limit(c, 'poll:' + user.id, 20, 6e5);
  const ask = str(body.ask, MAX_ASK, 'Question'), raw = Array.isArray(body.options) ? body.options : [], options = raw.map(o => str(o, MAX_OPT, 'Options', false)).filter(Boolean), ends = body.ends_at, t = now();
  need(options.length >= MIN_OPTS, 400, 'Add at least {n} options.', { n: MIN_OPTS }); need(options.length <= MAX_OPTS, 400, 'You can add up to {n} options.', { n: MAX_OPTS }); need(new Set(options).size === options.length, 400, 'Two of the options are the same.');
  need(typeof ends === 'number' && Number.isSafeInteger(ends), 400, 'Please choose when the poll ends.'); need(ends > t, 400, 'The end time must be in the future.'); need(ends <= t + MAX_DAYS * 864e5, 400, 'A poll can run for up to 1 year.');
  return postMessage(c, room, a, { kind: 'poll', body: ask, key, reply: await replyOf(c, room, body.reply_to, a.since), poll: { options, multi: !!body.multi, ends_at: ends } });
});
async function find(c: Ctx) {
  const { db } = c.var, room = c.req.param('room')!, a = await roomAccess(c, room), mid = num(c, 'mid');
  const p = await db.get<{ sender_id: number; options: string; multi: number; ends_at: number; closed_at: number | null }>("SELECT m.sender_id,p.options,p.multi,p.ends_at,p.closed_at FROM messages m JOIN polls p ON p.message_id=m.id WHERE m.id=? AND m.id>? AND m.room=? AND m.deleted_at IS NULL", mid, a.since || 0, room);
  need(p, 404, 'Can’t find that poll.'); return { room, a, mid, p };
}
// Send the latest votes to the people who can see this message (not those who joined the group later)
async function tell(c: Ctx, room: string, a: RoomAccess, mid: number) {
  const { db, hub } = c.var, [{ poll }] = await withPolls(db, [{ id: mid, kind: 'poll' } as Message]);
  await hub.emit(a.circle ? a.circle.list.filter(x => x.since < mid).map(x => x.id) : a.users, { t: 'poll', room, id: mid, poll: poll! });
  return c.json(poll!);
}
// The whole current choice is sent; empty takes the vote back. Muted people can still vote
polls.put('/rooms/:room/polls/:mid/vote', async c => {
  const { db, user, body } = c.var, { room, a, mid, p } = await find(c), n = (JSON.parse(p.options) as string[]).length, t = now(); await limit(c, 'vote:' + user.id, 120, 6e4);
  need(!isOver(p, t), 400, 'This poll has ended.');
  const picks = [...new Set(Array.isArray(body.picks) ? body.picks as unknown[] : [null])]; need(picks.every((i): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n), 400, 'That option doesn’t exist.'); need(p.multi || picks.length <= 1, 400, 'You can only pick one.');
  await db.batch([db.q('DELETE FROM poll_votes WHERE message_id=? AND user_id=?', mid, user.id), ...picks.map(i => db.q('INSERT INTO poll_votes(message_id,user_id,opt,at) VALUES(?,?,?,?)', mid, user.id, i, t))]);
  return tell(c, room, a, mid);
});
polls.post('/rooms/:room/polls/:mid/end', async c => {
  const { db, user } = c.var, { room, a, mid, p } = await find(c), t = now(); need(p.sender_id === user.id, 403, 'Only the person who started the poll can end it early.');
  if (!isOver(p, t)) await db.run('UPDATE polls SET closed_at=? WHERE message_id=?', t, mid);
  return tell(c, room, a, mid);
});
