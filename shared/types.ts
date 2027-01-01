// Data formats shared by the page and the server: API responses and live updates. Yes/no is stored as 0 or 1 in the database, so some fields are numbers
import type { Config } from './config.ts';
import type { Lang } from './i18n/index.ts';
import type { MapId } from './maps.ts';

export type Rates = Record<string, number>;
export interface Contact { type: string; label: string; value: string }
export interface Person { id: number; name: string; avatar: string | null }
export interface LatLng { lat: number; lng: number }
export type ChatPush = 'mention' | 'all' | 'off';

// ---------- Expenses ----------
export type SplitMode = 'equal' | 'ratio' | 'exact';
export type ExpenseKind = 'expense' | 'transfer';
// What users can change; amount is a whole number of the smallest unit, weights line up with users
export interface ExpenseCore {
  kind: ExpenseKind; title: string; place: string; date: string; time: string | null; amount: number; currency: string; payer_id: number; note: string;
  split: SplitMode; users: number[]; weights: number[];
}
export type SyncState = 'wait' | 'conflict' | 'error' | 'done';
export interface Expense extends ExpenseCore {
  id: number; version: number; created_by: number; created_at?: number; updated_at?: number; client_key?: string; photos: number[];
  confirm_by?: number | null; // A repayment sent after locking: who still has to confirm it. It is left out of the balances until then
  sync?: SyncState; item?: number; // Only there when the page adds changes that have not been synced yet
}
export interface ExpenseView extends Expense { base_amount: number; shares: number[]; may_edit: boolean; may_photo: boolean; my_share: number | null }
export interface Balance { user_id: number; paid: number; owed: number; sent: number; received: number; net: number }
export interface Household extends Balance { wards: number[] }
export interface Transfer { from: number; to: number; amount: number }

// ---------- Trips ----------
export type MemberStatus = 'active' | 'left' | 'removed' | 'merged';
export interface Join { inviter_id: number; method: string; at: number; invite_id: number }
export interface Member extends Person {
  is_ward: number; deleted: number; muted: number; guardian_id: number | null; added_by: number | null; status: MemberStatus;
  can_expenses: number; can_members: number; can_spots: number; joined_at: number; ended_at: number | null;
  contacts: Contact[]; joins: Join[]; owner: boolean; stars?: number; rated?: number;
  own?: string; // Their original name, only when we gave them a nickname
}
// link_token and qr_token are only there for invitations we created
export interface Invite { id: number; group_id: number; creator_id: number; link_token?: string; qr_token?: string; label: string; created_at: number; revoked_at: number | null; revoked_by: number | null; joins: { user_id: number; method: string; at: number }[]; usable: boolean }
export interface JoinInfo { group_id: number; group_name: string; inviter: string; method: string; members: number; joined: boolean }
export interface Spot extends LatLng { id: number; user_id: number; name: string; kind: string; note: string }
// One item of the plan: day is null when the date is not decided, time is local HH:MM
export interface PlanItem { id: number; user_id: number; day: string | null; time: string | null; title: string; note: string; spot_id: number | null }
export interface Group {
  id: number; name: string; base: string; rates: Rates; start_date: string | null; end_date: string | null; owner_id: number; created_at: number; report_ratio: number; map: MapId; locked_at: number | null; about: string;
  spots: Spot[]; plans: PlanItem[]; live_until: number | null; photos_soon: boolean; photos_until: string | null;
}
export interface GroupMe { id: number; owner: boolean; can_expenses: boolean; can_members: boolean; can_spots: boolean; muted: boolean; notify_chat: ChatPush; notify_expense: boolean }
export interface GroupBase { group: Group; me: GroupMe; members: Member[]; expenses: Expense[] }
export interface GroupData extends GroupBase { expenses: ExpenseView[]; balances: Balance[]; households: Household[]; total: number; by_currency: Rates; transfers: Transfer[] }
// What data holds depends on action
export interface Activity { id: number; group_id: number; actor_id: number; action: string; entity_id: number | null; data: any; at: number }

