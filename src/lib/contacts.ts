import { tr } from './i18n.ts';
import type { Contact, Member } from '../../shared/types.ts';
const enc = encodeURIComponent;
export const CT: Record<string, [string, ((v: string) => string)?]> = { phone: ['Phone', v => 'tel:' + v.replace(/[^\d+]/g, '')], email: ['Email', v => 'mailto:' + enc(v).replace('%40', '@')], whatsapp: ['WhatsApp', v => 'https://wa.me/' + v.replace(/\D/g, '')], line: ['LINE', v => 'https://line.me/ti/p/~' + enc(v)], wechat: ['WeChat'], facebook: ['Facebook', v => 'https://www.facebook.com/' + enc(v)], instagram: ['Instagram', v => 'https://www.instagram.com/' + enc(v.replace(/^@/, ''))], telegram: ['Telegram', v => 'https://t.me/' + enc(v.replace(/^@/, ''))], xiaohongshu: ['RedNote'], other: ['Other'] };
export const ctName = (c: Contact) => c.label || tr(CT[c.type][0]);
export const ctHref = (c: Contact) => /^https?:\/\//i.test(c.value) ? c.value : CT[c.type][1]?.(c.value);
// Splits text so that email addresses are on their own (at odd positions), so the page can make them links
export const mails = (s: string) => s.split(/([\w.%+-]+@[a-z\d-]+(?:\.[a-z\d-]+)+)/i);
export const mailTo = CT.email![1]!;
export function vcards(list: Pick<Member, 'name' | 'contacts'>[]) {
  const q = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n');
  return list.map(m => {
    const rest = m.contacts.filter(c => !['phone', 'email'].includes(c.type));
    return ['BEGIN:VCARD', 'VERSION:3.0', `FN:${q(m.name)}`, `N:${q(m.name)};;;;`,
      ...m.contacts.map(c => c.type === 'phone' ? `TEL;TYPE=CELL:${q(c.value)}` : c.type === 'email' ? `EMAIL:${q(c.value)}` : null).filter(Boolean),
      ...(rest.length ? ['NOTE:' + q(rest.map(c => `${ctName(c)}: ${c.value}`).join('\n'))] : []), 'END:VCARD'].join('\r\n');
  }).join('\r\n') + '\r\n';
}
