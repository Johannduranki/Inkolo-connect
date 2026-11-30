import test from 'node:test';
import assert from 'node:assert/strict';
import {MysqlCycleBilling} from '../src/mysql-cycle-billing.js';
import {traderCommunityId,inkoloTenantId} from '../src/trader-community-hierarchy.js';

test('wallet subscription checks available funds and charges once per authorised month',async()=>{
  const wallet={id:'synthetic',ownerId:'1',ownerType:'MEMBER',status:'ACTIVE',currency:'ZAR',balance:50,availableBalance:4};
  const state={wallets:[wallet]}, community={id:traderCommunityId,tenantId:inkoloTenantId};
  let time='2026-01-31T00:00:00.000Z',existing=[];
  const billing=new MysqlCycleBilling({store:{},readState:()=>state,updateState:fn=>fn(state),now:()=>time});
  Object.assign(billing,{community:()=>community,price:()=>({revision:2,mode:'paid',amountCents:500}),enabled:()=>true,list:async()=>existing});
  const body={communityId:community.id,purpose:'subscription',serviceCode:'wholesale-ordering',amountCents:500,accepted:true,termsVersion:'wallet-month-v1',priceRevision:2,idempotencyKey:'synthetic-wallet-0001'};
  const pay=changes=>billing.walletMonth('1',{...body,...changes});
  await assert.rejects(pay(),/Insufficient/);assert.equal(wallet.balance,50);assert.equal(state.walletPaidPeriods,undefined);
  wallet.availableBalance=50;
  existing=[{mode:'live',service_code:body.serviceCode,community_id:community.id}];
  await assert.rejects(pay(),/agreement/);existing=[];
  await assert.rejects(pay({amountCents:100}),/authorise/);
  const [a,b]=await Promise.all([pay(),pay()]);assert.equal(a.reference,b.reference);
  assert.equal(a.paidUntil,'2026-02-28T00:00:00.000Z');assert.equal(wallet.balance,45);
  assert.equal((await billing.active('1',community.id)).length,1);
  const fresh={idempotencyKey:'synthetic-wallet-0002'};
  await assert.rejects(pay(fresh),/Already paid/);time=a.paidUntil;
  assert.equal((await billing.active('1',community.id)).length,0);
  await assert.rejects(pay(fresh),/period changed/);
  await pay({...fresh,previousPeriod:a.paidUntil});await pay();
  assert.equal(wallet.balance,40);assert.equal(wallet.availableBalance,40);
  assert.equal(state.walletTransactions.length,2);
});
