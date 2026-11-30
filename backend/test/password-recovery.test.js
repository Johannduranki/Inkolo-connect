import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {PasswordRecovery, passwordVersionAllowed, recoveryPhone, whatsappRecoverySender, passwordRecoveryRouter} from '../src/password-recovery.js';
import {verifyPassword} from '../src/password-security.js';

function fixture(overrides = {}) {
  let state = {users:[{id:'synthetic-member',telephoneNumber:'0710000001',status:'active',roles:['Member'],passwordHash:'original-hash'}],memberships:[{id:'preserved'}],repayments:[{amount:123}]};
  let clock = 100000000, queue = Promise.resolve();
  const messages=[], revoked=[];
  const readState=()=>structuredClone(state);
  const updateState=fn=>{
    const result=queue.then(()=>{const draft=structuredClone(state), result=fn(draft); state=draft; return result;});
    queue=result.catch(()=>{}); return result;
  };
  const service=new PasswordRecovery({readState,updateState,secret:'synthetic-test-secret-at-least-32-characters',
    sender:{ready:true,send:async(phone,code)=>{messages.push({phone,code});}},now:()=>clock,
    resolveAccount:async phone=>state.users.find(user=>user.telephoneNumber===phone),
    revokeSessions:async id=>{revoked.push(id);}, ...overrides});
  return {service,readState,updateState,messages,revoked,advance:ms=>{clock+=ms;}};
}
async function challenge(f,phone='0710000001') {
  const response=await f.service.request(phone,'synthetic-ip');
  await Promise.all(f.service.pending);
  return {challengeId:response.challengeId,code:f.messages.at(-1)?.code,password:'A new synthetic password only!'};
}

