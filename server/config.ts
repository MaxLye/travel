// MySQL connection settings: normally read from environment variables (see .env.example); if DB_CONFIG is set, that file is read instead, in the same DB_XXX=value format
import fs from 'node:fs';
export function dbConfig(file = process.env.DB_CONFIG) {
  const v: Record<string, string | undefined> = { ...process.env };
  if (file) {
    for (const k of Object.keys(v)) if (k.startsWith('DB_')) delete v[k];
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) { const m = /^(DB_[A-Z]+)=(.*)$/.exec(line); if (m) v[m[1]] = m[1] === 'DB_PASSWORD' ? m[2] : m[2].trim(); } // The password is taken as is; symbols need no quotes
  }
  for (const k of ['DB_NAME', 'DB_USER', 'DB_PASSWORD']) if (!v[k]) throw new Error(`Missing setting ${k}${file ? ` (in ${file})` : ', see .env.example'}`);
  const where = v.DB_SOCKET ? { socketPath: v.DB_SOCKET } : { host: v.DB_HOST || '127.0.0.1', port: Number(v.DB_PORT || 3306) };
  return { ...where, database: v.DB_NAME!, user: v.DB_USER!, password: v.DB_PASSWORD! };
}
