// The folder of the app being run: its settings, wrangler.jsonc, dist and data are there. Normally this project itself; a project that uses this one as its core puts its own folder in APP_ROOT (see docs/extending.md)
import path from 'node:path';
import { createRequire } from 'node:module';
export const ROOT = path.resolve(process.env.APP_ROOT || path.join(import.meta.dirname, '..'));
export const WRANGLER = () => process.env.WRANGLER_JS || path.join(path.dirname(createRequire(path.join(ROOT, 'package.json')).resolve('wrangler/package.json')), 'bin/wrangler.js');
