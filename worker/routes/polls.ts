// 聊天里的投票：全团聊天与小群才有。截止前可以改票或收回，大家看得到谁投了哪一个
import { Hono } from 'hono';
import { MAX_ASK, MAX_DAYS, MAX_OPT, MAX_OPTS, MIN_OPTS, isOver } from '../../shared/poll.ts';
import { limit, need, now, str } from '../util.ts';
import { num } from '../common.ts';
import { withPolls } from '../polls.ts';
import { keyOf, postMessage, replyOf, roomAccess, sent, type RoomAccess } from './chat.ts';
import type { Message } from '../../shared/types.ts';
import type { AppEnv, Ctx } from '../types.ts';

export const polls = new Hono<AppEnv>();
polls.post('/rooms/:room/polls', async c => {
  const { user, body } = c.var, room = c.req.param('room'), a = await roomAccess(c, room, 'write'), key = keyOf(body.client_key), dup = await sent(c, key); if (dup) return dup;
  need(!a.peer, 400, '私讯不能开投票'); await limit(c, 'msg:' + user.id, 60, 6e4); await limit(c, 'poll:' + user.id, 20, 6e5);
  const ask = str(body.ask, MAX_ASK, '问题'), raw = Array.isArray(body.options) ? body.options : [], options = raw.map(o => str(o, MAX_OPT, '选项', false)).filter(Boolean), ends = body.ends_at, t = now();
  need(options.length >= MIN_OPTS, 400, '至少要有 {n} 个选项', { n: MIN_OPTS }); need(options.length <= MAX_OPTS, 400, '最多 {n} 个选项', { n: MAX_OPTS }); need(new Set(options).size === options.length, 400, '有两个选项一样');
  need(typeof ends === 'number' && Number.isSafeInteger(ends), 400, '请选择截止时间'); need(ends > t, 400, '截止时间要在现在之后'); need(ends <= t + MAX_DAYS * 864e5, 400, '截止时间最久 1 年');
  return postMessage(c, room, a, { kind: 'poll', body: ask, key, reply: await replyOf(c, room, body.reply_to, a.since), poll: { options, multi: !!body.multi, ends_at: ends } });
});
async function find(c: Ctx) {
  const { db } = c.var, room = c.req.param('room')!, a = await roomAccess(c, room), mid = num(c, 'mid');
  const p = await db.get<{ sender_id: number; options: string; multi: number; ends_at: number; closed_at: number | null }>("SELECT m.sender_id,p.options,p.multi,p.ends_at,p.closed_at FROM messages m JOIN polls p ON p.message_id=m.id WHERE m.id=? AND m.id>? AND m.room=? AND m.deleted_at IS NULL", mid, a.since || 0, room);
  need(p, 404, '找不到这个投票'); return { room, a, mid, p };
}
// 把最新的票数送给看得到这则的人（后来才加入小群的看不到）
async function tell(c: Ctx, room: string, a: RoomAccess, mid: number) {
  const { db, hub } = c.var, [{ poll }] = await withPolls(db, [{ id: mid, kind: 'poll' } as Message]);
  await hub.emit(a.circle ? a.circle.list.filter(x => x.since < mid).map(x => x.id) : a.users, { t: 'poll', room, id: mid, poll: poll! });
  return c.json(poll!);
}
// 送来的是目前选的全部，空的就是收回。被禁言的人还是可以投
polls.put('/rooms/:room/polls/:mid/vote', async c => {
  const { db, user, body } = c.var, { room, a, mid, p } = await find(c), n = (JSON.parse(p.options) as string[]).length, t = now(); await limit(c, 'vote:' + user.id, 120, 6e4);
  need(!isOver(p, t), 400, '投票已经截止了');
  const picks = [...new Set(Array.isArray(body.picks) ? body.picks as unknown[] : [null])]; need(picks.every((i): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n), 400, '没有这个选项'); need(p.multi || picks.length <= 1, 400, '只能选一个');
  await db.batch([db.q('DELETE FROM poll_votes WHERE message_id=? AND user_id=?', mid, user.id), ...picks.map(i => db.q('INSERT INTO poll_votes(message_id,user_id,opt,at) VALUES(?,?,?,?)', mid, user.id, i, t))]);
  return tell(c, room, a, mid);
});
polls.post('/rooms/:room/polls/:mid/end', async c => {
  const { db, user } = c.var, { room, a, mid, p } = await find(c), t = now(); need(p.sender_id === user.id, 403, '只有开投票的人可以提早结束');
  if (!isOver(p, t)) await db.run('UPDATE polls SET closed_at=? WHERE message_id=?', t, mid);
  return tell(c, room, a, mid);
});
