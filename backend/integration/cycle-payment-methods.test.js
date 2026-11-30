import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {isolatedStore} from './isolated-stores.js';
import {MysqlCycleStore} from '../src/mysql-cycle-store.js';
import {CyclePaymentMethods,cardSettings,cardTerms} from '../src/cycle-payment-methods.js';
import {cycleConfig} from '../src/cycle-pay.js';
import {encrypt,decrypt} from '../src/cycle-billing.js';
import {createCycleRouter} from '../src/cycle-api.js';
import express from 'express';
import {MysqlCycleBilling} from '../src/mysql-cycle-billing.js';

async function fixture(t){
  const store=await isolatedStore(t,MysqlCycleStore,'cycle'),calls=[];
  const env={CYCLE_ENABLED:'true',CYCLE_PAYWALL_SECRET:'test',CYCLE_NOTIFICATION_SECRET:'test',CYCLE_PUBLIC_URL:'https://example.test',CYCLE_CARDS_ENABLED:'true',CYCLE_CARDS_PROVIDER_VERIFIED:'true',CYCLE_RECURRING_ENABLED:'true',CYCLE_API_CALLER_NAME:'test',CYCLE_API_CALLER_PASSWORD:'test',CYCLE_API_BASE_URL:'https://sandbox.cyclepay.net/api/v3',CYCLE_PROFILE_ID_PATH:'paymentProfile.id',CYCLE_TOKEN_ENCRYPTION_KEY:'11'.repeat(32)};
  const methods=new CyclePaymentMethods({store,config:()=>cycleConfig(env),settings:()=>cardSettings(env),fetcher:async(url,options)=>{
    calls.push({url,options});
    const body=url.includes('/paymentprofiles/')?{id:url.split('/').at(-1),customer:{id:'member'},payment:{cardType:'Visa',last4:'4242',expirationDate:'12/2030'}}:{status:'AUTH_REVERSED'};
    return {ok:true,status:200,json:async()=>body};
  }});
  const start=(extra={})=>methods.start('member',{accepted:true,termsVersion:cardTerms,idempotencyKey:randomUUID(),...extra});
  const event=(setup,token='synthetic-profile')=>({id:setup.id,status:'AUTHORIZED',merchantAccount:'Duranki',customer:{id:'member'},lineItem:{currency:'ZAR',amount:1},paymentProfile:{id:token},transactions:[{type:'AUTHORIZE',state:'APPROVED',currency:'ZAR',amount:1}]});
  const notify=async value=>{const raw=Buffer.from(JSON.stringify(value));return methods.notify(raw,createHmac('sha256','test').update(raw).digest('hex'));};
  const add=async(token='synthetic-profile')=>{const s=await start();await notify(event(s,token));return (await methods.list('member')).cards.find(c=>c.state==='ACTIVE');};
  const sub=async(token='synthetic-profile')=>{const id=randomUUID();await store.run("INSERT INTO cycle_subscription(id,user_id,tenant_id,community_id,service_code,amount_cents,price_revision,price_snapshot,mode,state,consent_version,consented_at,created_at,token,paid_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",id,'member','tenant','community','community-membership',2500,1,'{}','sandbox','ACTIVE','test',methods.now(),methods.now(),encrypt(token,env.CYCLE_TOKEN_ENCRYPTION_KEY),'2030-01-01T00:00:00.000Z');return id;};
  return {store,methods,env,calls,start,event,notify,add,sub};
}

