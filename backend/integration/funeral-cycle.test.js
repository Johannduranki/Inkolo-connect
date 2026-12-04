import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import mysql from 'mysql2/promise';
import express from 'express';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isolatedStore,integrationDatabaseConfig} from './isolated-stores.js';
import {MysqlPlatformStore,writeSqlDocument} from '../src/mysql-platform-store.js';
import {CycleStore,cycleConfig} from '../src/cycle-pay.js';
import {FuneralCycleBilling,funeralPaymentTerms} from '../src/funeral-cycle-billing.js';
import {MysqlCycleBilling} from '../src/mysql-cycle-billing.js';
import {createCycleRouter} from '../src/cycle-api.js';
import {createFuneralApplicationRouter,submitFuneral} from '../src/funeral-applications.js';
import {churchState,churchApplication} from '../test/fixtures/church-funeral.js';
async function fixture(t,mode='live'){
 const store=await isolatedStore(t,CycleStore,'cycle'),state=churchState(),a=submitFuneral(state,'member',churchApplication());
 let time=new Date().toISOString();
 const config=()=>cycleConfig({CYCLE_ENABLED:'true',CYCLE_MODE:mode,CYCLE_LIVE_APPROVED:'true',CYCLE_PAYWALL_SECRET:'synthetic',CYCLE_NOTIFICATION_SECRET:'synthetic',CYCLE_PUBLIC_URL:'https://example.test'});
 const billing=new FuneralCycleBilling({store,readState:()=>state,updateState:fn=>fn(state),config,now:()=>time});
 const body=()=>({applicationId:a.id,communityId:a.communityId,amountCents:a.amountCents,previousPeriod:a.paidUntil||'',accepted:true,termsVersion:funeralPaymentTerms});
 const event=(r,extra={})=>({id:r.id,internalId:'synthetic-'+r.id,merchantAccount:'Duranki',status:'CHARGED',lineItem:{amount:r.amount_cents/100,currency:'ZAR'},transactions:[{type:'CHARGE',state:'APPROVED',amount:r.amount_cents/100,currency:'ZAR'}],...extra});
 const pay=async(r,extra={})=>{const raw=Buffer.from(JSON.stringify(event(r,extra)));await store.notify(raw,createHmac('sha256','synthetic').update(raw).digest('hex'),config());await billing.fulfil(r.id);};
 return {store,state,a,billing,body,config,event,pay,start:()=>billing.start('member',body()),setTime:v=>time=v};
}
test('one payment request per application/period, exact price, no automatic collection',async t=>{
 const f=await fixture(t),rows=await Promise.all([f.start(),f.start(),f.start()]);
 assert.equal(new Set(rows.map(r=>r.id)).size,1);assert.equal((await f.store.list()).length,1);
 const checkout=JSON.parse((await f.billing.checkout(rows[0].id,'member')).payload);
 assert.equal(checkout.price,'86.00');assert.match(checkout.flowCompletionUrl,/purpose=funeral-premium/);assert.equal(checkout.recurrence,undefined);
 await assert.rejects(f.billing.start('member',{...f.body(),amountCents:1}),{status:409});
 await assert.rejects(f.billing.checkout(rows[0].id,'other'),{status:404});
 assert.equal((await f.store.all('SELECT * FROM cycle_subscription')).length,0);
});
test('verified live callbacks apply once, preserve provider pending and allow only a later monthly payment',async t=>{
 const f=await fixture(t),r=await f.start();await f.pay(r);const until=f.a.paidUntil;
 await f.pay(r);assert.equal(f.a.paidUntil,until);assert.equal(f.a.paymentStatus,'cycle_paid');assert.equal(f.a.coverStatus,'pending_provider_confirmation');
 assert.equal(Object.keys(f.state.funeralPremiumReceipts).length,1);await assert.rejects(f.start(),{status:409});
 f.setTime(new Date(Date.parse(until)+1000).toISOString());const next=await f.start();assert.notEqual(next.id,r.id);
 assert.equal((await f.billing.details('member',f.a.id,f.a.communityId)).application.currentPeriod,until);
});
test('sandbox confirmations cannot mark real premiums paid or touch wallets',async t=>{
 const f=await fixture(t,'sandbox');f.state.wallets=[{balance:100}];const before=structuredClone(f.state.wallets);const r=await f.start();await f.pay(r);await f.pay(r);
 assert.equal(f.a.paymentStatus,'unpaid');assert.equal(f.a.paidUntil,undefined);assert.equal(f.a.sandboxPaymentStatus,'confirmed');assert.deepEqual(f.state.wallets,before);
});
test('cancelled application late payment and refund require review without activating cover',async t=>{
 const f=await fixture(t),r=await f.start();f.a.status='cancelled';await assert.rejects(f.billing.checkout(r.id,'member'),{status:404});await f.pay(r);
 assert.equal(f.a.paymentStatus,'review');assert.equal(f.a.paidUntil,undefined);assert.equal(f.a.status,'cancelled');
 const g=await fixture(t),payment=await g.start();await g.pay(payment);await g.pay(payment,{status:'REFUNDED'});
 assert.equal(g.a.paymentStatus,'review');assert.equal((await g.billing.details('member',g.a.id,g.a.communityId)).ready,false);
});
test('receipt survives SQL acknowledgement failure and retry does not advance premium twice',async t=>{
 const f=await fixture(t),r=await f.start(),run=f.store.run.bind(f.store);
 f.store.run=async(sql,...args)=>{if(sql.startsWith('INSERT INTO cycle_fulfilment'))throw Error('synthetic commit failure');return run(sql,...args);};
 await assert.rejects(f.pay(r),/synthetic/);const until=f.a.paidUntil;f.store.run=run;await f.billing.fulfil(r.id);
 assert.equal(f.a.paidUntil,until);assert.equal(Object.keys(f.state.funeralPremiumReceipts).length,1);
});
test('HTTP authentication, spoofed callbacks and wallet bypass are rejected; generic billing preserves funeral allocation',async t=>{
 const f=await fixture(t),app=express(),auth=(req,res,next)=>{if(!req.get('x-user'))return res.sendStatus(401);req.auth={sub:req.get('x-user')};next();};
 app.use('/api/cycle/notifications',express.raw({type:'application/json'}));app.use(express.json());
 const common={requireAuth:auth,resolveUser:async id=>f.state.users.find(u=>u.id===id),readState:()=>f.state,updateState:fn=>fn(f.state)};
 const generic=new MysqlCycleBilling({store:f.store,readState:common.readState,updateState:common.updateState,config:f.config});
 app.use('/api/cycle',createCycleRouter({...common,store:f.store,config:f.config,funeralBilling:f.billing,billing:generic}));
 app.use('/api/funeral-cover/member',createFuneralApplicationRouter(common));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>{server.closeAllConnections();server.close();});
 const call=(path,body,user='member',headers={})=>fetch('http://127.0.0.1:'+server.address().port+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','x-user':user,...headers},body:body?JSON.stringify(body):undefined});
 assert.equal((await call('/api/cycle/funeral?applicationId='+f.a.id,null,'')).status,401);
 assert.equal((await call('/api/funeral-cover/member/premium',{...f.body(),idempotencyKey:'synthetic'})).status,409);
 const r=await(await call('/api/cycle/funeral',f.body())).json();
 assert.equal((await call('/api/cycle/notifications',f.event(r),'',{'x-callback-signature':'bad'})).status,403);
 assert.equal(f.a.paymentStatus,'unpaid');
 const event=f.event(r),signature=createHmac('sha256','synthetic').update(JSON.stringify(event)).digest('hex');
 assert.equal((await call('/api/cycle/notifications',event,'',{'x-callback-signature':signature})).status,200);
 assert.equal(f.a.paymentStatus,'cycle_paid');assert.equal(f.a.coverStatus,'pending_provider_confirmation');
 assert.equal((await f.store.all('SELECT * FROM cycle_fulfilment')).length,1);
});
test('disabled configuration and revoked membership cannot create or checkout a request',async t=>{
 const f=await fixture(t);f.billing.config=()=>cycleConfig({});await assert.rejects(f.start(),{status:503});f.billing.config=f.config;
 const r=await f.start();f.state.memberCommunities=[];await assert.rejects(f.billing.checkout(r.id,'member'),{status:403});assert.equal((await f.store.list()).length,1);
});
test('submitted application and verified premium persist across MariaDB platform-store restarts',async t=>{
 const f=await fixture(t),pool=mysql.createPool(integrationDatabaseConfig()),id='funeral-test-'+randomUUID();
 let platform;
 t.after(async()=>{if(platform)await platform.close();assert.match(id,/^funeral-test-[a-f0-9-]+$/);await pool.execute('DELETE FROM duranki_platform_chunk WHERE document_id=?',[id]);await pool.execute('DELETE FROM duranki_platform_document WHERE id=?',[id]);await pool.end();});
 const c=await pool.getConnection();try{await c.beginTransaction();await writeSqlDocument(c,id,churchState(),0);await c.commit();}finally{c.release();}
 platform=new MysqlPlatformStore(pool,id);await platform.open();
 const application=await platform.update(s=>submitFuneral(s,'member',churchApplication()));
 const billing=new FuneralCycleBilling({store:f.store,config:f.config,readState:()=>platform.read(),updateState:fn=>platform.update(fn)});
 const request=await billing.start('member',{applicationId:application.id,communityId:application.communityId,amountCents:application.amountCents,accepted:true,previousPeriod:'',termsVersion:funeralPaymentTerms});
 const event=f.event(request),raw=Buffer.from(JSON.stringify(event));await f.store.notify(raw,createHmac('sha256','synthetic').update(raw).digest('hex'),f.config());await billing.fulfil(request.id);
 const before=structuredClone(platform.read()),until=before.funeralApplications[0].paidUntil;
 await platform.close();platform=new MysqlPlatformStore(pool,id);await platform.open();
 assert.deepEqual(platform.read(),before);await billing.fulfil(request.id);
 assert.equal(platform.read().funeralApplications[0].paidUntil,until);assert.equal(platform.read().funeralApplications[0].coverStatus,'pending_provider_confirmation');
 assert.equal(Object.keys(platform.read().funeralPremiumReceipts).length,1);assert.equal(platform.read().funeralApplications[0].beneficiary.contactNumber,'0990000102');
 assert.equal(platform.read().funeralApplications[0].beneficiary.idNumber,churchApplication().beneficiary.idNumber);
});
test('desktop and mobile complete the application and reach hosted checkout using synthetic accounts only',async t=>{
 const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({channel:'msedge',headless:true});t.after(()=>browser.close());
 const artifacts=fileURLToPath(new URL('../../../tmp/funeral-qa/',import.meta.url));await mkdir(artifacts,{recursive:true});
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const f=await fixture(t,'sandbox');f.state.funeralApplications=[];
  const app=express(),auth=(req,res,next)=>{if(req.get('authorization')!=='Bearer synthetic-session')return res.sendStatus(401);req.auth={sub:'member'};next();};
  app.use(express.json());const common={requireAuth:auth,resolveUser:async()=>f.state.users[0],readState:()=>f.state,updateState:fn=>fn(f.state)};
  app.get('/api/preferences/language',auth,(_req,res)=>res.json({language:'en'}));
  app.put('/api/preferences/language',auth,(req,res)=>res.json({language:req.body.language}));
  app.use('/api/funeral-cover/member',createFuneralApplicationRouter(common));
  app.use('/api/cycle',createCycleRouter({...common,store:f.store,config:f.config,funeralBilling:f.billing}));
  const publicDir=fileURLToPath(new URL('../../frontend/public/',import.meta.url));
  app.get('/dashboard/funeral-application',(_req,res)=>res.sendFile(path.join(publicDir,'funeral-application.html')));
  app.get('/payments/cycle',(_req,res)=>res.sendFile(path.join(publicDir,'cycle.html')));
  app.use(express.static(publicDir));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>{server.closeAllConnections();server.close();});
  const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await context.addInitScript(()=>sessionStorage.setItem('duranki_access_token','synthetic-session'));
  await context.route('https://sandbox.cyclepay.net/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<h1>Synthetic hosted checkout</h1>'}));
  await page.goto('http://127.0.0.1:'+server.address().port+'/dashboard/funeral-application?communityId=community-test');
  await page.locator('#application').waitFor({state:'visible'});
  const single=page.getByRole('radio',{name:'Single',exact:true}),family=page.getByRole('radio',{name:'Family',exact:true});
  assert(await single.isVisible());assert(await family.isVisible());assert(await single.isChecked());
  assert.deepEqual(await page.locator('#plan option').allTextContents(),['R20,000 / R54.00','R25,000 / R62.00','R30,000 / R70.00','R35,000 / R78.00']);
  await family.check();assert.equal(await page.locator('#plan option').first().textContent(),'R20,000 / R86.00');
  const language=page.getByRole('combobox',{name:'Language / Ulimi'});
  await language.selectOption('zu');await page.getByRole('radio',{name:'Umuntu oyedwa',exact:true}).waitFor();assert(await page.getByRole('radio',{name:'Umndeni',exact:true}).isChecked());
  assert.equal(await page.locator('#plan-label').textContent(),'Inani lomshwalense / inkokhelo yanyanga zonke');
  await language.selectOption('en');await family.waitFor();await page.locator('#plan').selectOption('church-family-35000');
  assert.match(await page.locator('#price').innerText(),/134.00/);assert.equal(await page.locator('#child-count option').count(),4);
  await page.locator('#applicant [data-field=telephoneNumber]').fill('0990000101');await page.locator('#applicant [data-field=address]').fill('1 Test Street');await page.locator('#applicant [data-field=city]').fill('Test City');
  await page.locator('#include-spouse').check();await page.locator('#spouse [data-field=firstName]').fill('Synthetic');await page.locator('#spouse [data-field=lastName]').fill('Spouse');await page.locator('#spouse [data-field=dateOfBirth]').fill('1992-01-01');
  await page.locator('#spouse [data-field=contactNumber]').fill('0990000103');
  await page.locator('#child-count').selectOption('3');
  const {child,syntheticId}=await import('../test/fixtures/church-funeral.js');
  for(let i=0;i<3;i++){
   const row=page.locator('#children>div').nth(i);await row.locator('[data-field=firstName]').fill('Synthetic');await row.locator('[data-field=lastName]').fill('Child '+i);
   if(i===0)await row.locator('[data-field=idNumber]').fill(syntheticId(child().dateOfBirth));else await row.locator('[data-field=dateOfBirth]').fill(child().dateOfBirth);
  }
  const beneficiary=churchApplication().beneficiary,beneficiaryId=page.getByLabel('Beneficiary ID number',{exact:true});
  assert(await beneficiaryId.evaluate(input=>input.validity.valueMissing));
  await beneficiaryId.fill('1234567890123');assert(!(await beneficiaryId.evaluate(input=>input.checkValidity())));
  for(const [key,value]of Object.entries(beneficiary))await page.locator('#beneficiary [data-field='+key+']').fill(value);
  await page.screenshot({path:path.join(artifacts,'application-'+viewport.width+'.png'),fullPage:true});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#accepted').check();await page.locator('#submit').click();await page.locator('#review-application').waitFor({state:'visible'});
  const review=await page.locator('#review-details').innerText();assert(!review.includes(beneficiary.idNumber));assert(review.includes('*********'+beneficiary.idNumber.slice(-4)));
  await page.locator('#edit').click();assert.equal(await page.locator('#children>div').count(),3);await page.locator('#submit').click();
  await page.locator('#confirm-submit').click();await page.waitForURL('**/payments/cycle?**');await page.locator('#funeral-plan').filter({hasText:'Family R35000'}).waitFor();
  assert.equal(f.state.funeralApplications.length,1);const saved=f.state.funeralApplications[0];assert.equal(saved.children.length,3);assert.equal(saved.children[0].dateOfBirth,child().dateOfBirth);assert.equal(saved.paymentStatus,'unpaid');
  await page.reload();await page.locator('#funeral-pay:not([disabled])').waitFor();await page.screenshot({path:path.join(artifacts,'payment-'+viewport.width+'.png'),fullPage:true});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#funeral-consent').check();await page.locator('#funeral-pay').click();await page.getByRole('heading',{name:'Synthetic hosted checkout'}).waitFor();
  const requests=await f.store.list();assert.equal(requests.length,1);assert.equal(requests[0].amount_cents,13400);
  assert.deepEqual(errors,[]);await context.close();
 }
});
