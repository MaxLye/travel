// Reads the settings from environment variables (each is explained in .env.example). A mistake stops the server and says what is wrong; only the person hosting it sees this, so it is not translated
import { CUR, DEFAULTS, setConfig, type Config, type Keep, type Unit } from '../shared/config.ts';
export interface ConfigEnv { TIMEZONE?: string; KEEP_PHOTOS?: string; KEEP_CHAT?: string; CURRENCIES?: string; DEFAULT_CURRENCY?: string }
export const CONFIG_KEYS = ['TIMEZONE', 'KEEP_PHOTOS', 'KEEP_CHAT', 'CURRENCIES', 'DEFAULT_CURRENCY'] as const satisfies (keyof ConfigEnv)[];

const bad = (k: string, v: string, how: string): never => { throw new Error(`${k}=${v} is not valid: ${how}`); };
// 30d, 6m, 1y; off keeps everything
function keep(k: 'KEEP_PHOTOS' | 'KEEP_CHAT', v: string, first: Keep | null): Keep | null {
  if (!v) return first; if (v === 'off') return null;
  const m = /^([1-9]\d{0,3})([dmy])$/.exec(v); return m ? { n: Number(m[1]), unit: m[2] as Unit } : bad(k, v, 'write it as 90d (days), 6m (months), 1y (years), or off (never delete)');
}
// Currencies that do not have two decimals (ISO 4217). Fixed here rather than asking the system: versions disagree, and amounts already recorded would no longer match
const DEC: Record<string, number> = Object.fromEntries([...'BIF CLP DJF GNF ISK KMF PYG RWF UGX UYI VUV XAF XOF XPF'.split(' ').map(c => [c, 0]), ...'BHD IQD JOD KWD LYD OMR TND'.split(' ').map(c => [c, 3])]);
// BND,PKR or BND:B$:2 (code:symbol:decimals). Without a symbol the code is shown
function currencies(v: string): Config['currencies'] {
  const out: Config['currencies'] = {};
  for (const x of v.split(',').map(s => s.trim()).filter(Boolean)) {
    const [code = '', sign = '', dec = '', ...more] = x.split(':').map(s => s.trim()); if (more.length || !/^[A-Z]{3}$/.test(code) || sign.length > 6 || !/^[0-3]?$/.test(dec)) bad('CURRENCIES', x, 'write it as BND or BND:B$:2 (three capital letters:symbol:0 to 3 decimals)');
    if (Object.hasOwn(CUR, code)) bad('CURRENCIES', x, 'this currency is built in, so there is no need to add it');
    out[code] = { sign: sign || code, dec: dec ? Number(dec) : DEC[code] ?? 2 };
  }
  return out;
}
export function parseConfig(env: ConfigEnv): Config {
  const [zone, photos, chat, cur, first] = CONFIG_KEYS.map(k => (env[k] || '').trim()) as [string, string, string, string, string];
  if (zone) try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { bad('TIMEZONE', zone, 'write a time zone name such as Asia/Tokyo'); }
  if (first && !/^[A-Z]{3}$/.test(first)) bad('DEFAULT_CURRENCY', first, 'write a code of three capital letters, for example USD');
  const more = currencies(cur); if (first && !Object.hasOwn(CUR, first) && !Object.hasOwn(more, first)) bad('DEFAULT_CURRENCY', first, 'this currency does not exist yet; add it to CURRENCIES first');
  return { zone: zone || DEFAULTS.zone, photos: keep('KEEP_PHOTOS', photos.toLowerCase(), DEFAULTS.photos), chat: keep('KEEP_CHAT', chat.toLowerCase(), DEFAULTS.chat), currencies: more, currency: first || null };
}

let from: string | undefined; // Read the same environment only once
export function useEnv(env: ConfigEnv) { const now = JSON.stringify(CONFIG_KEYS.map(k => env[k])); if (now === from) return; setConfig(parseConfig(env)); from = now; }
