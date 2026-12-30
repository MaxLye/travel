import { MAX_BASE, balances, decimals, households, parseAmount, settle, split, toBase } from './calc.ts';
import { currency, date, need, str, time } from './check.ts';
import type { Balance, Expense, ExpenseCore, ExpenseKind, GroupBase, GroupData, Rates, SplitMode, Transfer } from './types.ts';

// 锁团后整个团只能看（后端由 worker/common.ts 的 access 统一挡）。已经算数的还款只有团主能修改、删除；登记新的看 confirmBy。回传不能动的原因，可以动就是空的
export const LOCKED = '团主已锁团，现在只能看，不能修改', LOCKED_PAY = '团主已锁团，登记好的还款只有团主可以修改';
export const frozen = (g: { locked_at: number | null }, kind: ExpenseKind, owner: boolean): string => !g.locked_at ? '' : kind !== 'transfer' ? LOCKED : owner ? '' : LOCKED_PAY;
export const mayEdit = (canExp: boolean, e: Pick<ExpenseCore, 'kind' | 'payer_id' | 'users'>, uid: number): boolean => canExp || e.payer_id === uid || (e.kind === 'transfer' && e.users[0] === uid);
// 锁团后登记还款，要跟结算页上「谁还给谁」对得上。回传要谁确认；null 就是直接算数
//   还钱的人提交：等收款的人确认；收款的人记录：直接算数，超过该付的才要还钱的人确认；团主替别人登记、自己还给别人：直接算数
export function confirmBy(v: Pick<GroupData, 'group' | 'transfers'>, e: ExpenseCore, me: { id: number; owner: boolean }): number | null {
  const from = e.payer_id, to = e.users[0], due = v.transfers.find(t => t.from === from && t.to === to)?.amount || 0;
  need(me.owner || from === me.id || to === me.id, 403, '团主已锁团，只有团主可以替别人登记还款');
  need(me.owner || due, 403, to === me.id ? '结算里这个人不用还钱给你，请看「最少转账方式」' : '结算里你不用还钱给这个人，请看「最少转账方式」');
  if (to === me.id) return toBase(e.amount, e.currency, v.group.base, v.group.rates) > due ? from : null;
  return me.owner ? null : to;
}
const party = (e: Pick<ExpenseCore, 'kind' | 'payer_id' | 'users'>, uid: number) => e.kind === 'transfer' && (e.payer_id === uid || e.users[0] === uid);
// 这一笔能不能改（edit）、能不能加照片（photo）。等确认的不能改，只能撤回重来；锁团后付款与收款的人还是可以补转账图
export function rights(g: { locked_at: number | null }, me: { id: number; owner: boolean; can_expenses: boolean }, e: Pick<Expense, 'kind' | 'payer_id' | 'users' | 'confirm_by'>): { edit: boolean; photo: boolean } {
  if (e.confirm_by) return { edit: false, photo: me.owner || party(e, me.id) };
  const edit = mayEdit(me.can_expenses, e, me.id) && !frozen(g, e.kind, me.owner); return { edit, photo: edit || party(e, me.id) };
}
const FIELDS: (keyof ExpenseCore)[] = ['kind', 'title', 'place', 'date', 'time', 'amount', 'currency', 'payer_id', 'note', 'split', 'users', 'weights'];
export const snap = (e: ExpenseCore) => Object.fromEntries(FIELDS.map(k => [k, e[k] ?? null])) as unknown as ExpenseCore;

