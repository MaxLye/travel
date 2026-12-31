// Daily backup: the whole database as one compressed file under backup/ in R2, keeping the last 14 days
import { dayOf } from '../shared/keep.ts';
import { moreTables } from './extend.ts';
import { makeDb } from './util.ts';
import type { Env } from './types.ts';
// Live locations (places) are not backed up: they expire within hours and must not be findable after sharing stops
export const TABLES = ['users', 'sessions', 'contacts', 'trip_groups', 'members', 'invites', 'joins', 'expenses', 'expense_users', 'photos', 'activity', 'messages', 'room_reads', 'push_subs', 'trash', 'twofa', 'recovery_codes', 'passkeys', 'aliases', 'pins', 'photo_expiry', 'reports', 'reviews', 'spots', 'plans', 'polls', 'poll_votes', 'circles', 'circle_members', 'room_reports', 'settings', 'admin_log'];
export const allTables = () => [...TABLES, ...Object.keys(moreTables())];
const KEEP = 14, DAY = 864e5;

export async function backup(env: Env, at = Date.now()) {
  const db = makeDb(env.DB), data: Record<string, Record<string, unknown>[]> = {}, today = dayOf(at);
  await db.run('DELETE FROM sessions WHERE expires_at<?', at);
  // Read from last to first, so someone signing up during the backup never leaves rows whose account is missing
  for (const t of allTables().reverse()) {
    data[t] = [];
    for (let last = -1; ;) {
      const rows = await db.all<Record<string, unknown> & { _r: number }>(`SELECT rowid _r,* FROM ${t} WHERE rowid>? ORDER BY rowid LIMIT 2000`, last);
      for (const { _r, ...r } of rows) data[t].push(r);
      if (rows.length < 2000) break;
      last = rows.at(-1)!._r;
    }
  }
  const text = JSON.stringify({ version: 1, at, tables: data }), key = `backup/${today}.json.gz`;
  const gz = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  await env.FILES.put(key, gz, { httpMetadata: { contentType: 'application/gzip' } });
  // Read it back to make sure it opens and is complete
  const back = await new Response(((await env.FILES.get(key))!.body as ReadableStream).pipeThrough(new DecompressionStream('gzip'))).text();
  if (back !== text) throw new Error('The backup is incomplete');
  const all = (await (env.FILES as R2Bucket).list({ prefix: 'backup/' })).objects.map(o => o.key).filter(k => /^backup\/\d{4}-\d\d-\d\d\.json\.gz$/.test(k)).sort(), old = all.slice(0, -KEEP);
  if (old.length) await env.FILES.delete(old);
  // Removed photos are really deleted only once no backup needs them
  let purged = 0;
  for (let i = 0; i < 10; i++) { // Many photos can expire at once, so do at most 1000 per round
    const gone = (await db.all<{ file: string }>('SELECT file FROM trash WHERE at<? LIMIT 1000', at - (KEEP + 1) * DAY)).map(r => r.file); if (!gone.length) break;
    await env.FILES.delete(gone); await db.run('DELETE FROM trash WHERE file IN (SELECT value FROM json_each(?))', JSON.stringify(gone)); purged += gone.length;
  }
  const info = { key, users: data.users.length, expenses: data.expenses.length, dropped: old.length, purged };
  console.log('Backup finished', JSON.stringify(info));
  return info;
}
