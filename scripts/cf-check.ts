// Checks that the token has the permissions it needs (read only, changes nothing)
const { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: key } = process.env, api = process.env.CF_API || 'https://api.cloudflare.com/client/v4';
let bad = 0;
for (const [name, path, hint] of [
  ['Workers', 'workers/scripts', 'The token needs the Workers Admin permission'],
  ['D1', 'd1/database', 'The token also needs the D1 Edit permission'],
  ['R2', 'r2/buckets', 'The token needs the R2 permission, or R2 is not enabled in the Cloudflare dashboard yet']]) {
  const r = await fetch(`${api}/accounts/${id}/${path}`, { headers: { Authorization: `Bearer ${key}` } }).catch(() => null), j = await r?.json().catch(() => null) as { success?: boolean; errors?: { code: number; message: string }[] } | null | undefined;
  if (j?.success) { console.log(`✔ ${name}`); continue; }
  bad = 1; console.log(`✖ ${name}: ${!r ? 'can’t reach Cloudflare' : hint}${j?.errors?.[0] ? ` (${j.errors[0].code} ${j.errors[0].message})` : ''}`);
}
process.exit(bad);
export {};
