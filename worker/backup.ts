// 每日备份：整个资料库存成一份压缩档放在 R2 的 backup/，保留最近 14 天
import { dayOf } from '../shared/keep.ts';
import { makeDb } from './util.ts';
import type { Env } from './types.ts';
// 即时位置（places）不备份：几小时就过期，停止分享后不该还找得到
export const TABLES = ['users', 'sessions', 'contacts', 'trip_groups', 'members', 'invites', 'joins', 'expenses', 'expense_users', 'photos', 'activity', 'messages', 'room_reads', 'push_subs', 'trash', 'twofa', 'recovery_codes', 'passkeys', 'aliases', 'pins', 'photo_expiry', 'reports', 'reviews', 'spots', 'plans', 'polls', 'poll_votes', 'circles', 'circle_members', 'room_reports', 'settings', 'admin_log'];
const KEEP = 14, DAY = 864e5;

export async function backup(env: Env, at = Date.now()) {
  const db = makeDb(env.DB), data: Record<string, Record<string, unknown>[]> = {}, today = dayOf(at);
  await db.run('DELETE FROM sessions WHERE expires_at<?', at);
  // 由后往前读：备份途中有人注册时，也不会出现「找不到对应账号」的资料
  for (const t of [...TABLES].reverse()) {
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
  // 读回来确认能解开、内容完整
  const back = await new Response(((await env.FILES.get(key))!.body as ReadableStream).pipeThrough(new DecompressionStream('gzip'))).text();
  if (back !== text) throw new Error('备份内容不完整');
  const all = (await (env.FILES as R2Bucket).list({ prefix: 'backup/' })).objects.map(o => o.key).filter(k => /^backup\/\d{4}-\d\d-\d\d\.json\.gz$/.test(k)).sort(), old = all.slice(0, -KEEP);
  if (old.length) await env.FILES.delete(old);
  // 已移除的照片，过了备份保留期才真的删除
  let purged = 0;
  for (let i = 0; i < 10; i++) { // 图片到期时一次会有很多，一轮最多 1000 个
    const gone = (await db.all<{ file: string }>('SELECT file FROM trash WHERE at<? LIMIT 1000', at - (KEEP + 1) * DAY)).map(r => r.file); if (!gone.length) break;
    await env.FILES.delete(gone); await db.run('DELETE FROM trash WHERE file IN (SELECT value FROM json_each(?))', JSON.stringify(gone)); purged += gone.length;
  }
  const info = { key, users: data.users.length, expenses: data.expenses.length, dropped: old.length, purged };
  console.log('备份完成', JSON.stringify(info));
  return info;
}
