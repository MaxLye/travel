// 保存期限（留多久见 shared/config.ts）：每天检查一次。图片先通知（30 天前、7 天前、前一天）才删；聊天记录到期直接删。
// 档案先移到 trash，过了备份保留期才真的删除
import { config } from '../shared/config.ts';
import { addDays, chatEnd, dayOf, daysTo, noticeDays, photosEnd, sentBy, startOf } from '../shared/keep.ts';
import { circleTitle } from './circles.ts';
import { log } from './common.ts';
import { push } from './push.ts';
import { rows as lists } from './util.ts';
import type { Db, Job } from './types.ts';

const toTrash = (where: string) => `INSERT INTO trash(file,at) SELECT concat(CASE WHEN kind='image' THEN 'chat/' ELSE 'voice/' END,file),? FROM messages WHERE ${where} AND file IS NOT NULL`;
// 把一个对话（团的话连同收据）的图片全部移除，讯息留着；voice 是连录音一起，用在没有人的团。before：只移除这个时间以前传出的
export const purge = (db: Db, room: string, at: number, voice = false, before = 0) => {
  const gid = room[0] === 'g' ? Number(room.slice(2)) : 0, kinds = (voice ? "('image','voice')" : "('image')") + (before ? ` AND at<${Number(before)}` : '');
  return [
    db.q(toTrash(`room=? AND kind IN ${kinds}`), at, room),
    db.q(`DELETE FROM pins WHERE message_id IN (SELECT id FROM messages WHERE room=? AND kind IN ${kinds})`, room),
    db.q(`UPDATE messages SET file=NULL WHERE room=? AND kind IN ${kinds} AND file IS NOT NULL`, room),
    ...(gid ? [
      db.q("INSERT INTO trash(file,at) SELECT concat('photos/',p.file),? FROM photos p JOIN expenses e ON e.id=p.expense_id WHERE e.group_id=?", at, gid),
      db.q('DELETE FROM photos WHERE expense_id IN (SELECT id FROM expenses WHERE group_id=?)', gid)] : []),
    ...(before ? [] : [db.q('DELETE FROM photo_expiry WHERE room=?', room)])];
};
// 聊天记录（包括使用者自己删除的）：讯息本身到期才从资料库删掉；团的还要等行程结束也满了这么久
const forget = (db: Db, room: string, before: number, at: number) => [
  db.q(toTrash('room=? AND at<?'), at, room, before),
  db.q('DELETE FROM pins WHERE message_id IN (SELECT id FROM messages WHERE room=? AND at<?)', room, before),
  ...['poll_votes', 'polls'].map(t => db.q(`DELETE FROM ${t} WHERE message_id IN (SELECT id FROM messages WHERE room=? AND at<?)`, room, before)),
  db.q('DELETE FROM messages WHERE room=? AND at<?', room, before)];