// 检查并整理一笔账目。x：{ base, rates, active:[编号], wards:Set, uid, canExp, old 修改前的内容 }
export type ExpenseBody = { [K in keyof ExpenseCore]?: unknown };
export interface Rules { base: string; rates: Rates; active: number[]; wards: Set<number>; uid: number; canExp: boolean; old?: ExpenseCore | null }
export function readExpense(b: ExpenseBody, x: Rules): ExpenseCore {
  const { old } = x, kind: ExpenseKind = old ? old.kind : b.kind === 'transfer' ? 'transfer' : 'expense', cur = currency(b.currency);
  need(cur === x.base || Object.hasOwn(x.rates, cur), 400, '还没有设定 {c} 的汇率', { c: cur });
  const amount = parseAmount(b.amount, cur);
  need(amount !== null, 400, '金额格式不正确');
  need(kind === 'expense' || amount > 0, 400, '请填写金额');
  need(toBase(amount, cur, x.base, x.rates) <= MAX_BASE, 400, '金额太大了');
  const input: number[] = Array.isArray(b.users) ? b.users : [], users = [...new Set(input)];
  need(users.length === input.length, 400, '名单中有人重复');
  need(users.length, 400, '请至少勾选一位分账的人');
  const ok = new Set([...x.active, ...(old ? [...old.users, old.payer_id] : [])]);
  need(users.every(u => ok.has(u)) && ok.has(b.payer_id as number), 400, '名单中有人不在团内');
  need(!x.wards.has(b.payer_id as number) && (kind === 'expense' || !users.some(u => x.wards.has(u))), 400, '代管成员不能付款或收款，请选择监护人');
  if (kind === 'transfer') need(users.length === 1 && users[0] !== b.payer_id, 400, '请选择收款人');
  const part = {
    kind, title: kind === 'transfer' ? '还款' : str(b.title, 100, '项目'), place: str(b.place, 100, '地点', false),
    date: date(b.date, '日期'), time: kind !== 'transfer' ? null : b.time === undefined && old ? old.time ?? null : time(b.time, '时间'), // 旧画面不会送时间，改别的栏位时保留原本的
    amount, currency: cur, payer_id: b.payer_id as number, note: str(b.note, 500, '备注', false),
  };
  const sh = readWeights(b, kind, users, amount, cur, old), order = users.map((u, i) => [u, sh.weights[i]]).sort((p, q) => p[0] - q[0]);
  const e: ExpenseCore = Object.assign(part, { split: sh.split, users: order.map(r => r[0]), weights: order.map(r => r[1]) });
  need(mayEdit(x.canExp, e, x.uid), 403, kind === 'transfer' ? '只能登记自己付出或收到的还款' : '你只能登记自己付款的项目');
  return e;
}
// 每个人的权重：平均=1；比例最多两位小数；实际金额相加必须等于总额
function readWeights(b: ExpenseBody, kind: ExpenseKind, users: number[], amount: number, cur: string, old?: ExpenseCore | null): { split: SplitMode; weights: number[] } {
  need(b.split !== undefined || !old || old.split === 'equal', 400, '页面版本太旧，请重新整理后再修改');
  const mode = kind === 'transfer' ? 'equal' : b.split ?? 'equal';
  need(mode === 'equal' || mode === 'ratio' || mode === 'exact', 400, '分账方式不正确');
  if (mode === 'equal') return { split: mode, weights: users.map(() => 1) };
  need(Array.isArray(b.weights) && b.weights.length === users.length, 400, '请填写每个人的份额');
  const weights = b.weights.map(w => parseAmount(w, mode === 'ratio' ? 'MYR' : cur));
  need(weights.every((w): w is number => w! > 0), 400, mode === 'ratio' ? '每个人的比例必须大于 0，最多两位小数' : '每个人的金额必须大于 0；不用付的人请取消勾选');
  if (mode === 'ratio') need(weights.every(w => w <= 1e8), 400, '比例太大了');
  else need(amount > 0 && weights.reduce((s, w) => s + w, 0) === amount, 400, '每个人的金额相加，必须等于总金额');
  return { split: mode, weights };
}
// readExpense 的反方向：整理好的内容变回可以送出的样子
export function toBody(e: ExpenseCore) {
  const n = (v: number, c: string) => (v / 10 ** decimals(c)).toFixed(decimals(c));
  return { ...snap(e), amount: e.amount ? n(e.amount, e.currency) : '', weights: e.split === 'equal' ? undefined : e.weights.map(w => e.split === 'ratio' ? n(w, 'MYR') : n(w, e.currency)) };
}

