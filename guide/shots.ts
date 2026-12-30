// 拍使用指南的截图：开一个临时后端，放进虚构的团与账目，截下每个画面，顺便记下要标号码的位置。每种语言各拍一份，由 build.ts 呼叫
import fs from 'node:fs';
import sharp from 'sharp';
import QR from 'qrcode';
import type { APIResponse, BrowserContext, Locator, Page } from 'playwright-core';
import { translate, type Lang } from '../shared/i18n/index.ts';
import { decimals } from '../shared/calc.ts';
import { start } from '../test/backend.ts';
import { launch, watch, type User } from '../test/e2e/watch.ts';
import { BOOKS } from './book.ts';
export interface Shot { w: number; h: number; marks: [x: number, y: number][] }
type Spot = Locator | [at: Locator, side: 'l' | 'r' | 't' | 'c', dx?: number, dy?: number]; // 号码放在元件的左边、右边、左上角或正中间
const W = 390, SITE = 'https://travel.example.com', LANGS: Lang[] = ['zh-cn', 'zh-tw', 'en'], PLACE: Record<Lang, [locale: string, chrome: string]> = { 'zh-cn': ['zh-CN', 'zh_CN'], 'zh-tw': ['zh-TW', 'zh_TW'], en: ['en-GB', 'en_GB'] }; // 地区影响日期栏的写法

