// Everything about one trip and the numbers worked out from it, used for opening a trip and recording repayments
import { groupView } from '../shared/expense.ts';
import { photosEnd } from '../shared/keep.ts';
import { now, rows as lists } from './util.ts';
import { LIVE } from './routes/places.ts';
import type { ChatPush, Contact, Expense, Group, GroupData, Join, Member, PlanItem, Spot } from '../shared/types.ts';
import type { Access } from './common.ts';
import type { Ctx } from './types.ts';

export const CHAT_PUSH: ChatPush[] = ['mention', 'all', 'off']; // members.notify_chat stores a position in this list: 0 only mentions, 1 everything, 2 nothing
export const EXP_COLS = 'id,kind,title,place,date,amount,currency,payer_id,note,version,created_by,created_at,updated_at,split,time,confirm_by';
export async function loadView(c: Ctx, a: Access): Promise<GroupData> {
  const { user, db } = c.var, gid = a.g.id, t = now();
  const [[g], members, contacts, joins, expenses, shares, photos, [due], rated, [live], spots, plans] = lists(await db.batch([
    db.q<Group>('SELECT * FROM trip_groups WHERE id=?', gid),
    db.q<Member>('SELECT m.user_id id,u.name,u.avatar,u.is_ward,u.deleted_at IS NOT NULL deleted,m.muted_at IS NOT NULL muted,m.guardian_id,m.added_by,m.status,m.can_expenses,m.can_members,m.can_spots,m.joined_at,m.ended_at FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? ORDER BY m.joined_at,m.user_id', gid),
    db.q<Contact & { user_id: number }>("SELECT c.user_id,c.type,c.label,c.value FROM contacts c JOIN members m ON m.user_id=c.user_id WHERE m.group_id=? AND m.status='active' ORDER BY c.id", gid),
    db.q<Join & { user_id: number }>('SELECT user_id,inviter_id,method,at,invite_id FROM joins WHERE group_id=? ORDER BY id', gid),
    db.q<Expense>(`SELECT ${EXP_COLS},client_key FROM expenses WHERE group_id=? AND deleted_at IS NULL ORDER BY date DESC,id DESC`, gid),
    db.q<{ expense_id: number; user_id: number; weight: number }>('SELECT eu.* FROM expenses e JOIN expense_users eu ON eu.expense_id=e.id WHERE e.group_id=? AND e.deleted_at IS NULL ORDER BY eu.user_id', gid),
    db.q<{ id: number; expense_id: number }>('SELECT p.id,p.expense_id FROM expenses e JOIN photos p ON p.expense_id=e.id WHERE e.group_id=? AND e.deleted_at IS NULL ORDER BY p.id', gid),
    db.q<{ base: string; due: string }>('SELECT base,due FROM photo_expiry WHERE room=?', 'g:' + gid),
    db.q<{ id: number; a: number | string; n: number }>('SELECT target_id id,avg(stars) a,count(*) n FROM reviews WHERE ended_at IS NULL AND target_id IN (SELECT user_id FROM members WHERE group_id=?) GROUP BY target_id', gid),
    db.q<{ until: number | null }>(`SELECT max(p.ends_at) until FROM places p WHERE p.group_id=? AND ${LIVE}`, gid, t, t),
    db.q<Spot>('SELECT id,user_id,name,kind,note,lat,lng FROM spots WHERE group_id=? ORDER BY id', gid),
    db.q<PlanItem>('SELECT id,user_id,day,time,title,note,spot_id FROM plans WHERE group_id=? ORDER BY id', gid),
  ]));
  // g, members and expenses are still incomplete when read (rates is still text); the next lines fill them in
  g.spots = spots; g.plans = plans; // Kept inside group so it is still there when balances are worked out again offline
  g.live_until = live.until; // Someone is sharing their location; until when at the latest
  g.rates = JSON.parse(g.rates as unknown as string); g.photos_soon = !!due && due.base === g.end_date; g.photos_until = g.photos_soon ? due.due : g.end_date && photosEnd(g.end_date); // The day photos are deleted automatically
  const by = new Map<number, Member>(members.map(m => [m.id, Object.assign(m, { contacts: [], joins: [], owner: m.id === g.owner_id })]));
  for (const r of rated) Object.assign(by.get(r.id)!, { stars: Math.round(Number(r.a) * 10) / 10, rated: r.n });
  for (const { user_id, ...x } of contacts) by.get(user_id)!.contacts.push(x);
  for (const { user_id, ...x } of joins) by.get(user_id)!.joins.push(x);
  const ex = new Map<number, Expense>(expenses.map(e => [e.id, Object.assign(e, { users: [], weights: [], photos: [] })]));
  for (const r of shares) { ex.get(r.expense_id)!.users.push(r.user_id); ex.get(r.expense_id)!.weights.push(r.weight); }
  for (const r of photos) ex.get(r.expense_id)!.photos.push(r.id);
  return groupView({ group: g, members, expenses,
    me: { id: user.id, owner: a.owner, can_expenses: a.canExp, can_members: a.canMem, can_spots: a.canSpot, muted: !!a.m.muted_at, notify_chat: CHAT_PUSH[a.m.notify_chat]!, notify_expense: !!a.m.notify_expense } });
}
