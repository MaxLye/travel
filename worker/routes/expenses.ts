import { Hono } from 'hono';
import { decimals } from '../../shared/calc.ts';
import { confirmBy, frozen, mayEdit, readExpense, rights, snap } from '../../shared/expense.ts';
import { ints, keyOf, limit, need, newId, now, quota, rows, str, token, type Raw } from '../util.ts';
import { access, activeIds, bytes, changed, log, num, sendFile, type Access } from '../common.ts';
import { push } from '../push.ts';
import { EXP_COLS, loadView } from '../view.ts';
import { webpSize } from '../webp.ts';
import type { Expense, ExpenseCore } from '../../shared/types.ts';
import type { AppEnv, Body, Ctx, Db } from '../types.ts';

export const expenses = new Hono<AppEnv>();

async function loadExpense(db: Db, gid: number, id: number): Promise<Expense> {
  const [[e], users, photos] = rows(await db.batch([
    db.q<Omit<Expense, 'users' | 'weights' | 'photos'>>(`SELECT ${EXP_COLS} FROM expenses WHERE id=? AND group_id=? AND deleted_at IS NULL`, id, gid),
    db.q<{ user_id: number; weight: number }>('SELECT user_id,weight FROM expense_users WHERE expense_id=? ORDER BY user_id', id),
    db.q<{ id: number }>('SELECT id FROM photos WHERE expense_id=? ORDER BY id', id)]));
  need(e, 404, 'This expense doesn’t exist or has been deleted.');
  return Object.assign(e, { users: users.map(r => r.user_id), weights: users.map(r => r.weight), photos: photos.map(r => r.id) });
}
// access lets everything through here; what can be changed after locking is decided by unlocked and confirmBy. Something that arrived before locking must also be recognised when it is sent again
const enter = (c: Ctx) => access(c, num(c, 'gid'), true), unlocked = (a: Access, e: Pick<ExpenseCore, 'kind'>) => { const no = frozen(a.g, e.kind, a.owner); need(!no, 403, no); };
const addUsers = (db: Db, id: number | Raw, e: ExpenseCore) => db.q(`INSERT INTO expense_users(expense_id,user_id,weight) VALUES${e.users.map((u, i) => `(${(id as Raw).sql || ints([id as number])},${ints([u, e.weights[i]])})`).join(',')}`);

async function readBody(db: Db, b: Body, a: Access, uid: number, old?: ExpenseCore) {
  const wards = new Set((await db.all<{ user_id: number }>('SELECT m.user_id FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? AND u.is_ward=1', a.g.id)).map(r => r.user_id));
  return readExpense(b, { base: a.g.base, rates: a.g.rates, active: await activeIds(db, a.g.id), wards, uid, canExp: a.canExp, old });
}
const money = (e: ExpenseCore) => (e.amount / 10 ** decimals(e.currency)).toLocaleString('en-US') + ' ' + e.currency;
async function notifyExpense(c: Ctx, a: Access, verb: string, e: ExpenseCore, before?: ExpenseCore) {
  const { db, user: me } = c.var, ms = new Map((await db.all<{ user_id: number; guardian_id: number | null; status: string; notify_expense: number }>('SELECT user_id,guardian_id,status,notify_expense FROM members WHERE group_id=?', a.g.id)).map(m => [m.user_id, m]));
  const guard = (u: number) => ms.get(u)?.guardian_id || u; // Notifications for a managed member go to the guardian
  const to = [...new Set([e.payer_id, ...e.users, ...(before ? [before.payer_id, ...before.users] : [])].map(guard))]
    .filter(u => u !== me.id && ms.get(u)?.status === 'active' && ms.get(u)!.notify_expense);
  const d = e.amount && money(e), own = e.kind === 'transfer';
  push(c, to, (t, nick) => ({ title: a.g.name, body: t(verb, { name: nick(me.id, me.name), title: own ? t('Repayment') : e.title, amount: d || t('Amount needed') }), url: `/g/${a.g.id}/${e.kind === 'transfer' ? 'settle' : 'expenses'}`, tag: `e:${a.g.id}:${now()}` }), [me.id]);
}

