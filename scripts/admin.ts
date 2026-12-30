// 设定站长：能在「我的资料」打开站长设定，帮忘记密码的人重设。可以有好几位。网站上没有接口能改这个，只能在服务器上执行
// Node 版：npm run admin -- <账号>；Docker：docker compose exec app npm run admin -- <账号>；Cloudflare 版：npm run cf:admin -- <账号> --remote。取消加 --off
import { loginKey } from '../worker/util.ts';
import { d1 } from './cf.ts';

const argv = process.argv.slice(2), on = argv.includes('--off') ? 0 : 1, [login, flag] = argv.filter(a => a !== '--off'), key = loginKey(login || ''), WHERE = 'is_ward=0 AND deleted_at IS NULL';
let found: { login: string; admin: number } | undefined;
if (flag === '--remote' || flag === '--local') {
  const k = `'${key.replace(/'/g, "''")}'`;
  d1(flag, `UPDATE users SET admin=${on} WHERE login_key=${k} AND ${WHERE}`); found = d1<{ login: string; admin: number }>(flag, `SELECT login,admin FROM users WHERE login_key=${k} AND ${WHERE}`)[0];
} else {
  const { openDb } = await import('../server/mysql.ts'), { dbConfig } = await import('../server/config.ts'), db = await openDb(dbConfig(), { schema: false });
  await db.run(`UPDATE users SET admin=? WHERE login_key=? AND ${WHERE}`, on, key); found = await db.get(`SELECT login,admin FROM users WHERE login_key=? AND ${WHERE}`, key) || undefined; await db.close();
}
if (!found) { console.error('找不到账号'); process.exit(1); }
console.log(`${found.login} ${found.admin ? '现在是站长' : '不是站长'}`);
