import { MAX_BASE, balances, decimals, households, parseAmount, settle, split, toBase } from './calc.ts';
import { currency, date, need, str, time } from './check.ts';
import type { Balance, Expense, ExpenseCore, ExpenseKind, GroupBase, GroupData, Rates, SplitMode, Transfer } from './types.ts';

// A locked trip is read only (the server enforces it in access, worker/common.ts). Repayments that already count can only be edited or deleted by the trip owner; for new ones see confirmBy. Returns why it cannot be changed, or nothing if it can
export const LOCKED = 'The owner locked this trip, so it’s view-only.', LOCKED_PAY = 'The owner locked this trip, so only the owner can change recorded payments.';
export const frozen = (g: { locked_at: number | null }, kind: ExpenseKind, owner: boolean): string => !g.locked_at ? '' : kind !== 'transfer' ? LOCKED : owner ? '' : LOCKED_PAY;
export const mayEdit = (canExp: boolean, e: Pick<ExpenseCore, 'kind' | 'payer_id' | 'users'>, uid: number): boolean => canExp || e.payer_id === uid || (e.kind === 'transfer' && e.users[0] === uid);
// Repayments recorded after locking must match "who pays whom" on the settle page. Returns who has to confirm; null counts right away
//   Sent by the payer: the receiver confirms. Recorded by the receiver: counts right away, unless it is more than owed, then the payer confirms. Owner recording for others, or paying someone themselves: counts right away
export function confirmBy(v: Pick<GroupData, 'group' | 'transfers'>, e: ExpenseCore, me: { id: number; owner: boolean }): number | null {
  const from = e.payer_id, to = e.users[0], due = v.transfers.find(t => t.from === from && t.to === to)?.amount || 0;
  need(me.owner || from === me.id || to === me.id, 403, 'The owner locked this trip, so only the owner can record payments for other people.');
  need(me.owner || due, 403, to === me.id ? 'This person doesn’t owe you anything. See “Fewest payments”.' : 'You don’t owe this person anything. See “Fewest payments”.');
  if (to === me.id) return toBase(e.amount, e.currency, v.group.base, v.group.rates) > due ? from : null;
  return me.owner ? null : to;
}
const party = (e: Pick<ExpenseCore, 'kind' | 'payer_id' | 'users'>, uid: number) => e.kind === 'transfer' && (e.payer_id === uid || e.users[0] === uid);
// Whether this one can be edited (edit) or have photos added (photo). One waiting for confirmation cannot be edited, only withdrawn and redone; after locking, the payer and receiver can still add transfer screenshots
export function rights(g: { locked_at: number | null }, me: { id: number; owner: boolean; can_expenses: boolean }, e: Pick<Expense, 'kind' | 'payer_id' | 'users' | 'confirm_by'>): { edit: boolean; photo: boolean } {
  if (e.confirm_by) return { edit: false, photo: me.owner || party(e, me.id) };
  const edit = mayEdit(me.can_expenses, e, me.id) && !frozen(g, e.kind, me.owner); return { edit, photo: edit || party(e, me.id) };
}
const FIELDS: (keyof ExpenseCore)[] = ['kind', 'title', 'place', 'date', 'time', 'amount', 'currency', 'payer_id', 'note', 'split', 'users', 'weights'];
export const snap = (e: ExpenseCore) => Object.fromEntries(FIELDS.map(k => [k, e[k] ?? null])) as unknown as ExpenseCore;

