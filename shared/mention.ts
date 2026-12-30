// 聊天里 @某人 存成 @{编号}、@所有人 存成 @{all}，显示或推播时才换成名字，所以每个人看到的都是自己取的备注名
export type Who = number | 'all';
interface Named { id: number; name: string; own?: string }
export interface Callable { id: Who; name: string; own?: string; label: string; also?: string | null }
const TOKEN = /@\{(\d{1,15}|all)\}/g, low = (s: string) => s.toLowerCase(), word = (c: string | undefined) => !!c && /[A-Za-z0-9]/.test(c);
// 拆成 [文字, 谁, 文字, 谁, …, 文字]，谁是编号或 all；只取讯息开头时可能刚好切在中间，剩半截的去掉
export const pieces = (body: string): (string | number)[] => body.replace(/@\{[\dal]*$/, '').split(TOKEN).map((x, i) => i % 2 && x !== 'all' ? Number(x) : x);
export const called = (body: string) => new Set(pieces(body).filter((_, i) => i % 2) as Who[]);
// name(谁) 回传要显示的名字；不认得的照原样留着
export const spell = (body: string, name: (who: Who) => string | false | null | undefined) => pieces(body).map((x, i) => { const n = i % 2 && name(x as Who); return n ? `@${n}` : i % 2 ? `@{${x}}` : x; }).join('');
// 可以 @ 的人与输入时用的名字；名字一样的加上 #编号，才分得出是谁。own 是对方原本的名字，打原名也认得
export function people(members: Named[]): Callable[] {
  const count = (f: (m: Named) => string) => { const n = new Map<string, number>(); for (const m of members) { const s = low(f(m)); n.set(s, (n.get(s) || 0) + 1); } return n; }, shown = count(m => m.name), real = count(m => m.own || m.name);
  return members.map(m => ({ id: m.id, name: m.name, own: m.own, label: shown.get(low(m.name))! > 1 ? `${m.name}#${m.id}` : m.name, also: m.own && !shown.has(low(m.own)) && real.get(low(m.own)) === 1 ? m.own : null }));
}
// 送出前把 @名字 换成 @{编号}；前面紧接英文或数字的（例如电邮）不算
export function encode(text: string, list: Callable[]): string {
  const by = new Map(list.flatMap(p => [p.label, p.also].filter(l => !!l).map((l): [string, Who] => [low(l!), p.id]))); if (!by.size) return text;
  const names = [...by.keys()].sort((a, b) => b.length - a.length).map(l => l.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + (word(l.at(-1)) ? '(?![A-Za-z0-9])' : ''));
  return text.replace(new RegExp(`[@\uff20](${names.join('|')})`, 'giu'), (all: string, l: string, i: number) => word(text[i - 1]) || !by.has(low(l)) ? all : `@{${by.get(low(l))}}`);
}
// 游标前面正在打的 @…：回传 @ 的位置与后面的字；没有就是 null
export function typing(before: string): { at: number; q: string } | null {
  const at = Math.max(before.lastIndexOf('@'), before.lastIndexOf('\uff20')), q = before.slice(at + 1);
  return at < 0 || word(before[at - 1]) || q.length > 40 || /^\s|\n/.test(q) ? null : { at, q: low(q) };
}
