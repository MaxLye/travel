import test from 'node:test';
import assert from 'node:assert/strict';
import { groupView, merge, readExpense, sameExpense, snap, toBody, type ExpenseBody } from '../shared/expense.ts';
import type { Item } from '../src/lib/item.ts';
import type { Err } from '../shared/check.ts';
import type { Expense, ExpenseCore, Group, GroupData, GroupMe, Member } from '../shared/types.ts';
import { overlay } from '../src/lib/overlay.ts';
import { tidyTime, to12 } from '../src/lib/time.ts';

const base = { kind: 'expense', title: 'Dinner', place: '', date: '2026-12-24', amount: 9000, currency: 'MYR', payer_id: 1, note: '', split: 'equal', users: [1, 2, 3], weights: [1, 1, 1] } as ExpenseCore;
const x = { base: 'MYR', rates: { THB: 8.15, JPY: 34 }, active: [1, 2, 3], wards: new Set([3]), uid: 1, canExp: false };

test('both edited the same one: different fields merge, the same field needs a choice', () => {
  assert.deepEqual(merge(base, { ...base, title: 'Supper' }, { ...base, amount: 5000 }), { ...base, title: 'Supper', amount: 5000 });
  assert.deepEqual(merge(base, { ...base, title: 'Supper', note: 'a' }, { ...base, title: 'Supper', place: 'b' }), { ...base, title: 'Supper', note: 'a', place: 'b' }); // Changing it to the same thing is not a conflict
  assert.equal(merge(base, { ...base, title: 'Supper' }, { ...base, title: 'Breakfast' }), null);
  assert.equal(merge(base, { ...base, amount: 5000 }, { ...base, users: [1, 2], weights: [1, 1] }), null); // Amount and split depend on each other, so they cannot be mixed
  assert.deepEqual(merge(base, base, { ...base, title: 'Breakfast' }), { ...base, title: 'Breakfast' });
  // Random: every field of the result comes from one of the two sides, and nobody's change is lost
  const pick = (k: string, r: number) => ({ title: 'T' + r, note: 'N' + r, place: 'P' + r, date: '2026-12-2' + r, amount: 1000 + r } as Record<string, string | number>)[k];
  for (let i = 0; i < 500; i++) {
    const ch = () => Object.fromEntries(['title', 'note', 'place', 'date', 'amount'].filter(() => Math.random() < .4).map(k => [k, pick(k, 1 + Math.floor(Math.random() * 3))])), a = ch(), b = ch(), m = merge(base, { ...base, ...a }, { ...base, ...b });
    const hit = Object.keys(a).some(k => k in b && a[k] !== b[k]); assert.equal(m === null, hit); if (m) assert.deepEqual(m, { ...base, ...b, ...a });
  }
});

test('tidied and sent again, the content is the same', () => {
  for (const b of [{ ...toBody(base) }, { ...toBody(base), amount: '1,234.5', split: 'ratio', weights: ['1', '0.5', '2'] }, { ...toBody(base), currency: 'JPY', amount: '300', split: 'exact', weights: ['100', '150', '50'] }, { ...toBody(base), amount: '' }]) { const e = readExpense(b, x); assert.deepEqual(readExpense(toBody(e), x), e); assert.ok(sameExpense(e, readExpense(toBody(e), x))); }
  for (const [b, code] of [[{ currency: 'constructor' }, 400], [{ currency: 'USD' }, 400], [{ payer_id: 3 }, 400], [{ payer_id: 2 }, 403], [{ users: [1, 1], weights: undefined }, 400], [{ users: [9] }, 400], [{ users: ['1'] }, 400], [{ title: ' ' }, 400], [{ date: '2026-02-30' }, 400]] as [ExpenseBody, number][]) assert.throws(() => readExpense({ ...toBody(base), ...b }, x), e => (e as Err).code === code, JSON.stringify(b));
});

