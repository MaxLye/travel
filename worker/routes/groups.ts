import { Hono } from 'hono';
import { MAX_BASE, toBase } from '../../shared/calc.ts';
import { dayOf, lastDay } from '../../shared/keep.ts';
import { currency, date, limit, need, newId, now, str } from '../util.ts';
import { access, changed, log, num } from '../common.ts';
import { CHAT_PUSH, loadView } from '../view.ts';
import { clearPlaces } from './places.ts';
import type { Activity, ChatPush, Rates } from '../../shared/types.ts';
import type { AppEnv, Body, Ctx } from '../types.ts';

export const groups = new Hono<AppEnv>();
function rates(v: unknown, base: string): Rates {
  const out: Rates = {};
  for (const [c, r] of Object.entries(v || {})) {
    currency(c);
    if (c === base) continue;
    const n = Number(r);
    need(Number.isFinite(n) && n >= 1e-7 && n < 1e9, 400, 'The rate for {c} isn’t valid', { c });
    out[c] = n;
  }
  need(Object.keys(out).length <= 40, 400, 'Too many currencies.');
  return out;
}
function groupDates(b: Body, made: number): [string | null, string] {
  const s = date(b.start_date, 'Start date', false), e = date(b.end_date, 'End date'); // Retention counts from the end date, so it is required
  need(!s || s <= e, 400, 'The end date can’t be before the start date.'); need(e <= lastDay(s, dayOf(made)), 400, s ? 'The end date can’t be more than 1 year after the start date.' : 'Without a start date, the end date can’t be more than 1 year after the trip was created.');
  return [s, e];
}

// Reference rates: the source updates once a day and we keep them for an hour; if it fails, the page leaves the field empty for people to fill in
const rateCache = new Map<string, { at: number; v: { rates: Rates; updated: number } }>();
groups.get('/rates/:base', async c => {
  const base = currency(c.req.param('base')), hit = rateCache.get(base);
  if (hit && hit.at > now() - 36e5) return c.json(hit.v);
  await limit(c, 'rates:' + c.var.user.id, 30, 6e5);
  let j: { result?: string; rates?: Rates; time_last_update_unix: number } | undefined;
  try { j = await (await fetch(`https://open.er-api.com/v6/latest/${base}`, { signal: AbortSignal.timeout(6000) })).json() as typeof j; } catch { /* handled together below */ }
  need(j?.result === 'success' && j.rates, 502, 'Can’t get exchange rates right now. Please enter them yourself.');
  const v = { rates: Object.fromEntries(Object.entries(j.rates).filter(([, r]) => r > 0).map(([k, r]) => [k, Number(r.toPrecision(6))])), updated: j.time_last_update_unix * 1000 };
  rateCache.set(base, { at: now(), v });
  return c.json(v);
});

groups.post('/groups', async c => {
  const { user, body, db } = c.var, name = str(body.name, 60, 'Trip name'), base = currency(body.base), r = rates(body.rates, base), [s, e] = groupDates(body, now()), id = newId('trip_groups');
  await limit(c, 'group:' + user.id, 50, 864e5);
  const [res] = await db.batch([
    db.q('INSERT INTO trip_groups(name,base,rates,start_date,end_date,owner_id,created_at) VALUES(?,?,?,?,?,?,?)', name, base, JSON.stringify(r), s, e, user.id, now()),
    db.q('INSERT INTO members(group_id,user_id,joined_at) VALUES(?,?,?)', id, user.id, now()),
    log(db, id, user.id, 'group.create', id, { name })]);
  return c.json({ id: res.meta.last_row_id });
});
groups.get('/groups/:gid', async c => c.json(await loadView(c, await access(c, num(c, 'gid')))));
groups.put('/groups/:gid', async c => {
  const { user, body, db } = c.var, a = await access(c, num(c, 'gid')), { g } = a;
  need(a.canExp, 403, 'You don’t have permission to change the trip settings.');
  const before = { name: g.name, start_date: g.start_date, end_date: g.end_date, rates: g.rates }, after = { ...before };
  if (a.owner) { after.name = str(body.name, 60, 'Trip name'); [after.start_date, after.end_date] = groupDates(body, g.created_at); }
  after.rates = rates(body.rates, g.base);
  for (const { currency: k, top } of await db.all<{ currency: string; top: number }>('SELECT currency,max(amount) top FROM expenses WHERE group_id=? AND deleted_at IS NULL GROUP BY currency', g.id)) {
    need(k === g.base || after.rates[k], 400, '{c} is used by an expense and can’t be removed.', { c: k });
    need(toBase(top, k, g.base, after.rates) <= MAX_BASE, 400, 'The rate for {c} isn’t valid', { c: k });
  }
  if (JSON.stringify(before) !== JSON.stringify(after)) await db.batch([
    db.q('UPDATE trip_groups SET name=?,start_date=?,end_date=?,rates=? WHERE id=?', after.name, after.start_date, after.end_date, JSON.stringify(after.rates), g.id),
    log(db, g.id, user.id, 'group.update', g.id, { before, after })]);
  await changed(c, g.id);
  return c.json({ ok: true });
});
// Lock the trip: after the journey the whole trip becomes read only (access in common.ts enforces it), except for chat and repayments recorded by the owner. Anyone sharing their location is stopped too
groups.put('/groups/:gid/lock', async c => {
  const { user, body, db } = c.var, { g, owner } = await access(c, num(c, 'gid'), true), on = body.on === true; need(owner, 403, 'Only the owner can lock or unlock the trip.');
  if (on !== !!g.locked_at) await db.batch([db.q('UPDATE trip_groups SET locked_at=? WHERE id=?', on ? now() : null, g.id), log(db, g.id, user.id, on ? 'group.lock' : 'group.unlock', g.id, {})]);
  if (on) await clearPlaces(c, g.id);
  await changed(c, g.id); return c.json({ ok: true });
});
groups.put('/groups/:gid/notify', async c => {
  const { user, body, db } = c.var, gid = num(c, 'gid');
  await access(c, gid, true);
  const chat = typeof body.chat === 'boolean' ? Number(body.chat) : CHAT_PUSH.indexOf(body.chat as ChatPush); need(chat >= 0, 400, 'That notification setting isn’t valid.'); // Pages that have not updated send true / false
  await db.run('UPDATE members SET notify_chat=?,notify_expense=? WHERE group_id=? AND user_id=?', chat, body.expense ? 1 : 0, gid, user.id);
  return c.json({ ok: true });
});
// The history of a trip, or of one expense
export async function historyOf(c: Ctx, gid: number): Promise<{ more: boolean; items: Activity[] }> {
  const { db } = c.var, before = Number(c.req.query('before')) || Number.MAX_SAFE_INTEGER, ex = Number(c.req.query('expense')) || 0;
  const rows = ex
    ? await db.all<Omit<Activity, 'data'> & { data: string }>("SELECT * FROM activity WHERE group_id=? AND entity_id=? AND action LIKE 'expense.%' AND id<? ORDER BY id DESC LIMIT 51", gid, ex, before)
    : await db.all<Omit<Activity, 'data'> & { data: string }>('SELECT * FROM activity WHERE group_id=? AND id<? ORDER BY id DESC LIMIT 51', gid, before);
  return { more: rows.length > 50, items: rows.slice(0, 50).map(r => ({ ...r, data: JSON.parse(r.data) })) };
}
groups.get('/groups/:gid/activity', async c => { const gid = num(c, 'gid'); await access(c, gid); return c.json(await historyOf(c, gid)); });
