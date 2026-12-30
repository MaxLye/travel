// 确认 Token 有需要的权限（只读取，不会改动任何东西）
const { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: key } = process.env, api = process.env.CF_API || 'https://api.cloudflare.com/client/v4';
let bad = 0;
for (const [name, path, hint] of [
  ['Workers', 'workers/scripts', 'Token 缺 Workers 的 Admin 权限'],
  ['D1', 'd1/database', 'Token 还缺 D1 的 Edit 权限'],
  ['R2', 'r2/buckets', 'Token 缺 R2 权限，或 Cloudflare 后台还没开通 R2']]) {
  const r = await fetch(`${api}/accounts/${id}/${path}`, { headers: { Authorization: `Bearer ${key}` } }).catch(() => null), j = await r?.json().catch(() => null) as { success?: boolean; errors?: { code: number; message: string }[] } | null | undefined;
  if (j?.success) { console.log(`✔ ${name}`); continue; }
  bad = 1; console.log(`✖ ${name}：${!r ? '连不上 Cloudflare' : hint}${j?.errors?.[0] ? `（${j.errors[0].code} ${j.errors[0].message}）` : ''}`);
}
process.exit(bad);
export {};
