import type { BrowserContext, Page } from 'playwright-core';
import { launch } from './watch.ts';
import fs from 'node:fs';
// The whole flow: signing up, a new trip, inviting, expenses for nine people, editing, settling, chat, voice, direct messages (phone + computer)
const [,,port,out]=process.argv,B=process.env.BASE||'http://localhost:'+port;
const br=await launch('--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required');
const errs:string[]=[]; const watch=(p:Page,n:string)=>{p.on('pageerror',e=>errs.push(n+' '+e.message));p.on('console',m=>m.type()==='error'&&errs.push(n+' '+m.text()))};
const phone={viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,permissions:['microphone','notifications','clipboard-read','clipboard-write'],locale:'en-US',timezoneId:'Asia/Kuala_Lumpur'};
const A=await br.newContext(phone), a=await A.newPage(); a.setDefaultTimeout(6000); watch(a,'A');
const shot=(p:Page,n:string)=>p.screenshot({path:`${out}/${n}.png`});
const wide=async(p:Page,n:string)=>{const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth); if(o>0) errs.push(`overflow ${n} ${o}`)};
await a.goto(B); await a.click('text=Sign up'); await shot(a,'01-auth');
await a.fill('[name=name]','Cara Ong'); await a.fill('[name=login]','caraong'); await a.fill('[name=password]','tabi-kaki-1'); await a.click('button.main');
await a.waitForSelector('h2:text-is("Notifications")'); await a.fill('.v','+60 12-345 6789'); await a.click('text=Add contact detail'); await a.locator('.t').nth(1).selectOption('wechat'); await a.locator('.v').nth(1).fill('caraong_wx'); await a.locator('form').first().locator('button.main').click(); await a.waitForSelector('text=Saved');
await shot(a,'02-me'); await wide(a,'me');
await a.click('.back'); await a.click('main >> text=New trip'); await a.fill('dialog input[placeholder^="e.g."]','Hat Yai trip'); await a.locator('dialog input[type=date]').nth(0).fill('2026-12-25'); await a.locator('dialog input[type=date]').nth(1).fill('2026-12-27'); await a.click('text=Add currency'); await a.locator('dialog [aria-label="Currency"]').selectOption('THB'); await a.waitForFunction(()=>+document.querySelector<HTMLInputElement>('dialog [aria-label="Exchange rate"]')!.value>0); console.log('auto THB', await a.inputValue('dialog [aria-label="Exchange rate"]')); await a.fill('dialog [aria-label="Exchange rate"]','8.15'); await shot(a,'03-create'); await a.locator('dialog button.main').click();
await a.waitForSelector('text=Add');
await a.click('.tabs >> text=Members'); await a.click('text=Invite people'); await a.waitForSelector('.qr'); await a.waitForTimeout(400); await shot(a,'04-invite');
const link=await a.inputValue('[aria-label="Invitation link"]'); await a.click('dialog [aria-label="Close"]');
// The others sign up and join through the API
const names=['Amy Tan','Ben Lim','Jing','Dan Goh','Eve Koh','Finn Goh','Gina Ho','Hugo Yeo'], cs:(BrowserContext&{p?:Page})[]=[];
for(const [i,n] of names.entries()){const c:BrowserContext&{p?:Page}=await br.newContext(i==6?{viewport:{width:1280,height:800},permissions:['notifications'],locale:'en-US',timezoneId:'Asia/Kuala_Lumpur'}:{});cs.push(c);
 if(i==6){const p=await c.newPage();p.setDefaultTimeout(6000);watch(p,'HK');await p.goto(link);await p.fill('[name=name]',n);await p.fill('[name=login]','ginaho');await p.fill('[name=password]','tabi-kaki-1');await shot(p,'05-join');await p.click('button.main');await p.waitForSelector('text=Add');c.p=p;}
 else {await c.request.post(B+'/api/register',{data:{login:'u-'+i,name:n,password:'tabi-kaki-1'}});await c.request.post(B+'/api/join/'+link.split('/').pop(),{data:{}});}}
await a.waitForSelector('text=9 members'); await shot(a,'06-members'); await wide(a,'members');
await a.locator('.list button:has-text("Gina Ho")').click(); await a.click('text=Manage everyone’s expenses and rates'); await a.waitForSelector('text=Permissions updated'); await shot(a,'07-perm'); await a.click('dialog [aria-label="Close"]');
await a.click('.tabs >> text=Expenses');
const add=async(t:string,amt:string,cur:string,date:string,who:'all'|string[],place:string)=>{await a.click('.fab');await a.fill('dialog input[placeholder^="e.g."]',t);if(amt)await a.fill('dialog input[inputmode=decimal]',amt);await a.locator('dialog .amt select').selectOption(cur);await a.locator('dialog input[type=date]').fill(date);await a.fill('dialog [list=places]',place);
 if(who==='all')await a.click('dialog >> text=Select all');else{await a.click('dialog >> text=Clear');for(const w of who)await a.locator('.people button',{hasText:w}).click();}
 if(t==='Big Insurance')await shot(a,'08-add'); await a.click('dialog button[type=submit], dialog form>button.main');await a.waitForSelector('dialog',{state:'detached'});await a.waitForSelector(`h3:text-is("${t}")`);};
