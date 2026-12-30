// 日期与保存期限（留多久见 config.ts）：团的图片从行程结束那天算，私讯与小群的图片从传出那天算，删除前先通知；聊天记录从传出那天算。日期一律用设定的时区
import { config, type Keep } from './config.ts';
const utc = (d: string) => Date.parse(d + 'T00:00:00Z'), text = (t: number) => new Date(t).toISOString().slice(0, 10);
let fmt: Intl.DateTimeFormat | undefined, zone = '';
export const dayOf = (at: number) => { if (!fmt || zone !== config.zone) fmt = new Intl.DateTimeFormat('en-CA', { timeZone: zone = config.zone, year: 'numeric', month: '2-digit', day: '2-digit' }); return fmt.format(at); };
export const addDays = (d: string, n: number) => text(utc(d) + n * 864e5);
export const daysTo = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 864e5);
// 那一天从几点开始：时差最多差 14 小时，从最早的可能一刻钟一刻钟找。有夏令时间的地方也对
export const startOf = (d: string) => { let t = utc(d) - 14 * 36e5; while (dayOf(t) < d) t += 9e5; return t; };
// 过了这么久是哪一天。那个月没有这一天就算到下个月 1 日（2 月 29 日的隔年是 3 月 1 日）
export function after(d: string, { n, unit }: Keep, way = 1) {
  if (unit === 'd') return addDays(d, way * n);
  const [y, m, day] = d.split('-').map(Number) as [number, number, number], at = y * 12 + m - 1 + way * n * (unit === 'y' ? 12 : 1), first = (k: number) => Date.UTC(Math.floor(k / 12), k % 12, 1);
  return text(Math.min(first(at) + (day - 1) * 864e5, first(at + 1)));
}
export const yearsAfter = (d: string, n: number) => after(d, { n: Math.abs(n), unit: 'y' }, Math.sign(n));
// 行程最长一年：回程日期最晚是哪一天。没填出发日期就从建团那天算
export const lastDay = (start: string | null, made: string) => yearsAfter(start || made, 1);
// 图片哪一天删；一直留着就是 null
export const photosEnd = (d: string) => config.photos && after(d, config.photos);
export const chatEnd = (d: string) => config.chat && after(d, config.chat);
// 删除前几天开始通知：30 天；留得比 30 天还短的，就从一开始通知
export const noticeDays = () => { const k = config.photos; return k?.unit === 'd' ? Math.min(30, k.n) : 30; };
// 每则从传出那天各自算：到 d 这一天为止该删的，是哪一天（含）以前传出的
export const sentBy = (d: string, keep: Keep) => { let s = after(d, keep, -1); while (after(s, keep) > d) s = addDays(s, -1); while (after(addDays(s, 1), keep) <= d) s = addDays(s, 1); return s; };
