import { groupView } from '../../shared/expense.ts';
import type { Expense, ExpenseCore, GroupData } from '../../shared/types.ts';
import type { Item } from './item.ts';
// Puts changes that are not synced yet on top of the data we last received and works out the balances again. e.sync is the sync state, e.item the id in the queue
export function overlay(d: GroupData, items: Item[], me: number | undefined): GroupData {
  const ops = items.filter(i => i.gid === d.group.id); if (!ops.length) return d;
  const keys = new Map(d.expenses.filter(e => e.created_by === me).map(e => [e.client_key, e])); // Those that arrived but whose response got lost are recognised by their unique key and not listed twice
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
    else if (cur.version !== it.version) continue; // Already synced, or about to be merged again
    else if (it.kind === 'delete' && it.state !== 'error') list.delete(id);
    else if (it.kind === 'update' && fits(it.mine!)) list.set(id, { ...cur, ...it.mine, ...tag });
  }
  // New expenses not synced yet have negative ids and come first within their day
  const expenses = [...list.values()].sort((a, b) => a.date === b.date ? Number(a.id < 0) - Number(b.id < 0) ? Number(b.id < 0) - Number(a.id < 0) : a.id < 0 ? a.id - b.id : b.id - a.id : a.date < b.date ? 1 : -1);
  return groupView({ group: d.group, me: d.me, members: d.members, expenses });
}
