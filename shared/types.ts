// 画面与后端共用的资料格式：API 的回应与即时通知。资料库里的是／否存成 0 或 1，所以有些栏位是 number
import type { Config } from './config.ts';
import type { Lang } from './i18n/index.ts';
import type { MapId } from './maps.ts';

export type Rates = Record<string, number>;
export interface Contact { type: string; label: string; value: string }
export interface Person { id: number; name: string; avatar: string | null }
export interface LatLng { lat: number; lng: number }
export type ChatPush = 'mention' | 'all' | 'off';

// ---------- 账目 ----------
export type SplitMode = 'equal' | 'ratio' | 'exact';
export type ExpenseKind = 'expense' | 'transfer';
// 使用者能改的内容；amount 是最小单位的整数，weights 跟 users 一一对应
export interface ExpenseCore {
  kind: ExpenseKind; title: string; place: string; date: string; time: string | null; amount: number; currency: string; payer_id: number; note: string;
  split: SplitMode; users: number[]; weights: number[];
}
export type SyncState = 'wait' | 'conflict' | 'error' | 'done';
export interface Expense extends ExpenseCore {
  id: number; version: number; created_by: number; created_at?: number; updated_at?: number; client_key?: string; photos: number[];
  confirm_by?: number | null; // 锁团后提交的还款：还在等谁确认；确认之前不算进结算
  sync?: SyncState; item?: number; // 画面叠上还没同步的改动时才有
}
export interface ExpenseView extends Expense { base_amount: number; shares: number[]; may_edit: boolean; may_photo: boolean; my_share: number | null }
export interface Balance { user_id: number; paid: number; owed: number; sent: number; received: number; net: number }
export interface Household extends Balance { wards: number[] }
export interface Transfer { from: number; to: number; amount: number }

// ---------- 团 ----------
export type MemberStatus = 'active' | 'left' | 'removed' | 'merged';
export interface Join { inviter_id: number; method: string; at: number; invite_id: number }
export interface Member extends Person {
  is_ward: number; deleted: number; muted: number; guardian_id: number | null; added_by: number | null; status: MemberStatus;
  can_expenses: number; can_members: number; can_spots: number; joined_at: number; ended_at: number | null;
  contacts: Contact[]; joins: Join[]; owner: boolean; stars?: number; rated?: number;
  own?: string; // 对方原本的名字，自己有取备注名时才有
}
// 只有自己产生的邀请才拿得到 link_token 与 qr_token
export interface Invite { id: number; group_id: number; creator_id: number; link_token?: string; qr_token?: string; label: string; created_at: number; revoked_at: number | null; revoked_by: number | null; joins: { user_id: number; method: string; at: number }[]; usable: boolean }
export interface JoinInfo { group_id: number; group_name: string; inviter: string; method: string; members: number; joined: boolean }
export interface Spot extends LatLng { id: number; user_id: number; name: string; kind: string; note: string }
// 行程的一项：day 是 null 就是还没定哪一天，time 是当地时间 HH:MM
export interface PlanItem { id: number; user_id: number; day: string | null; time: string | null; title: string; note: string; spot_id: number | null }
export interface Group {
  id: number; name: string; base: string; rates: Rates; start_date: string | null; end_date: string | null; owner_id: number; created_at: number; report_ratio: number; map: MapId; locked_at: number | null; about: string;
  spots: Spot[]; plans: PlanItem[]; live_until: number | null; photos_soon: boolean; photos_until: string | null;
}
export interface GroupMe { id: number; owner: boolean; can_expenses: boolean; can_members: boolean; can_spots: boolean; muted: boolean; notify_chat: ChatPush; notify_expense: boolean }
export interface GroupBase { group: Group; me: GroupMe; members: Member[]; expenses: Expense[] }
export interface GroupData extends GroupBase { expenses: ExpenseView[]; balances: Balance[]; households: Household[]; total: number; by_currency: Rates; transfers: Transfer[] }
// data 的内容依 action 而定
export interface Activity { id: number; group_id: number; actor_id: number; action: string; entity_id: number | null; data: any; at: number }

