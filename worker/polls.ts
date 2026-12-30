// Adds the options of a poll and who voted for what to the messages
import { ints } from './util.ts';
import type { Message, Poll } from '../shared/types.ts';
import type { Db } from './types.ts';

interface PollRow { message_id: number; options: string; multi: number; ends_at: number; closed_at: number | null }
export async function withPolls(db: Db, list: Message[]): Promise<Message[]> {
  const ids = list.filter(m => m.kind === 'poll' && !m.deleted).map(m => m.id); if (!ids.length) return list;
  const [polls, votes] = await db.batch([
    db.q<PollRow>(`SELECT * FROM polls WHERE message_id IN (${ints(ids)})`),
    db.q<{ message_id: number; opt: number; id: number; name: string }>(`SELECT v.message_id,v.opt,u.id,u.name FROM poll_votes v JOIN users u ON u.id=v.user_id WHERE v.message_id IN (${ints(ids)}) ORDER BY v.at,u.id`)]);
  const by = new Map(polls.results.map(p => [p.message_id, { options: (JSON.parse(p.options) as string[]).map(text => ({ text, by: [] })), multi: !!p.multi, ends_at: p.ends_at, closed_at: p.closed_at } as Poll]));
  for (const { message_id, opt, id, name } of votes.results) by.get(message_id)?.options[opt]?.by.push({ id, name });
  return list.map(m => by.has(m.id) ? { ...m, poll: by.get(m.id)! } : m);
}
