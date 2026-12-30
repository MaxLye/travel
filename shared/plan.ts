// 行程规划：上限、列出每一天、排次序
import { addDays } from './keep.ts';
import type { Group, PlanItem } from './types.ts';
export const MAX_PLANS = 300, MAX_ABOUT = 1000, MAX_TITLE = 80, MAX_NOTE = 500;
const SHOW = 31; // 行程不超过这么多天，没有安排的日子也列出来
export function tripDays(g: Pick<Group, 'start_date' | 'end_date'>): string[] {
  const { start_date: s, end_date: e } = g, out: string[] = []; if (!s || !e) return out;
  for (let d = s; d <= e; d = addDays(d, 1)) { if (out.length === SHOW) return []; out.push(d); }
  return out;
}
// 同一天里，没定时间的在最上面（通常是那天的重点），其他照时间；一样的照加进来的次序
const order = (a: PlanItem, b: PlanItem) => (a.time || '').localeCompare(b.time || '') || a.id - b.id;
// 每一天与那天的项目；day 是 null 的是还没定哪一天，排在最后
export function byDay(g: Pick<Group, 'start_date' | 'end_date'>, plans: PlanItem[]): { day: string | null; list: PlanItem[] }[] {
  const days = [...new Set([...tripDays(g), ...plans.flatMap(p => p.day ? [p.day] : [])])].sort(), loose = plans.filter(p => !p.day).sort(order);
  return [...days.map(day => ({ day, list: plans.filter(p => p.day === day).sort(order) })), ...(loose.length ? [{ day: null, list: loose }] : [])];
}
