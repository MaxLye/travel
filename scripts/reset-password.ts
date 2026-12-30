// Forgotten password: makes a new temporary password (works for 3 days, and a new one must be set after signing in) and signs out every device. A site admin can also do this on the website (Site admin → People)
// Node: npm run reset-password -- <username>; Docker: docker compose exec app npm run reset-password -- <username>
// Cloudflare: npm run cf:reset-password -- <username> --remote
// Lost the phone and has no backup codes: add --clear-2fa, which also turns off two-step verification and removes every passkey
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
if (!found) { console.error('No such account'); process.exit(1); }
console.log(`${found}’s temporary password: ${pass} (works for 3 days)`);
if (still) console.log('This account has two-step verification on, so signing in still needs an app code or a backup code (add --clear-2fa if they have neither)');
if (clear) console.log('Two-step verification and passkeys are cleared');
