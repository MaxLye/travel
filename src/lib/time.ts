// Tidies a typed time into HH:MM:SS: understands 234705, 9:05 and 11:47:05 PM; anything else stays as it is and saving will say so
export function tidyTime(s: string): string {
  let p: (string | number)[] = s.split(/\D+/).filter(Boolean); if (!p.length || p.length > 3) return s.trim();
  const one = p[0] as string; if (p.length === 1 && one.length > 2) { if (one.length > 6) return s.trim(); p = one.padStart(one.length + one.length % 2, '0').match(/../g)!; }
  if (/p\.?m|下午|晚上/i.test(s) && +p[0] < 12) p[0] = +p[0] + 12; else if (/a\.?m|上午|凌晨/i.test(s) && +p[0] === 12) p[0] = 0;
  return [0, 1, 2].map(i => String(p[i] ?? 0).padStart(2, '0')).join(':');
}
// HH:MM or HH:MM:SS to 12-hour format; null if it is not a time
export const to12 = (s: string) => { const m = /^(\d\d)((:\d\d){1,2})$/.exec(s); return m && { text: String(+m[1] % 12 || 12).padStart(2, '0') + m[2], pm: +m[1] >= 12 }; };
