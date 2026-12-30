import { groupView } from '../../shared/expense.ts';
import type { Expense, ExpenseCore, GroupData } from '../../shared/types.ts';
import type { Item } from './item.ts';
// 把还没同步的改动叠在上次拿到的资料上，结算也一起重算。e.sync 是这笔的同步状态，e.item 是待送清单里的编号
export function overlay(d: GroupData, items: Item[], me: number | undefined): GroupData {
  const ops = items.filter(i => i.gid === d.group.id); if (!ops.length) return d;
  const keys = new Map(d.expenses.filter(e => e.created_by === me).map(e => [e.client_key, e])); // 已经送到、只是没收到回应的，用唯一编号认出来，不会列成两笔
  const list = new Map<number | undefined, Expense>(d.expenses.map(e => [e.id, e])), known = new Set(d.members.filter(m => m.status !== 'merged').map(m => m.id));
  const fits = (e: ExpenseCore) => [e.payer_id, ...e.users].every(u => known.has(u)) && (e.currency === d.group.base || d.group.rates[e.currency]);
  for (const it of ops) {
    const id = it.eid ?? -it.id, cur = list.get(it.eid), tag = { sync: it.state, item: it.id };
    if (it.kind === 'create') {
      const twin = !it.eid && keys.get(it.key); if (twin) list.delete(twin.id);
      if (!cur && !it.gone && fits(it.mine!)) list.set(id, { photos: [], ...twin, ...it.mine, ...tag, id, version: 1, created_by: me } as Expense);
      continue;
    }
    if (!cur || !['update', 'delete'].includes(it.kind)) continue;
    if (it.state === 'conflict') list.set(id, { ...cur, ...tag });
    else if (cur.version !== it.version) continue; // 已经同步，或等一下会重新合并
    else if (it.kind === 'delete' && it.state !== 'error') list.delete(id);
    else if (it.kind === 'update' && fits(it.mine!)) list.set(id, { ...cur, ...it.mine, ...tag });
  }
  // 还没同步的新账目编号是负的，排在同一天的最前面
  const expenses = [...list.values()].sort((a, b) => a.date === b.date ? Number(a.id < 0) - Number(b.id < 0) ? Number(b.id < 0) - Number(a.id < 0) : a.id < 0 ? a.id - b.id : b.id - a.id : a.date < b.date ? 1 : -1);
  return groupView({ group: d.group, me: d.me, members: d.members, expenses });
}