// ---------- Chat ----------
export type MsgKind = 'text' | 'image' | 'voice' | 'note' | 'poll';
// Poll: the question is the message body; by is who voted for the option; closed_at is when it was ended early
export interface Poll { options: { text: string; by: { id: number; name: string }[] }[]; multi: boolean; ends_at: number; closed_at: number | null }
export interface MsgState { deleted?: boolean; gone?: boolean; flagged?: boolean } // Deleted by the sender, photo expired, hidden after reports
export interface Reply extends MsgState { id: number; sender_id: number; sender_name: string; kind: MsgKind; body: string; early?: boolean } // early: from before we joined, so no content
export interface Message extends MsgState {
  id: number; room: string; sender_id: number; sender_name: string; kind: MsgKind; body: string; duration: number | null; w: number | null; h: number | null; at: number;
  client_key: string | null; reply: Reply | null; poll?: Poll;
}
export interface Pin { id: number; sender_id: number; sender_name: string; kind: MsgKind; body: string; duration: number | null; w: number | null; h: number | null; at: number; by_id: number; by_name: string; flagged: number }
export interface Peer { id: number; name: string; avatar: string | null; deleted: number; can_send: boolean; blocked: 'me' | 'them' | null; photos_due: string | null }
export interface RoomData { more: boolean; items: Message[]; pins?: Pin[]; peer: Peer | null }
export interface Photo { id: number; sender_id: number; sender_name: string; w: number | null; h: number | null; at: number; flagged: number }
export interface Photos { more: boolean; items: Photo[]; keep: string | null; soon: boolean }

// Changes shown between group messages (when kind is note, body is this as JSON)
export interface NoteData { a: 'new' | 'add' | 'leave' | 'remove' | 'name' | 'ratio' | 'admin' | 'unadmin' | 'mute' | 'unmute'; ids?: number[]; names?: string[]; name?: string; n?: number }

// ---------- Reports, reviews, sign-in security ----------
export interface ReportInfo {
  dm?: undefined; ratio: number; voters: number; need: number; enough: boolean; count: number; mine: boolean; told: number[]; muted: boolean; mutes: number; why: { reason: string; message_id: number | null }[];
  left?: boolean; can?: boolean; // left is only there for trips, can only for groups
}
export interface DmReport { dm: true; told: number[]; mine: boolean }
export interface Reviews { count: number; by: number[]; avg: number | null; can: boolean; mine: { stars: number; body: string } | null; items: { stars: number; body: string; day: string; mine: boolean }[] }
export interface SecurityInfo { twofa: boolean; recovery_left: number; passkeys: { id: string; name: string; created_at: number; last_used_at: number | null }[] }

// ---------- Home ----------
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
export interface MoreUser {} // These three are empty here: an extension adds its own fields to them (see docs/extending.md)
export interface MoreMe {}
export interface MoreGuest {}
export interface MeUser extends MoreUser { id: number; login: string; name: string; theme: string | null; lang: Lang | null; clock: 12 | 24; map: MapId | null; look: Look | null; avatar: string | null; admin: boolean }
// ---------- Site admin ----------
export interface AdminPerson { id: number; name: string; login: string; admin: boolean }
export interface AdminPeople { people: AdminPerson[]; more: boolean; total: number }
export interface TempPass { login: string; password: string; twofa: boolean; cleared: boolean } // The temporary password after a reset; cleared: two-step verification and passkeys were removed too
export interface Settings { contact: string } // What a site admin can change on the website
// Admin history: act → what else is stored. uid is the person affected, who is their name
export interface Changes { pass: { uid: number; clear?: boolean }; contact: { was: string; is: string } }
export type Change = { [K in keyof Changes]: { act: K } & Changes[K] }[keyof Changes];
export interface AdminNote { id: number; user_id: number; name: string; at: number; data: Change; who?: string }
export interface AdminLog { items: AdminNote[]; more: boolean }

export interface Guest extends Settings, MoreGuest { config: Config; home: string | null } // Visible without signing in
export interface Me extends MoreMe {
  user: MeUser; contacts: Contact[]; groups: GroupItem[]; dms: Dm[]; circles: Circle[]; aliases: Record<string, string>; sharing: Sharing[]; vapid: string | null; gmap: string | null; config: Config;
}

// ---------- Maps and live updates ----------
export interface Place extends LatLng { id: number; acc: number; age: number; left: number; using?: boolean }
export interface PlaceEvent { t: 'place'; id: number; uid: number; place: Place | null; paused?: boolean }
export type HubEvent =
  | { t: 'msg'; msg: Message } | { t: 'del'; room: string; id: number } | { t: 'flag'; room: string; id: number; on: boolean } | { t: 'peer'; room: string } | { t: 'pins'; room: string; pins: Pin[] } | { t: 'poll'; room: string; id: number; poll: Poll }
  | { t: 'me' } | { t: 'circle'; id?: number } | { t: 'group'; id: number } | { t: 'gone'; id: number } | PlaceEvent;
