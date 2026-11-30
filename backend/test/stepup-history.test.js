import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {sourceFields,prepareHistory,identityHash,cents} from '../src/stepup-history.js';
import {createStepupRouter,statement} from '../src/stepup-api.js';

export function fixture(){
 const tables=Object.fromEntries(Object.keys(sourceFields).map(k=>[k,[]]));
 tables.users=[{id:1,first_name:'Synthetic',last_name:'Member',phone_number:'0600000001',status:'active'},{id:2,first_name:'Other',last_name:'Member',phone_number:'0600000002',status:'active'}];
 tables.members=[{id:1,user_id:1,community_id:2},{id:2,user_id:2,community_id:2}];
 tables.subscription_plan=[{id:16,name:'Step Up Boost',price:'200.00'}];
 tables.loan_applications=[{id:7,vendor_id:1,community_id:2,loan_amount:'1000.00',total_repayment:'1100.00',status:'pending'}];
 tables.boost_program_application=[{id:9,vendor_id:1,community_id:2,boost_amount:'1000.00',wallet_transaction_id:8,status:'service_approved'}];
 tables.wallet=[{id:1,user_id:1,currency_code:'ZAR'}];
 tables.transaction_type=[{id:21,code:'REPAYMENT',name:'Loan repayment'}];
 tables.wallet_transaction=[{id:8,wallet_id:1,transaction_type_id:21,amount:'1000.00',status:'completed'}];
 tables.payment=[{id:1,user_id:1,subscription_id:16,amount:'200.00',status:'completed',currency:'ZAR',transaction_id:'synthetic-ref'},{id:2,user_id:1,subscription_id:16,amount:'200.00',status:'failed',currency:'ZAR'},{id:3,user_id:1,subscription_id:16,amount:'200.00',status:'pending',currency:'ZAR'}];
 tables.loan_repayments=[{id:1,loan_id:7,amount:'100.00',status:'missed'}];
 return {version:1,sourceSha256:'a'.repeat(64),sourceDate:'2026-09-14',tables,counts:Object.fromEntries(Object.entries(tables).map(([k,v])=>[k,v.length]))};
}
const member={id:901,firstName:'Synthetic',lastName:'Member',telephoneNumber:'0600000001',status:'active',roles:['Member']};
test('preserves statuses and partial-payment evidence without fabricating balances or collections',()=>{
 const source=fixture(),before=JSON.stringify(source),h=prepareHistory(source,[member]),s=h.members[0].summary;
 assert.equal(JSON.stringify(source),before);assert.equal(h.members.length,2);assert.equal(h.members[0].currentUserId,'901');
 assert.equal(s.payments.length,3);assert.equal(s.repayments[0].status,'missed');assert.equal(s.recordedPaymentTotals.ZAR,20000);
 assert.equal(s.outstandingCents,null);assert.equal(s.collectionsEnabled,false);assert.ok(s.flags.includes('APPROVAL_STATUS_CONFLICT'));assert.ok(s.flags.includes('PAYMENTS_NOT_ALLOCATED_TO_LOANS'));
});
test('ambiguous or changed identities never receive an account link',()=>{
 assert.equal(prepareHistory(fixture(),[{...member,lastName:'Changed'}]).members[0].currentUserId,null);
 assert.equal(prepareHistory(fixture(),[member,{...member,id:902}]).members[0].currentUserId,null);
 const source=fixture();source.tables.users[1].phone_number='0600000001';assert.equal(prepareHistory(source,[member]).members[0].currentUserId,null);
});
test('rejects corrupt manifests, duplicate records and private columns',()=>{
 for(const change of [s=>s.counts.payment++,s=>s.tables.payment.push(s.tables.payment[0]),s=>s.tables.users[0].password='secret',s=>s.tables.secret=[]]){const s=fixture();change(s);assert.throws(()=>prepareHistory(s));}
});
test('orphan records are preserved, not discarded',()=>{const s=fixture();s.tables.payment[0].user_id=999;const h=prepareHistory(s);assert.equal(h.orphanRecords,1);assert.ok(h.records.some(r=>r.userId==='999'));});
test('money is exact and invalid values cannot become balances',()=>{assert.equal(cents('200.01'),20001);assert.equal(cents('1e3'),null);assert.equal(cents('1.123'),null);assert.equal(cents('Infinity'),null);});
test('public statements omit source identifiers for payment providers and identity fields',()=>{const h=prepareHistory(fixture(),[member]);const view=statement({source_id:'1',display_name:'Synthetic Member',has_history:1,summary:h.members[0].summary});assert.equal(JSON.stringify(view).includes('synthetic-ref'),false);assert.equal(JSON.stringify(view).includes('0600000001'),false);});
test('API isolates members, requires platform admin, revalidates identity and refuses every mutation',async()=>{
 const h=prepareHistory(fixture(),[member]);let user=member;
 const row={source_id:'1',current_user_id:'901',identity_hash:identityHash(member),display_name:'Synthetic Member',has_history:1,summary:h.members[0].summary};
 const app=express();app.use('/api',createStepupRouter({requireAuth:(req,_res,next)=>{req.auth={sub:user.id};next();},resolveUser:async()=>user,store:{batch:async()=>({id:'batch',sourceDate:'2026-09-14'}),member:async(_b,id,own)=>own&&String(id)==='901'||!own&&id==='1'?row:null,list:async()=>({members:[],total:0})}}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port+'/api';
 try{assert.equal((await fetch(base+'/statement/me')).status,200);assert.equal((await fetch(base+'/statement/1')).status,403);assert.equal((await fetch(base+'/members')).status,403);
 for(const method of ['POST','PUT','PATCH','DELETE'])assert.equal((await fetch(base+'/collect',{method})).status,405);
 user={...member,lastName:'Changed'};assert.equal((await fetch(base+'/statement/me')).status,404);
 user={...member,id:999,roles:['Platform Admin']};assert.equal((await fetch(base+'/members')).status,200);assert.equal((await fetch(base+'/statement/1')).status,200);assert.equal((await fetch(base+'/members?offset=-1')).status,400);
 user={...member,status:'inactive'};assert.equal((await fetch(base+'/access')).status,403);
 }finally{await new Promise(r=>server.close(r));}
});
