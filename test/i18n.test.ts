import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DICT, FIRST, LANGS, pickLang, toLang, translate, type Lang } from '../shared/i18n/index.ts';

// Text people see is written as '…' in English, and that text is the key of the translations
const CJK = /[\u2e80-\u303f\u3400-\u9fff\uff00-\uffef]/, SERVER = /worker\/(backup|index|config)\.ts$|shared\/i18n\//; // Only written to the log, so not translated
const NAMES = new Set(['Easy Travel', 'OpenStreetMap', 'Google Maps', 'Escape', 'Enter', 'Tab', 'Backspace', 'Origin', 'Referer', 'Range', 'Home', 'End', 'Files', 'Lax', 'Mac', 'Email', 'Facebook', 'Instagram', 'Telegram', 'Cookie', 'Rp', 'Ks']); // The same in every language: names, currency symbols, keys on the keyboard, headers
const SAME = /: (&nbsp;|Passkey|Exchange Rate API|(placeholder|alt)="(xxxxx-xxxxx|https:\/\/…\/join\/…|Google Maps)")$/; // The same in every language
const TOKEN = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|`(?:[^`\\]|\\.)*`|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\/(?![/*\s])(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[gimsuy]*/g;
const files = (dir: string, ext = /\.(ts|vue)$/) => (fs.readdirSync(dir, { recursive: true }) as string[]).map(n => path.join(dir, n)).filter(f => ext.test(f)), read = (f: string) => fs.readFileSync(f, 'utf8');
export function scan() {
  const words = new Map<string, string>(), sure = new Map<string, string>(), raw: string[] = [];
  const lits = (s: string, f: string) => { for (const [, x] of s.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) words.set(x!.replace(/\\(.)/g, '$1'), f); };
  const calls = (s: string, f: string) => { for (const [, a, b, c] of s.matchAll(/(?<![\w.$])tr\('((?:[^'\\\n]|\\.)*)'|\bneed\([^\n]*?, 4\d\d, '((?:[^'\\\n]|\\.)*)'|\bnew Err\([45]\d\d, '((?:[^'\\\n]|\\.)*)'/g)) sure.set((a ?? b ?? c)!.replace(/\\(.)/g, '$1'), f); };
  const js = (s: string, f: string) => { for (const [m] of s.matchAll(TOKEN)) if (m[0] === "'" || m[0] === '`') lits(m, f); };
  for (const f of ['src', 'worker', 'shared'].flatMap(d => files(d))) {
    if (SERVER.test(f)) continue; let s = read(f); calls(s.replace(/^\s*\/\/.*$/gm, ''), f);
    if (f.endsWith('.vue')) {
      s = s.replace(/<script[^>]*>([\s\S]*?)<\/script>/g, (_, x) => { js(x, f); return ''; }).replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ''); lits(s, f);
      for (const [m] of s.matchAll(/ (?:label|title|placeholder|aria-label|alt)="[^"]*[a-z]{2}[^"]*"/gi)) raw.push(`${f}:${m}`);
      for (const m of s.replace(/\{\{[\s\S]*?\}\}/g, ' ').replace(/<(?:"[^"]*"|'[^']*'|[^>"'])*>/g, '\n').match(/.*[A-Za-z]{2}.*/g) || []) raw.push(`${f}: ${m.trim()}`);
    } else js(s, f);
  }
  return { words, sure, raw };
}
const holes = (s: string) => [...new Set([...s.matchAll(/\{@?\w+\}/g)].map(m => m[0]))].sort().join();

