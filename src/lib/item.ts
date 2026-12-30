import type { ExpenseCore, Reply, SyncState } from '../../shared/types.ts';
// A change to be sent. Expenses use gid, mine (after the edit), base (before it) and version; photos use gid with eid or ref (the key of an expense not sent yet); chat uses room
export interface Draft {
  kind: 'create' | 'update' | 'delete' | 'photo' | 'msg' | 'image' | 'voice'; key?: string;
  gid?: number; eid?: number; ref?: string; mine?: ExpenseCore; base?: ExpenseCore; version?: number;
  room?: string; body?: string; show?: string; reply?: Reply | null; sec?: number; w?: number; h?: number; file?: ArrayBuffer; mime?: string;
  tried?: ExpenseCore; gone?: boolean; // show: the chat text before mentions became @{id}; tried: what was sent last time without knowing whether it arrived; gone: no longer wanted, so check for it and delete it when syncing
}
export type Pending = Draft & { id?: number; user: number; at: number; state: SyncState; theirs?: (ExpenseCore & { version: number }) | null; error?: string; fails?: number };
export type Item = Pending & { id: number };
export interface Sent { it?: Pending; result?: unknown; queued?: boolean; conflict?: boolean }
export interface Pic { blob: Blob } // Photos chosen in a form that are sent once the expense is saved
