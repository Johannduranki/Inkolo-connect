import test from 'node:test';
import assert from 'node:assert/strict';
import { wholesaleCommand, wholesaleView, wholesaleQuote, paidWholesaleAccess } from '../src/wholesaler-orders.js';
const paid = {serviceCode:'marketplace',tenantId:'a',communityId:'ca',provider:'cycle',status:'active',amountCents:2500,paidUntil:'2026-12-01T00:00:00Z'};
const command = (s,u,a,b,n) => wholesaleCommand(s,u,a,b,n,{'3':[paid],'4':[paid]});
import {migrateTraderCommunity, legacyTraderTenantId, traderCommunityId, traderMemberCommunityId, inkoloTenantId} from '../src/trader-community-hierarchy.js';
import {registerCommunityMember} from '../src/community-registration.js';
const now=new Date('2026-10-18T00:00:00Z');
test('Trader Connect signup, free browsing and subscriber-only orders at the advertised unit price',()=>{
  const {s}=fixture();s.importedCommunities.push({id:traderMemberCommunityId,platformCommunityId:traderCommunityId,name:'Trader Connect',tenantId:legacyTraderTenantId});migrateTraderCommunity(s);
  for(let i=100;i<10100;i++){s.users.push({id:i,status:'active',roles:['Member']});s.memberCommunities.push({memberId:String(i),tenantId:inkoloTenantId,communityId:traderMemberCommunityId});}
  s.users.push({id:10,status:'active',roles:['Member']});const m=registerCommunityMember(s,10,traderCommunityId).membership;
  assert.equal(m.tenantId,inkoloTenantId);assert.equal(m.isPrimary,true);
  const supplier=command(s,1,'supplier',{tenantId:legacyTraderTenantId,name:'Test supplier',contact:'',active:true},now);
  const offer=command(s,1,'offer',{supplierId:supplier.id,product:'Rice',unit:'bag',unitPriceCents:1234,subscriberUnitCents:950,thresholdType:'quantity',threshold:20,discountBps:100,closesAt:'2026-12-01'},now);
  const view=()=>wholesaleView(s,10,null,m.communityId,[],now);
  assert.equal(view().monthlyFeeCents,null);assert.equal(view().offers[0].subscriberUnitCents,950);
  s.servicePricing={'wholesale-ordering':{mode:'paid',amountCents:5000}};s.durankiServiceAssignments={[inkoloTenantId]:{serviceCodes:['wholesale-ordering']}};
  assert.equal(view().monthlyFeeCents,5000);assert.equal(view().offers[0].unitPriceCents,1234);
  const body={offerId:offer.id,offerRevision:offer.revision,communityId:m.communityId,quantity:2,mode:'individual',requestId:'synthetic-stock-00001',subscriberUnitCents:1,walletAmountCents:1900};
  const access={...paid,serviceCode:'wholesale-ordering',tenantId:inkoloTenantId,communityId:traderCommunityId};
  assert.throws(()=>wholesaleCommand(s,10,'order',body,now,{10:[access]}),/closed today/);
  assert.throws(()=>command(s,10,'ordering-days',{days:['Sun','Thu']},now),{status:403});
  assert.throws(()=>command(s,1,'ordering-days',{days:['Sun','Sun']},now),{status:400});
  command(s,1,'ordering-days',{days:['Sun','Thu']},now);
  assert.equal(wholesaleView(s,10,null,m.communityId,[],new Date('2026-10-17T21:59:59Z')).orderingOpen,false);
  assert.equal(wholesaleView(s,10,null,m.communityId,[],new Date('2026-10-17T22:00:00Z')).orderingOpen,true);
  const place=subs=>wholesaleCommand(s,10,'order',body,now,{10:subs});
  for(const subs of [[],[{...access,serviceCode:'marketplace'}],[{...access,paidUntil:now.toISOString()}],[{...access,communityId:'cb'}],[{...access,tenantId:'b'}]])assert.throws(()=>place(subs),{status:403});
  assert.throws(()=>wholesaleView(s,5,null,traderCommunityId),{status:403});
  assert.throws(()=>wholesaleCommand(s,10,'order',{...body,offerRevision:0},now,{10:[access]}),{status:409});
  const wallet={id:'test-wallet',ownerId:'10',ownerType:'MEMBER',currency:'ZAR',status:'ACTIVE',balance:18,availableBalance:18};s.wallets.push(wallet);assert.throws(()=>place([access]),/Insufficient/);assert.equal(wallet.balance,18);wallet.balance=wallet.availableBalance=20;const saved=place([access]);assert.equal(saved.quote.totalCents,1900);assert.equal(saved.quote.discountCents,568);assert.equal(place([access]).id,saved.id);
  assert.equal(saved.status,'ready_manual');assert.equal(wallet.availableBalance,1);assert.equal(wallet.balance,1);assert.equal(s.walletReceipts.length,1);const cancel=()=>wholesaleCommand(s,10,'status',{id:saved.id,status:'cancelled'},now,{10:[access]});cancel();assert.throws(cancel,{status:409});assert.equal(wallet.balance,20);assert.equal(s.walletReceipts.length,2);
});
function fixture(type='quantity') {
  const s={users:[{id:1,status:'active',roles:['Platform Admin']},{id:2,status:'active',roles:['Tenant Staff']},...[3,4,5].map(id=>({id,status:'active',roles:['Member']}))],tenantAccessDirectory:[{id:'a'},{id:'b'}],tenantStaff:[{userId:'2',tenantId:'a',status:'active',permissions:['users.manage']}],importedCommunities:[{id:'ca',tenantId:'a'},{id:'cb',tenantId:'b'}],memberCommunities:[{memberId:'3',communityId:'ca',tenantId:'a'},{memberId:'4',communityId:'ca',tenantId:'a'},{memberId:'5',communityId:'cb',tenantId:'b'}],cycleServiceAvailability:{tenants:[{id:'a',serviceCodes:['marketplace']},{id:'b',serviceCodes:['marketplace']}],communities:[{id:'ca',tenantId:'a',serviceCodes:['marketplace']},{id:'cb',tenantId:'b',serviceCodes:['marketplace']}]},wallets:[{balance:123}]};
  const supplier=command(s,2,'supplier',{tenantId:'a',name:'Synthetic wholesaler',contact:'Manual only',active:true},now);
  const offer=command(s,2,'offer',{supplierId:supplier.id,product:'Rice',unit:'case',unitPriceCents:10000,thresholdType:type,threshold:type==='quantity'?10:100000,discountBps:1250,closesAt:'2026-12-01T00:00:00Z'},now);
  for(const user of [3,4]){const application=command(s,user,'apply',{communityId:'ca',supplierId:supplier.id,businessName:'Test business'},now);command(s,2,'review',{id:application.id,status:'approved',supplierReference:'SYNTHETIC-'+user},now);}
  return {s,offer,supplier};
}
const order=(s,o,user,quantity,mode='group',key='request-'+user+'-000000000')=>command(s,user,'order',{communityId:'ca',offerId:o.id,quantity,mode,requestId:key},now);
for(const type of ['quantity','value'])test(type+' threshold aggregates traders and locks exact discounted totals once',()=>{
  const {s,offer}=fixture(type),a=order(s,offer,3,4);assert.equal(a.quote,null);
  assert.throws(()=>command(s,2,'close-group',{offerId:offer.id,communityId:'ca'},now),{status:409});
  order(s,offer,4,6);command(s,2,'close-group',{offerId:offer.id,communityId:'ca'},now);
  assert.equal(s.wholesalerOrders.orders[0].quote.totalCents,35000);assert.equal(s.wholesalerOrders.orders[1].quote.totalCents,52500);
  assert.equal(wholesaleView(s,3,undefined,'ca').groups[0].quantity,10);
  assert.throws(()=>command(s,3,'status',{id:a.id,status:'cancelled'},now),{status:409});
  assert.throws(()=>command(s,2,'close-group',{offerId:offer.id,communityId:'ca'},now),{status:409});
  assert.throws(()=>order(s,offer,3,1,'group','another-request-000000'),{status:409});assert.deepEqual(s.wallets,[{balance:123}]);
});
test('individual price threshold and integer rounding',()=>{const {s,offer}=fixture();assert.equal(order(s,offer,3,10,'individual').quote.totalCents,87500);assert.equal(wholesaleQuote({...offer,unitPriceCents:101,threshold:1,discountBps:3333},1).totalCents,68);});
test('request replay is idempotent and mismatched payload rejected',()=>{const {s,offer}=fixture();const a=order(s,offer,3,2);assert.equal(order(s,offer,3,2).id,a.id);assert.throws(()=>order(s,offer,3,3),{status:409});assert.equal(s.wholesalerOrders.orders.length,1);});
test('membership, supplier approval and enabled marketplace are required',()=>{const {s,offer}=fixture();assert.throws(()=>command(s,5,'order',{communityId:'cb',offerId:offer.id,quantity:1,mode:'group',requestId:'outside-000000000000'},now),{status:403});s.wholesalerOrders.applications[0].status='rejected';assert.throws(()=>order(s,offer,3,1),{status:403});s.cycleServiceAvailability.tenants[0].serviceCodes=[];assert.throws(()=>wholesaleView(s,3,undefined,'ca'),{status:403});});
test('tenant management denied across tenants and after revocation',()=>{const {s}=fixture();assert.throws(()=>wholesaleView(s,2,'b'),{status:403});s.tenantStaff[0].status='revoked';assert.throws(()=>command(s,2,'supplier',{tenantId:'a',name:'Denied',contact:'',active:true},now),{status:403});});
test('members see their own applications/orders and aggregate group totals only',()=>{const {s,offer}=fixture();order(s,offer,3,4);order(s,offer,4,6);const view=wholesaleView(s,3,undefined,'ca');assert.equal(view.orders.length,1);assert.equal(view.applications.length,1);assert.equal(view.groups[0].traders,2);assert.equal(view.groups[0].quantity,10);assert(!JSON.stringify(view).includes('SYNTHETIC-4'));});
test('account review and order handling require administrator',()=>{const {s,offer}=fixture();const o=order(s,offer,3,1,'individual');assert.throws(()=>command(s,3,'status',{id:o.id,status:'submitted_manual',supplierReference:'X'},now),{status:409});assert.throws(()=>command(s,2,'status',{id:o.id,status:'submitted_manual',supplierReference:''},now),{status:400});command(s,2,'status',{id:o.id,status:'submitted_manual',supplierReference:'MANUAL-1'},now);command(s,2,'status',{id:o.id,status:'fulfilled'},now);assert.equal(o.status,'fulfilled');assert.throws(()=>command(s,2,'status',{id:o.id,status:'cancelled'},now),{status:409});});
test('cancel before closure removes contribution and no other member can cancel',()=>{const {s,offer}=fixture();const a=order(s,offer,3,4);order(s,offer,4,6);assert.throws(()=>command(s,4,'status',{id:a.id,status:'cancelled'},now),{status:403});command(s,3,'status',{id:a.id,status:'cancelled'},now);assert.equal(wholesaleView(s,4,undefined,'ca').groups[0].quantity,6);});
test('offer prices lock once ordered and invalid quantities fail',()=>{const {s,offer}=fixture();for(const q of [0,-1,1.5,1000001])assert.throws(()=>order(s,offer,3,q),{status:400});order(s,offer,3,1);assert.throws(()=>command(s,2,'offer',{...offer,unitPriceCents:1},now),{status:409});});
test('expired offers reject requests without creating orders',()=>{const {s,offer}=fixture();offer.closesAt='2026-01-01T00:00:00Z';assert.throws(()=>order(s,offer,3,1),{status:409});assert.equal(s.wholesalerOrders.orders.length,0);});
test('unpaid traders browse normal prices and cannot obtain discounts through order payloads',()=>{
  const {s,offer}=fixture();
  const view=wholesaleView(s,3,undefined,'ca',[],now);
  assert.equal(view.discountEligible,false);assert.equal(view.offers[0].discountBps,0);
  const o=wholesaleCommand(s,3,'order',{communityId:'ca',offerId:offer.id,quantity:10,mode:'individual',requestId:'unpaid-request-00001',discountEligible:true},now);
  assert.equal(o.quote.totalCents,100000);assert.equal(o.discountEligible,false);
  assert.equal(wholesaleView(s,3,undefined,'ca',[paid],now).offers[0].discountBps,1250);
});
test('only settled paid access in the matching scope qualifies',()=>{
  assert.equal(paidWholesaleAccess([paid],'a','ca',now),true);
  for(const change of [{amountCents:0},{status:'pending'},{provider:'test'},{paidUntil:'2026-01-01'},{paidUntil:null},{tenantId:'b'},{communityId:'cb'},{serviceCode:'jobs'}])assert.equal(paidWholesaleAccess([{...paid,...change}],'a','ca',now),false);
});
test('group closure rechecks payment for each participant',()=>{
  const {s,offer}=fixture();order(s,offer,3,4);order(s,offer,4,6);
  wholesaleCommand(s,2,'close-group',{offerId:offer.id,communityId:'ca'},now,{'3':[paid],'4':[{...paid,paidUntil:'2026-01-01'}]});
  assert.equal(s.wholesalerOrders.orders[0].quote.totalCents,35000);
  assert.equal(s.wholesalerOrders.orders[1].quote.totalCents,60000);
});
test('existing members can browse normal prices before payment availability is published',()=>{
  const {s}=fixture();delete s.cycleServiceAvailability;
  const view=wholesaleView(s,3,undefined,'ca',[],now);
  assert.equal(view.discountEligible,false);assert.equal(view.offers.length,1);assert.equal(view.offers[0].discountBps,0);
  assert.throws(()=>wholesaleView(s,5,undefined,'ca'),{status:403});
});
