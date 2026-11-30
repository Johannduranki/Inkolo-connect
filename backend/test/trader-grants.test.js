import test from 'node:test';
import assert from 'node:assert/strict';
import {grantDirectory,disburse} from '../src/trader-grants.js';
const tenantId='tenant-inkolo',communityId='community-ilembe-traders',user=id=>({id,status:'active',firstName:'Synthetic',roles:['Member']});
function state(){return {users:[{...user('1'),roles:['Platform Admin']},user('2'),user('3'),user('4')],tenantAccessDirectory:[{id:tenantId}],memberCommunities:['2','3','4'].map(id=>({memberId:id,tenantId,communityId:id==='4'?'other':communityId})),wallets:[['fund','GRANT_FUND',communityId,100],['w2','MEMBER','2',0],['w3','MEMBER','3',5]].map(([id,ownerType,ownerId,balance])=>({id,ownerType,ownerId,currency:'ZAR',status:'ACTIVE',balance,availableBalance:balance}))};}
const b={round:'tc-nov',recipientIds:['3','2'],amountCents:3000};
test('funded grants credit ordinary wallets once, with matching debit and receipt',()=>{
 const s=state();assert.deepEqual(grantDirectory(s,'1').traders.map(t=>t.id),['2','3']);const result=disburse(s,'1',b);assert.equal(result.totalCents,6000);
 assert.deepEqual(s.wallets.map(w=>[w.balance,w.availableBalance]),[[40,40],[30,30],[35,35]]);assert.equal(s.walletTransactions.length,3);assert.ok(s.walletTransactions.every(t=>t.reference===result.reference));assert.equal(disburse(s,'1',{...b,recipientIds:['2','3']}).replayed,true);assert.throws(()=>disburse(s,'1',{...b,recipientIds:['2']}),{status:409});assert.equal(s.walletTransactions.length,3);
});
test('invalid batch, insufficient funds, unauthorised user and cross-community member do not change balances',()=>{
 for(const [actor,body,change] of [['2',b],['1',{...b,recipientIds:['4']}],['1',{...b,amountCents:5100}],['1',b,s=>s.wallets[2].status='BLOCKED'],['1',b,s=>s.wallets.shift()],['1',{...b,recipientIds:['2','2']}]]){const s=state();change?.(s);const before=structuredClone(s);assert.throws(()=>disburse(s,actor,body));assert.deepEqual(s,before);}
});