// Checks and tidies an expense. x: { base, rates, active:[ids], wards:Set, uid, canExp, old: the content before the edit }
export type ExpenseBody = { [K in keyof ExpenseCore]?: unknown };
export interface Rules { base: string; rates: Rates; active: number[]; wards: Set<number>; uid: number; canExp: boolean; old?: ExpenseCore | null }
export function readExpense(b: ExpenseBody, x: Rules): ExpenseCore {
  const { old } = x, kind: ExpenseKind = old ? old.kind : b.kind === 'transfer' ? 'transfer' : 'expense', cur = currency(b.currency);
  need(cur === x.base || Object.hasOwn(x.rates, cur), 400, 'No exchange rate set for {c} yet.', { c: cur });
  const amount = parseAmount(b.amount, cur);
  need(amount !== null, 400, 'The amount isn’t in the right format.');
  need(kind === 'expense' || amount > 0, 400, 'Please enter the amount.');
  need(toBase(amount, cur, x.base, x.rates) <= MAX_BASE, 400, 'That amount is too large');
  const input: number[] = Array.isArray(b.users) ? b.users : [], users = [...new Set(input)];
  need(users.length === input.length, 400, 'Someone is listed twice.');
  need(users.length, 400, 'Select at least one person to share the cost.');
  const ok = new Set([...x.active, ...(old ? [...old.users, old.payer_id] : [])]);
  need(users.every(u => ok.has(u)) && ok.has(b.payer_id as number), 400, 'Someone on the list isn’t in this trip.');
  need(!x.wards.has(b.payer_id as number) && (kind === 'expense' || !users.some(u => x.wards.has(u))), 400, 'Managed members can’t pay or receive money. Please choose their guardian.');
  if (kind === 'transfer') need(users.length === 1 && users[0] !== b.payer_id, 400, 'Please choose who receives the money.');
  const part = {
    kind, title: kind === 'transfer' ? 'Repayment' : str(b.title, 100, 'Item'), place: str(b.place, 100, 'Place', false),
    date: date(b.date, 'Date'), time: kind !== 'transfer' ? null : b.time === undefined && old ? old.time ?? null : time(b.time, 'Time'), // Old pages do not send the time, so keep the existing one when other fields change
    amount, currency: cur, payer_id: b.payer_id as number, note: str(b.note, 500, 'Note', false),
  };
  const sh = readWeights(b, kind, users, amount, cur, old), order = users.map((u, i) => [u, sh.weights[i]]).sort((p, q) => p[0] - q[0]);
  const e: ExpenseCore = Object.assign(part, { split: sh.split, users: order.map(r => r[0]), weights: order.map(r => r[1]) });
  need(mayEdit(x.canExp, e, x.uid), 403, kind === 'transfer' ? 'You can only record payments you made or received.' : 'You can only add expenses you paid for.');
  return e;
}
// Weight for each person: equal = 1; ratios have at most two decimals; exact amounts must add up to the total
function readWeights(b: ExpenseBody, kind: ExpenseKind, users: number[], amount: number, cur: string, old?: ExpenseCore | null): { split: SplitMode; weights: number[] } {
  need(b.split !== undefined || !old || old.split === 'equal', 400, 'This page is out of date. Please refresh before editing.');
  const mode = kind === 'transfer' ? 'equal' : b.split ?? 'equal';
  need(mode === 'equal' || mode === 'ratio' || mode === 'exact', 400, 'That split method isn’t valid.');
  if (mode === 'equal') return { split: mode, weights: users.map(() => 1) };
  need(Array.isArray(b.weights) && b.weights.length === users.length, 400, 'Please fill in everyone’s share.');
  const weights = b.weights.map(w => parseAmount(w, mode === 'ratio' ? 'MYR' : cur));
  need(weights.every((w): w is number => w! > 0), 400, mode === 'ratio' ? 'Each ratio must be more than 0, with at most two decimals.' : 'Each amount must be more than 0. Deselect anyone who doesn’t pay.');
  if (mode === 'ratio') need(weights.every(w => w <= 1e8), 400, 'That ratio is too large.');
  else need(amount > 0 && weights.reduce((s, w) => s + w, 0) === amount, 400, 'The amounts must add up to the total.');
  return { split: mode, weights };
}
// The reverse of readExpense: turns tidied content back into something that can be sent
export function toBody(e: ExpenseCore) {
  const n = (v: number, c: string) => (v / 10 ** decimals(c)).toFixed(decimals(c));
  return { ...snap(e), amount: e.amount ? n(e.amount, e.currency) : '', weights: e.split === 'equal' ? undefined : e.weights.map(w => e.split === 'ratio' ? n(w, 'MYR') : n(w, e.currency)) };
}

