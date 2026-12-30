// 站长在网站上能改的设定。目前只有对外联络方式
import type { Db } from './types.ts';
import type { Settings } from '../shared/types.ts';
import { need, str } from './util.ts';
const BASE: Settings = { contact: '' };
export const readSettings = async (db: Db): Promise<Settings> => ({ ...BASE, ...Object.fromEntries((await db.all<{ k: string; v: string }>('SELECT k,v FROM settings')).filter(r => Object.hasOwn(BASE, r.k)).map(r => [r.k, JSON.parse(r.v)])) });
export function clean(b: Record<string, unknown>): Settings { need(typeof b.contact === 'string', 400, '{@name}格式不正确', { name: '对外联络方式' }); return { contact: str(b.contact, 200, '对外联络方式', false) }; } // 漏送的不当成清空