test('phone normalization and default-disabled sender',()=>{
  assert.equal(recoveryPhone('+27 (71) 000-0001'),'0710000001');
  assert.equal(whatsappRecoverySender({}).ready,false);
});
test('reset hashes password, consumes code, preserves history and invalidates old sessions',async()=>{
  const f=fixture(), payload=await challenge(f), before=f.readState();
  assert(!JSON.stringify(before).includes(payload.code));
  await f.service.reset(payload);
  const after=f.readState(), user=after.users[0];
  assert(await verifyPassword(payload.password,user.passwordHash));
  assert.equal(user.passwordVersion,1);
  assert.deepEqual(after.memberships,before.memberships); assert.deepEqual(after.repayments,before.repayments);
  assert.deepEqual(f.revoked,['synthetic-member']);
  assert.equal(passwordVersionAllowed(user,{}),false);
  assert.equal(passwordVersionAllowed(user,{passwordVersion:0}),false);
  assert.equal(passwordVersionAllowed(user,{passwordVersion:1}),true);
  await assert.rejects(f.service.reset(payload),/invalid or expired/);
});
test('only one concurrent reset can commit',async()=>{
  const f=fixture({hash:async()=> 'new-synthetic-hash'}), payload=await challenge(f);
  const results=await Promise.allSettled([f.service.reset(payload),f.service.reset(payload)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(f.readState().users[0].passwordVersion,1);
});
test('five incorrect guesses block the correct code and limits persist across service instances',async()=>{
  const f=fixture(), payload=await challenge(f);
  for(let i=0;i<5;i++) await assert.rejects(f.service.reset({...payload,code:'000000'}));
  await assert.rejects(f.service.reset(payload));
  assert.equal(f.readState().users[0].passwordHash,'original-hash');
  const copy=new PasswordRecovery({...f.service});
  await assert.rejects(copy.reset(payload));
  await assert.rejects(copy.request('0710000001','another-ip'),{status:429});
});
test('expiry, replacement, password policy and account changes fail closed',async()=>{
  const f=fixture({hash:async()=> 'new-synthetic-hash'}), old=await challenge(f);
  await assert.rejects(f.service.reset({...old,password:'short'}),{status:400});
  f.advance(61000); const replacement=await challenge(f);
  await assert.rejects(f.service.reset(old));
  await f.updateState(s=>{s.users[0].telephoneNumber='0710000002';});
  await assert.rejects(f.service.reset(replacement));
  const g=fixture(), expired=await challenge(g);g.advance(600001);
  await assert.rejects(g.service.reset(expired));
});
test('unknown, inactive, privileged, held and duplicate accounts never receive a code',async()=>{
  for(const mode of ['unknown','inactive','privileged','held','duplicate']) {
    const f=fixture(mode==='held'?{resolveAccount:async()=>null}:{});
    await f.updateState(s=>{
      if(mode==='unknown')s.users=[];
      if(mode==='inactive')s.users[0].status='inactive';
      if(mode==='privileged')s.users[0].roles.push('Platform Admin');
      if(mode==='duplicate')s.users.push({...s.users[0],id:'second'});
    });
    const response=await f.service.request('0710000001','synthetic-ip'); await Promise.all(f.service.pending);
    assert.match(response.message,/If this account is eligible/);assert.equal(f.messages.length,0,mode);
    await assert.rejects(f.service.reset({challengeId:response.challengeId,code:'123456',password:'Synthetic password long enough'}));
  }
});
test('provider failure returns generic response, never falls back and cannot reset',async()=>{
  let attempts=0;
  const f=fixture({sender:{ready:true,send:async()=>{attempts++;throw Error('private provider response');}}});
  const response=await f.service.request('0710000001','synthetic-ip'); await Promise.all(f.service.pending);
  assert.match(response.message,/If this account is eligible/);assert.equal(attempts,1);
  assert.equal(f.readState().passwordRecovery[0].used,true);
});
test('session version invalidates tokens even when SQL revocation fails',async()=>{
  const f=fixture({hash:async()=> 'new-hash',revokeSessions:async()=>{throw Error('synthetic database failure');}});
  await f.service.reset(await challenge(f));
  assert.equal(passwordVersionAllowed(f.readState().users[0],{}),false);
});
test('per-phone hourly quota, per-IP quota, cleanup and disabled service',async()=>{
  const f=fixture();
  for(let i=0;i<5;i++){await challenge(f);f.advance(61000);}
  await assert.rejects(f.service.request('0710000001','new-ip'),{status:429});
  f.advance(3600001);await challenge(f); assert.equal(f.readState().passwordRecovery.length,1);
  const g=fixture();
  for(let i=0;i<20;i++)await g.service.request(`07200000${String(i).padStart(2,'0')}`,'same-ip');
  await assert.rejects(g.service.request('0730000000','same-ip'),{status:429});
  await assert.rejects(fixture({sender:{ready:false}}).service.request('0710000001','ip'),{status:503});
});
test('Twilio adapter sends only approved configured template variables, and sanitizes failures',async()=>{
  const env={WHATSAPP_RECOVERY_ENABLED:'true',WHATSAPP_RECOVERY_ACCOUNT_SID:'AC'+'1'.repeat(32),WHATSAPP_RECOVERY_API_KEY:'SK'+'2'.repeat(32),WHATSAPP_RECOVERY_API_SECRET:'synthetic-secret',WHATSAPP_RECOVERY_FROM:'whatsapp:+27710000000',WHATSAPP_RECOVERY_TEMPLATE_SID:'HX'+'3'.repeat(32)};
  const calls=[];
  const sender=whatsappRecoverySender(env,async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({sid:'synthetic',status:'queued'})};});
  await sender.send('0710000001','123456');
  assert.equal(calls.length,1);assert.equal(calls[0].options.body.get('To'),'whatsapp:+27710000001');
  assert.equal(calls[0].options.body.get('ContentVariables'),'{"1":"123456"}');
  assert(!calls[0].options.body.has('Body'));assert.equal(calls[0].options.redirect,'error');
  await assert.rejects(whatsappRecoverySender(env,async()=>({ok:false})).send('0710000001','123456'),/temporarily unavailable/);
});
test('HTTP endpoints require a valid challenge and expose no user identity',async t=>{
  const f=fixture({hash:async()=> 'new-hash'}),app=express();app.use(express.json());app.use('/recovery',passwordRecoveryRouter(f.service));
  app.use((error,_req,res,_next)=>res.status(error.status||500).json({message:error.message}));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>server.close());
  const url=`http://127.0.0.1:${server.address().port}/recovery`;
  const response=await fetch(url+'/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({telephoneNumber:'0710000001'})});
  assert.equal(response.status,202);const result=await response.json();assert(!JSON.stringify(result).includes('synthetic-member'));
  await Promise.all(f.service.pending);
  const reset=await fetch(url+'/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challengeId:result.challengeId,code:f.messages[0].code,password:'Long synthetic password'})});
  assert.equal(reset.status,200);
});
