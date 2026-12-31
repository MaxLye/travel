// MySQL for the Node edition: the same interface as makeDb in worker/util.ts, so the routes do not need to know which one they have. The tables are explained in migrations/0001_init.sql
import mysql, { type Pool, type PoolConnection, type PoolOptions, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { moreTables, userColumns } from '../worker/extend.ts';
import { fill } from '../worker/util.ts';
import type { Arg, MysqlDb, Result, Stmt } from '../worker/types.ts';

// Ordinary text is case and accent sensitive; usernames ignore case; tokens and the like are plain ASCII
const U = 'CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin', A = 'CHARACTER SET ascii COLLATE ascii_bin';
export const TABLES = {
  users: `id BIGINT AUTO_INCREMENT PRIMARY KEY, login VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci NOT NULL,
    login_key VARCHAR(200) ${U} NOT NULL UNIQUE, name VARCHAR(80) NOT NULL, pass VARCHAR(255) ${A} NOT NULL, created_at BIGINT NOT NULL, is_ward TINYINT NOT NULL DEFAULT 0, theme VARCHAR(7), lang VARCHAR(10), clock INT, map VARCHAR(10), map_look VARCHAR(5), avatar VARCHAR(40) ${A}, admin TINYINT NOT NULL DEFAULT 0, pass_temp BIGINT, deleted_at BIGINT`,
  sessions: `token_hash CHAR(64) ${A} PRIMARY KEY, user_id BIGINT NOT NULL, expires_at BIGINT NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id)`,
  contacts: `id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT NOT NULL, type VARCHAR(20) NOT NULL, label VARCHAR(60) NOT NULL DEFAULT '',
    value VARCHAR(400) NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id)`,
  trip_groups: `id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL, base CHAR(3) NOT NULL, rates TEXT NOT NULL,
    start_date CHAR(10), end_date CHAR(10), owner_id BIGINT NOT NULL, created_at BIGINT NOT NULL, report_ratio INT NOT NULL DEFAULT 50, map VARCHAR(10) NOT NULL DEFAULT 'osm', locked_at BIGINT, about VARCHAR(4000) NOT NULL DEFAULT '', FOREIGN KEY(owner_id) REFERENCES users(id)`,
  members: `group_id BIGINT NOT NULL, user_id BIGINT NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'active', can_expenses TINYINT NOT NULL DEFAULT 0,
    can_members TINYINT NOT NULL DEFAULT 0, can_spots TINYINT NOT NULL DEFAULT 0, notify_chat TINYINT NOT NULL DEFAULT 1, notify_expense TINYINT NOT NULL DEFAULT 1,
    joined_at BIGINT NOT NULL, ended_at BIGINT, guardian_id BIGINT, added_by BIGINT, muted_at BIGINT, mutes INT NOT NULL DEFAULT 0, PRIMARY KEY(group_id,user_id), KEY(user_id),
    FOREIGN KEY(group_id) REFERENCES trip_groups(id), FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(guardian_id) REFERENCES users(id), FOREIGN KEY(added_by) REFERENCES users(id)`,
  invites: `id BIGINT AUTO_INCREMENT PRIMARY KEY, group_id BIGINT NOT NULL, creator_id BIGINT NOT NULL, link_token VARCHAR(64) ${A} NOT NULL UNIQUE,
    qr_token VARCHAR(64) ${A} NOT NULL UNIQUE, label VARCHAR(80) NOT NULL DEFAULT '', created_at BIGINT NOT NULL, revoked_at BIGINT, revoked_by BIGINT,
    FOREIGN KEY(group_id) REFERENCES trip_groups(id), FOREIGN KEY(creator_id) REFERENCES users(id)`,
  joins: `id BIGINT AUTO_INCREMENT PRIMARY KEY, group_id BIGINT NOT NULL, user_id BIGINT NOT NULL, invite_id BIGINT NOT NULL, inviter_id BIGINT NOT NULL,
    method VARCHAR(10) NOT NULL, at BIGINT NOT NULL, FOREIGN KEY(group_id) REFERENCES trip_groups(id), FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(invite_id) REFERENCES invites(id), FOREIGN KEY(inviter_id) REFERENCES users(id)`,
  expenses: `id BIGINT AUTO_INCREMENT PRIMARY KEY, group_id BIGINT NOT NULL, kind VARCHAR(10) NOT NULL DEFAULT 'expense', title VARCHAR(200) NOT NULL,
    place VARCHAR(200) NOT NULL DEFAULT '', date CHAR(10) NOT NULL, amount BIGINT NOT NULL, currency CHAR(3) NOT NULL, payer_id BIGINT NOT NULL,
    note VARCHAR(1000) NOT NULL DEFAULT '', version INT NOT NULL DEFAULT 1, created_by BIGINT NOT NULL, created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL, deleted_at BIGINT, client_key VARCHAR(64) NOT NULL, split VARCHAR(10) NOT NULL DEFAULT 'equal', time VARCHAR(8), confirm_by BIGINT,
    UNIQUE(created_by,client_key), FOREIGN KEY(group_id) REFERENCES trip_groups(id), FOREIGN KEY(payer_id) REFERENCES users(id), FOREIGN KEY(created_by) REFERENCES users(id), FOREIGN KEY(confirm_by) REFERENCES users(id)`,
  expense_users: `expense_id BIGINT NOT NULL, user_id BIGINT NOT NULL, weight BIGINT NOT NULL DEFAULT 1, PRIMARY KEY(expense_id,user_id),
    FOREIGN KEY(expense_id) REFERENCES expenses(id), FOREIGN KEY(user_id) REFERENCES users(id)`,
  photos: `id BIGINT AUTO_INCREMENT PRIMARY KEY, expense_id BIGINT NOT NULL, uploader_id BIGINT NOT NULL, file VARCHAR(80) ${A} NOT NULL, at BIGINT NOT NULL, client_key VARCHAR(64) ${A}, UNIQUE photos_key(uploader_id,client_key),
    FOREIGN KEY(expense_id) REFERENCES expenses(id), FOREIGN KEY(uploader_id) REFERENCES users(id)`,
  activity: `id BIGINT AUTO_INCREMENT PRIMARY KEY, group_id BIGINT NOT NULL, actor_id BIGINT NOT NULL, action VARCHAR(40) NOT NULL, entity_id BIGINT,
    data MEDIUMTEXT NOT NULL, at BIGINT NOT NULL, KEY(group_id,id), FOREIGN KEY(group_id) REFERENCES trip_groups(id), FOREIGN KEY(actor_id) REFERENCES users(id)`,
  messages: `id BIGINT AUTO_INCREMENT PRIMARY KEY, room VARCHAR(50) ${A} NOT NULL, sender_id BIGINT NOT NULL, kind VARCHAR(10) NOT NULL,
    body VARCHAR(8000) NOT NULL DEFAULT '', file VARCHAR(80) ${A}, mime VARCHAR(40) ${A}, duration INT, w INT, h INT, at BIGINT NOT NULL, reply_to BIGINT, deleted_at BIGINT, client_key VARCHAR(64) ${A}, UNIQUE messages_key(sender_id,client_key), KEY(room,id), KEY messages_kind(room,kind,id), FOREIGN KEY(sender_id) REFERENCES users(id)`,
  room_reads: `room VARCHAR(50) ${A} NOT NULL, user_id BIGINT NOT NULL, last_id BIGINT NOT NULL, PRIMARY KEY(room,user_id), KEY(user_id,room)`,
  push_subs: `endpoint VARCHAR(2000) ${A} PRIMARY KEY, user_id BIGINT NOT NULL, p256dh VARCHAR(120) ${A} NOT NULL, auth VARCHAR(40) ${A} NOT NULL, at BIGINT NOT NULL DEFAULT 0, FOREIGN KEY(user_id) REFERENCES users(id)`,
  trash: `file VARCHAR(100) ${A} PRIMARY KEY, at BIGINT NOT NULL`,
  twofa: `user_id BIGINT PRIMARY KEY, secret VARCHAR(64) ${A} NOT NULL, confirmed TINYINT NOT NULL DEFAULT 0, last_step BIGINT NOT NULL DEFAULT 0, at BIGINT NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id)`,
  recovery_codes: `user_id BIGINT NOT NULL, hash CHAR(64) ${A} NOT NULL, PRIMARY KEY(user_id,hash), FOREIGN KEY(user_id) REFERENCES users(id)`,
  passkeys: `id VARCHAR(1400) ${A} PRIMARY KEY, user_id BIGINT NOT NULL, public_key VARCHAR(2000) ${A} NOT NULL, counter BIGINT NOT NULL DEFAULT 0, transports VARCHAR(200) ${A} NOT NULL DEFAULT '',
    name VARCHAR(80) NOT NULL, created_at BIGINT NOT NULL, last_used_at BIGINT, FOREIGN KEY(user_id) REFERENCES users(id)`,
  pins: `message_id BIGINT PRIMARY KEY, room VARCHAR(50) ${A} NOT NULL, user_id BIGINT NOT NULL, at BIGINT NOT NULL, KEY(room), FOREIGN KEY(message_id) REFERENCES messages(id), FOREIGN KEY(user_id) REFERENCES users(id)`,
  reports: `id BIGINT AUTO_INCREMENT PRIMARY KEY, group_id BIGINT NOT NULL, target_id BIGINT NOT NULL, reporter_id BIGINT NOT NULL, message_id BIGINT, reason VARCHAR(600) NOT NULL DEFAULT '', at BIGINT NOT NULL,
    closed_at BIGINT, outcome VARCHAR(10), KEY reports_target(group_id,target_id,closed_at), KEY reports_message(message_id), FOREIGN KEY(group_id) REFERENCES trip_groups(id), FOREIGN KEY(target_id) REFERENCES users(id), FOREIGN KEY(reporter_id) REFERENCES users(id)`,
  reviews: `id BIGINT AUTO_INCREMENT PRIMARY KEY, group_id BIGINT NOT NULL, target_id BIGINT NOT NULL, author_id BIGINT NOT NULL, stars TINYINT NOT NULL, body VARCHAR(1000) NOT NULL DEFAULT '', at BIGINT NOT NULL,
    ended_at BIGINT, KEY reviews_target(target_id,ended_at), FOREIGN KEY(group_id) REFERENCES trip_groups(id), FOREIGN KEY(target_id) REFERENCES users(id), FOREIGN KEY(author_id) REFERENCES users(id)`,
  places: `user_id BIGINT NOT NULL, group_id BIGINT NOT NULL, sid CHAR(64) ${A} NOT NULL, lat DOUBLE NOT NULL, lng DOUBLE NOT NULL, acc INT NOT NULL, at BIGINT NOT NULL, ends_at BIGINT NOT NULL, mode TINYINT NOT NULL DEFAULT 0,
    PRIMARY KEY(user_id,group_id), KEY places_group(group_id), FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(group_id) REFERENCES trip_groups(id)`,
  spots: `id BIGINT AUTO_INCREMENT PRIMARY KEY, group_id BIGINT NOT NULL, user_id BIGINT NOT NULL, name VARCHAR(120) NOT NULL, kind VARCHAR(10) NOT NULL, note VARCHAR(600) NOT NULL DEFAULT '', lat DOUBLE NOT NULL, lng DOUBLE NOT NULL,
    created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, KEY spots_group(group_id), FOREIGN KEY(group_id) REFERENCES trip_groups(id), FOREIGN KEY(user_id) REFERENCES users(id)`,
  plans: `id BIGINT AUTO_INCREMENT PRIMARY KEY, group_id BIGINT NOT NULL, user_id BIGINT NOT NULL, day CHAR(10), time CHAR(5), title VARCHAR(160) NOT NULL, note VARCHAR(1000) NOT NULL DEFAULT '', spot_id BIGINT,
    created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, KEY plans_group(group_id), FOREIGN KEY(group_id) REFERENCES trip_groups(id), FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(spot_id) REFERENCES spots(id)`,
  polls: `message_id BIGINT PRIMARY KEY, options VARCHAR(4000) NOT NULL, multi TINYINT NOT NULL DEFAULT 0, ends_at BIGINT NOT NULL, closed_at BIGINT, FOREIGN KEY(message_id) REFERENCES messages(id)`,
  poll_votes: `message_id BIGINT NOT NULL, user_id BIGINT NOT NULL, opt INT NOT NULL, at BIGINT NOT NULL, PRIMARY KEY(message_id,user_id,opt), FOREIGN KEY(message_id) REFERENCES polls(message_id), FOREIGN KEY(user_id) REFERENCES users(id)`,
  circles: `id BIGINT AUTO_INCREMENT PRIMARY KEY, owner_id BIGINT NOT NULL, name VARCHAR(120) NOT NULL DEFAULT '', report_ratio INT NOT NULL DEFAULT 50, created_at BIGINT NOT NULL, FOREIGN KEY(owner_id) REFERENCES users(id)`,
  circle_members: `circle_id BIGINT NOT NULL, user_id BIGINT NOT NULL, added_by BIGINT NOT NULL, since BIGINT NOT NULL, admin TINYINT NOT NULL DEFAULT 0, notify TINYINT NOT NULL DEFAULT 1, joined_at BIGINT NOT NULL, left_at BIGINT, muted_at BIGINT, mutes INT NOT NULL DEFAULT 0,
    PRIMARY KEY(circle_id,user_id), KEY circle_members_user(user_id,left_at), FOREIGN KEY(circle_id) REFERENCES circles(id), FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(added_by) REFERENCES users(id)`,
  room_reports: `id BIGINT AUTO_INCREMENT PRIMARY KEY, room VARCHAR(50) ${A} NOT NULL, target_id BIGINT NOT NULL, reporter_id BIGINT NOT NULL, message_id BIGINT, reason VARCHAR(600) NOT NULL DEFAULT '', at BIGINT NOT NULL,
    closed_at BIGINT, outcome VARCHAR(10), KEY room_reports_target(room,target_id,closed_at), KEY room_reports_message(message_id), FOREIGN KEY(target_id) REFERENCES users(id), FOREIGN KEY(reporter_id) REFERENCES users(id)`,
  settings: `k VARCHAR(20) ${A} PRIMARY KEY, v VARCHAR(4000) NOT NULL`,
  admin_log: `id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT NOT NULL, data TEXT NOT NULL, at BIGINT NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id)`,
  photo_expiry: `room VARCHAR(50) ${A} PRIMARY KEY, base CHAR(10) NOT NULL, due CHAR(10) NOT NULL, told INT NOT NULL`,
  aliases: `user_id BIGINT NOT NULL, target_id BIGINT NOT NULL, name VARCHAR(80) NOT NULL, PRIMARY KEY(user_id,target_id), FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(target_id) REFERENCES users(id)`,
  auth_steps: `token_hash CHAR(64) ${A} PRIMARY KEY, kind VARCHAR(20) ${A} NOT NULL, user_id BIGINT, data VARCHAR(500) ${A} NOT NULL DEFAULT '', expires_at BIGINT NOT NULL, KEY(expires_at), FOREIGN KEY(user_id) REFERENCES users(id)`,
};

type Filled = ReturnType<typeof fill>; // A Stmt here is really [SQL, arguments]
export async function openDb(config: PoolOptions, { schema = true } = {}): Promise<MysqlDb & { pool: Pool }> {
  const pool = mysql.createPool({ ...config, charset: 'utf8mb4_0900_bin', connectionLimit: 10, supportBigNumbers: true, enableKeepAlive: true });
  if (schema) try { await setup(pool); } catch (e) { await pool.end(); throw e; }
  const exec = async <T>(c: Pool | PoolConnection, [sql, args]: Filled): Promise<Result<T>> => { const [r] = await c.execute<RowDataPacket[] | ResultSetHeader>(sql, args); return Array.isArray(r) ? { results: r as T[], meta: {} as Result['meta'] } : { results: [], meta: { last_row_id: r.insertId, changes: r.affectedRows } }; };
  const q = (sql: string, ...a: Arg[]) => fill(sql, a) as Filled & Stmt<never>;
  return {
    isMysql: true, pool, q,
    run: (...a) => exec(pool, q(...a)),
    all: async <T>(...a: [string, ...Arg[]]) => (await exec<T>(pool, q(...a))).results,
    get: async <T>(...a: [string, ...Arg[]]) => (await exec<T>(pool, q(...a))).results[0] ?? null,
    async batch(list: unknown): Promise<any> {
      const c = await pool.getConnection(); let bad = false;
      try {
        await c.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
        const out: Result[] = []; for (const s of list as Filled[]) out.push(await exec(c, s));
        await c.query('COMMIT'); return out;
      } catch (e) { await c.query('ROLLBACK').catch(() => { bad = true; }); throw e; } finally { bad ? c.destroy() : c.release(); }
    },
    close: () => pool.end(),
  };
}

async function setup(pool: Pick<Pool, 'execute'> & { query(sql: string): Promise<[RowDataPacket[], unknown]> }) {
  for (const [t, cols] of Object.entries({ ...TABLES, ...moreTables() })) await pool.query(`CREATE TABLE IF NOT EXISTS ${t}(${cols}) ENGINE=InnoDB DEFAULT ${U}`);
  // To add a column later: check with SHOW COLUMNS first and ALTER TABLE only if it is missing, so existing databases catch up when they start
  for (const [k, type] of Object.entries(userColumns())) if (!(await pool.query(`SHOW COLUMNS FROM users WHERE Field='${k}'`))[0].length) await pool.query(`ALTER TABLE users ADD ${k} ${type}`);
  // Records can only be added: expense changes, joins and site admin actions cannot be edited or deleted
  try {
    for (const t of ['activity', 'joins', 'admin_log']) for (const w of ['UPDATE', 'DELETE'])
      await pool.query(`CREATE TRIGGER IF NOT EXISTS ${t}_no_${w.toLowerCase()} BEFORE ${w} ON ${t} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='${t} is append-only'`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).errno !== 1419) throw e;
    console.warn('Warning: this MySQL user may not create triggers, so the history is not protected against changes yet');
  }
}
