// @someone in chat is stored as @{id} and @everyone as @{all}; names are filled in only for display and notifications, so everyone sees the nicknames they chose themselves
export type Who = number | 'all';
interface Named { id: number; name: string; own?: string }
export interface Callable { id: Who; name: string; own?: string; label: string; also?: string | null }
const TOKEN = /@\{(\d{1,15}|all)\}/g, low = (s: string) => s.toLowerCase(), word = (c: string | undefined) => !!c && /[A-Za-z0-9]/.test(c);
// Split into [text, who, text, who, …, text], where who is an id or all. A preview may cut one in half, so drop a broken one at the end
export const pieces = (body: string): (string | number)[] => body.replace(/@\{[\dal]*$/, '').split(TOKEN).map((x, i) => i % 2 && x !== 'all' ? Number(x) : x);
export const called = (body: string) => new Set(pieces(body).filter((_, i) => i % 2) as Who[]);
// name(who) returns the name to show; unknown ones stay as they are
export const spell = (body: string, name: (who: Who) => string | false | null | undefined) => pieces(body).map((x, i) => { const n = i % 2 && name(x as Who); return n ? `@${n}` : i % 2 ? `@{${x}}` : x; }).join('');
// Who can be mentioned and the name to type. Same names get #id added so they can be told apart. own is their original name, which works too
export function people(members: Named[]): Callable[] {
  const count = (f: (m: Named) => string) => { const n = new Map<string, number>(); for (const m of members) { const s = low(f(m)); n.set(s, (n.get(s) || 0) + 1); } return n; }, shown = count(m => m.name), real = count(m => m.own || m.name);
  return members.map(m => ({ id: m.id, name: m.name, own: m.own, label: shown.get(low(m.name))! > 1 ? `${m.name}#${m.id}` : m.name, also: m.own && !shown.has(low(m.own)) && real.get(low(m.own)) === 1 ? m.own : null }));
}
// Turn @name into @{id} before sending; not when a letter or digit comes right before it (an email address, for example)
export function encode(text: string, list: Callable[]): string {
  const by = new Map(list.flatMap(p => [p.label, p.also].filter(l => !!l).map((l): [string, Who] => [low(l!), p.id]))); if (!by.size) return text;
  const names = [...by.keys()].sort((a, b) => b.length - a.length).map(l => l.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + (word(l.at(-1)) ? '(?![A-Za-z0-9])' : ''));
  return text.replace(new RegExp(`[@\uff20](${names.join('|')})`, 'giu'), (all: string, l: string, i: number) => word(text[i - 1]) || !by.has(low(l)) ? all : `@{${by.get(low(l))}}`);
}
// The @… being typed before the cursor: returns where the @ is and the text after it, or null
export function typing(before: string): { at: number; q: string } | null {
  const at = Math.max(before.lastIndexOf('@'), before.lastIndexOf('\uff20')), q = before.slice(at + 1);
  return at < 0 || word(before[at - 1]) || q.length > 40 || /^\s|\n/.test(q) ? null : { at, q: low(q) };
}
