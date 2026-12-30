// Amounts are always whole numbers of the smallest unit (29.64 MYR = 2964), which avoids rounding errors.
import { CUR, config } from './config.ts';
import type { Balance, ExpenseCore, Household, Rates, Transfer } from './types.ts';
export const decimals = (cur: string): number => CUR[cur]?.[2] ?? config.currencies[cur]?.dec ?? 2;

export function parseAmount(v: unknown, cur: string): number | null {
  const s = String(v ?? '').trim().replace(/,/g, '');
  if (s === '') return 0; // Amount to be added later
  const m = /^(\d{1,10})(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const d = decimals(cur), frac = (m[2] || '').replace(/0+$/, '');
  if (frac.length > d) return null;
  return Number(m[1]) * 10 ** d + Number(frac.padEnd(d, '0') || 0);
}

// rates[cur] = how much cur one unit of the base currency buys (1 MYR = 8.15 THB), so converting to the base currency divides.
export function toBase(amount: number, cur: string, base: string, rates: Rates): number {
  if (cur === base) return amount;
  return Math.round(amount / 10 ** decimals(cur) / rates[cur] * 10 ** decimals(base));
}

export const MAX_BASE = 1e13; // The most an amount may be in the base currency; anything larger would make sums inexact

// Split by weight (an equal split is the same weight for everyone). Leftover units go to the largest fractions first,
// and ties rotate by expense id, so the shares always add up to the total. BigInt keeps large products exact.
export function split(total: number, users: number[], seed = 0, weights: number[] | null = null): Map<number, number> {
  const n = users.length, T = BigInt(total);
  const rows = users.map((u, i) => ({ u, w: BigInt(weights ? weights[i] : 1), v: 0n, f: 0n, turn: 0 })).sort((a, b) => a.u - b.u);
  const W = rows.reduce((s, r) => s + r.w, 0n);
  let rest = T;
  rows.forEach((r, i) => { r.v = T * r.w / W; r.f = T * r.w % W; r.turn = ((i - seed) % n + n) % n; rest -= r.v; });
  for (const r of [...rows].sort((a, b) => a.f === b.f ? a.turn - b.turn : a.f > b.f ? -1 : 1).slice(0, Number(rest))) r.v += 1n;
  return new Map(rows.map(r => [r.u, Number(r.v)]));
}

export function balances(expenses: (ExpenseCore & { id: number })[], userIds: number[], base: string, rates: Rates): { list: Balance[]; total: number; byCurrency: Rates } {
  const b = new Map<number, Balance>(userIds.map(id => [id, { user_id: id, paid: 0, owed: 0, sent: 0, received: 0, net: 0 }]));
  let total = 0;
  const byCurrency: Rates = {};
  for (const e of expenses) {
    const t = toBase(e.amount, e.currency, base, rates);
    if (e.kind === 'transfer') {
      b.get(e.payer_id)!.sent += t;
      b.get(e.users[0])!.received += t;
    } else {
      total += t;
      byCurrency[e.currency] = (byCurrency[e.currency] || 0) + e.amount;
      b.get(e.payer_id)!.paid += t;
      for (const [u, s] of split(t, e.users, e.id, e.weights)) b.get(u)!.owed += s;
    }
  }
  for (const x of b.values()) x.net = x.paid - x.owed + x.sent - x.received;
  return { list: [...b.values()], total, byCurrency };
}

// A managed member becomes a full member: move the share of `from` in one expense to `to`.
// If both had a share they are merged; an equal split becomes a ratio where the merged person counts twice and nobody else changes.
export function handOver<T extends Pick<ExpenseCore, 'split' | 'users' | 'weights'>>(e: T, from: number, to: number): T {
  if (!e.users.includes(from)) return e;
  const eq = e.split === 'equal', w = new Map<number, number>();
  e.users.forEach((u, i) => { const id = u === from ? to : u; w.set(id, (w.get(id) || 0) + (eq ? 100 : e.weights[i])); });
  const rows = [...w].sort((a, b) => a[0] - b[0]), even = eq && (rows.length === e.users.length || rows.length === 1);
  return { ...e, split: eq && !even ? 'ratio' : e.split, users: rows.map(r => r[0]), weights: rows.map(r => even ? 1 : r[1]) };
}

// Shares of managed members go to their guardian; returns the total for each person who settles
export function households(list: Balance[], guardianOf: Map<number, number | null>): Household[] {
  const out = new Map<number | null | undefined, Household>(list.filter(x => !guardianOf.get(x.user_id)).map(x => [x.user_id, { ...x, wards: [] }]));
  for (const x of list) {
    const h = out.get(guardianOf.get(x.user_id));
    if (!h) continue;
    for (const k of ['paid', 'owed', 'sent', 'received', 'net'] as const) h[k] += x[k];
    h.wards.push(x.user_id);
  }
  return [...out.values()];
}

// plan: follow this list first (used once a trip is locked), then pair up the largest debts and credits that are left
export function settle(list: Balance[], plan: Transfer[] = []): Transfer[] {
  const debt = list.filter(x => x.net < 0).map(x => ({ id: x.user_id, v: -x.net }));
  const cred = list.filter(x => x.net > 0).map(x => ({ id: x.user_id, v: x.net }));
  const out: Transfer[] = [], top = (a: { id: number; v: number }[]) => a.sort((x, y) => y.v - x.v || x.id - y.id)[0];
  for (const p of plan) {
    const d = debt.find(x => x.id === p.from), c = cred.find(x => x.id === p.to), v = Math.min(p.amount, d?.v || 0, c?.v || 0); if (!(v > 0)) continue;
    out.push({ ...p, amount: v }); d!.v -= v; c!.v -= v;
  }
  while (debt.some(d => d.v) && cred.some(c => c.v)) {
    const d = top(debt), c = top(cred), v = Math.min(d.v, c.v);
    const same = out.find(t => t.from === d.id && t.to === c.id); if (same) same.amount += v; else out.push({ from: d.id, to: c.id, amount: v });
    d.v -= v; c.v -= v;
  }
  return out;
}
