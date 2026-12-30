// 后端共用的型别：环境、资料库与 Hub 的介面。Cloudflare 版（D1、Durable Object）与 Node 版（MySQL、server/）各自照这里实作
import type { Context } from 'hono';
import type { ConfigEnv } from './config.ts';
import type { Lang } from '../shared/i18n/index.ts';
import type { MapId } from '../shared/maps.ts';
import type { HubEvent, Look } from '../shared/types.ts';
import type { Raw } from './util.ts';
export type { Raw };

export type MaybePromise<T> = T | Promise<T>;
// ---------- 资料库 ----------
export type Arg = string | number | null | Raw;
export interface Stmt<T = unknown> { readonly row?: T } // 还没执行的一句 SQL；row 只用来记住结果的型别，实际上没有这个栏位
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

// ---------- 档案（R2，Node 版是本机资料夹）----------
export interface Files {
  put(key: string, body: Uint8Array | ArrayBuffer | string, opt?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream | Uint8Array; size: number } | null>;
  delete(keys: string | string[]): Promise<void>;
}

// ---------- Hub：写入排队、即时连线、次数限制 ----------
export interface HubApi {
  fetch(req: Request): MaybePromise<Response>;
  burst(key: string, max: number, ms: number): MaybePromise<boolean>;
  limit(key: string, max: number, ms: number, n?: number): MaybePromise<boolean>;
  clearLimit(key: string): MaybePromise<void>;
  emit(uids: number[], ev: HubEvent): MaybePromise<void>;
  viewers(room: string): MaybePromise<number[]>;
  dropSession(uid: number, sid: string): MaybePromise<void>;
  dropOthers(uid: number, sid: string | null): MaybePromise<void>; // null 是全部断开
}
// 已经在 Hub 里面时用的：可以排队
export interface LocalHub extends HubApi { burst(key: string, max: number, ms: number): boolean; serial<T>(fn: () => Promise<T>): Promise<T> }

// ---------- 环境与请求 ----------
export interface Env extends ConfigEnv {
  DB: D1Database | MysqlDb; FILES: Files; HUB: DurableObjectNamespace; ASSETS: Fetcher;
  VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string; GOOGLE_MAPS_KEY?: string; PUBLIC_URL?: string;
  LOCAL_HUB?: LocalHub; CLIENT_IP?: string;
}
export interface User { id: number; login: string; name: string; theme: string | null; lang: Lang | null; clock: number | null; map: MapId | null; map_look: Look | null; avatar: string | null; admin: number; sid: string; exp: number }
export type Body = Record<string, unknown>; // 使用者送来的，还没检查过
interface Vars<U, B> { db: Db; hub: HubApi; user: U; body: B }
export type AppEnv = { Bindings: Env; Variables: Vars<User, Body> };
export type OpenEnv = { Bindings: Env; Variables: Vars<User | null, Body> }; // 不用登录就能用的
export type Ctx = Context<AppEnv>;
export type OpenCtx = Context<OpenEnv>;
export type AnyCtx = Ctx | OpenCtx;
// 推播与每天的排程不是从请求来的，只需要这几样；Ctx 也符合
export interface Job { var: { db: Db; hub: HubApi }; env: Pick<Env, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'>; executionCtx: { waitUntil(p: Promise<unknown>): void } }

// ---------- 资料表（只列会整行读出来的）----------
export interface GroupRow { id: number; name: string; base: string; rates: string; start_date: string | null; end_date: string | null; owner_id: number; created_at: number; report_ratio: number; map: MapId; locked_at: number | null; about: string }
export interface MemberRow {
  group_id: number; user_id: number; status: 'active' | 'left' | 'removed' | 'merged'; can_expenses: number; can_members: number; can_spots: number; notify_chat: number; notify_expense: number;
  joined_at: number; ended_at: number | null; guardian_id: number | null; added_by: number | null; muted_at: number | null; mutes: number;
}
export interface UserRow { id: number; login: string; login_key: string; name: string; pass: string; created_at: number; is_ward: number; theme: string | null; lang: Lang | null; clock: number | null; map: MapId | null; map_look: Look | null; avatar: string | null; admin: number; pass_temp: number | null; deleted_at: number | null }
export interface MessageRow { id: number; room: string; sender_id: number; kind: 'text' | 'image' | 'voice' | 'note' | 'poll'; body: string; file: string | null; mime: string | null; duration: number | null; w: number | null; h: number | null; at: number; client_key: string | null; reply_to: number | null; deleted_at: number | null }
