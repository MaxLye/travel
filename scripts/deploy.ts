// Deploys to Cloudflare: npm run deploy (settings are in .env, see .env.example)
// The first run creates the D1 database, the R2 bucket and the push keys; later runs only update the code and the table structure
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_KEYS, parseConfig } from '../worker/config.ts';
import { ROOT, wrangler } from './cf.ts';

const NAME = 'easy-travel', domain = (process.env.APP_DOMAIN || '').trim(), step = (s: string) => console.log('▶ ' + s);
for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) if (!process.env[k]) { console.error(`Missing setting ${k}. Put it in .env (or in Settings → Secrets and variables → Actions if you deploy with GitHub Actions)`); process.exit(1); }
if (domain && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) { console.error('APP_DOMAIN is just the domain name, for example travel.example.com'); process.exit(1); }
// Check every setting first, so a mistake stops us before anything has changed
const gkey = (process.env.GOOGLE_MAPS_KEY || '').trim(); if (gkey && !/^[A-Za-z0-9_-]{30,80}$/.test(gkey)) { console.error('GOOGLE_MAPS_KEY is not in the right format'); process.exit(1); }
const more = Object.fromEntries(CONFIG_KEYS.map(k => [k, (process.env[k] || '').trim()]).filter(([, v]) => v)); try { parseConfig(more); } catch (e) { console.error((e as Error).message); process.exit(1); }

step('Checking the D1 database');
const find = () => (JSON.parse(wrangler(['d1', 'list', '--json'])) as { name: string; uuid: string }[]).find(d => d.name === NAME)?.uuid;
let id = find();
if (!id) { wrangler(['d1', 'create', NAME, '--location', 'apac', '--update-config=false']); id = find(); console.log('Created the D1 database'); }
if (!id) throw new Error('Can’t find the D1 database');

step('Checking the R2 bucket');
if (!wrangler(['r2', 'bucket', 'info', NAME], { ok: true }).ok) { wrangler(['r2', 'bucket', 'create', NAME, '--location', 'apac', '--update-config=false']); console.log('Created the R2 bucket'); }

const cfg = process.env.DEPLOY_CONFIG || path.join(ROOT, 'wrangler.deploy.jsonc');
let text = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8').replace('00000000-0000-0000-0000-000000000000', id);
if (domain) text = text.replace(`"name": "${NAME}",`, `$&\n  "workers_dev": false,\n  "routes": [{ "pattern": "${domain}", "custom_domain": true }],`);
const vars = { ...(domain && { VAPID_SUBJECT: `https://${domain}`, PUBLIC_URL: `https://${domain}` }), ...(gkey && { GOOGLE_MAPS_KEY: gkey }), ...more }; // Without a Google key, maps inside the page use OpenStreetMap
if (Object.keys(vars).length) text = text.replace(`"name": "${NAME}",`, `$&\n  "vars": ${JSON.stringify(vars)},`);
fs.writeFileSync(cfg, text);
// Older browsers do not count live connections as 'self', so write our own domain into the security headers
const heads = path.join(process.env.DIST || path.join(ROOT, 'dist'), '_headers'); if (domain && fs.existsSync(heads)) fs.writeFileSync(heads, fs.readFileSync(heads, 'utf8').replace(/connect-src 'self'( wss:\S+)?/, `connect-src 'self' wss://${domain}`));

step('Updating the tables');
console.log(wrangler(['d1', 'migrations', 'apply', 'DB', '--remote', '--config', cfg]));
step('Deploying the app');
console.log(wrangler(['deploy', '--config', cfg]));

step('Checking the push keys');
const have = (JSON.parse(wrangler(['secret', 'list', '--format', 'json', '--config', cfg])) as { name: string }[]).map(s => s.name);
if (!have.includes('VAPID_PRIVATE_KEY') || !have.includes('VAPID_PUBLIC_KEY')) {
  const k = crypto.createECDH('prime256v1'); k.generateKeys();
  wrangler(['secret', 'bulk', '--config', cfg], { input: JSON.stringify({ VAPID_PUBLIC_KEY: k.getPublicKey('base64url'), VAPID_PRIVATE_KEY: Buffer.from(k.getPrivateKey('hex').padStart(64, '0'), 'hex').toString('base64url') }) });
  console.log('Created the push keys');
}
step(domain ? `Done: https://${domain}` : 'Done. The address is the workers.dev one above');
