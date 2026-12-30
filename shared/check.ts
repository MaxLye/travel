// Input checks, shared by the server and the page while it is offline. msg is the English source text and is translated only when shown
export type Args = Record<string, string | number>;
export type ErrCode = 400 | 401 | 403 | 404 | 405 | 409 | 412 | 413 | 426 | 429 | 500 | 502;
export class Err extends Error { code: ErrCode; args?: Args; constructor(code: ErrCode, msg: string, args?: Args) { super(msg); this.code = code; this.args = args; } }
export const need: (ok: unknown, code: ErrCode, msg: string, args?: Args) => asserts ok = (ok, code, msg, args) => { if (!ok) throw new Err(code, msg, args); };
// Remove invisible control characters, and those that flip text direction and could be used to fake someone's name (line breaks and emoji are fine)
const clean = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff]/g, '');
export const str = (v: unknown, max: number, name: string, required = true): string => {
  const s = typeof v === 'string' ? clean(v).trim() : '';
  need(!required || s, 400, 'Please fill in “{@name}”.', { name });
  need(s.length <= max, 400, '“{@name}” can have at most {max} characters.', { name, max });
  return s;
};
const isDate = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
// Local time HH:MM:SS; null if left empty
export const time = (v: unknown, name: string): string | null => {
  if (v === undefined || v === null || v === '') return null;
  need(typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v), 400, '“{@name}” isn’t in the right format.', { name });
  return v;
};
export function date(v: unknown, name: string, required?: true): string;
export function date(v: unknown, name: string, required: boolean): string | null;
export function date(v: unknown, name: string, required = true): string | null {
  if (!v && !required) return null;
  need(typeof v === 'string' && isDate(v), 400, '“{@name}” isn’t in the right format.', { name });
  return v;
}
export const currency = (v: unknown): string => { need(typeof v === 'string' && /^[A-Z]{3}$/.test(v), 400, 'That currency isn’t valid.'); return v; };