// For a repayment waiting for confirmation, only tell the person who has to act
async function tellOne(c: Ctx, a: Access, uid: number, verb: string, e: ExpenseCore) {
  const me = c.var.user, m = await c.var.db.get<{ n: number }>("SELECT notify_expense n FROM members WHERE group_id=? AND user_id=? AND status='active'", a.g.id, uid);
  if (m?.n) push(c, [uid], (t, nick) => ({ title: a.g.name, body: t(verb, { name: nick(me.id, me.name), amount: money(e) }), url: `/g/${a.g.id}/settle`, tag: `e:${a.g.id}:${now()}` }), [me.id]);
}
// Who has to confirm a new one (null counts right away). While one is waiting between two people no other can be recorded, or the same money would count twice
async function waitFor(c: Ctx, a: Access, e: ExpenseCore): Promise<number | null> {
  if (e.kind !== 'transfer') { unlocked(a, e); return null; }
  const { db, user } = c.var; need(!await db.get('SELECT 1 FROM expenses e JOIN expense_users u ON u.expense_id=e.id WHERE e.group_id=? AND e.deleted_at IS NULL AND e.confirm_by IS NOT NULL AND e.payer_id=? AND u.user_id=?', a.g.id, e.payer_id, e.users[0]), 400, 'A payment between these two is still waiting to be confirmed. Please deal with that one first.');
  if (!a.g.locked_at) return null;
  return confirmBy(await loadView(c, a), e, { id: user.id, owner: a.owner }); // People no longer in the trip are stopped by readExpense
}

