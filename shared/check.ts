// 输入检查（画面离线时与后端共用同一套规则）。msg 是简体原文，显示时才依语言翻译
export type Args = Record<string, string | number>;
export type ErrCode = 400 | 401 | 403 | 404 | 405 | 409 | 412 | 413 | 426 | 429 | 500 | 502;
export class Err extends Error { code: ErrCode; args?: Args; constructor(code: ErrCode, msg: string, args?: Args) { super(msg); this.code = code; this.args = args; } }
export const need: (ok: unknown, code: ErrCode, msg: string, args?: Args) => asserts ok = (ok, code, msg, args) => { if (!ok) throw new Err(code, msg, args); };
// 去掉看不见的控制字元，以及会让文字倒着显示、用来假冒别人名字的字元（换行与 emoji 不受影响）
const clean = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff]/g, '');
export const str = (v: unknown, max: number, name: string, required = true): string => {
  const s = typeof v === 'string' ? clean(v).trim() : '';
  need(!required || s, 400, '请填写{@name}', { name });
  need(s.length <= max, 400, '{@name}最多 {max} 个字', { name, max });
  return s;
};
const isDate = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
// 当地时间 HH:MM:SS；没填是 null
export const time = (v: unknown, name: string): string | null => {
  if (v === undefined || v === null || v === '') return null;
  need(typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v), 400, '{@name}格式不正确', { name });
  return v;
};
export function date(v: unknown, name: string, required?: true): string;
export function date(v: unknown, name: string, required: boolean): string | null;
export function date(v: unknown, name: string, required = true): string | null {
  if (!v && !required) return null;
  need(typeof v === 'string' && isDate(v), 400, '{@name}格式不正确', { name });
  return v;
}
export const currency = (v: unknown): string => { need(typeof v === 'string' && /^[A-Z]{3}$/.test(v), 400, '币别不正确'); return v; };
