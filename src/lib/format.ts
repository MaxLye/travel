import { ref } from 'vue';
import { decimals } from '../../shared/calc.ts';
import { CUR, config } from '../../shared/config.ts';
import { lang, tr } from './i18n.ts';
import { to12 } from './time.ts';
import type { ExpenseCore, Group, SplitMode, SyncState } from '../../shared/types.ts';

// Currencies to choose from: the built-in ones plus those added by the host
export const curs = () => [...Object.keys(CUR), ...Object.keys(config.currencies)];
const sign = (c: string) => CUR[c]?.[0] ?? config.currencies[c]?.sign ?? c;
// Added currencies have no translation, so use the name the browser knows
function named(c: string) { try { const s = new Intl.DisplayNames([{ 'zh-cn': 'zh-Hans', 'zh-tw': 'zh-Hant', en: 'en' }[lang.value]], { type: 'currency' }).of(c); return s && s !== c ? `${c} ${s}` : c; } catch { return c; } }
export const dec = decimals;
export const plain = (v: number, c: string) => (v / 10 ** dec(c)).toFixed(dec(c));
export const comma = (v: number, c: string) => (v / 10 ** dec(c)).toLocaleString('en-US', { minimumFractionDigits: dec(c), maximumFractionDigits: dec(c) }); // For reading, with thousands separators; plain is for input fields
export const money = (v: number, c: string) => `${v < 0 ? '−' : ''}${sign(c)} ${comma(Math.abs(v), c)}`;
export const curName = (c: string) => CUR[c] ? `${c} ${tr(CUR[c][1])}` : named(c);
export const p2 = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const EN_DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const dayText = (s: string) => { const d = new Date(s + 'T00:00'); return lang.value === 'en' ? EN_DAY.format(d) : tr('{w}, {m}/{d}', { m: d.getMonth() + 1, d: d.getDate(), w: tr('Sun Mon Tue Wed Thu Fri Sat').split(' ')[d.getDay()]! }); };
export const hour12 = ref(false); // The time format chosen by the user, set by session after signing in
// Times are always stored in 24-hour format and converted only for display; every time on the page goes through here
export function timeText(s: string, h12 = hour12.value) { const x = h12 && to12(s); return x ? tr(x.pm ? '{t} PM' : '{t} AM', { t: x.text.replace(/^0/, '') }) : s; }
export const clock = (t: number) => { const d = new Date(t); return timeText(`${p2(d.getHours())}:${p2(d.getMinutes())}`); };
export const when = (t: number) => `${ymd(new Date(t))} ${clock(t)}`;
export const hms = (d: Date) => [d.getHours(), d.getMinutes(), d.getSeconds()].map(p2).join(':');
export const at = (e: Pick<ExpenseCore, 'date' | 'time'>) => [dayText(e.date), e.time && timeText(e.time)].filter(Boolean).join(' '); // The date, plus the time for repayments
// Managed members come after their guardian; cls is used to draw the connecting line, and last marks the guardian's final one, where the line ends
export const tree = <T>(heads: T[], kidsOf: (m: T) => T[]) => heads.flatMap(m => { const kids = kidsOf(m); return [{ m, cls: kids.length ? 'boss' : '' }, ...kids.map((k, i) => ({ m: k, cls: i === kids.length - 1 ? 'kid last' : 'kid' }))]; });
export const secs = (s: number) => `${Math.floor(s / 60)}:${p2(Math.floor(s % 60))}`;
export const names = (list: string[]) => list.join(tr(', '));
export const titleOf = (e: Pick<ExpenseCore, 'kind' | 'title'>) => e.kind === 'transfer' ? tr('Repayment') : e.title; // Repayments have no name of their own
export const SYNC: Partial<Record<SyncState, string>> = { wait: 'Waiting', conflict: 'Choose one#side', error: 'Not synced' };
export const SPLIT: Record<SplitMode, string> = { equal: 'Equally', ratio: 'By ratio', exact: 'By amount' };
// As in the usual trip spreadsheet: "Before trip" until departure, then Day 1, Day 2…
export function dayLabel(g: Pick<Group, 'start_date' | 'end_date'>, s: string) {
  if (!g.start_date) return '';
  if (s < g.start_date) return tr('Before trip');
  if (g.end_date && s > g.end_date) return tr('After trip');
  return 'Day ' + (Math.round((Number(new Date(s)) - Number(new Date(g.start_date))) / 864e5) + 1);
}
// For the plan page: Day 1, Day 2… during the trip, only the date before and after it
export const tripDay = (g: Pick<Group, 'start_date' | 'end_date'>, s: string) => g.start_date && s >= g.start_date && !(g.end_date && s > g.end_date) ? dayLabel(g, s) : '';
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join('');
export function download(name: string, text: BlobPart, type: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