test('hosted setup requires consent, rejects PAN/CVV and binds identity; retries reuse one setup',async t=>{
  const f=await fixture(t),key=randomUUID();
  await assert.rejects(f.start({accepted:false}),{status:400});
  await assert.rejects(f.start({cardNumber:'synthetic'}),{status:400});
  const a=await f.start({idempotencyKey:key}),b=await f.start({idempotencyKey:key});assert.equal(a.id,b.id);
  const payload=JSON.parse(a.payload);assert.equal(payload.customerId,'member');assert.equal(payload.doFundsAuthOnly,true);assert.equal(payload.price,'1.00');assert.equal(f.calls.length,0);
  await assert.rejects(f.start(),{status:409});
});
test('card callbacks verify signature, customer, amount and approved authorisation',async t=>{
  const f=await fixture(t),s=await f.start(),e=f.event(s);
  await assert.rejects(f.methods.notify(Buffer.from(JSON.stringify(e)),'00'),{status:403});
  for(const change of [{customer:{id:'other'}},{merchantAccount:'other'},{lineItem:{currency:'ZAR',amount:2}},{transactions:[]}])await assert.rejects(f.notify({...e,...change}),{status:409});
  assert.equal(f.calls.length,0);assert.equal((await f.methods.list('member')).cards.length,0);
});
test('verified setup encrypts token, exposes masked details only and reverses once under concurrency',async t=>{
  const f=await fixture(t),s=await f.start(),e=f.event(s);
  await Promise.all([f.notify(e),f.notify(e)]);await f.notify(e);
  assert.equal(f.calls.filter(c=>c.options.method==='POST').length,1);
  const list=await f.methods.list('member');assert.equal(list.cards.length,1);assert.equal(list.cards[0].lastFour,'4242');assert.ok(!JSON.stringify(list).includes('synthetic-profile'));
  const row=await f.store.get('SELECT * FROM cycle_payment_method WHERE id=?',list.cards[0].id);assert.notEqual(row.token,'synthetic-profile');assert.equal(decrypt(row.token,f.env.CYCLE_TOKEN_ENCRYPTION_KEY),'synthetic-profile');
  assert.equal((await f.methods.list('other')).cards.length,0);
  await assert.rejects(f.methods.remove('other',row.id),{status:404});
});
test('removal cancels matching renewals, preserves paid access and retries provider failure safely',async t=>{
  const f=await fixture(t),card=await f.add(),id=await f.sub(),provider=f.methods.fetcher;
  f.methods.fetcher=async()=>{throw Error('synthetic timeout');};
  await assert.rejects(f.methods.remove('member',card.id));
  let row=await f.store.get('SELECT * FROM cycle_subscription WHERE id=?',id);assert.equal(row.token,null);assert.ok(row.cancelled_at);assert.equal(row.paid_until,'2030-01-01T00:00:00.000Z');
  assert.equal((await f.methods.list('member')).cards[0].state,'REMOVING');
  f.methods.fetcher=provider;await f.methods.remove('member',card.id);await f.methods.remove('member',card.id);
  assert.equal((await f.methods.list('member')).cards.length,0);assert.equal(f.calls.filter(c=>c.options.method==='DELETE').length,1);
});
test('replacement keeps consent and price, swaps only matching renewals and deletes old profile',async t=>{
  const f=await fixture(t),old=await f.add(),id=await f.sub(),s=await f.start({replaceId:old.id});
  assert.equal((await f.methods.list('member')).cards[0].state,'ACTIVE');
  await f.notify(f.event(s,'synthetic-replacement'));
  const row=await f.store.get('SELECT * FROM cycle_subscription WHERE id=?',id);
  assert.equal(decrypt(row.token,f.env.CYCLE_TOKEN_ENCRYPTION_KEY),'synthetic-replacement');assert.equal(row.cancelled_at,null);assert.equal(Number(row.amount_cents),2500);
  assert.equal((await f.methods.list('member')).cards.length,1);
});
test('uncertain reversal is not retried or activated, and failed replacement keeps old card',async t=>{
  const f=await fixture(t),old=await f.add(),s=await f.start({replaceId:old.id}),provider=f.methods.fetcher;
  let posts=0;f.methods.fetcher=async(u,o)=>{if(o.method==='POST'){posts++;throw Error('timeout');}return provider(u,o);};
  const e=f.event(s,'synthetic-replacement');await f.notify(e);await f.notify(e);
  assert.equal(posts,1);const list=await f.methods.list('member');assert.equal(list.cards[0].id,old.id);assert.equal(list.setups[0].state,'REVIEW');
});
test('mode gates prevent live requests and sandbox/live credentials cannot be mixed',async t=>{
  const f=await fixture(t);f.env.CYCLE_MODE='live';await assert.rejects(f.start(),{status:503});
  f.env.CYCLE_LIVE_APPROVED='true';await assert.rejects(f.start(),{status:503});assert.equal(f.calls.length,0);
});
test('provider profile ownership is verified before any reversal or card activation',async t=>{
  const f=await fixture(t),s=await f.start();
  f.methods.fetcher=async()=>({ok:true,json:async()=>({id:'synthetic-profile',customer:{id:'other'}})});
  await assert.rejects(f.notify(f.event(s)),{status:409});assert.equal((await f.methods.list('member')).cards.length,0);
});
test('late payment confirmation preserves paid access but cannot revive a removed card',async t=>{
  const f=await fixture(t),card=await f.add(),id=await f.sub();await f.methods.remove('member',card.id);
  const request=await f.store.create({userId:'member',tenantId:'tenant',communityId:'community',description:'Synthetic renewal',amountCents:2500,reference:randomUUID()},'test','sandbox');
  await f.store.run("UPDATE cycle_request SET status='CHARGED' WHERE id=?",request.id);
  await f.store.run('INSERT INTO cycle_intent VALUES(?,?,?,?,?,?)',request.id,'subscription',id,f.methods.now(),randomUUID(),'member');
  const billing=new MysqlCycleBilling({store:f.store,readState:()=>({}),updateState:()=>{},config:f.methods.config,settings:f.methods.settings});
  await billing.fulfil(request.id,{paymentProfile:{id:'synthetic-profile'}});
  const sub=await f.store.get('SELECT * FROM cycle_subscription WHERE id=?',id);
  assert.equal(sub.token,null);assert.equal(sub.state,'CANCELLED');assert.ok(sub.paid_until);
});
test('member removal during replacement prevents late activation of the replacement',async t=>{
  const f=await fixture(t),card=await f.add(),s=await f.start({replaceId:card.id});
  await f.methods.remove('member',card.id);await f.notify(f.event(s,'synthetic-new'));
  assert.equal((await f.methods.list('member')).cards.length,0);
});
test('HTTP routes require active account and cannot accept another member identity',async t=>{
  const f=await fixture(t),app=express();app.use(express.json());app.use('/api/cycle',createCycleRouter({store:f.store,config:f.methods.config,paymentMethods:f.methods,requireAuth:(req,res,next)=>{if(!req.get('x-user'))return res.sendStatus(401);req.auth={sub:req.get('x-user')};next();},resolveUser:async id=>({status:id==='inactive'?'inactive':'active',roles:[]})}));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));
  const url=`http://127.0.0.1:${server.address().port}/api/cycle/payment-methods`;
  assert.equal((await fetch(url)).status,401);assert.equal((await fetch(url,{headers:{'x-user':'inactive'}})).status,403);
  assert.equal((await fetch(url+'/setup',{method:'POST',headers:{'x-user':'member','Content-Type':'application/json'},body:JSON.stringify({userId:'other'})})).status,400);
});