await add('Physical Simcard','29.64','MYR','2026-12-24',['Amy Tan','Ben Lim','Dan Goh','Hugo Yeo'],'Malaysia');
await add('eSim','41.24','MYR','2026-12-24',['Cara Ong','Jing','Eve Koh','Gina Ho'],'Malaysia');
await add('Small Insurance','120','MYR','2026-12-24',['Dan Goh','Eve Koh','Finn Goh'],'Malaysia');
await add('Big Insurance','277.9','MYR','2026-12-24',['Amy Tan','Ben Lim','Cara Ong','Jing','Gina Ho','Hugo Yeo'],'Malaysia');
await add('SP → Padang Besar train','','MYR','2026-12-25','all','Malaysia');
await add('Pork leg rice','1630','THB','2026-12-25','all','Hat Yai');
await a.evaluate(()=>scrollTo(0,0)); await a.waitForTimeout(300); await shot(a,'09-expenses'); await wide(a,'expenses');
const hk=cs[6].p!; await hk.waitForSelector('text=Pork leg rice'); await hk.click('button:has-text("Pork leg rice")'); await hk.click('dialog >> text=Edit'); await hk.fill('dialog input[inputmode=decimal]','1500'); await hk.click('dialog form>button.main'); await hk.waitForSelector('text=฿ 1,500.00'); await hk.waitForTimeout(300); await shot(hk,'10-desktop'); for (const [b, q] of [['Join', 'dialog input'], ['New trip', 'dialog input[placeholder^="e.g."]']]) { await hk.click(`.side button:text-is("${b}")`); await hk.waitForSelector(q); await hk.click('dialog [aria-label="Close"]'); await hk.waitForSelector('dialog', { state: 'detached' }); } // The two buttons at the top of the side bar
await a.waitForSelector('text=฿ 1,500.00');
await a.click('button:has-text("Pork leg rice")'); await a.waitForSelector('dialog .tl li'); await a.waitForTimeout(300); await shot(a,'11-detail'); await a.click('dialog [aria-label="Close"]');
await a.click('.tabs >> text=Settle up'); await a.waitForSelector('text=Fewest payments'); await shot(a,'12-settle'); await wide(a,'settle'); await a.locator('button:text-is("Paid")').first().click(); await a.click('dialog form>button.main'); await a.waitForSelector('text=Repayments');
await a.click('.tabs >> text=Chat'); await a.fill('textarea','Hi everyone! Meet at the station at 7 tomorrow'); await a.click('[aria-label="Send"]'); await a.waitForSelector('.bub');
await hk.waitForSelector('.tabs .badge'); await hk.click('.tabs >> text=Chat'); await hk.waitForSelector('text=station at 7'); await hk.fill('textarea','Got it'); await hk.press('textarea','Enter');
await a.waitForSelector('.bub:text-is("Got it")'); await a.click('[aria-label="Record a voice message"]'); await a.waitForTimeout(2300); await shot(a,'13-rec'); await a.click('.composer button.main'); await a.waitForSelector('.voice'); await hk.waitForSelector('.voice'); await hk.click('.voice'); await hk.waitForTimeout(700);
console.log('voice playing:',await hk.evaluate(()=>document.querySelector('.voice path')!.getAttribute('d')==='M8 5v14M16 5v14')); await shot(a,'14-chat'); await shot(hk,'15-chat-desktop'); await wide(a,'chat');
await a.click('.tabs >> text=History'); await a.waitForSelector('.tl li'); await shot(a,'16-activity'); await wide(a,'activity'); await hk.click('.tabs >> text=History'); await hk.waitForSelector('.tl li'); await shot(hk,'17-activity-desktop');
await hk.click('.tabs >> text=Members'); await hk.locator('.list button').first().click(); await shot(hk,'18-contact'); await hk.click('dialog >> text=Direct messages'); await hk.fill('textarea','I paid for dinner'); await hk.press('textarea','Enter'); await hk.waitForSelector('.bub');
await a.click('.back'); await a.waitForSelector('text=I paid for dinner'); await shot(a,'19-home');
const dl=a; await a.click('.main .list a:has-text("Hat Yai trip")'); await a.click('.tabs >> text=Members'); const [d]=await Promise.all([a.waitForEvent('download'),a.click('text=Download contacts')]); console.log(fs.readFileSync(await d.path(),'utf8').split('END:VCARD')[0]);
await hk.goto(B+'/me'); if(0) await hk.waitForSelector('text=Turn on for this device'); //
await a.emulateMedia({colorScheme:'dark'}); await a.click('.tabs >> text=Expenses'); await a.waitForSelector('.fab'); await shot(a,'20-dark');
const real=errs.filter(e=>!/401/.test(e)); console.log('ERRORS',real); await br.close(); if(real.length)process.exit(1);