// 两个人改了同一笔：改的是不同栏位就合并，改到同一栏位回传 null 让人选。金额、付款人与分法互相牵动，算同一栏
const BLOCKS: (keyof ExpenseCore)[][] = [['title'], ['date', 'time'], ['place'], ['note'], ['amount', 'currency', 'payer_id', 'split', 'users', 'weights']];
const same = (a: ExpenseCore, b: ExpenseCore, keys: (keyof ExpenseCore)[]) => keys.every(k => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));
export const sameExpense = (a: ExpenseCore, b: ExpenseCore) => same(a, b, FIELDS);
export function merge(base: ExpenseCore, mine: ExpenseCore, theirs: ExpenseCore): ExpenseCore | null {
  const out = { ...theirs };
  for (const b of BLOCKS) {
    if (same(mine, theirs, b) || same(mine, base, b)) continue;
    if (!same(theirs, base, b)) return null;
    for (const k of b) if (k in mine) Object.assign(out, { [k]: mine[k] }); // 更新前就在排队的改动没有新栏位，保留对方的
  }
  return out;
}

// 由账目算出画面要的全部数字：每笔份额、余额、结算建议
export function groupView({ group: g, me, members, expenses }: GroupBase): GroupData {
  const list = members.filter(m => m.status !== 'merged').map(m => m.id); // merged：代管成员已转成正式成员，名下没有账了
  const sure = expenses.filter(e => !e.confirm_by), bal = balances(sure, list, g.base, g.rates), used = new Set(expenses.flatMap(e => e.users)), guard = new Map(members.filter(m => m.is_ward).map(m => [m.id, m.guardian_id])); // sure：等确认的还款还不算
  // wards 是画面上「含谁」的名单：已离团又没有账的不列；离团但还有账的要列，那份仍由监护人付
  const shown = new Set(members.filter(m => m.status === 'active' || used.has(m.id)).map(m => m.id));
  const units = households(bal.list, guard).map(h => ({ ...h, wards: h.wards.filter(u => shown.has(u)) }));
  const mine = [me.id, ...members.filter(m => m.guardian_id === me.id).map(m => m.id)];
  const out = expenses.map(e => {
    const base_amount = toBase(e.amount, e.currency, g.base, g.rates), sh = split(base_amount, e.users, e.id, e.weights), my = mine.filter(u => sh.has(u)), can = rights(g, me, e);
    return { ...e, base_amount, shares: e.users.map(u => sh.get(u)!), may_edit: can.edit, may_photo: can.photo,
      my_share: e.kind === 'expense' && my.length ? my.reduce((s, u) => s + sh.get(u)!, 0) : null }; // 含自己代管的成员
  });
  return { group: g, me, members, expenses: out, balances: bal.list, households: units, total: bal.total, by_currency: bal.byCurrency, transfers: g.locked_at ? afterLock(units, sure, g.locked_at, l => households(balances(l, list, g.base, g.rates).list, guard), e => toBase(e.amount, e.currency, g.base, g.rates)) : settle(units) };
}
// 锁团后「谁还给谁」照锁团那时的名单，每还一笔就从那一行扣掉。不然有人只还一部分时重新配对，会变成要还给别人
// 还多了的，由收到的人退回去，其他人不变
function afterLock(now: Balance[], sure: Expense[], at: number, units: (l: Expense[]) => Balance[], base: (e: Expense) => number): Transfer[] {
  const late = sure.filter(e => e.kind === 'transfer' && (e.created_at ?? Infinity) > at), plan = settle(units(sure.filter(e => !late.includes(e)))); // 没有 created_at 的是还没同步的
  const row = (from: number, to: number) => plan.find(t => t.from === from && t.to === to);
  for (const e of late) { const t = row(e.payer_id, e.users[0]), back = row(e.users[0], e.payer_id); if (t) t.amount -= base(e); else if (back) back.amount += base(e); }
  const back = plan.filter(t => t.amount < 0).map(t => ({ from: t.to, to: t.from, amount: -t.amount })), sum = (l: Transfer[]) => l.reduce((n, t) => n + t.amount, 0);
  const out = settle(now.map(b => ({ ...b, net: b.net + sum(back.filter(t => t.from === b.user_id)) - sum(back.filter(t => t.to === b.user_id)) })), plan);
  for (const t of back) { // 同一对只留一行：方向相同就相加，相反就抵掉
    const same = out.find(x => x.from === t.from && x.to === t.to), k = out.findIndex(x => x.from === t.to && x.to === t.from), x = out[k];
    if (same) same.amount += t.amount; else if (!x) out.push(t); else if (x.amount > t.amount) x.amount -= t.amount; else { out.splice(k, 1); if (t.amount > x.amount) out.push({ ...t, amount: t.amount - x.amount }); }
  }
  return out;
}
