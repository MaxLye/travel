import type { ExpenseCore, Reply, SyncState } from '../../shared/types.ts';
// 要送出的一项改动。账目用 gid、mine（改完的内容）、base（改之前的）、version；照片用 gid 加 eid 或 ref（还没送出的那笔账目的 key）；聊天用 room
export interface Draft {
  kind: 'create' | 'update' | 'delete' | 'photo' | 'msg' | 'image' | 'voice'; key?: string;
  gid?: number; eid?: number; ref?: string; mine?: ExpenseCore; base?: ExpenseCore; version?: number;
  room?: string; body?: string; show?: string; reply?: Reply | null; sec?: number; w?: number; h?: number; file?: ArrayBuffer; mime?: string;
  tried?: ExpenseCore; gone?: boolean; // show：聊天文字换成 @{编号} 之前的样子；tried：上次送出时的内容，不知道有没有送到；gone：不要这一笔了，补送时确认并删掉
}
export type Pending = Draft & { id?: number; user: number; at: number; state: SyncState; theirs?: (ExpenseCore & { version: number }) | null; error?: string; fails?: number };
export type Item = Pending & { id: number };
export interface Sent { it?: Pending; result?: unknown; queued?: boolean; conflict?: boolean }
export interface Pic { blob: Blob } // 表单里选好、等账目存好才送的照片
