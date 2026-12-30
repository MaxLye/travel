// 部署到 Cloudflare：npm run deploy（设定写在 .env，见 .env.example）
// 第一次会自动建立 D1 资料库、R2 储存空间和推播金钥；之后只更新程序和资料表结构
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_KEYS, parseConfig } from '../worker/config.ts';
import { ROOT, wrangler } from './cf.ts';

const NAME = 'easy-travel', domain = (process.env.APP_DOMAIN || '').trim(), step = (s: string) => console.log('▶ ' + s);
for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) if (!process.env[k]) { console.error(`还没有设定 ${k}，请写在 .env（用 GitHub Actions 部署的话，放在 Settings → Secrets and variables → Actions）`); process.exit(1); }
if (domain && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) { console.error('APP_DOMAIN 只要填网域，例如 travel.example.com'); process.exit(1); }
// 先检查完所有设定，写错的话什么都还没动
const gkey = (process.env.GOOGLE_MAPS_KEY || '').trim(); if (gkey && !/^[A-Za-z0-9_-]{30,80}$/.test(gkey)) { console.error('GOOGLE_MAPS_KEY 的格式不正确'); process.exit(1); }
const more = Object.fromEntries(CONFIG_KEYS.map(k => [k, (process.env[k] || '').trim()]).filter(([, v]) => v)); try { parseConfig(more); } catch (e) { console.error((e as Error).message); process.exit(1); }

step('检查 D1 资料库');
const find = () => (JSON.parse(wrangler(['d1', 'list', '--json'])) as { name: string; uuid: string }[]).find(d => d.name === NAME)?.uuid;
let id = find();
if (!id) { wrangler(['d1', 'create', NAME, '--location', 'apac', '--update-config=false']); id = find(); console.log('已建立 D1 资料库'); }
if (!id) throw new Error('找不到 D1 资料库');

step('检查 R2 储存空间');
if (!wrangler(['r2', 'bucket', 'info', NAME], { ok: true }).ok) { wrangler(['r2', 'bucket', 'create', NAME, '--location', 'apac', '--update-config=false']); console.log('已建立 R2 储存空间'); }

const cfg = process.env.DEPLOY_CONFIG || path.join(ROOT, 'wrangler.deploy.jsonc');
let text = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8').replace('00000000-0000-0000-0000-000000000000', id);
if (domain) text = text.replace(`"name": "${NAME}",`, `$&\n  "workers_dev": false,\n  "routes": [{ "pattern": "${domain}", "custom_domain": true }],`);
const vars = { ...(domain && { VAPID_SUBJECT: `https://${domain}`, PUBLIC_URL: `https://${domain}` }), ...(gkey && { GOOGLE_MAPS_KEY: gkey }), ...more }; // 没有 Google 金钥时，页面里的地图用 OpenStreetMap
if (Object.keys(vars).length) text = text.replace(`"name": "${NAME}",`, `$&\n  "vars": ${JSON.stringify(vars)},`);
fs.writeFileSync(cfg, text);
// 旧的浏览器不会把即时连线算进 'self'，所以把自己的网域写进安全标头
const heads = path.join(process.env.DIST || path.join(ROOT, 'dist'), '_headers'); if (domain && fs.existsSync(heads)) fs.writeFileSync(heads, fs.readFileSync(heads, 'utf8').replace(/connect-src 'self'( wss:\S+)?/, `connect-src 'self' wss://${domain}`));

step('更新资料表结构');
console.log(wrangler(['d1', 'migrations', 'apply', 'DB', '--remote', '--config', cfg]));
step('部署程序');
console.log(wrangler(['deploy', '--config', cfg]));

step('检查推播金钥');
const have = (JSON.parse(wrangler(['secret', 'list', '--format', 'json', '--config', cfg])) as { name: string }[]).map(s => s.name);
if (!have.includes('VAPID_PRIVATE_KEY') || !have.includes('VAPID_PUBLIC_KEY')) {
  const k = crypto.createECDH('prime256v1'); k.generateKeys();
  wrangler(['secret', 'bulk', '--config', cfg], { input: JSON.stringify({ VAPID_PUBLIC_KEY: k.getPublicKey('base64url'), VAPID_PRIVATE_KEY: Buffer.from(k.getPrivateKey('hex').padStart(64, '0'), 'hex').toString('base64url') }) });
  console.log('已产生推播金钥');
}
step(domain ? `完成：https://${domain}` : '完成，网址请看上面的 workers.dev');
