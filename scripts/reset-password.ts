// 忘记密码：产生一组新的临时密码（3 天内有效，登录后要自己设新的），并登出所有装置。站长在网站上也能做（站长设定 → 用户）
// Node 版：npm run reset-password -- <账号>；Docker：docker compose exec app npm run reset-password -- <账号>
// Cloudflare 版：npm run cf:reset-password -- <账号> --remote
// 手机也不见了、没有备用码：再加 --clear-2fa，会同时关掉两步验证并移除所有 passkey
import { hashPass, loginKey, tempEnd, tempPass } from '../worker/util.ts';
import { d1 } from './cf.ts';

const argv = process.argv.slice(2), clear = argv.includes('--clear-2fa'), [login, flag] = argv.filter(a => a !== '--clear-2fa'), key = loginKey(login || ''), pass = tempPass(), end = tempEnd(), hash = await hashPass(pass);
const wipe = ['sessions', 'auth_steps', 'push_subs', ...(clear ? ['twofa', 'recovery_codes', 'passkeys'] : [])];
let found, still;
if (flag === '--remote' || flag === '--local') {
  const k = `'${key.replace(/'/g, "''")}'`, id = `(SELECT id FROM users WHERE login_key=${k} AND is_ward=0)`;
  found = d1<{ login: string }>(flag, `SELECT login FROM users WHERE id=${id}`)[0]?.login;
  if (found) d1(flag, `UPDATE users SET pass='${hash}',pass_temp=${end} WHERE id=${id}; ${wipe.map(t => `DELETE FROM ${t} WHERE user_id=${id}`).join('; ')}`);
  still = found && d1(flag, `SELECT 1 x FROM twofa WHERE confirmed=1 AND user_id=${id}`).length;
} else {
  const { openDb } = await import('../server/mysql.ts'), { dbConfig } = await import('../server/config.ts'), db = await openDb(dbConfig(), { schema: false });
  const u = await db.get<{ id: number; login: string }>('SELECT id,login FROM users WHERE login_key=? AND is_ward=0', key); found = u?.login;
  if (u) await db.batch([db.q('UPDATE users SET pass=?,pass_temp=? WHERE id=?', hash, end, u.id), ...wipe.map(t => db.q(`DELETE FROM ${t} WHERE user_id=?`, u.id))]);
  still = u && await db.get('SELECT 1 x FROM twofa WHERE confirmed=1 AND user_id=?', u.id);
  await db.close();
}
if (!found) { console.error('找不到账号'); process.exit(1); }
console.log(`${found} 的临时密码：${pass}（3 天内有效）`);
if (still) console.log('这个账号有开两步验证，登录时仍需要验证码或备用码（都没有的话加 --clear-2fa）');
if (clear) console.log('两步验证与 passkey 已清除');
