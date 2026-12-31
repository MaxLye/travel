// Types shared by the server: environment, database and Hub interfaces. The Cloudflare edition (D1, Durable Object) and the Node edition (MySQL, server/) both implement these
import type { Context } from 'hono';
import type { ConfigEnv } from './config.ts';
import type { Lang } from '../shared/i18n/index.ts';
import type { MapId } from '../shared/maps.ts';
import type { HubEvent, Look } from '../shared/types.ts';
import type { Raw } from './util.ts';
export type { Raw };

export type MaybePromise<T> = T | Promise<T>;
// ---------- Database ----------
export type Arg = string | number | null | Raw;
export interface Stmt<T = unknown> { readonly row?: T } // An SQL statement that has not run yet; row only remembers the result type and does not really exist
export interface Result<T = unknown> { results: T[]; meta: { last_row_id: number; changes: number } }
type RowOf<S> = S extends Stmt<infer T> ? T : never;
export interface Db {
  q<T = unknown>(sql: string, ...a: Arg[]): Stmt<T>;
  get<T = unknown>(sql: string, ...a: Arg[]): Promise<T | null>;
  all<T = unknown>(sql: string, ...a: Arg[]): Promise<T[]>;
  run(sql: string, ...a: Arg[]): Promise<Result>;
  batch<const S extends readonly Stmt<any>[]>(list: S): Promise<{ -readonly [K in keyof S]: Result<RowOf<S[K]>> }>;
}
export interface MysqlDb extends Db { isMysql: true; close(): Promise<void> }

// ---------- Files (R2, or a local folder in the Node edition) ----------
export interface Files {
  put(key: string, body: Uint8Array | ArrayBuffer | string, opt?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream | Uint8Array; size: number } | null>;
  delete(keys: string | string[]): Promise<void>;
}

// ---------- Hub: write queue, live connections, rate limits ----------
export interface HubApi {
  fetch(req: Request): MaybePromise<Response>;
  burst(key: string, max: number, ms: number): MaybePromise<boolean>;
  limit(key: string, max: number, ms: number, n?: number): MaybePromise<boolean>;
  clearLimit(key: string): MaybePromise<void>;
  emit(uids: number[], ev: HubEvent): MaybePromise<void>;
  viewers(room: string): MaybePromise<number[]>;
  dropSession(uid: number, sid: string): MaybePromise<void>;
  dropOthers(uid: number, sid: string | null): MaybePromise<void>; // null disconnects all of them
}
// For code already running inside the Hub, which can queue
export interface LocalHub extends HubApi { burst(key: string, max: number, ms: number): boolean; serial<T>(fn: () => Promise<T>): Promise<T> }

// ---------- Environment and requests ----------
export interface Env extends ConfigEnv {
  DB: D1Database | MysqlDb; FILES: Files; HUB: DurableObjectNamespace; ASSETS: Fetcher;
  VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string; GOOGLE_MAPS_KEY?: string; PUBLIC_URL?: string;
  LOCAL_HUB?: LocalHub; CLIENT_IP?: string; FLOOD?: RateLimit;
}
export interface User { id: number; login: string; name: string; theme: string | null; lang: Lang | null; clock: number | null; map: MapId | null; map_look: Look | null; avatar: string | null; admin: number; sid: string; exp: number }
export type Body = Record<string, unknown>; // Sent by the user, not checked yet
interface Vars<U, B> { db: Db; hub: HubApi; user: U; body: B }
export type AppEnv = { Bindings: Env; Variables: Vars<User, Body> };
export type OpenEnv = { Bindings: Env; Variables: Vars<User | null, Body> }; // Works without signing in
export type Ctx = Context<AppEnv>;
export type OpenCtx = Context<OpenEnv>;
export type AnyCtx = Ctx | OpenCtx;
// Notifications and the daily jobs do not come from a request and only need these; Ctx fits as well
export interface Job { var: { db: Db; hub: HubApi }; env: Pick<Env, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'>; executionCtx: { waitUntil(p: Promise<unknown>): void } }

// ---------- Tables (only those read as whole rows) ----------
export interface GroupRow { id: number; name: string; base: string; rates: string; start_date: string | null; end_date: string | null; owner_id: number; created_at: number; report_ratio: number; map: MapId; locked_at: number | null; about: string }
export interface MemberRow {
  group_id: number; user_id: number; status: 'active' | 'left' | 'removed' | 'merged'; can_expenses: number; can_members: number; can_spots: number; notify_chat: number; notify_expense: number;
  joined_at: number; ended_at: number | null; guardian_id: number | null; added_by: number | null; muted_at: number | null; mutes: number;
}
export interface UserRow { id: number; login: string; login_key: string; name: string; pass: string; created_at: number; is_ward: number; theme: string | null; lang: Lang | null; clock: number | null; map: MapId | null; map_look: Look | null; avatar: string | null; admin: number; pass_temp: number | null; deleted_at: number | null }
export interface MessageRow { id: number; room: string; sender_id: number; kind: 'text' | 'image' | 'voice' | 'note' | 'poll'; body: string; file: string | null; mime: string | null; duration: number | null; w: number | null; h: number | null; at: number; client_key: string | null; reply_to: number | null; deleted_at: number | null }