test('puts unsynced changes on top and works out the balances again', () => {
  const members = [1, 2, 3].map(id => ({ id, status: 'active', is_ward: id === 3 ? 1 : 0, guardian_id: id === 3 ? 2 : null }) as Member);
  const d = groupView({ group: { id: 7, base: 'MYR', rates: { THB: 8.15 } } as unknown as Group, me: { id: 1, can_expenses: false } as GroupMe, members, expenses: [{ ...base, id: 10, version: 1, photos: [] }, { ...base, id: 11, version: 4, photos: [], amount: 300 }] as unknown as Expense[] }), net = (v: GroupData) => v.balances.map(b => b.net);
  assert.equal(overlay(d, [], 1), d); assert.equal(overlay(d, [{ id: 1, gid: 8, kind: 'delete', eid: 10, version: 1, state: 'wait' }] as Item[], 1).expenses.length, 2);
  const o = overlay(d, [{ id: 5, gid: 7, kind: 'create', mine: { ...snap(base), amount: 600 }, state: 'wait' }, { id: 6, gid: 7, kind: 'update', eid: 10, version: 1, mine: { ...snap(base), amount: 3000 }, state: 'wait' }, { id: 8, gid: 7, kind: 'delete', eid: 11, version: 4, state: 'wait' }] as Item[], 1);
  assert.deepEqual(o.expenses.map(e => [e.id, e.amount, e.sync]), [[-5, 600, 'wait'], [10, 3000, 'wait']]); assert.deepEqual(net(o), [2400, -1200, -1200]); assert.equal(o.total, 3600);
  // The server has it and only the response was lost: recognised by its unique key and not counted twice, also after editing or deleting it offline
  const got = { ...d, expenses: [...d.expenses, { ...d.expenses[0], id: 12, amount: 600, client_key: 'k', created_by: 1, photos: [4] }] }, c = { id: 5, gid: 7, kind: 'create', key: 'k', tried: base, mine: { ...snap(base), amount: 900 }, state: 'wait' } as Item;
  assert.deepEqual(overlay(got, [c], 1).expenses.map(e => [e.id, e.amount, e.photos.length]), [[-5, 900, 1], [11, 300, 0], [10, 9000, 0]]); assert.deepEqual(overlay(got, [{ ...c, gone: true }], 1).expenses.map(e => e.id), [11, 10]);
  assert.equal(overlay(got, [{ ...c, eid: 12, state: 'done' }], 1).expenses.length, 3); assert.equal(overlay({ ...got, expenses: got.expenses.map(e => ({ ...e, created_by: 2 })) }, [c], 1).expenses.length, 4); // Someone else's key may be the same and must not be mixed up
  // Already synced (a newer version, or the server has it) is not put on top again; nothing breaks when it was deleted or converted, or when the currency is gone
  assert.deepEqual(net(overlay(d, [{ id: 5, gid: 7, kind: 'create', eid: 10, mine: snap(base), state: 'done' }, { id: 6, gid: 7, kind: 'update', eid: 11, version: 3, mine: snap(base), state: 'done' }, { id: 7, gid: 7, kind: 'update', eid: 99, version: 1, mine: snap(base), state: 'wait' }, { id: 9, gid: 7, kind: 'create', mine: { ...snap(base), users: [1, 77], weights: [1, 1] }, state: 'wait' }, { id: 12, gid: 7, kind: 'create', mine: { ...snap(base), currency: 'USD' }, state: 'wait' }] as Item[], 1)), net(d));
});

test('repayment time: date and time count as one field; changes queued before an update do not cause false conflicts', () => {
  const p: ExpenseCore = { ...base, kind: 'transfer', title: 'Repayment', users: [2], weights: [1], time: '10:00:00' }, { time, ...rest } = p, old = rest as ExpenseCore;
  assert.equal(merge(p, { ...p, time: '10:00:05' }, { ...p, date: '2026-12-25' }), null); assert.deepEqual(merge(p, { ...p, time: '10:00:05' }, { ...p, note: 'a' }), { ...p, time: '10:00:05', note: 'a' });
  assert.equal(merge(old, { ...old, date: '2026-12-26' }, { ...old, time: null, note: 'a' })!.date, '2026-12-26'); assert.ok(sameExpense(old, { ...old, time: null })); assert.equal(snap(old).time, null);
});

test('typed times are all tidied into HH:MM:SS', () => {
  for (const [a, b] of [['234705', '23:47:05'], ['23:47', '23:47:00'], ['2347', '23:47:00'], ['9:05:03', '09:05:03'], ['90503', '09:05:03'], ['9', '09:00:00'], ['11:47:05 PM', '23:47:05'], ['12:00:01 am', '00:00:01'], ['12:30 pm', '12:30:00'], ['下午 3:04:05', '15:04:05'], ['上午12:01:02', '00:01:02'], [' 23.47.05 ', '23:47:05'], ['', ''], ['abc', 'abc'], ['1:2:3:4', '1:2:3:4'], ['1234567', '1234567']]) assert.equal(tidyTime(a), b, a);
});

test('12-hour format: every minute of the day converts there and back', () => {
  for (const [a, text, pm] of [['00:00', '12:00', false], ['00:05:09', '12:05:09', false], ['11:59:59', '11:59:59', false], ['12:00:00', '12:00:00', true], ['13:07', '01:07', true], ['23:47:05', '11:47:05', true]] as [string, string, boolean][]) assert.deepEqual(to12(a), { text, pm });
  for (let i = 0; i < 1440; i++) { const s = [Math.floor(i / 60), i % 60, i % 59].map(n => String(n).padStart(2, '0')).join(':'), x = to12(s)!; assert.equal(tidyTime(`${x.text} ${x.pm ? 'PM' : 'AM'}`), s); }
  for (const x of ['', 'abc', '9:05', undefined, null]) assert.equal(to12(x as string), null);
});
