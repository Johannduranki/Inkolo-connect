import {randomUUID} from 'node:crypto';
import {moneyCents} from './wallet-security.js';
import {nextMonth} from './cycle-billing.js';
import {inkoloTenantId,traderCommunityId} from './trader-community-hierarchy.js';

export const traderCheckout=c=>c?.tenantId===inkoloTenantId && c.id===traderCommunityId;
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
// Called only inside the same platform-store transaction as the order or paid period.
export function walletEntry(state,userId,key,cents,description,now,refundOf){
  const id=String(userId), receipts=state.walletReceipts||[];
  if(!Number.isSafeInteger(cents)||cents<=0)fail('Invalid wallet payment amount.');
  const previous=receipts.find(r=>r.userId===id&&r.key===key);
  if(previous){if(previous.amountCents!==cents||previous.description!==description)fail('Payment reference conflict.');return previous;}
  const wallets=state.wallets?.filter(w=>w.ownerType==='MEMBER'&&String(w.ownerId)===id)||[], w=wallets[0];
  if(wallets.length!==1||w.status!=='ACTIVE'||w.currency!=='ZAR'||state.cycleWalletReview?.[id])fail('An active ZAR wallet without a payment hold is required.');
  const balance=moneyCents(w.balance),available=moneyCents(w.availableBalance);
  if(balance===null||available===null||available>balance)fail('Wallet requires reconciliation.');
  if(refundOf&&!receipts.some(r=>r.userId===id&&r.reference===refundOf&&!r.refundOf&&r.amountCents===cents))fail('Original payment not found.');
  const delta=refundOf?cents:-cents;
  if(available+delta<0)fail('Insufficient available wallet balance. No payment was made.');
  if(!Number.isSafeInteger(balance+delta))fail('Wallet balance limit exceeded.');
  const reference='WP-'+randomUUID(), createdAt=now.toISOString();
  const receipt={userId:id,key,amountCents:cents,reference,description,createdAt,refundOf};
  w.balance=(balance+delta)/100;w.availableBalance=(available+delta)/100;
  (state.walletTransactions??=[]).push({id:randomUUID(),walletId:w.id,transactionType:refundOf?'REFUND':'PAYMENT',direction:refundOf?'IN':'OUT',amount:cents/100,description,reference,status:'SUCCESSFUL',createdAt});
  (state.walletReceipts??=[]).push(receipt);return receipt;
}
export function payMonth(state,userId,service,communityId,amountCents,body,now=new Date()){
  const id=String(userId),key=body.idempotencyKey;
  if(body.accepted!==true||body.amountCents!==amountCents||typeof key!=='string'||!/^[a-zA-Z0-9-]{16,100}$/.test(key))fail('Review and authorise the current wallet price.',400);
  const rows=state.walletPaidPeriods||[];
  const replay=rows.find(r=>r.userId===id&&r.key===key);
  if(replay){if(replay.serviceCode!==service||replay.communityId!==communityId||replay.amountCents!==amountCents)fail('Payment key already used.');return replay;}
  const last=rows.findLast(r=>r.userId===id&&r.serviceCode===service&&r.communityId===communityId);
  if(last?.paidUntil>now.toISOString())fail('Already paid for this period.');
  if((body.previousPeriod||'')!==(last?.paidUntil||''))fail('Payment period changed. Refresh before paying.');
  const receipt=walletEntry(state,id,'month:'+key,amountCents,body.description,now);
  const row={userId:id,key,communityId,serviceCode:service,amountCents,provider:'wallet',reference:receipt.reference,paidUntil:nextMonth(now),subscribedAt:now.toISOString(),status:'active',planCode:'configured-monthly',planLabel:body.description,tenantId:body.tenantId};
  (state.walletPaidPeriods??=[]).push(row);return row;
}