test('nothing is left untranslated', () => {
  const { words, sure, raw } = scan(), keys = Object.keys(DICT['zh-cn']!); assert.ok(keys.length > 1000 && sure.size > 500, `${keys.length} ${sure.size}`);
  assert.deepEqual(raw.filter(x => !SAME.test(x)), [], 'written into the page without tr()');
  for (const f of files('src', /\.vue$/)) assert.doesNotMatch(read(f), /[.!?]'(, \{[^}]*\})?\) \}\}(<template[^>]*>)?\s*\{\{ ?tr\(/, `${f}: join sentences with say(), or English loses the space between them`);
  assert.deepEqual([...sure].filter(([k]) => k !== 'id' && !keys.includes(k)).map(([k, f]) => `${f}: ${k}`), [], 'not translated');
  assert.deepEqual([...words].filter(([k]) => /^[A-Z][a-z’]+$|^[“A-Z{][^=<>]*[a-z’}”,] [^=<>]*[a-z.?!…”]$/.test(k) && !keys.includes(k) && !NAMES.has(k) && !k.startsWith('SELECT ')).map(([k, f]) => `${f}: ${k}`), [], 'looks like text but is not translated');
  for (const [lang, d] of Object.entries(DICT)) {
    assert.deepEqual(Object.keys(d), keys, `${lang} has other entries than zh-cn, or in another order`);
    assert.deepEqual(keys.filter(k => !words.has(k)), [], `${lang}: no longer used`);
    for (const [k, v] of Object.entries(d)) { assert.ok(v.trim(), k); for (const one of [...k.replace(/#[a-z]+$/, '').split(' || '), v]) assert.equal(holes(v) === holes(one) || k.includes(' || ') && one !== v && holes(v) === [...new Set([...holes(one).split(',').filter(Boolean), '{n}'])].sort().join(), true, `${lang}: ${k}`); if (k.includes(' || ')) assert.match(k, /\{n\}/); }
  }
});

test('Chinese is only in the translations', () => {
  const OK = /^shared\/i18n\/(zh-(cn|tw)|index)\.ts$|^guide\/zh-(cn|tw)\.ts$|^src\/lib\/time\.ts$/; // time.ts understands 上午 and 下午 when they are typed
  assert.deepEqual([...['src', 'worker', 'shared', 'server', 'scripts', 'guide'].flatMap(d => files(d, /\.(ts|vue|css)$/)), ...files('.github', /\.(yml|md)$/), ...files('deploy', /./), ...files('migrations', /./), 'docs/development.md', 'README.md', 'SECURITY.md', '.env.example', 'docker-compose.yml', 'Dockerfile', 'wrangler.jsonc', 'package.json', 'index.html', 'public/manifest.webmanifest'].filter(f => !OK.test(f) && CJK.test(read(f).replaceAll('简体中文', '').replaceAll('繁體中文', ''))), []);
});

test('filling in text and choosing a language', () => {
  assert.equal(translate('en', 'Name#thing'), 'Name'); assert.equal(translate('zh-cn', 'Name#thing'), '名称'); assert.equal(translate('zh-cn', 'Name'), '名字');
  assert.equal(translate('en', '{n} person || {n} people', { n: 1 }), '1 person'); assert.equal(translate('en', '{n} person || {n} people', { n: 2 }), '2 people'); assert.equal(translate('zh-tw', '{n} person || {n} people', { n: 1 }), '1 人');
  assert.equal(translate('en', '“{title}”', { title: '{n} $& Dinner' }), '“{n} $& Dinner”'); // What people typed is not filled in again
  assert.equal(translate('zh-cn', 'Please fill in “{@name}”.', { name: 'Name' }), '请填写名字'); assert.equal(translate('xx' as Lang, 'Name'), 'Name'); assert.equal(translate('zh-cn', 'constructor'), 'constructor');
  for (const [l, w] of [[['zh-CN'], 'zh-cn'], [['zh'], 'zh-cn'], [['zh-SG', 'en'], 'zh-cn'], [['zh-TW'], 'zh-tw'], [['zh-HK'], 'zh-tw'], [['zh-Hant-MY'], 'zh-tw'], [['en-US', 'zh-CN'], 'en'], [['ms-MY', 'zh-CN'], 'zh-cn'], [['th'], 'en'], [undefined, 'en']] as [string[] | undefined, string][]) assert.equal(pickLang(l), w, String(l)); assert.equal(FIRST, 'en');
  assert.deepEqual(['zh-cn', 'zh-tw', 'en', 'zh-Hans', 'zh-Hant', 'fr', '', null, 1, 'constructor'].map(toLang), ['zh-cn', 'zh-tw', 'en', 'zh-cn', 'zh-tw', null, null, null, null, null]);
  assert.deepEqual(Object.keys(LANGS), ['zh-cn', 'zh-tw', 'en']);
  for (const l of ['', '.zh-cn', '.zh-tw']) JSON.parse(read(`public/manifest${l}.webmanifest`));
});

test('files that use tr import it, and none import it without using it', () => {
  for (const f of files('src')) {
    if (f.endsWith('lib/i18n.ts')) continue;
    const s = read(f), has = /import \{[^}]*\btr\b[^}]*\} from '[^']*i18n\.ts'/.test(s), body = s.replace(/^import .*$/gm, ''), uses = /(?<![\w.$])tr\(/.test(body.replace(/<!--[\s\S]*?-->/g, ''));
    assert.equal(has, uses, `${f}: ${uses ? 'uses tr without importing it' : 'imports tr without using it'}`);
  }
});

test('no translation is listed twice', () => {
  for (const l of ['zh-cn', 'zh-tw']) { const seen = new Set(); for (const [, k] of read(`shared/i18n/${l}.ts`).matchAll(/(?:^|[{,])\s*'((?:[^'\\]|\\.)+)':\s*'/gm)) { assert.ok(!seen.has(k), k); seen.add(k); } assert.ok(seen.size > 1000, String(seen.size)); }
});

// Buttons and fields quoted in the guide must match the pages in that language; when text on a page changes, change the guide too (then run npm run guide)
test('guide: the same chapters in all three languages, and every name it mentions is in the app', async () => {
  const { BOOKS } = await import('../guide/book.ts'), keys = Object.keys(DICT['zh-cn']!), OUTSIDE = ['分享', '加入主画面', '加入主畫面', '允许', '允許', 'Share', 'Add to Home Screen', 'Allow'], shape = (l: Lang) => BOOKS[l].chapters.map(c => [c.key, c.pages.map(p => [...p.body.matchAll(/\[\[(\w+)/g)].map(m => m[1]))]); // OUTSIDE: belong to the phone or browser
  for (const l of Object.keys(LANGS) as Lang[]) {
    const b = BOOKS[l], said = [...(b.cover.first + b.chapters.flatMap(c => c.pages.map(p => p.title + p.body)).join()).matchAll(l === 'en' ? /“([^”]+)”/g : /「([^」]+)」/g)].map(m => m[1]!), shown = new Set(keys.map(k => translate(l, k).replace(/ \{n\}$/, ''))); // "All 3" is just "All" in the guide
    assert.ok(said.length > 30, l);
    assert.deepEqual(shape(l), shape('en'), l); assert.deepEqual([...new Set(said)].filter(x => !OUTSIDE.includes(x) && !b.chapters.some(c => c.title === x) && !shown.has(x)), [], l);
  }
});
