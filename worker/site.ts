// Settings a site admin can change on the website. Only the contact details for now
import type { Db } from './types.ts';
import type { Settings } from '../shared/types.ts';
import { need, str } from './util.ts';
const BASE: Settings = { contact: '' };
export const readSettings = async (db: Db): Promise<Settings> => ({ ...BASE, ...Object.fromEntries((await db.all<{ k: string; v: string }>('SELECT k,v FROM settings')).filter(r => Object.hasOwn(BASE, r.k)).map(r => [r.k, JSON.parse(r.v)])) });
export function clean(b: Record<string, unknown>): Settings { need(typeof b.contact === 'string', 400, '“{@name}” isn’t in the right format.', { name: 'Public contact' }); return { contact: str(b.contact, 200, 'Public contact', false) }; } // A missing field does not mean clear it