export async function shots(lang: Lang, dir: string) {
  const D0 = BOOKS[lang].data, I = D0.items, P = D0.place, $ = P.cost, [locale, chrome] = PLACE[lang], t = (k: string, a?: Record<string, string>) => translate(lang, k, a), T = (k: string) => `text="${t(k)}"`, L = (k: string) => `[aria-label="${t(k)}"]`; // T、L：依画面上的字、读屏名称找元件
  fs.mkdirSync(dir, { recursive: true }); const back = await start('d1', 3890 + LANGS.indexOf(lang)), B = back.url.replace('127.0.0.1', 'localhost'), br = (process.env.LANGUAGE = chrome, await launch('--lang=' + locale)), errs: string[] = [], out: Record<string, Shot> = {};
  try {
    const J = async (r: APIResponse) => { if (!r.ok()) throw new Error(`${r.url()} ${r.status()} ${await r.text()}`); return r.json(); };
    const api = (c: BrowserContext, u: string, data: object = {}, method: 'post' | 'put' = 'post') => c.request[method](B + '/api' + u, { headers: { Origin: B }, data }).then(J), get = (c: BrowserContext, u: string) => c.request.get(B + '/api' + u).then(J);
    const ctx = async () => await br.newContext({ locale, timezoneId: 'Asia/Kuala_Lumpur', serviceWorkers: 'block', colorScheme: 'light', viewport: { width: W, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }) as User;
    const reg = async (login: string, name: string) => { const c = await ctx(); await api(c, '/register', { login, name, password: 'tabi-kaki-1' }); await api(c, '/me/lang', { lang }, 'put'); c.uid = (await get(c, '/me')).user.id; return c; };
    const page = async (c: BrowserContext) => { const p = await c.newPage(); p.setDefaultTimeout(8000); watch(p, errs); return p; };
    // 从 from 的上缘截到 to 的下缘；整个画面宽
    const snap = async (n: string, p: Page, from: Locator, to: Locator, marks: Spot[] = [], pad = [10, 10]) => {
      await p.evaluate(() => document.querySelectorAll<HTMLElement>('#toast').forEach(t => { t.style.display = 'none'; })); await from.first().scrollIntoViewIfNeeded(); await p.waitForTimeout(250);
      const a = (await from.first().boundingBox())!, z = (await to.last().boundingBox())!, y = Math.max(0, Math.round(a.y - pad[0]!)), h = Math.round(z.y + z.height + pad[1]!) - y; if (y + h > p.viewportSize()!.height) throw new Error(`${n} 截不完整：${y}+${h}`);
      const img = await p.screenshot({ clip: { x: 0, y, width: W, height: h } }); await sharp(img).jpeg({ quality: 84, chromaSubsampling: '4:4:4' }).toFile(`${dir}/${n}.jpg`);
      out[n] = { w: W, h, marks: await Promise.all(marks.map(async m => { const [l, side, dx = 0, dy = 0] = Array.isArray(m) ? m : [m, 'l'] as const, b = (await l.first().boundingBox())!; return [side === 'r' ? b.x + b.width : side === 'c' ? b.x + b.width / 2 : b.x, side === 't' ? b.y : b.y + b.height / 2].map((v, i) => Math.round(v + [dx, dy][i]! - [0, y][i]!)) as [number, number]; })) };
    };
    const far = lang === 'en' ? ['r', 14] as const : ['l', -14] as const; // 英文字长，左边没有空位放号码，改放右边
    const tall = (p: Page, h: number) => p.setViewportSize({ width: W, height: h });

    // ---------- 虚构的人与账目 ----------
    const [an, ming, mei, qiang] = await Promise.all(['me', 'two', 'three', 'four'].map((l, i) => reg('guide-' + l, D0.people[i]!))) as [User, User, User, User];
    const G = (await api(an, '/groups', { name: D0.trip, base: P.base, start_date: '2026-12-24', end_date: '2026-12-27', rates: { [P.cur]: P.rate } })).id as number, g = `/groups/${G}`, room = encodeURIComponent('g:' + G);
    await api(an, g + '/invites'); const tok = (await get(an, g + '/invites'))[0].qr_token; for (const c of [ming, mei, qiang]) await api(c, '/join/' + tok, {});
    const kid = (await api(an, g + '/wards', { name: D0.kid, guardian_id: an.uid })).id as number, all = [an.uid, ming.uid, mei.uid, qiang.uid, kid];
    await api(an, `${g}/members/${ming.uid}`, { can_expenses: true }, 'put'); let k = 0; const spend = (c: User, title: string, amount: string, day: number, users: number[], more = {}) => api(c, g + '/expenses', { title, amount, currency: P.cur, date: '2026-12-' + day, payer_id: c.uid, users, client_key: 'g' + k++, ...more });
    await spend(ming, I.ride, $.ride, 24, all); await spend(an, I.stay, $.stay, 24, all); await spend(mei, I.dinner, $.dinner, 25, all); await spend(ming, I.massage, $.massage, 25, [ming.uid, mei.uid]); await spend(an, I.snacks, '', 25, all);
    await spend(an, I.coffee, $.coffee, 26, [an.uid, mei.uid, qiang.uid]); await spend(qiang, I.tuk, $.tuk, 26, all); await spend(qiang, I.fruit, $.fruit, 26, [qiang.uid]);
    const pic = (s: string) => sharp(Buffer.from(s)).webp({ quality: 85 }).toBuffer(), VIEW = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#f7b267"/><stop offset="1" stop-color="#fde2c4"/></linearGradient></defs><rect width="900" height="600" fill="url(#a)"/><circle cx="640" cy="230" r="62" fill="#fff3d6"/><path d="M0 430L190 250 330 380 520 190 900 460V600H0z" fill="#7a8fb5"/><path d="M0 500L260 370 480 480 700 380 900 500V600H0z" fill="#3a5a94"/>${P.sight}</svg>`;
    const say = (c: User, body: string, more = {}) => api(c, `/rooms/${room}/messages`, { body, client_key: 'm' + k++, ...more }); const first = await say(mei, D0.chat[0]); await say(ming, D0.chat[1], { reply_to: first.id });
    await J(await ming.request.post(`${B}/api/rooms/${room}/image?w=900&h=600`, { headers: { Origin: B, 'content-type': 'image/webp' }, data: await pic(VIEW) })); await say(an, `@{${qiang.uid}} ${D0.chat[2]}`); await say(qiang, D0.chat[3]); await api(an, `/rooms/${room}/pins/${first.id}`, {}, 'put');
    for (const [i, kind] of (['stay', 'meet', 'food'] as const).entries()) await api(an, g + '/spots', { name: D0.spots[i], kind, note: '', lat: P.spots[i]![0], lng: P.spots[i]![1] });
    const small = (await api(an, '/circles', { users: [mei.uid, qiang.uid], name: D0.circle[0] })).id as number; await api(mei, `/rooms/${encodeURIComponent('s:' + small)}/messages`, { body: D0.circle[1], client_key: 's1' }); const dm = encodeURIComponent('d:' + [an.uid, ming.uid].sort((a, b) => a - b).join(':')); await api(ming, `/rooms/${dm}/messages`, { body: D0.dm, client_key: 'd1' });

    // ---------- 登录前 ----------
    { const p = await page(await ctx()); await tall(p, 1000); await p.goto(B); await p.click('.seg >> ' + T('注册')); await p.fill('[name=name]', D0.people[0]); await p.fill('[name=login]', D0.people[0].length > 2 ? 'ann' : 'xiaoan'); await p.fill('[name=password]', '12345678'); await p.evaluate(() => (document.activeElement as HTMLElement).blur()); await snap('register', p, p.locator('.auth .seg').first(), p.locator('.auth form'), [p.locator('[name=name]'), p.locator('[name=login]'), p.locator('[name=password]')]); }
    const p = await page(an); await tall(p, 1100); const go = async (u: string, wait: string) => { await p.goto(B + u); await p.waitForSelector(wait); };
    await go('/', '.list'); const hs = p.locator('main section'); await snap('home', p, p.locator('.top'), hs.nth(0), [[p.locator('.top .help'), 'c', -20], [p.locator('.top a.icon'), 'l', -2], [hs.nth(0).locator(T('加入')), 't', 4], [hs.nth(0).locator(T('建立团')), 't', 4]], [0, 14]); await snap('talks', p, hs.nth(1), hs.nth(1), [[hs.nth(1).locator('.btn').first(), 't', 4]]);
    // 建立团：汇率用固定的，不去问外面
    await p.route('**/api/rates/**', r => r.fulfill({ json: { rates: { [P.cur]: P.today }, updated: Date.now() } })); await p.click('main section >> ' + T('建立团')); await p.fill('dialog input >> nth=0', D0.trip); await p.fill('dialog input[type=date] >> nth=0', '2026-12-24'); await p.fill('dialog input[type=date] >> nth=1', '2026-12-27'); await p.selectOption('dialog label.f select', P.base); await p.click('dialog >> ' + T('加币别')); await p.selectOption('dialog .row select', P.cur); await p.waitForFunction(v => (document.querySelector('dialog .row input') as HTMLInputElement).value === v, String(P.today)); await p.evaluate(() => (document.activeElement as HTMLElement).blur());
    await snap('group', p, p.locator('dialog form label.f').first(), p.locator('dialog >> ' + T('加币别')), [[p.locator('dialog label.f input').first(), 'l', -8], [p.locator('dialog input[type=date]').nth(1), 'l', -8], [p.locator('dialog label.f select').first(), 'l', -8], [p.locator('dialog .row input').first(), 't']]);
    // 成员与邀请
    await go(`/g/${G}/members`, '.list'); await snap('members', p, p.locator('main .stack.lg > .row').first(), p.locator('main .list > *').nth(2), [[p.locator(T('邀请组员')), 't', 4], [p.locator(T('加代管成员')), 't', 4], [p.locator('.list .kid'), 'l', 40]], [10, 0]);
    await p.click(T('邀请组员')); await p.waitForSelector('.qr'); const fake = await QR.toDataURL(SITE, { margin: 2, width: 520 }); await p.evaluate(([u, q]) => { (document.querySelector('.qr') as HTMLImageElement).src = q!; (document.querySelector('dialog input[readonly]') as HTMLInputElement).value = u!; }, [`${SITE}/join/…`, fake]); await snap('invite', p, p.locator('.qr'), p.locator('dialog .btn.main'), [p.locator('.qr'), p.locator('dialog input[readonly]'), [p.locator('dialog .btn.main'), 't', 6]], [4, 14]);
    await go(`/g/${G}/members`, '.list'); await p.click(`.list >> text="${D0.people[2]}"`); await snap('perms', p, p.locator('dialog .card >> ' + T('权限')), p.locator('dialog .card').last(), [], [16, 6]); await p.click('dialog ' + L('关闭'));
    // 记账
    await go(`/g/${G}/expenses`, '.day'); await p.click(T('加一笔')); await p.fill('dialog input >> nth=0', I.tuk); await p.fill('dialog .amt input', $.tuk); await p.selectOption('dialog .amt select', P.cur); await p.evaluate(() => (document.activeElement as HTMLElement).blur());
    const D = p.locator('dialog'); await D.locator(T('全选')).click(); await snap('add', p, D.locator('label.f').first(), D.locator('.people'), [[D.locator('label.f input').first(), 'l', -8], [D.locator('.amt input'), 'l', -8], D.locator('.two select'), [D.locator('.people button').first(), 't', 6, 4]]);
    await D.locator('.seg >> ' + T('按比例')).click(); await D.locator(`[data-u="${kid}"]`).last().fill('0.5'); await p.evaluate(() => (document.activeElement as HTMLElement).blur()); await tall(p, 1300); await snap('split', p, D.locator('.seg'), D.locator(T('填份数或百分比都可以，例如大人 1、小孩 0.5。')), [], [10, 8]);
    // 账目页
    await tall(p, 1600); await go(`/g/${G}/expenses`, '.day'); const row = (t: string) => p.locator('.list > button', { has: p.locator(`h3:text-is("${t}")`) }), sum = p.locator('.sum'); await p.addStyleTag({ content: '.fab{display:none!important}' });
    await snap('sum', p, sum, sum, [[sum.locator('.big'), 'l', -11], [sum.locator(T('我付了')), 'l', -11], [sum.locator('text=' + t('我的份额')), 'l', -11], [sum.locator(T('全团花费')), 'l', -11]]);
    await snap('rows', p, p.locator('.day').first(), p.locator('main .list').first(), [[row(I.fruit).locator('.av'), 't', 3, 3], [row(I.fruit).locator('.small').last(), ...far], [row(I.tuk).locator('.small').last(), ...far]]);
    await row(I.tuk).click(); await p.waitForSelector('dialog .card'); await p.waitForTimeout(300); await snap('detail', p, D.locator('.card').first(), D.locator('.card').first(), [], [8, 8]);
    // 结算
    await go(`/g/${G}/settle`, '.totals'); const S = p.locator('main .stack.lg > section'); await snap('settle', p, S.nth(0), S.nth(0), [[S.nth(0).locator(T('登记还款')), 't', 4], [S.nth(0).locator('.btn.main').first(), 't', 2]]); const paid = S.nth(1).locator('.parts span'), [u, v] = await Promise.all([0, 1].map(i => paid.nth(i).boundingBox())); await snap('totals', p, S.nth(1), S.nth(1), [[S.nth(1).locator('.net').nth(0), ...far], u!.y === v!.y ? [paid.nth(0), 'c', 0, 18] : [paid.nth(0), 'r', 14], [S.nth(1).locator('.kid'), 'l', 44]]);
    await p.click(T('登记还款')); await D.locator('.two select').nth(0).selectOption({ label: D0.people[3] }); await D.locator('.two select').nth(1).selectOption({ label: D0.people[0] }); await D.locator('.amt input').fill(P.repay); await p.evaluate(() => (document.activeElement as HTMLElement).blur()); await snap('repay', p, D.locator('.two').first(), D.locator(T('转账截图或照片（可不加）')), [D.locator('.two select').nth(0), D.locator('.two select').nth(1), D.locator('.amt input')], [10, 6]);
    // 聊天
    await tall(p, 730); await go(`/g/${G}/chat`, '.msgs .msg'); await p.addStyleTag({ content: '.pic img{height:104px!important;width:240px!important}' }); await p.waitForSelector('.pinbar'); await p.waitForTimeout(500);
    await snap('chat', p, p.locator('.pinbar'), p.locator('.composer'), [[p.locator('.pinbar .btn'), 't', 4], [p.locator('.msg .dots').nth(1), 'c', -22], [p.locator('.composer ' + L('录语音讯息')), 'c', 0, -20], [p.locator('.composer label.icon'), 'c', 0, -20], [p.locator('.composer .ask-all'), 'c', 0, -20]], [6, 8]);
    // 投票、行程、锁团
    { const m = await api(an, `/rooms/${room}/polls`, { ask: D0.poll[0], options: D0.poll.slice(1), ends_at: Date.now() + 2 * 864e5 }), v = (c: User, i: number) => api(c, `/rooms/${room}/polls/${m.id}/vote`, { picks: [i] }, 'put'); await v(ming, 1); await v(mei, 1); await v(qiang, 0); await v(an, 1); await p.waitForSelector('.poll .on'); await p.waitForTimeout(400); const q = p.locator('.poll'); await snap('poll', p, q, q, [[q.locator('.opt').first(), 'l', -10], [q.locator('.votes'), 'l', 14]], [8, 8]); }
    await api(an, g + '/about', { about: D0.plan[0] }, 'put'); const market = (await get(an, g)).group.spots.at(-1).id; for (const x of [{ title: D0.plan[1], day: '2026-12-24', time: '15:00' }, { title: D0.plan[2], note: D0.plan[3], day: '2026-12-25', time: '09:30' }, { title: D0.spots[2], day: '2026-12-25', time: '18:00', spot_id: market }]) await api(an, g + '/plans', x);
    await tall(p, 1000); await go(`/g/${G}/plan`, '.planday'); await p.addStyleTag({ content: '.fab{display:none!important}' }); await snap('plan', p, p.locator('.trip'), p.locator('.planday').nth(1), [[p.locator('.trip h2'), 'l', -14], [p.locator('.planday .day .icon').first(), 'l', -4], [p.locator('.planday').nth(1).locator('.list button').first(), 'l', -2, -14]], [8, 10]);
    await p.click(L('团的设定')); await snap('lock', p, D.locator('.lock'), D.locator('.lock'), [], [8, 8]); await p.click('dialog ' + L('关闭'));
    // 锁团后有人说已经还了；拍完就撤回、解锁
    { await api(an, g + '/lock', { on: true }, 'put'); const d = (await get(an, g)).transfers.find((x: { to: number }) => x.to === an.uid), c = [ming, mei, qiang].find(u => u.uid === d.from)!; await api(c, g + '/expenses', { kind: 'transfer', title: '', amount: String(d.amount / 10 ** decimals(P.base)), currency: P.base, date: '2026-12-28', time: '20:15:00', payer_id: c.uid, users: [an.uid], client_key: 't0' }); await go(`/g/${G}/settle`, '.asked'); await snap('confirm', p, p.locator('.asked'), p.locator('.asked'), [[p.locator('.asked .btn'), 't', 4]], [8, 10]); const e = (await get(an, g)).expenses.find((x: { confirm_by: number }) => x.confirm_by); await J(await c.request.delete(`${B}/api${g}/expenses/${e.id}`, { headers: { Origin: B } })); await api(an, g + '/lock', { on: false }, 'put'); }
    // 地图：只在这里看一次真的地图，图上要留着来源
    await tall(p, 780); for (const [i, c] of [ming, mei].entries()) await api(c, g + '/place', { minutes: 60, lat: P.friends[i]![0], lng: P.friends[i]![1], acc: 15 }, 'put');
    await go(`/g/${G}/map`, '.maptop'); await p.waitForSelector('.leaflet-tile-loaded'); await p.waitForLoadState('networkidle'); await p.waitForTimeout(800); await snap('map', p, p.locator('.sharing'), p.locator('.maptop'), [[p.locator('.sharing .btn.main'), 't', 8], [p.locator('.mapbtns .btn').first(), 't', 4], [p.locator('.pinned').last(), 'r', 8]]);
    // 记录、没有网络、设定
    await spend(mei, I.rice, $.rice, 26, all); { const x = (await get(an, g)).expenses.find((e: { title: string }) => e.title === I.tuk); await api(ming, `${g}/expenses/${x.id}`, { ...x, amount: P.fixed }, 'put'); } await api(qiang, g + '/expenses', { kind: 'transfer', title: '', amount: P.repay, currency: P.base, date: '2026-12-26', time: '20:15:00', payer_id: qiang.uid, users: [an.uid], client_key: 't1' });
    await go(`/g/${G}/activity`, '.tl li'); await snap('activity', p, p.locator('.tl li').first(), p.locator('.tl li').nth(1), [], [6, -4]);
    await go(`/g/${G}/expenses`, '.day'); await an.setOffline(true); await p.click(T('加一笔')); await p.fill('dialog input >> nth=0', I.ferry); await p.fill('dialog .amt input', $.ferry); await p.selectOption('dialog .amt select', P.cur); await p.click('dialog form .btn.main'); await p.waitForSelector('.syncbar >> ' + T('查看')); await p.addStyleTag({ content: '.fab{display:none!important}' }); await snap('offline', p, p.locator('.syncbar'), p.locator('.syncbar'), [], [8, 8]); await snap('waiting', p, row(I.ferry), row(I.ferry), [], [0, 0]); await an.setOffline(false); await p.waitForSelector('.syncbar', { state: 'detached' });
    await p.click(L('团的设定')); await snap('notify', p, D.locator('.card').first().locator('h3'), D.locator('.card').first().locator('.check'), [], [16, 2]);
    await tall(p, 2400); await go('/me', 'form'); const card = (k: string) => p.locator('main .card', { has: p.locator(`h2:text-is("${t(k)}")`) }); await snap('look', p, card('语言'), card('时间显示'), []);
  } catch (e) { for (const [i, q] of br.contexts().flatMap(c => c.pages()).entries()) await q.screenshot({ path: `${dir}/失败-${i}.png` }).catch(() => {}); throw e; } finally { await br.close(); await back.stop(); }
  if (errs.length) throw new Error(errs.join('\n')); fs.writeFileSync(dir + '/shots.json', JSON.stringify(out)); return out;
}
