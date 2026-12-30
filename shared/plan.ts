// Trip plan: limits, listing every day, ordering
import { addDays } from './keep.ts';
import type { Group, PlanItem } from './types.ts';
export const MAX_PLANS = 300, MAX_ABOUT = 1000, MAX_TITLE = 80, MAX_NOTE = 500;
const SHOW = 31; // Up to this many days, days without plans are listed too
export function tripDays(g: Pick<Group, 'start_date' | 'end_date'>): string[] {
  const { start_date: s, end_date: e } = g, out: string[] = []; if (!s || !e) return out;
  for (let d = s; d <= e; d = addDays(d, 1)) { if (out.length === SHOW) return []; out.push(d); }
  return out;
}
// Within a day, items without a time come first (usually the highlight of the day), then by time; ties keep the order they were added
const order = (a: PlanItem, b: PlanItem) => (a.time || '').localeCompare(b.time || '') || a.id - b.id;
// Each day with its items; day is null for those without a date, which come last
export function byDay(g: Pick<Group, 'start_date' | 'end_date'>, plans: PlanItem[]): { day: string | null; list: PlanItem[] }[] {
  const days = [...new Set([...tripDays(g), ...plans.flatMap(p => p.day ? [p.day] : [])])].sort(), loose = plans.filter(p => !p.day).sort(order);
  return [...days.map(day => ({ day, list: plans.filter(p => p.day === day).sort(order) })), ...(loose.length ? [{ day: null, list: loose }] : [])];
}
