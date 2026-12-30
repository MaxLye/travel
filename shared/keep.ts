// Dates and retention (how long is in config.ts): trip photos count from the end of the trip, photos in direct messages and groups from the day they were sent, with a notice before deletion; chat counts from the day it was sent. All dates use the configured time zone
import { config, type Keep } from './config.ts';
const utc = (d: string) => Date.parse(d + 'T00:00:00Z'), text = (t: number) => new Date(t).toISOString().slice(0, 10);
let fmt: Intl.DateTimeFormat | undefined, zone = '';
export const dayOf = (at: number) => { if (!fmt || zone !== config.zone) fmt = new Intl.DateTimeFormat('en-CA', { timeZone: zone = config.zone, year: 'numeric', month: '2-digit', day: '2-digit' }); return fmt.format(at); };
export const addDays = (d: string, n: number) => text(utc(d) + n * 864e5);
export const daysTo = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 864e5);
// When that day starts: offsets are at most 14 hours, so search in quarter hours from the earliest possibility. Also right where there is daylight saving time
export const startOf = (d: string) => { let t = utc(d) - 14 * 36e5; while (dayOf(t) < d) t += 9e5; return t; };
// The date this long after another. If the month has no such day, use the 1st of the next month (one year after 29 February is 1 March)
export function after(d: string, { n, unit }: Keep, way = 1) {
  if (unit === 'd') return addDays(d, way * n);
  const [y, m, day] = d.split('-').map(Number) as [number, number, number], at = y * 12 + m - 1 + way * n * (unit === 'y' ? 12 : 1), first = (k: number) => Date.UTC(Math.floor(k / 12), k % 12, 1);
  return text(Math.min(first(at) + (day - 1) * 864e5, first(at + 1)));
}
export const yearsAfter = (d: string, n: number) => after(d, { n: Math.abs(n), unit: 'y' }, Math.sign(n));
// A trip lasts at most a year: the latest possible end date. Without a departure date, count from the day the trip was created
export const lastDay = (start: string | null, made: string) => yearsAfter(start || made, 1);
// The day photos are deleted; null if they are kept forever
export const photosEnd = (d: string) => config.photos && after(d, config.photos);
export const chatEnd = (d: string) => config.chat && after(d, config.chat);
// How many days before deletion to start giving notice: 30, or from the very beginning if photos are kept for less than that
export const noticeDays = () => { const k = config.photos; return k?.unit === 'd' ? Math.min(30, k.n) : 30; };
// Counted per message from the day it was sent: what is due by day d is everything sent on or before the returned date
export const sentBy = (d: string, keep: Keep) => { let s = after(d, keep, -1); while (after(s, keep) > d) s = addDays(s, -1); while (after(addDays(s, 1), keep) <= d) s = addDays(s, 1); return s; };
