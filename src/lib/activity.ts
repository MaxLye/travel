// Turns a history entry into readable text. lines: plain text, or { label, before, after }
import { SPLIT, money, timeText } from './format.ts';
import { tr } from './i18n.ts';
import { KINDS } from '../../shared/place.ts';
import { mapName } from './maps.ts';
import type { Activity, ExpenseCore, Rates } from '../../shared/types.ts';
export interface Change { label: string; before: string; after: string }
export interface Story { text: string; lines: (string | Change)[]; auto?: boolean } // auto: done by the system, so do not show who
type Falsy = false | null | undefined | '';
export function describe(a: Pick<Activity, 'action' | 'data'> & { entity_id?: number | null }, real: (id: number) => string, nick: (id: number, name: string) => string = (_, name) => name): Story {
  const x = a.data.after || a.data.before || {}, eid = a.entity_id!, t = x.kind === 'transfer' ? tr('a repayment ({from} → {to})', { from: real(x.payer_id), to: real(x.users[0]) }) : tr('“{title}”', { title: x.title });
  const list = (l: string[]) => l.join(tr(', ')), amt = (v: ExpenseCore) => v.amount ? money(v.amount, v.currency) : tr('Amount needed'), day = (v: ExpenseCore) => v.time ? `${v.date} ${timeText(v.time)}` : v.date, mode = (v: ExpenseCore) => tr(SPLIT[v.split || 'equal']);
  const parts = (v: ExpenseCore) => list(v.users.map((u, i) => real(u) + (v.split === 'ratio' ? ` ×${v.weights[i] / 100}` : v.split === 'exact' ? ` ${money(v.weights[i], v.currency)}` : '')));
  const full = (v: ExpenseCore) => [`${amt(v)} · ${day(v)}`, v.kind !== 'transfer' && tr('Paid by {name} · {mode}: {list}', { name: real(v.payer_id), mode: mode(v), list: parts(v) }), v.place && tr('Place: {x}', { x: v.place }), v.note && tr('Note: {x}', { x: v.note })].filter(Boolean);
  const perm = (p: Record<string, unknown>) => list([p.can_expenses && tr('manage expenses'), p.can_members && tr('manage members'), p.can_spots && tr('manage the plan and map')].filter(s => !!s) as string[]) || tr('None');
  const chg = (label: string, before: string | null, after: string | null): Change | false => before !== after && { label: tr(label), before: before || tr('Blank'), after: after || tr('Blank') };
  const when = (v: { day: string | null; time: string | null }) => [v.day || tr('No day yet'), v.time && timeText(v.time)].filter(Boolean).join(' ');
  const rt = (r: Rates) => list(Object.entries(r).map(([c, v]) => `${c} ${v}`)), who = real(eid);
  const d = a.data, b = d.before, c = d.after, out = (text: string, lines: (string | Change | Falsy)[] = []): Story => ({ text, lines: lines.filter(l => !!l) as (string | Change)[] });
  switch (a.action) {
    case 'expense.create': return out(tr('added {t}', { t }), full(x));
    case 'expense.ask': return out(tr('sent {t}, waiting for {name} to confirm', { t, name: real(d.confirm_by) }), full(x));
    case 'expense.confirm': return out(tr('confirmed {t}', { t }), full(x));
    case 'expense.refuse': return out(tr('didn’t confirm {t}, so it was sent back', { t }), full(x));
    case 'expense.withdraw': return out(tr('took back {t}', { t }), full(x));
    case 'expense.delete': return out(tr('deleted {t}', { t }), full(x));
    case 'expense.update': return out(tr('edited {t}', { t }), [chg('Item', b.title, c.title), chg('Amount', amt(b), amt(c)), chg('Date', day(b), day(c)), chg('Paid by', real(b.payer_id), real(c.payer_id)), chg('Split method', mode(b), mode(c)), chg(c.kind === 'transfer' ? 'Recipient' : 'Split between#field', parts(b), parts(c)), chg('Place', b.place, c.place), chg('Note', b.note, c.note)]);
    case 'expense.photo_add': return out(tr(x.kind === 'transfer' ? 'added a photo to {t}' : 'added a receipt photo to {t}', { t }));
    case 'expense.photo_remove': return out(tr(x.kind === 'transfer' ? 'removed a photo from {t}' : 'removed a receipt photo from {t}', { t }));
    case 'group.create': return out(tr('created this trip'));
    case 'group.update': return out(tr('changed the trip settings'), [chg('Trip name', b.name, c.name), chg('Start', b.start_date, c.start_date), chg('End', b.end_date, c.end_date), chg('Exchange rate', rt(b.rates), rt(c.rates))]);
    case 'member.join': return out(tr(d.method === 'qr' ? 'joined with {name}’s QR code (invitation #{id})' : 'joined with {name}’s link (invitation #{id})', { name: real(d.inviter_id), id: d.invite_id }));
    case 'member.ward_add': return out(tr('added managed member {name}, with {guardian} as guardian', { name: nick(eid, d.name), guardian: real(d.guardian_id) }));
    case 'member.ward_update': return out(tr('edited managed member {name}', { name: nick(eid, c.name) }), [chg('Name', b.name, c.name), chg('Guardian', real(b.guardian_id), real(c.guardian_id))]);
    case 'member.ward_convert': {
      const v = { n: d.expenses, sum: money(d.amount, d.currency), to: real(d.to), old: real(d.guardian_id) };
      return out(tr('converted managed member {name} to full member {to}', { name: nick(eid, d.name), to: v.to }), [tr(d.to === d.guardian_id ? '{n} past expense, {sum} in total, moved to {to} || {n} past expenses, {sum} in total, moved to {to}' : '{n} past expense, {sum} in total, moved to {to} and no longer settled by {old} || {n} past expenses, {sum} in total, moved to {to} and no longer settled by {old}', v)]);
    }
    case 'group.report_ratio': return out(tr('changed the share needed for reports'), [chg('Share#ratio', `${b}%`, `${c}%`)]);
    case 'member.mute': return { ...out(tr('{who} was reported by {n}% of members and is now muted', { who, n: d.ratio }), [tr('{count} reported, {need} needed', { count: d.count, need: d.need })]), auto: true };
    case 'member.unmute': return out(tr('unmuted {who}', { who }));
    case 'group.owner': return out(tr('made {to} the owner', { to: real(d.to) }));
    case 'group.photos_expired': return { ...out(tr('Photos reached the end of their storage period and were deleted automatically'), [tr('Chat photos: {a}, receipt photos: {b}', { a: d.chat, b: d.receipts })]), auto: true }; // done by the system, so do not show who
    case 'spot.create': return out(tr('added “{name}” to the map', { name: d.name }));
    case 'spot.delete': return out(tr('deleted “{name}” from the map', { name: d.name }));
    case 'spot.update': return out(tr('edited “{name}” on the map', { name: c.name }), [chg('Name#thing', b.name, c.name), chg('Type', tr(KINDS[b.kind][0]), tr(KINDS[c.kind][0])), chg('Note', b.note, c.note), d.moved && tr('Moved#spot')]);
    case 'group.lock': return out(tr('locked the trip, so it’s view-only'));
    case 'group.unlock': return out(tr('unlocked the trip, so it can be changed again'));
    case 'group.about': return out(tr('edited the trip intro'), [chg('About this trip', b, c)]);
    case 'plan.create': return out(tr('added “{name}” to the plan', { name: c.title }), [when(c), c.spot && tr('Place: {x}', { x: c.spot }), c.note && tr('Note: {x}', { x: c.note })]);
    case 'plan.delete': return out(tr('deleted “{name}” from the plan', { name: b.title }), [when(b)]);
    case 'plan.update': return out(tr('edited “{name}” in the plan', { name: c.title }), [chg('What’s happening', b.title, c.title), chg('Date', when(b), when(c)), chg('Place', b.spot, c.spot), chg('Note', b.note, c.note)]);
    case 'group.map': return out(tr('changed the trip’s default map'), [chg('Map', mapName(b), mapName(c))]);
    case 'member.leave': return out(d.deleted ? tr('deleted their account and left the trip') : tr('left this trip'));
    case 'member.remove': return out(tr('removed {who} from this trip', { who }));
    case 'member.permissions': return out(tr('changed {who}’s permissions', { who }), [chg('Permissions', perm(b), perm(c))]);
    case 'invite.create': return out(tr('created invitation #{id}', { id: eid }));
    case 'invite.revoke': return out(tr('turned off invitation #{id}', { id: eid }));
    default: return out(a.action);
  }
}