// ---------- 聊天 ----------
export type MsgKind = 'text' | 'image' | 'voice' | 'note' | 'poll';
// 投票：题目是讯息的 body；by 是谁投了这个选项；closed_at 是提早结束的时间
export interface Poll { options: { text: string; by: { id: number; name: string }[] }[]; multi: boolean; ends_at: number; closed_at: number | null }
export interface MsgState { deleted?: boolean; gone?: boolean; flagged?: boolean } // 本人删除、图片到期、被检举遮住
export interface Reply extends MsgState { id: number; sender_id: number; sender_name: string; kind: MsgKind; body: string; early?: boolean } // early：自己加入以前的，不给内容
export interface Message extends MsgState {
  id: number; room: string; sender_id: number; sender_name: string; kind: MsgKind; body: string; duration: number | null; w: number | null; h: number | null; at: number;
  client_key: string | null; reply: Reply | null; poll?: Poll;
}
export interface Pin { id: number; sender_id: number; sender_name: string; kind: MsgKind; body: string; duration: number | null; w: number | null; h: number | null; at: number; by_id: number; by_name: string; flagged: number }
export interface Peer { id: number; name: string; avatar: string | null; deleted: number; can_send: boolean; blocked: 'me' | 'them' | null; photos_due: string | null }
export interface RoomData { more: boolean; items: Message[]; pins?: Pin[]; peer: Peer | null }
export interface Photo { id: number; sender_id: number; sender_name: string; w: number | null; h: number | null; at: number; flagged: number }
export interface Photos { more: boolean; items: Photo[]; keep: string | null; soon: boolean }

// 小群里夹在讯息中间的变动（kind 是 note 时，body 是它的 JSON）
export interface NoteData { a: 'new' | 'add' | 'leave' | 'remove' | 'name' | 'ratio' | 'admin' | 'unadmin' | 'mute' | 'unmute'; ids?: number[]; names?: string[]; name?: string; n?: number }

// ---------- 检举、评价、登录安全 ----------
export interface ReportInfo {
  dm?: undefined; ratio: number; voters: number; need: number; enough: boolean; count: number; mine: boolean; told: number[]; muted: boolean; mutes: number; why: { reason: string; message_id: number | null }[];
  left?: boolean; can?: boolean; // left 是团的才有，can 是小群的才有
}
export interface DmReport { dm: true; told: number[]; mine: boolean }
export interface Reviews { count: number; by: number[]; avg: number | null; can: boolean; mine: { stars: number; body: string } | null; items: { stars: number; body: string; day: string; mine: boolean }[] }
export interface SecurityInfo { twofa: boolean; recovery_left: number; passkeys: { id: string; name: string; created_at: number; last_used_at: number | null }[] }

// ---------- 首页 ----------
export interface GroupItem { id: number; name: string; start_date: string | null; end_date: string | null; owner_id: number; members: number; unread: number; called: number; photos_due: string | null }
export type LastKind = MsgKind | 'deleted';
export interface Dm { room: string; user_id: number; name: string; avatar: string | null; unread: number; kind: LastKind; last: string; at: number }
export interface CirclePerson extends Person { admin: boolean; muted: boolean }
export interface Circle {
  id: number; name: string; owner: number; ratio: number; notify: ChatPush; unread: number; called: boolean; kind: LastKind | null; last: string | null; at: number; sender_id: number | null;
  photos_due: string | null; people: CirclePerson[]; past: Person[];
}
export interface Sharing { id: number; left: number; here: boolean; using?: boolean }
export type Look = 'light' | 'dark';
export interface MeUser { id: number; login: string; name: string; theme: string | null; lang: Lang | null; clock: 12 | 24; map: MapId | null; look: Look | null; avatar: string | null; admin: boolean }
// ---------- 站长 ----------
export interface AdminPerson { id: number; name: string; login: string; admin: boolean }
export interface AdminPeople { people: AdminPerson[]; more: boolean; total: number }
export interface TempPass { login: string; password: string; twofa: boolean } // 重设后给对方的临时密码
export interface Settings { contact: string } // 站长在网站上能改的
// 改动记录。uid 是被改的人，who 是对方的名字
export type Change = { act: 'pass'; uid: number } | { act: 'contact'; was: string; is: string };
export interface AdminNote { id: number; user_id: number; name: string; at: number; data: Change; who?: string }
export interface AdminLog { items: AdminNote[]; more: boolean }

export interface Guest extends Settings { config: Config; home: string | null } // 不用登录就看得到的
export interface Me {
  user: MeUser; contacts: Contact[]; groups: GroupItem[]; dms: Dm[]; circles: Circle[]; aliases: Record<string, string>; sharing: Sharing[]; vapid: string | null; gmap: string | null; config: Config;
}

// ---------- 地图与即时通知 ----------
export interface Place extends LatLng { id: number; acc: number; age: number; left: number; using?: boolean }
export interface PlaceEvent { t: 'place'; id: number; uid: number; place: Place | null; paused?: boolean }
export type HubEvent =
  | { t: 'msg'; msg: Message } | { t: 'del'; room: string; id: number } | { t: 'flag'; room: string; id: number; on: boolean } | { t: 'peer'; room: string } | { t: 'pins'; room: string; pins: Pin[] } | { t: 'poll'; room: string; id: number; poll: Poll }
  | { t: 'me' } | { t: 'circle'; id?: number } | { t: 'group'; id: number } | { t: 'gone'; id: number } | PlaceEvent;