interface Photos { n: number; chat: number; receipts: number; oldest: number; first?: number | null } // 一个对话里的图片
interface Trip { id: number; name: string; owner_id: number; end_date: string | null; on: number[] }
interface Small { id: number; name: string; list: { id: number; name: string }[] }
interface Expiry { room: string; base: string; due: string; told: number }
export async function expire(c: Job, at = Date.now()) {
  const { db, hub } = c.var, today = dayOf(at), info = { told: 0, purged: 0, messages: 0 }, NOTICE = noticeDays(), old = config.chat ? startOf(sentBy(today, config.chat)) : 0; // old：这个时间以前的聊天记录都留满了
  const [chats, receipts, groups, members, rows, small] = lists(await db.batch([
    db.q<{ room: string; oldest: number; first: number | null; n: number | string; seen: number | string }>("SELECT room,min(at) oldest,min(CASE WHEN kind='image' AND file IS NOT NULL THEN at END) first,sum(kind='image' AND file IS NOT NULL) n,sum(kind='image' AND file IS NOT NULL AND deleted_at IS NULL) seen FROM messages GROUP BY room"),
    db.q<{ gid: number; n: number; seen: number | string }>('SELECT e.group_id gid,count(*) n,sum(e.deleted_at IS NULL) seen FROM photos p JOIN expenses e ON e.id=p.expense_id GROUP BY e.group_id'),
    db.q<Omit<Trip, 'on'>>('SELECT id,name,owner_id,end_date FROM trip_groups'),
    db.q<{ gid: number; uid: number }>("SELECT m.group_id gid,m.user_id uid FROM members m JOIN users u ON u.id=m.user_id WHERE u.is_ward=0 AND m.status='active'"),
    db.q<Expiry>('SELECT * FROM photo_expiry'),
    db.q<{ cid: number; title: string; id: number; name: string }>("SELECT c.id cid,c.name title,u.id,u.name FROM circles c JOIN circle_members x ON x.circle_id=c.id AND x.left_at IS NULL JOIN users u ON u.id=x.user_id ORDER BY x.joined_at,x.user_id")]));
  // 过期的位置画面上早就看不到，这里把资料清掉；「正在使用的时候」留着设定、只清位置，那台装置登出了才整笔删掉
  await db.batch([db.q('DELETE FROM places WHERE (mode=0 AND ends_at<=?) OR NOT EXISTS(SELECT 1 FROM sessions s WHERE s.token_hash=places.sid AND s.expires_at>?)', at, at), db.q('UPDATE places SET lat=0,lng=0,acc=0 WHERE mode=1 AND ends_at<=?', at)]);
  const had = new Map(rows.map(r => [r.room, r])), G = new Map<number, Trip>(groups.map(g => [g.id, { ...g, on: [] }])), rooms = new Map<string, Photos>();
  for (const m of members) G.get(m.gid)!.on.push(m.uid);
  const S = new Map<number, Small>(); for (const { cid, title, ...u } of small) { const s = S.get(cid) || S.set(cid, { id: cid, name: title, list: [] }).get(cid)!; s.list.push(u); } // 小群
  // n 是全部，seen 是画面上看得到的（自己删掉的讯息、删掉的账目不算）
  const room = (k: string) => rooms.get(k) || rooms.set(k, { n: 0, chat: 0, receipts: 0, oldest: at }).get(k)!;
  for (const r of chats) Object.assign(room(r.room), { n: Number(r.n), chat: Number(r.seen), oldest: r.oldest, first: r.first });
  for (const r of receipts) { const x = room('g:' + r.gid); x.n += Number(r.n); x.receipts = Number(r.seen); }

  const drop = (key: string) => had.has(key) && db.run('DELETE FROM photo_expiry WHERE room=?', key), save = (key: string, base: string, due: string, told: number) => db.batch([db.q('DELETE FROM photo_expiry WHERE room=?', key), db.q('INSERT INTO photo_expiry(room,base,due,told) VALUES(?,?,?,?)', key, base, due, told)]);
  const stepOf = (due: string) => { const left = daysTo(today, due); return left <= 1 ? 1 : left <= 7 ? 7 : NOTICE; };
  // 团：从回程日期算，图片与收据一起删
  async function trip(key: string, x: Photos, g: Trip) {
    const row = had.get(key), seen = x.chat + x.receipts, end = g.end_date && photosEnd(g.end_date);
    if (!x.n || !end || addDays(end, -NOTICE) > today) return drop(key); // 没有图片了、改成一直留着，或回程日期改晚了
    const tell = async (due: string) => { // 通知还在团里的人
      if (!seen) return;
      push(c, g.on, t => ({ title: g.name, body: t('{n} 张图片会在 {date} 自动删除，想保留的请先下载', { n: seen, date: due }), url: `/g/${g.id}/album`, tag: 'keep:' + key })); await hub.emit(g.on, { t: 'group', id: g.id }); info.told++;
    };
    if (row?.base !== g.end_date || row!.due < end) { const due = [end, addDays(today, NOTICE)].sort().at(-1)!; await save(key, g.end_date!, due, NOTICE); return tell(due); } // 第一次通知，或期限改长了；就算早就过期（例如补登很久以前的行程），也从今天起留满通知的天数
    if (today >= row.due) {
      await db.batch([...purge(db, key, at), ...(seen ? [log(db, g.id, g.owner_id, 'group.photos_expired', g.id, { chat: x.chat, receipts: x.receipts })] : [])]); info.purged += x.n;
      return hub.emit(g.on, { t: 'group', id: g.id });
    }
    const step = stepOf(row.due); if (step < row.told) { await db.run('UPDATE photo_expiry SET told=? WHERE room=?', step, key); await tell(row.due); }
  }
  // 私讯与小群：每张图片从传出那天算，各自到期。一次通知把接下来 30 天内到期的一起说，不会每张都吵
  // photo_expiry 的 base 是已经通知到哪一天到期的，due 是最早哪一天开始删。没通知过的不删，通知后至少留满通知的天数
  async function each(key: string, x: Photos, ids: number[], s: Small | null) {
    const keep = config.photos, row = had.get(key), soon = addDays(today, NOTICE); if (!x.n || !keep) return drop(key); if (!row && photosEnd(dayOf(x.first!))! > soon) return;
    const users = s ? s.list.map(u => u.id) : ids, till = (d: string) => startOf(addDays(sentBy(d, keep), 1)), first = async (from: number) => { const r = (await db.get<{ at: number | null }>("SELECT min(at) at FROM messages WHERE room=? AND kind='image' AND file IS NOT NULL AND at>=?", key, from))!; return (r.at && photosEnd(dayOf(r.at))) as string | null; };
    if (row && today >= row.due) { const r = await db.batch(purge(db, key, at, false, till(today < row.base ? today : row.base))); info.purged += r[2].meta.changes; if (s) await hub.emit(users, { t: 'circle', id: s.id }); }
    const next = await first(0), fresh = row ? await first(till(row.base)) : next; let { base, due, told } = row || {} as Partial<Expiry>; // fresh：还没通知过的里面最早的
    if (fresh && fresh <= soon) { due = row && next! <= row.base && fresh === soon ? [next!, row.due].sort().at(-1)! : soon; base = addDays(soon, NOTICE); told = NOTICE; }
    else if (!next || next > base!) return drop(key);
    else { due = [next, row!.due].sort().at(-1)!; const step = stepOf(due); if (step >= told!) return due === row!.due ? null : db.run('UPDATE photo_expiry SET due=? WHERE room=?', due, key); told = step; }
    await save(key, base!, due, told!);
    const n = Number((await db.get<{ n: number }>("SELECT count(*) n FROM messages WHERE room=? AND kind='image' AND file IS NOT NULL AND deleted_at IS NULL AND at<?", key, till(base!)))!.n); if (!n || !users.length) return;
    const names = new Map((s ? s.list : await db.all<{ id: number; name: string }>('SELECT id,name FROM users WHERE id IN (?,?)', ...ids)).map(u => [u.id, u.name])), other = (uid: number) => ids.find(u => u !== uid)!;
    push(c, users, (t, nick, uid) => ({ title: s ? circleTitle(s, t, nick, uid) : nick(other(uid), names.get(other(uid))!), body: t('{n} 张图片会从 {date} 起陆续自动删除，想保留的请先下载', { n, date: due }), url: s ? `/s/${s.id}/album` : `/dm/${other(uid)}/album`, tag: 'keep:' + key }), users);
    if (s) await hub.emit(users, { t: 'circle', id: s.id }); info.told++;
  }
  for (const k of had.keys()) room(k);
  for (const [key, x] of rooms) try {
    const ids = key.split(':').slice(1).map(Number), g = key[0] === 'g' && G.get(ids[0]);
    await (g ? trip(key, x, g) : each(key, x, ids, key[0] === 's' ? S.get(ids[0]) || { id: ids[0], name: '', list: [] } : null));
    if (config.chat && (!g || (g.end_date && chatEnd(g.end_date)! <= today)) && x.oldest < old) info.messages += (await db.batch(forget(db, key, old, at))).at(-1)!.meta.changes;
  } catch (e) { console.error('expire failed', key, e); }
  console.log('expire done', JSON.stringify(info));
  return info;
}