// Two people edited the same expense: merge if they changed different fields, return null to let the user choose if they changed the same one. Amount, payer and split depend on each other, so they count as one field
const BLOCKS: (keyof ExpenseCore)[][] = [['title'], ['date', 'time'], ['place'], ['note'], ['amount', 'currency', 'payer_id', 'split', 'users', 'weights']];
const same = (a: ExpenseCore, b: ExpenseCore, keys: (keyof ExpenseCore)[]) => keys.every(k => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));
export const sameExpense = (a: ExpenseCore, b: ExpenseCore) => same(a, b, FIELDS);
export function merge(base: ExpenseCore, mine: ExpenseCore, theirs: ExpenseCore): ExpenseCore | null {
  const out = { ...theirs };
  for (const b of BLOCKS) {
    if (same(mine, theirs, b) || same(mine, base, b)) continue;
    if (!same(theirs, base, b)) return null;
    for (const k of b) if (k in mine) Object.assign(out, { [k]: mine[k] }); // Changes queued before an update lack the new fields, so keep the other side's
  }
  return out;
}

// Works out every number the page needs from the expenses: shares, balances and suggested repayments
export function groupView({ group: g, me, members, expenses }: GroupBase): GroupData {
  const list = members.filter(m => m.status !== 'merged').map(m => m.id); // merged: a managed member who became a full member and has no expenses left
  const sure = expenses.filter(e => !e.confirm_by), bal = balances(sure, list, g.base, g.rates), used = new Set(expenses.flatMap(e => e.users)), guard = new Map(members.filter(m => m.is_ward).map(m => [m.id, m.guardian_id])); // sure: leaves out repayments still waiting for confirmation
  // wards is the "including whom" list on the page: people who left and have no expenses are not listed; those who left but still have some are, because their guardian still pays that share
  const shown = new Set(members.filter(m => m.status === 'active' || used.has(m.id)).map(m => m.id));
  const units = households(bal.list, guard).map(h => ({ ...h, wards: h.wards.filter(u => shown.has(u)) }));
  const mine = [me.id, ...members.filter(m => m.guardian_id === me.id).map(m => m.id)];
  const out = expenses.map(e => {
    const base_amount = toBase(e.amount, e.currency, g.base, g.rates), sh = split(base_amount, e.users, e.id, e.weights), my = mine.filter(u => sh.has(u)), can = rights(g, me, e);
    return { ...e, base_amount, shares: e.users.map(u => sh.get(u)!), may_edit: can.edit, may_photo: can.photo,
      my_share: e.kind === 'expense' && my.length ? my.reduce((s, u) => s + sh.get(u)!, 0) : null }; // Including the managed members they look after
  });
  return { group: g, me, members, expenses: out, balances: bal.list, households: units, total: bal.total, by_currency: bal.byCurrency, transfers: g.locked_at ? afterLock(units, sure, g.locked_at, l => households(balances(l, list, g.base, g.rates).list, guard), e => toBase(e.amount, e.currency, g.base, g.rates)) : settle(units) };
}
// After locking, "who pays whom" follows the list from that moment and each repayment is taken off its line. Pairing again after a partial repayment could send the rest to someone else
// If someone paid too much, the receiver gives it back and nobody else changes
function afterLock(now: Balance[], sure: Expense[], at: number, units: (l: Expense[]) => Balance[], base: (e: Expense) => number): Transfer[] {
  const late = sure.filter(e => e.kind === 'transfer' && (e.created_at ?? Infinity) > at), plan = settle(units(sure.filter(e => !late.includes(e)))); // Those without created_at have not been synced yet
  const row = (from: number, to: number) => plan.find(t => t.from === from && t.to === to);
  for (const e of late) { const t = row(e.payer_id, e.users[0]), back = row(e.users[0], e.payer_id); if (t) t.amount -= base(e); else if (back) back.amount += base(e); }
  const back = plan.filter(t => t.amount < 0).map(t => ({ from: t.to, to: t.from, amount: -t.amount })), sum = (l: Transfer[]) => l.reduce((n, t) => n + t.amount, 0);
  const out = settle(now.map(b => ({ ...b, net: b.net + sum(back.filter(t => t.from === b.user_id)) - sum(back.filter(t => t.to === b.user_id)) })), plan);
  for (const t of back) { // One line per pair: same direction adds up, opposite directions cancel out
    const same = out.find(x => x.from === t.from && x.to === t.to), k = out.findIndex(x => x.from === t.to && x.to === t.from), x = out[k];
    if (same) same.amount += t.amount; else if (!x) out.push(t); else if (x.amount > t.amount) x.amount -= t.amount; else { out.splice(k, 1); if (t.amount > x.amount) out.push({ ...t, amount: t.amount - x.amount }); }
  }
  return out;
}
