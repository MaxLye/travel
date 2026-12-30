import type { APIResponse } from 'playwright-core';
import { launch, watch } from './watch.ts';
import type { Expense, Member } from '../../shared/types.ts';
declare global { interface Window { toasts: string[] } }
// 同步的边缘情况：送到了却没收到回应、两个分页同时改、某一笔一直失败、离线时权限被收回、另一个分页换了账号
const [, , port, out] = process.argv, B = process.env.BASE || 'http://localhost:' + port, br = await launch(), errs: string[] = [], all: string[] = [];
const eq = (n: string, a: unknown, b: unknown) => { if (a !== b) errs.push(`${n}：${a}，要 ${b}`); }, J = async (r: Promise<APIResponse>) => { const x = await r; if (!x.ok()) throw new Error(`${x.url()} ${x.status()} ${await x.text()}`); return x.json(); };
const A = await br.newContext({ viewport: { width: 1200, height: 800 }, locale: 'zh-CN' }), C = await br.newContext(), open = async () => { const p = await A.newPage(); p.setDefaultTimeout(6000); watch(p, all, 'A'); return p; }, p = await open();
const row = (t: string, q = p) => q.locator('main .list button', { has: q.locator(`h3:text-is("${t}")`) }), gone = (q = p) => q.waitForSelector('dialog', { state: 'detached' }), synced = (q = p) => q.waitForSelector('.syncbar', { state: 'detached', timeout: 9000 });
const rename = async (from: string, to: string, q = p) => { await row(from, q).click(); await q.click('dialog >> button:text-is("修改")'); await q.fill('dialog input[placeholder^="例如"]', to); await q.click('dialog form>button.main'); }, del = async (t: string, q = p) => { await row(t, q).click(); await q.click('dialog >> button:text-is("删除")'); await q.locator('dialog button:text-is("删除")').last().click(); await gone(q); };
const create = async (t: string) => { await p.click('.fab'); await p.click('dialog >> text=全选'); await p.fill('dialog input[placeholder^="例如"]', t); await p.fill('dialog .amt input', '10'); await p.click('dialog form>button.main'); await gone(); };
// 后端收到了，但回应在半路不见，接着就断线
const lose = async (method: string, act: () => Promise<void>) => { let n = 0; await A.route('**/api/groups/*/expenses{,/*}', async r => { if (r.request().method() !== method) return r.continue(); if (!n++) await r.fetch(); await A.setOffline(true); return r.abort(); }); await act(); await p.waitForSelector('.syncbar:has-text("离线中")'); eq('真的送到过', n > 0, true); await A.unroute('**/api/groups/*/expenses{,/*}'); };
try {
  await J(A.request.post(B + '/api/register', { data: { login: 'syn-a', name: 'Cara', password: 'tabi-kaki-1' } })); await J(C.request.post(B + '/api/register', { data: { login: 'syn-b', name: 'Dan', password: 'tabi-kaki-1' } }));
  const { id: G } = await J(C.request.post(B + '/api/groups', { data: { name: '合艾', base: 'MYR', end_date: '2026-12-31', rates: {} } })), U = `${B}/api/groups/${G}`; await J(C.request.post(U + '/invites', { data: {} })); await J(A.request.post(`${B}/api/join/${(await J(C.request.get(U + '/invites')))[0].link_token}`, { data: {} }));
  const ms: Member[] = (await J(A.request.get(U))).members, a = ms.find(m => m.name === 'Cara')!.id, d = ms.find(m => m.name === 'Dan')!.id, perm = (v: boolean) => J(C.request.put(`${U}/members/${a}`, { data: { can_expenses: v, can_members: false } })); await perm(true);
  const add = (title: string, payer = a) => J(C.request.post(U + '/expenses', { data: { title, amount: '10', currency: 'MYR', date: '2026-12-24', payer_id: payer, users: [a, d], client_key: title } })), titles = async (): Promise<string> => (await J(C.request.get(U))).expenses.map((e: Expense) => e.title).sort().join(); for (const t of ['两页', '失败', '其他', '没权限']) await add(t, t === '没权限' ? d : a);
  await p.goto(`${B}/g/${G}`); await row('两页').waitFor(); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(1900);

  await lose('POST', () => create('新一')); await rename('新一', '新一改'); await gone(); await A.setOffline(false); await synced(); eq('回应不见后又改名', (await titles()).match(/新一[^,]*/g)!.join(), '新一改');
  await lose('POST', () => create('新二')); await del('新二'); await A.setOffline(false); await synced(); eq('回应不见后又删掉', /新二/.test(await titles()), false); eq('画面也没有', await row('新二').count(), 0);
  await lose('PUT', async () => { await rename('新一改', '新一再改'); await gone(); }); await del('新一再改'); await A.setOffline(false); await synced(); eq('自己改过再删，不算冲突', /新一/.test(await titles()), false);

  // 没有网络时每一页都打得开，不跳错误
  await A.setOffline(true); await p.evaluate(() => { window.toasts = []; new MutationObserver(() => { const t = document.querySelector<HTMLElement>('#toast')!.innerText.trim(); if (t) window.toasts.push(t); }).observe(document.querySelector('#toast')!, { childList: true, characterData: true, subtree: true }); });
  for (const [t, s] of [['结算', 'text=最少转账方式'], ['成员', 'text=Dan'], ['记录', '.tl li'], ['聊天', 'textarea'], ['账目', '.fab']]) { await p.click(`.tabs >> text=${t}`); await p.waitForSelector('main >> ' + s).catch(() => errs.push('离线打不开 ' + t)); } eq('离线没有错误讯息', (await p.evaluate(() => window.toasts)).join(), '');

  // 两个分页：一页正在补送，另一页又改同一笔，后改的要留下
  const q = await open(); await q.goto(`${B}/g/${G}`); await row('两页', q).waitFor(); await rename('两页', '第一页改'); await gone(); await row('第一页改', q).waitFor();
  let puts = 0; await A.route('**/api/groups/*/expenses/*', async r => { if (r.request().method() === 'PUT') { puts++; await new Promise(x => setTimeout(x, 900)); } return r.continue(); }); await row('第一页改', q).click(); await q.click('dialog >> button:text-is("修改")'); await q.fill('dialog input[placeholder^="例如"]', '第二页改');
  await A.setOffline(false); for (let i = 0; !puts && i < 60; i++) await p.waitForTimeout(100); await q.click('dialog form>button.main'); await gone(q); await synced(); await synced(q); await A.unroute('**/api/groups/*/expenses/*'); eq('后改的留下', (await titles()).match(/[^,]*页[^,]*/g)!.join(), '第二页改'); await row('第二页改').waitFor(); await q.close();

  // 某一笔一直失败，不能挡住后面的；离线时被收回权限的，要说明原因
  await A.setOffline(true); await rename('失败', '失败改'); await gone(); await rename('没权限', '没权限改'); await gone(); await rename('其他', '其他改'); await gone(); await perm(false); let bad = 0; const sent: string[] = [];
  await A.route('**/api/groups/*/expenses/*', r => { const x = r.request().method() === 'PUT' && /失败改|其他改/.exec(r.request().postData()!)?.[0]; if (x === '失败改' && ++bad < 3) return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"系统出错了"}' }); if (x) sent.push(x); return r.continue(); }); await A.setOffline(false);
  await p.waitForSelector('.syncbar:has-text("1 笔改动需要你决定")'); await p.click('.syncbar'); await p.waitForSelector('dialog >> text=你没有权限修改这笔账目'); await p.screenshot({ path: out + '/s-1-error.png' });
  await p.click('dialog .list>div:has-text("没权限改") >> button:text-is("放弃")'); await p.locator('dialog button:text-is("放弃")').last().click(); await synced(); await p.waitForTimeout(100); eq('最后都送到', await titles(), ['第二页改', '失败改', '其他改', '没权限'].sort().join()); eq('重试过', bad, 3); eq('失败的不挡后面的', sent.join(), '其他改,失败改'); await A.unroute('**/api/groups/*/expenses/*'); await p.locator('dialog .head button:last-child').click({ timeout: 500 }).catch(() => {}); await gone();

  // 另一个分页换了账号：这一页的改动不能记到别人名下
  const z = await open(); await z.goto(B + '/me'); await z.click('main >> button:text-is("登出")'); await z.waitForSelector('text=一起旅行，账目清清楚楚'); await J(A.request.post(B + '/api/register', { data: { login: 'syn-c', name: 'Eve', password: 'tabi-kaki-1' } }));
  await create('记错人').catch(() => {}); await p.waitForSelector('text=打不开这一页'); eq('没有记到别人名下', (await titles()).includes('记错人'), false); eq('画面换成新账号', await p.locator('text=第二页改').count(), 0);
  console.log('同步 完成');
} catch (e) { errs.push('ERR'); console.log('ERR', (e as Error).message.split('\n').slice(0, 5).join(' '), ((e as Error).stack!.match(/sync\.ts:\d+:\d+/) || '')[0]); await A.pages()[0]?.screenshot({ path: out + '/s-err.png' }).catch(() => {}); }
errs.push(...all.filter(x => !/WebSocket|ERR_INTERNET_DISCONNECTED|Failed to load/.test(x))); console.log('ERRORS', errs); await br.close(); if (errs.length) process.exit(1);