expenses.post('/groups/:gid/expenses', async c => {
  const { user, body, db } = c.var, a = await enter(c), key = str(body.client_key, 64, 'client_key');
  const dup = await db.get<{ id: number; confirm_by: number | null }>('SELECT id,confirm_by FROM expenses WHERE created_by=? AND client_key=?', user.id, key); // Sending again on a bad connection does not record it twice
  if (dup) return c.json({ id: dup.id, dup: true, ...(dup.confirm_by && { confirm_by: dup.confirm_by }) });
  const e = await readBody(db, body, a, user.id), t = now(), id = newId('expenses'), by = await waitFor(c, a, e);
  const [r] = await db.batch([
    db.q('INSERT INTO expenses(group_id,kind,title,place,date,amount,currency,payer_id,note,split,time,created_by,created_at,updated_at,client_key,confirm_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      a.g.id, e.kind, e.title, e.place, e.date, e.amount, e.currency, e.payer_id, e.note, e.split, e.time, user.id, t, t, key, by),
    addUsers(db, id, e), log(db, a.g.id, user.id, by ? 'expense.ask' : 'expense.create', id, { after: snap(e), ...(by && { confirm_by: by }) })]);
  await changed(c, a.g.id);
  if (by) await tellOne(c, a, by, by === e.payer_id ? '{name} recorded {amount} from you. That’s more than you owe, so please confirm.' : '{name} says they’ve paid you {amount}. Please confirm once you have it.', e); else await notifyExpense(c, a, '{name} added “{title}” {amount}', e);
  return c.json({ id: r.meta.last_row_id, ...(by && { confirm_by: by }) });
});
expenses.put('/groups/:gid/expenses/:eid', async c => {
  const { user, body, db } = c.var, a = await enter(c), old = await loadExpense(db, a.g.id, num(c, 'eid'));
  need(mayEdit(a.canExp, old, user.id), 403, 'You don’t have permission to edit this expense.'); need(!old.confirm_by, 400, 'You can’t edit a payment that’s waiting to be confirmed. Take it back and send it again.'); unlocked(a, old);
  need(body.version === old.version, 409, 'Someone just changed this expense. Please open it again before editing.');
  const e = await readBody(db, body, a, user.id, old), before = snap(old), after = snap(e);
  if (JSON.stringify(before) === JSON.stringify(after)) return c.json({ ok: true });
  await db.batch([
    db.q('UPDATE expenses SET title=?,place=?,date=?,amount=?,currency=?,payer_id=?,note=?,split=?,time=?,version=version+1,updated_at=? WHERE id=?', e.title, e.place, e.date, e.amount, e.currency, e.payer_id, e.note, e.split, e.time, now(), old.id),
    db.q('DELETE FROM expense_users WHERE expense_id=?', old.id), addUsers(db, old.id, e),
    log(db, a.g.id, user.id, 'expense.update', old.id, { before, after })]);
  await changed(c, a.g.id); await notifyExpense(c, a, '{name} edited “{title}” {amount}', e, old);
  return c.json({ ok: true });
});
expenses.delete('/groups/:gid/expenses/:eid', async c => {
  const { user, db } = c.var, a = await enter(c), old = await loadExpense(db, a.g.id, num(c, 'eid'));
  if (old.confirm_by) { // Withdraw: before it is confirmed, the sender or the trip owner can take it back
    need(old.created_by === user.id || a.owner, 403, 'Only the person who sent it can take it back.'); await drop(c, a, old, 'expense.withdraw'); return c.json({ ok: true });
  }
  need(mayEdit(a.canExp, old, user.id), 403, 'You don’t have permission to delete this expense.'); unlocked(a, old);
  const v = c.req.query('version'); need(v === undefined || Number(v) === old.version, 409, 'Someone just changed this expense. Please open it again before editing.'); // Deleted while offline: someone may have changed it before this arrived
  await db.batch([db.q('UPDATE expenses SET deleted_at=? WHERE id=?', now(), old.id), log(db, a.g.id, user.id, 'expense.delete', old.id, { before: snap(old) })]);
  await changed(c, a.g.id); await notifyExpense(c, a, '{name} deleted “{title}” {amount}', old);
  return c.json({ ok: true });
});

const drop = async (c: Ctx, a: Access, e: Expense, action: string) => { const { db, user } = c.var; await db.batch([db.q('UPDATE expenses SET deleted_at=?,confirm_by=NULL WHERE id=?', now(), e.id), log(db, a.g.id, user.id, action, e.id, { before: snap(e) })]); await changed(c, a.g.id); };
// They confirm (on) or send it back. It counts only after being confirmed
expenses.put('/groups/:gid/expenses/:eid/confirm', async c => {
  const { user, body, db } = c.var, a = await enter(c), e = await loadExpense(db, a.g.id, num(c, 'eid')), on = body.on === true;
  if (!e.confirm_by) { need(on, 409, 'This payment is already confirmed.'); return c.json({ ok: true }); }
  need(e.confirm_by === user.id, 403, 'The other person has to confirm this payment.');
  if (!on) { await drop(c, a, e, 'expense.refuse'); await tellOne(c, a, e.created_by, '{name} didn’t confirm the {amount} payment. Please check with them.', e); return c.json({ ok: true }); }
  await db.batch([db.q('UPDATE expenses SET confirm_by=NULL,version=version+1,updated_at=? WHERE id=?', now(), e.id), log(db, a.g.id, user.id, 'expense.confirm', e.id, { after: snap(e) })]);
  await changed(c, a.g.id); await tellOne(c, a, e.created_by, '{name} confirmed the {amount} payment.', e); return c.json({ ok: true });
});

// ---------- Receipt photos ----------
const MAX_PHOTOS = 10, P = '/groups/:gid/expenses/:eid/photos';
const photoIds = async (db: Db, eid: number) => (await db.all<{ id: number }>('SELECT id FROM photos WHERE expense_id=? ORDER BY id', eid)).map(r => r.id);
const photoType = (file: string) => file.endsWith('.webp') ? 'image/webp' : 'image/jpeg'; // Receipts used to be JPEG
const photoLabel = (e: ExpenseCore) => ({ kind: e.kind, title: e.title, payer_id: e.payer_id, users: e.users });
expenses.post(P, async c => {
  const { user, db } = c.var, body = bytes(c), a = await enter(c), e = await loadExpense(db, a.g.id, num(c, 'eid'));
  const can = rights(a.g, { id: user.id, owner: a.owner, can_expenses: a.canExp }, e); need(can.photo || mayEdit(a.canExp, e, user.id), 403, 'You don’t have permission to add photos to this expense.');
  const key = keyOf(c.req.query('key'));
  if (key && await db.get('SELECT id FROM photos WHERE uploader_id=? AND client_key=?', user.id, key)) return c.json({ photos: await photoIds(db, e.id) }); if (!can.photo) unlocked(a, e);
  // The current version always sends WebP; JPEG comes from pages that have not updated, or from the offline queue before an update
  const size = webpSize(body), jpg = body.length > 100 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
  need(jpg || size && Math.max(size.w, size.h) <= 4096, 400, 'The photo isn’t in the right format.');
  need(e.photos.length < MAX_PHOTOS, 400, 'Each expense can have at most {n} photos.', { n: MAX_PHOTOS });
  await limit(c, 'photo:' + user.id, 60, 6e5); await quota(c, body.length);
  const file = token() + (jpg ? '.jpg' : '.webp'), entry = JSON.stringify({ after: photoLabel(e) });
  await c.env.FILES.put('photos/' + file, body, { httpMetadata: { contentType: photoType(file) } });
  try {
    await db.batch([
      db.q('INSERT INTO photos(expense_id,uploader_id,file,at,client_key) VALUES(?,?,?,?,?)', e.id, user.id, file, now(), key),
      db.q("INSERT INTO activity(group_id,actor_id,action,entity_id,data,at) VALUES(?,?,'expense.photo_add',?,json_set(?,'$.photo_id',?),?)", a.g.id, user.id, e.id, entry, newId('photos'), now())]);
  } catch (x) { await c.env.FILES.delete('photos/' + file); throw x; }
  await changed(c, a.g.id);
  return c.json({ photos: await photoIds(db, e.id) });
});
expenses.delete(P + '/:mid', async c => {
  const { user, db } = c.var, a = await enter(c), e = await loadExpense(db, a.g.id, num(c, 'eid'));
  if (!e.confirm_by || !rights(a.g, { id: user.id, owner: a.owner, can_expenses: a.canExp }, e).photo) { need(mayEdit(a.canExp, e, user.id), 403, 'You don’t have permission to remove this photo.'); unlocked(a, e); }
  const ph = await db.get<{ id: number; file: string }>('SELECT * FROM photos WHERE id=? AND expense_id=?', num(c, 'mid'), e.id);
  need(ph, 404, 'This photo has already been removed.');
  await db.batch([
    db.q('DELETE FROM photos WHERE id=?', ph.id), db.q('INSERT INTO trash(file,at) VALUES(?,?)', 'photos/' + ph.file, now()),
    log(db, a.g.id, user.id, 'expense.photo_remove', e.id, { photo_id: ph.id, before: photoLabel(e) })]);
  await changed(c, a.g.id);
  return c.json({ photos: await photoIds(db, e.id) });
});
export async function sendPhoto(c: Ctx, gid: number) {
  const ph = await c.var.db.get<{ file: string }>('SELECT p.file FROM photos p JOIN expenses e ON e.id=p.expense_id WHERE p.id=? AND e.id=? AND e.group_id=? AND e.deleted_at IS NULL', num(c, 'mid'), num(c, 'eid'), gid);
  need(ph, 404, 'Photo not found.');
  return sendFile(c, 'photos/' + ph.file, photoType(ph.file));
}
expenses.get(P + '/:mid', async c => sendPhoto(c, (await access(c, num(c, 'gid'))).g.id));
