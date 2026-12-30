// 把一笔异动记录变成看得懂的文字。lines：一般文字，或 { label, before, after }
import { SPLIT, money, timeText } from './format.ts';
import { tr } from './i18n.ts';
import { KINDS } from '../../shared/place.ts';
import { mapName } from './maps.ts';
import type { Activity, ExpenseCore, Rates } from '../../shared/types.ts';
export interface Change { label: string; before: string; after: string }
export interface Story { text: string; lines: (string | Change)[]; auto?: boolean } // auto：系统做的，不显示是谁
type Falsy = false | null | undefined | '';
export function describe(a: Pick<Activity, 'action' | 'data'> & { entity_id?: number | null }, real: (id: number) => string, nick: (id: number, name: string) => string = (_, name) => name): Story {
  const x = a.data.after || a.data.before || {}, eid = a.entity_id!, t = x.kind === 'transfer' ? tr('还款（{from} → {to}）', { from: real(x.payer_id), to: real(x.users[0]) }) : tr('「{title}」', { title: x.title });
  const list = (l: string[]) => l.join(tr('、')), amt = (v: ExpenseCore) => v.amount ? money(v.amount, v.currency) : tr('待补金额'), day = (v: ExpenseCore) => v.time ? `${v.date} ${timeText(v.time)}` : v.date, mode = (v: ExpenseCore) => tr(SPLIT[v.split || 'equal']);
  const parts = (v: ExpenseCore) => list(v.users.map((u, i) => real(u) + (v.split === 'ratio' ? ` ×${v.weights[i] / 100}` : v.split === 'exact' ? ` ${money(v.weights[i], v.currency)}` : '')));
  const full = (v: ExpenseCore) => [`${amt(v)} · ${day(v)}`, v.kind !== 'transfer' && tr('{name} 付款 · {mode}：{list}', { name: real(v.payer_id), mode: mode(v), list: parts(v) }), v.place && tr('地点：{x}', { x: v.place }), v.note && tr('备注：{x}', { x: v.note })].filter(Boolean);
  const perm = (p: Record<string, unknown>) => list([p.can_expenses && tr('管理账目'), p.can_members && tr('管理组员'), p.can_spots && tr('管理行程与地图')].filter(s => !!s) as string[]) || tr('无');
  const chg = (label: string, before: string | null, after: string | null): Change | false => before !== after && { label: tr(label), before: before || tr('空白'), after: after || tr('空白') };
  const when = (v: { day: string | null; time: string | null }) => [v.day || tr('还没定哪一天'), v.time && timeText(v.time)].filter(Boolean).join(' ');
  const rt = (r: Rates) => list(Object.entries(r).map(([c, v]) => `${c} ${v}`)), who = real(eid);
  const d = a.data, b = d.before, c = d.after, out = (text: string, lines: (string | Change | Falsy)[] = []): Story => ({ text, lines: lines.filter(l => !!l) as (string | Change)[] });
  switch (a.action) {
    case 'expense.create': return out(tr('新增了{t}', { t }), full(x));
    case 'expense.ask': return out(tr('提交了{t}，等 {name} 确认', { t, name: real(d.confirm_by) }), full(x));
    case 'expense.confirm': return out(tr('确认了{t}', { t }), full(x));
    case 'expense.refuse': return out(tr('没有确认{t}，已退回', { t }), full(x));
    case 'expense.withdraw': return out(tr('撤回了{t}', { t }), full(x));
    case 'expense.delete': return out(tr('删除了{t}', { t }), full(x));
    case 'expense.update': return out(tr('修改了{t}', { t }), [chg('项目', b.title, c.title), chg('金额', amt(b), amt(c)), chg('日期', day(b), day(c)), chg('付款人', real(b.payer_id), real(c.payer_id)), chg('分账方式', mode(b), mode(c)), chg(c.kind === 'transfer' ? '收款人' : '分账', parts(b), parts(c)), chg('地点', b.place, c.place), chg('备注', b.note, c.note)]);
    case 'expense.photo_add': return out(tr(x.kind === 'transfer' ? '在{t}加了一张照片' : '在{t}加了一张收据照片', { t }));
    case 'expense.photo_remove': return out(tr(x.kind === 'transfer' ? '从{t}移除了一张照片' : '从{t}移除了一张收据照片', { t }));
    case 'group.create': return out(tr('建立了这个团'));
    case 'group.update': return out(tr('修改了团的设定'), [chg('团名', b.name, c.name), chg('出发', b.start_date, c.start_date), chg('回程', b.end_date, c.end_date), chg('汇率', rt(b.rates), rt(c.rates))]);
    case 'member.join': return out(tr(d.method === 'qr' ? '通过 {name} 的 QR code 加入（邀请 #{id}）' : '通过 {name} 的链接加入（邀请 #{id}）', { name: real(d.inviter_id), id: d.invite_id }));
    case 'member.ward_add': return out(tr('加入了代管成员 {name}，监护人是 {guardian}', { name: nick(eid, d.name), guardian: real(d.guardian_id) }));
    case 'member.ward_update': return out(tr('修改了代管成员 {name}', { name: nick(eid, c.name) }), [chg('名字', b.name, c.name), chg('监护人', real(b.guardian_id), real(c.guardian_id))]);
    case 'member.ward_convert': {
      const v = { n: d.expenses, sum: money(d.amount, d.currency), to: real(d.to), old: real(d.guardian_id) };
      return out(tr('把代管成员 {name} 转成正式成员 {to}', { name: nick(eid, d.name), to: v.to }), [tr(d.to === d.guardian_id ? '{n} 笔旧账、共 {sum} 转到 {to} 名下' : '{n} 笔旧账、共 {sum} 转到 {to} 名下，不再由 {old} 结算', v)]);
    }
    case 'group.report_ratio': return out(tr('修改了检举成立的比例'), [chg('比例', `${b}%`, `${c}%`)]);
    case 'member.mute': return { ...out(tr('{who} 被检举达到 {n}%，已被禁言', { who, n: d.ratio }), [tr('{count} 人检举，需要 {need} 人', { count: d.count, need: d.need })]), auto: true };
    case 'member.unmute': return out(tr('解除了 {who} 的禁言', { who }));
    case 'group.owner': return out(tr('把团主交给 {to}', { to: real(d.to) }));
    case 'group.photos_expired': return { ...out(tr('保存期限到了，图片已自动删除'), [tr('聊天图片 {a} 张、收据照片 {b} 张', { a: d.chat, b: d.receipts })]), auto: true }; // 系统做的，不显示是谁
    case 'spot.create': return out(tr('在地图上加了「{name}」', { name: d.name }));
    case 'spot.delete': return out(tr('删除了地图上的「{name}」', { name: d.name }));
    case 'spot.update': return out(tr('修改了地图上的「{name}」', { name: c.name }), [chg('名称', b.name, c.name), chg('类型', tr(KINDS[b.kind][0]), tr(KINDS[c.kind][0])), chg('备注', b.note, c.note), d.moved && tr('移动了位置')]);
    case 'group.lock': return out(tr('锁团了，整个团只能看'));
    case 'group.unlock': return out(tr('解锁了，可以再修改'));
    case 'group.about': return out(tr('修改了旅程介绍'), [chg('这趟旅程', b, c)]);
    case 'plan.create': return out(tr('在行程加了「{name}」', { name: c.title }), [when(c), c.spot && tr('地点：{x}', { x: c.spot }), c.note && tr('备注：{x}', { x: c.note })]);
    case 'plan.delete': return out(tr('删除了行程「{name}」', { name: b.title }), [when(b)]);
    case 'plan.update': return out(tr('修改了行程「{name}」', { name: c.title }), [chg('要做什么', b.title, c.title), chg('日期', when(b), when(c)), chg('地点', b.spot, c.spot), chg('备注', b.note, c.note)]);
    case 'group.map': return out(tr('修改了团预设的地图'), [chg('地图', mapName(b), mapName(c))]);
    case 'member.leave': return out(d.deleted ? tr('删除了账号，离开了这个团') : tr('退出了这个团'));
    case 'member.remove': return out(tr('把 {who} 移出了这个团', { who }));
    case 'member.permissions': return out(tr('修改了 {who} 的权限', { who }), [chg('权限', perm(b), perm(c))]);
    case 'invite.create': return out(tr('产生了邀请 #{id}', { id: eid }));
    case 'invite.revoke': return out(tr('停用了邀请 #{id}', { id: eid }));
    default: return out(a.action);
  }
}
