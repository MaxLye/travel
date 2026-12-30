import type { Page } from 'playwright-core';
import { launch, watch } from './watch.ts';
// 主题颜色：预设、自选、跟着账号走、深色模式
const [,,port,out]=process.argv,B=process.env.BASE||'http://localhost:'+port,br=await launch(),O={viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'zh-CN'};
const errs:string[]=[],c=await br.newContext(O),a=await c.newPage();a.setDefaultTimeout(6000);watch(a, errs);a.on('console',m=>m.type()==='error'&&!/401/.test(m.text())&&errs.push(m.text()));
const pri=(p:Page)=>p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--pri').trim()),shot=async(p:Page,n:string)=>{await p.waitForTimeout(200);await p.screenshot({path:`${out}/t-${n}.png`})};
try{
await a.goto(B);await a.waitForSelector('text=注册');await shot(a,'1-auth');
await c.request.post(B+'/api/register',{data:{login:'ttt',name:'Cara Ong',password:'tabi-kaki-1'}});const J=async(u:string,d:object)=>(await c.request.post(B+'/api'+u,{data:d})).json();
const {id}=await J('/groups',{name:'泰国合艾游',base:'MYR',rates:{THB:8.15},start_date:'2026-12-25',end_date:'2026-12-27'});const me=(await(await c.request.get(B+'/api/me')).json()).user.id;const k=(await J(`/groups/${id}/wards`,{name:'Finn Goh',guardian_id:me})).id;
for(const [t,m,d] of [['火车票','120','2026-12-25'],['保险','277.9','2026-12-24']])await J(`/groups/${id}/expenses`,{title:t,amount:m,currency:'MYR',date:d,payer_id:me,users:[me,k],client_key:t});
await a.goto(`${B}/g/${id}`);await a.waitForSelector('.sum');console.log('预设',await pri(a));await shot(a,'2-home');
// 底部功能列：每一页都只有目前那个有底块，而且和背景分得出来（深浅色都要，对比至少 3）
for(const m of ['dark','light'] as const){await a.emulateMedia({colorScheme:m});for(const t of ['结算','聊天','成员','记录','账目']){await a.click(`.tabs >> text=${t}`);await a.waitForSelector(`.tabs a.on:has-text("${t}")`);
const r=await a.evaluate(()=>{const rgb=(c:string)=>c.match(/[\d.]+/g)!.map(Number),lum=(c:string)=>{const [r,g,b]=rgb(c).map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b},bg=getComputedStyle(document.querySelector('.tabs')!).backgroundColor,k=(c:string)=>{const x=lum(c),y=lum(bg);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)},on=[...document.querySelectorAll<HTMLElement>('.tabs a')].filter(e=>rgb(getComputedStyle(e.querySelector('.i')!).backgroundColor)[3]!==0);return [on.map(e=>e.innerText.trim()).join(),on[0]?k(getComputedStyle(on[0].querySelector('.i')!).backgroundColor):0] as const});
if(!r[0].startsWith(t)||r[0].includes(',')||r[1]<3)errs.push(`功能列 ${m} ${t}：${r}`)}await shot(a,'2-tabs-'+m)}
console.log('功能列检查完');
await a.goto(B+'/me');await a.waitForSelector('text=主题颜色');await a.locator('.sw').scrollIntoViewIfNeeded();await a.click('.sw >> text=玫红');await a.waitForFunction(()=>document.querySelector('.sw .on')?.textContent==='玫红');console.log('玫红',await pri(a));await shot(a,'3-me');
await a.goto(`${B}/g/${id}`);await a.waitForSelector('.sum');await shot(a,'4-rose');
await a.goto(B+'/me');await a.waitForSelector('.sw');await a.locator('.sw input').fill('#ffe600');await a.waitForTimeout(400);console.log('自选亮黄→',await pri(a));await a.goto(`${B}/g/${id}`);await a.waitForSelector('.sum');await shot(a,'5-yellow');
// 另一台装置（电脑）登录会跟着
const d=await br.newContext({viewport:{width:1280,height:800},locale:'zh-CN',colorScheme:'dark'}),p=await d.newPage();p.setDefaultTimeout(6000);await d.request.post(B+'/api/login',{data:{login:'ttt',password:'tabi-kaki-1'}});await p.goto(`${B}/g/${id}`);await p.waitForSelector('.sum');console.log('另一台深色',await pri(p));
await c.request.put(B+'/api/me/theme',{data:{theme:null}});await p.reload();await p.waitForSelector('.sum');await p.waitForTimeout(200);await shot(p,'6-dark-desktop');await p.emulateMedia({colorScheme:'light'});await p.waitForTimeout(200);console.log('切回浅色',await pri(p));await shot(p,'7-desktop');
const q=await br.newContext(O),r=await q.newPage();await r.goto(B);console.log('未登录',await pri(r));
}catch(e){errs.push('ERR');console.log('ERR',(e as Error).message.split('\n').slice(0,3).join(' '))}
console.log('ERRORS',errs);await br.close();if(errs.length)process.exit(1);
