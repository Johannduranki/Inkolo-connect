import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingBatches,supplierBatches} from '../src/wholesale-batches.js';
import {wholesaleCommand} from '../src/wholesaler-orders.js';
import {legacyTraderTenantId as tenantId} from '../src/trader-community-hierarchy.js';
const now=new Date('2026-11-01');
function fixture(){
  const suppliers=['a','b'].map(id=>({id,name:id,tenantId}));
  const s={tenantAccessDirectory:[{id:tenantId}],users:[{id:'admin',status:'active',roles:['Platform Admin']},{id:'u',status:'active',roles:['Member'],firstName:'Example'},{id:'v',status:'active',roles:['Member']}],walletReceipts:[],wallets:[{balance:900}],wholesalerOrders:{suppliers,orders:[],audit:[]}};
  function add(id,userId,supplierId,quantity,unitCents,status='ready_manual'){
    const o={id,requestId:id,userId,supplierId,tenantId,status,mode:'individual',product:'Rice',unit:'bag',offerId:'rice',subscriberUnitCents:unitCents,quantity,quote:{totalCents:quantity*unitCents},walletReceipt:'r'+id};
    s.wholesalerOrders.orders.push(o);s.walletReceipts.push({reference:o.walletReceipt,key:'stock:'+id,userId,amountCents:o.quote.totalCents});return o;
  }
  add('1','u','a',2,350);add('2','v','a',3,350);add('3','u','a',1,300);add('4','u','b',1,500);add('5','u','a',1,100,'cancelled');delete add('6','u','a',3,100).walletReceipt;
  const preview=()=>pendingBatches(s.wholesalerOrders.orders);
  const issue=(body,who='admin')=>wholesaleCommand(s,who,'issue-batch',body,now);
  return {s,add,preview,issue};
}
test('batch freezes paid prices, isolates suppliers, allocates each order, and retries without another invoice or debit',()=>{
  const {s,add,preview,issue}=fixture(),p=preview()[0],balances=structuredClone(s.wallets),receipts=structuredClone(s.walletReceipts);
  assert.equal(p.count,3);assert.throws(()=>issue(p,'u'),{status:403});
  const b=issue(p);assert.equal(b.totalCents,2050);assert.equal(b.billTo,'Trader Connect');assert.deepEqual(b.items.map(i=>[i.quantity,i.amountCents]),[[5,1750],[1,300]]);
  assert.deepEqual(b.deliveries.map(d=>[d.memberId,d.quantity]),[['u',2],['v',3],['u',1]]);
  assert.equal(issue(p).invoice,b.invoice);assert.equal(s.wholesalerOrders.audit.length,1);
  assert.deepEqual(s.wallets,balances);assert.deepEqual(s.walletReceipts,receipts);assert.equal(preview()[0].supplierId,'b');
  assert.throws(()=>wholesaleCommand(s,'admin','status',{id:'1',status:'cancelled'},now),{status:409});
  const other=issue(preview()[0]);assert.notEqual(other.invoice,b.invoice);assert.deepEqual(supplierBatches(s.wholesalerOrders,'a').map(x=>Object.keys(x)),[['id','invoice','items','issuedAt','pickup']]);
  add('7','v','a',1,700);assert.equal(issue(p).invoice,b.invoice);assert.equal(issue(preview()[0]).totalCents,700);
});
test('Trader Connect admin can reconcile external settlement and actual deliveries without changing money',()=>{
  const {s,issue,preview}=fixture(),b=issue(preview()[0]);
  s.users.push({id:'staff',roles:['Tenant Staff'],status:'active'},{id:'foreign',roles:['Tenant Staff'],status:'active'});
  s.tenantStaff=[{userId:'staff',tenantId,status:'active',permissions:['users.manage']},{userId:'foreign',tenantId:'other',status:'active',permissions:['users.manage']}];
  const command=(action,body,who='staff')=>wholesaleCommand(s,who,action,{batchId:b.id,...body},now);
  const settle=(reference,who)=>command('settle-invoice',{reference},who);
  const receive=(received,previousReceived,orderId='1',who)=>command('confirm-delivery',{orderId,received,previousReceived},who);
  const funds=structuredClone([s.wallets,s.walletReceipts]),total=b.totalCents;
  for(const who of ['u','foreign']){
    assert.throws(()=>settle('TEST-REF',who),{status:403});assert.throws(()=>receive(1,null,'1',who),{status:403});
  }
  assert.throws(()=>settle('  '),{status:400});assert.throws(()=>receive(1,null,'4'),{status:404});
  assert.throws(()=>receive(3,null),{status:400});assert.throws(()=>receive(-1,null),{status:400});assert.throws(()=>receive(0.5,null),{status:400});
  receive(0,null);assert.equal(b.settlement,undefined);
  const paid=settle(' TEST-REF ');assert.equal(paid.amountCents,total);assert.equal(paid.recordedBy,'staff');
  assert.deepEqual(settle('TEST-REF'),paid);assert.throws(()=>settle('DIFFERENT'),{status:409});
  receive(1,0);receive(1,0);assert.equal(s.wholesalerOrders.orders[0].status,'submitted_manual');
  assert.throws(()=>receive(2,0),{status:409});assert.throws(()=>receive(0,1),{status:409});
  assert.throws(()=>command('status',{id:'1',status:'fulfilled'}),{status:409});
  receive(2,1);assert.equal(s.wholesalerOrders.orders[0].status,'fulfilled');assert.equal(b.deliveries[0].confirmation.received,2);
  assert.equal(b.deliveries[1].confirmation,undefined);assert.equal(b.totalCents,total);
  assert.deepEqual(s.wholesalerOrders.audit.filter(a=>a.action==='confirm-delivery').map(a=>a.received),[0,1,2]);
  assert.equal(s.wholesalerOrders.audit.filter(a=>a.action==='settle-invoice').length,1);
  assert.deepEqual([s.wallets,s.walletReceipts],funds);assert.equal(s.walletTransactions,undefined);
});
test('supplier schedules combined paid orders and only their owners can acknowledge collection after readiness',()=>{
  const {s,preview}=fixture(),pending=preview()[0];s.users.push({id:'shop',status:'active',wholesaleSupplierId:'a'},{id:'else',status:'active',wholesaleSupplierId:'b'});s.wholesalerOrders.suppliers.forEach(v=>v.active=true);
  const act=(who,a,b,date=now)=>wholesaleCommand(s,who,a,b,date);
  const pickup={date:'2026-11-03',place:'Test hall',revision:pending.revision};
  const money=structuredClone([s.wallets,s.walletReceipts]);assert.throws(()=>act('u','schedule-pickup',pickup),{status:403});
  const batch=act('shop','schedule-pickup',pickup),id=batch.id,at=new Date('2026-11-02T22:01:00Z');
  assert.equal(s.wholesalerOrders.batches.length,1);assert.equal(s.wholesalerOrders.batches[0].deliveries.length,3);
  assert.throws(()=>act('else','pickup-ready',{batchId:id},at),{status:403});
  assert.throws(()=>act('shop','pickup-ready',{batchId:id}),{status:409});
  const ack={orderId:'1',received:2,accepted:true};assert.throws(()=>act('u','acknowledge-pickup',ack),{status:409});
  act('shop','pickup-ready',{batchId:id},at);assert.throws(()=>act('admin','acknowledge-pickup',ack,at),{status:403});
  assert.throws(()=>act('v','acknowledge-pickup',ack,at),{status:403});assert.throws(()=>act('u','acknowledge-pickup',{...ack,received:1},at),{status:400});
  const receipt=act('u','acknowledge-pickup',ack,at);assert.equal(receipt.by,'u');assert.deepEqual(act('u','acknowledge-pickup',ack,at),receipt);
  assert.equal(s.wholesalerOrders.audit.filter(a=>a.action==='acknowledge-pickup').length,1);assert.equal(s.wholesalerOrders.orders[1].traderReceipt,undefined);assert.deepEqual([s.wallets,s.walletReceipts],money);
});
test('stale previews and inconsistent or reversed receipts cannot create a partial batch',()=>{
  const {s,add,preview,issue}=fixture(),stale=preview()[0];add('7','v','a',1,700);assert.throws(()=>issue(stale),{status:409});
  const p=preview()[0];s.walletReceipts.at(-1).amountCents++;assert.throws(()=>issue(p),{status:409});s.walletReceipts.at(-1).amountCents--;
  s.walletReceipts.push({refundOf:'r7'});assert.throws(()=>issue(p),{status:409});assert.equal(s.wholesalerOrders.batches,undefined);assert.ok(s.wholesalerOrders.orders.every(o=>!o.batchId));
});
