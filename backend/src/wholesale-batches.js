import {createHash,randomUUID} from 'node:crypto';
import {legacyTraderTenantId} from './trader-community-hierarchy.js';

const conflict=message=>{throw Object.assign(Error(message),{status:409});};
const eligible=o=>o.tenantId===legacyTraderTenantId && o.mode==='individual' && o.status==='ready_manual' && o.walletReceipt && !o.batchId;
const revision=rows=>createHash('sha256').update(JSON.stringify(rows.map(o=>o.id).sort())).digest('hex');
export function pendingBatches(orders){
  const bySupplier=new Map();
  for(const o of orders.filter(eligible)){
    if(!bySupplier.has(o.supplierId))bySupplier.set(o.supplierId,[]);
    bySupplier.get(o.supplierId).push(o);
  }
  return [...bySupplier].map(([supplierId,rows])=>({supplierId,count:rows.length,revision:revision(rows)}));
}
export function issueBatch(state,supplier,expected,stamp){
  const data=state.wholesalerOrders;
  const existing=data.batches?.find(b=>b.supplierId===supplier.id&&b.revision===expected);
  if(existing)return existing;
  const rows=data.orders.filter(o=>eligible(o)&&o.supplierId===supplier.id);
  if(!rows.length||revision(rows)!==expected)conflict('The paid order list changed. Refresh and review before issuing.');
  const receipts=new Map((state.walletReceipts||[]).map(r=>[r.reference,r]));
  const refunded=new Set((state.walletReceipts||[]).map(r=>r.refundOf).filter(Boolean));
  const used=new Set(),items=new Map(),deliveries=[],users=new Map(state.users.map(u=>[String(u.id),u]));
  let totalCents=0;
  for(const o of rows){
    const r=receipts.get(o.walletReceipt),amount=o.quantity*o.subscriberUnitCents;
    if(!r||r.refundOf||refunded.has(r.reference)||used.has(r.reference)||r.userId!==o.userId||r.key!=='stock:'+o.requestId||
      !Number.isSafeInteger(o.quantity)||o.quantity<1||!Number.isSafeInteger(o.subscriberUnitCents)||o.subscriberUnitCents<=0||
      !Number.isSafeInteger(amount)||amount!==o.quote?.totalCents||amount!==r.amountCents)conflict('A paid order needs reconciliation before invoicing.');
    used.add(r.reference);
    const key=JSON.stringify([o.offerId,o.product,o.unit,o.subscriberUnitCents]);
    const line=items.get(key)||{product:o.product,unit:o.unit,unitCents:o.subscriberUnitCents,quantity:0,amountCents:0};
    line.quantity+=o.quantity;line.amountCents+=amount;items.set(key,line);
    totalCents+=amount;if(!Number.isSafeInteger(totalCents))conflict('Invoice total exceeds supported range.');
    const u=users.get(o.userId);
    deliveries.push({orderId:o.id,memberId:o.userId,name:[u?.firstName,u?.lastName].filter(Boolean).join(' '),product:o.product,unit:o.unit,quantity:o.quantity});
  }
  const id=randomUUID(),invoice='TC-'+id;
  const batch={id,invoice,issuer:'Duranki',billTo:'Trader Connect',issuedAt:stamp,supplierId:supplier.id,supplierName:supplier.name,revision:expected,currency:'ZAR',totalCents,items:[...items.values()],deliveries};
  (data.batches??=[]).push(batch);
  for(const o of rows)Object.assign(o,{batchId:id,supplierReference:invoice,status:'submitted_manual',updatedAt:stamp});
  return batch;
}
export function supplierBatches(data,supplierId){
  return (data.batches||[]).filter(b=>b.supplierId===supplierId).map(({id,invoice,items,issuedAt,pickup})=>({id,invoice,items,issuedAt,pickup}));
}
