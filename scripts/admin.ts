// Makes someone a site admin, who can open "Site admin" from "My profile" and reset forgotten passwords. There can be several. Nothing on the website can change this; it only works on the server
// Node: npm run admin -- <username>; Docker: docker compose exec app npm run admin -- <username>; Cloudflare: npm run cf:admin -- <username> --remote. Add --off to undo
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
if (!found) { console.error('No such account'); process.exit(1); }
console.log(`${found.login} ${found.admin ? 'is now a site admin' : 'is not a site admin'}`);
