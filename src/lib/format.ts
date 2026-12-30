import { ref } from 'vue';
import { decimals } from '../../shared/calc.ts';
import { CUR, config } from '../../shared/config.ts';
import { lang, tr } from './i18n.ts';
import { to12 } from './time.ts';
import type { ExpenseCore, Group, SplitMode, SyncState } from '../../shared/types.ts';

// 可以选的币别：内建的，加上架设的人多开放的
export const curs = () => [...Object.keys(CUR), ...Object.keys(config.currencies)];
const sign = (c: string) => CUR[c]?.[0] ?? config.currencies[c]?.sign ?? c;
// 多开放的币别没有翻译，用浏览器知道的名称
function named(c: string) { try { const s = new Intl.DisplayNames([{ 'zh-cn': 'zh-Hans', 'zh-tw': 'zh-Hant', en: 'en' }[lang.value]], { type: 'currency' }).of(c); return s && s !== c ? `${c} ${s}` : c; } catch { return c; } }
export const dec = decimals;
export const plain = (v: number, c: string) => (v / 10 ** dec(c)).toFixed(dec(c));
export const comma = (v: number, c: string) => (v / 10 ** dec(c)).toLocaleString('en-US', { minimumFractionDigits: dec(c), maximumFractionDigits: dec(c) }); // 给人看的，有千位逗号；plain 是放进输入栏的
export const money = (v: number, c: string) => `${v < 0 ? '−' : ''}${sign(c)} ${comma(Math.abs(v), c)}`;
export const curName = (c: string) => CUR[c] ? `${c} ${tr(CUR[c][1])}` : named(c);
export const p2 = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const EN_DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const dayText = (s: string) => { const d = new Date(s + 'T00:00'); return lang.value === 'en' ? EN_DAY.format(d) : tr('{m}月{d}日 周{w}', { m: d.getMonth() + 1, d: d.getDate(), w: '日一二三四五六'[d.getDay()] }); };
export const hour12 = ref(false); // 使用者选的时间显示方式，登录后由 session 设定
// 资料里的时间一律是 24 小时制，只在显示时换；所有画面的时间都要经过这里
export function timeText(s: string, h12 = hour12.value) { const x = h12 && to12(s); return x ? tr(x.pm ? '下午 {t}' : '上午 {t}', { t: x.text.replace(/^0/, '') }) : s; }
export const clock = (t: number) => { const d = new Date(t); return timeText(`${p2(d.getHours())}:${p2(d.getMinutes())}`); };
export const when = (t: number) => `${ymd(new Date(t))} ${clock(t)}`;
export const hms = (d: Date) => [d.getHours(), d.getMinutes(), d.getSeconds()].map(p2).join(':');
export const at = (e: Pick<ExpenseCore, 'date' | 'time'>) => [dayText(e.date), e.time && timeText(e.time)].filter(Boolean).join(' '); // 日期，还款再加上时间
// 代管成员接在监护人下面；cls 给样式画连线用，last 是同一位监护人的最后一个，线到这里为止
export const tree = <T>(heads: T[], kidsOf: (m: T) => T[]) => heads.flatMap(m => { const kids = kidsOf(m); return [{ m, cls: kids.length ? 'boss' : '' }, ...kids.map((k, i) => ({ m: k, cls: i === kids.length - 1 ? 'kid last' : 'kid' }))]; });
export const secs = (s: number) => `${Math.floor(s / 60)}:${p2(Math.floor(s % 60))}`;
export const names = (list: string[]) => list.join(tr('、'));
export const titleOf = (e: Pick<ExpenseCore, 'kind' | 'title'>) => e.kind === 'transfer' ? tr('还款') : e.title; // 还款没有自己的名称
export const SYNC: Partial<Record<SyncState, string>> = { wait: '待同步', conflict: '要选一边', error: '没有同步成功' };
export const SPLIT: Record<SplitMode, string> = { equal: '平均分', ratio: '按比例', exact: '按金额' };
// 与原分账表一致：出发前为「前置」，之后为 Day 1、Day 2…
export function dayLabel(g: Pick<Group, 'start_date' | 'end_date'>, s: string) {
  if (!g.start_date) return '';
  if (s < g.start_date) return tr('前置');
  if (g.end_date && s > g.end_date) return tr('结算#after');
  return 'Day ' + (Math.round((Number(new Date(s)) - Number(new Date(g.start_date))) / 864e5) + 1);
}
// 行程页用：在行程里的是 Day 1、Day 2…，之前或之后的只写日期
export const tripDay = (g: Pick<Group, 'start_date' | 'end_date'>, s: string) => g.start_date && s >= g.start_date && !(g.end_date && s > g.end_date) ? dayLabel(g, s) : '';
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join('');
export function download(name: string, text: BlobPart, type: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
