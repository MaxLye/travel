// MySQL 的连线设定：平常从环境变数读（见 .env.example）；有写 DB_CONFIG 就改读那个档案，格式一样是 DB_XXX=值
import fs from 'node:fs';
export function dbConfig(file = process.env.DB_CONFIG) {
  const v: Record<string, string | undefined> = { ...process.env };
  if (file) {
    for (const k of Object.keys(v)) if (k.startsWith('DB_')) delete v[k];
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) { const m = /^(DB_[A-Z]+)=(.*)$/.exec(line); if (m) v[m[1]] = m[1] === 'DB_PASSWORD' ? m[2] : m[2].trim(); } // 密码照原样，含特殊符号也不用加引号
  }
  for (const k of ['DB_NAME', 'DB_USER', 'DB_PASSWORD']) if (!v[k]) throw new Error(`还没设定 ${k}${file ? `（在 ${file}）` : '，请看 .env.example'}`);
  const where = v.DB_SOCKET ? { socketPath: v.DB_SOCKET } : { host: v.DB_HOST || '127.0.0.1', port: Number(v.DB_PORT || 3306) };
  return { ...where, database: v.DB_NAME!, user: v.DB_USER!, password: v.DB_PASSWORD! };
}
