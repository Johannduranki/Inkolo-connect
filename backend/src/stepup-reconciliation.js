import {cents} from './stepup-history.js';

const phone=value=>{let p=String(value||'').replace(/\D/g,'');if(p.startsWith('0027'))p=p.slice(2);return p.startsWith('27')&&p.length===11?'0'+p.slice(2):p;};
const name=value=>String(value||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const tally=rows=>rows.reduce((out,key)=>(out[key]=(out[key]||0)+1,out),{});
export function reviewAccount(source,currentUsers,sourceMap){
 const p=phone(source.phone_number),matches=currentUsers.filter(u=>phone(u.telephoneNumber)===p);
 const provenance=currentUsers.filter(u=>String(u.sourceUserId)===String(source.id)&&['duranki-core','duranki-core-superuser'].includes(u.importSource));
 const mappedId=sourceMap?.[source.id],candidate=provenance.length===1?provenance[0]:null;
 const flags=[];
 if(!/^0\d{9}$/.test(p))flags.push('INVALID_SOURCE_TELEPHONE');
 if(matches.length>1)flags.push('DUPLICATE_CURRENT_TELEPHONE');
 if(!matches.length)flags.push('NO_CURRENT_TELEPHONE_MATCH');
 if(!name(source.first_name)||!name(source.last_name))flags.push('SOURCE_NAME_INCOMPLETE');
 if(candidate&&(!name(candidate.firstName)||!name(candidate.lastName)))flags.push('CURRENT_NAME_INCOMPLETE');
 if(candidate&&(name(candidate.firstName)!==name(source.first_name)||name(candidate.lastName)!==name(source.last_name)))flags.push('NAME_DIFFERENCE');
 if(candidate&&phone(candidate.telephoneNumber)!==p)flags.push('TELEPHONE_DIFFERENCE');
 if(candidate?.status!=='active')flags.push(candidate?'CURRENT_ACCOUNT_INACTIVE':'NO_UNIQUE_PROVENANCE');
 const confirmed=!!candidate&&String(mappedId)===String(candidate.id);
 if(candidate&&!confirmed)flags.push('IMPORT_MAP_NOT_CONFIRMED');
 return {sourceUserId:String(source.id),name:[source.first_name,source.last_name].filter(Boolean).join(' '),documentedCurrentUserId:confirmed?String(candidate.id):null,provenanceConfirmed:confirmed,currentStatus:candidate?.status||null,flags,action:confirmed?'Source identity located through both original import references; leave login and historical access unchanged pending identity/status review.':'Obtain original import evidence and member identity confirmation before linking.'};
}

export function additionalLedger(summary,transactions,wallets,types){
 const existing=new Set(summary.ledger.map(r=>String(r.id)));
 const extra=transactions.filter(r=>!existing.has(String(r.id))&&/loan|repay|boost/i.test(String(r.reference_type||'')+' '+String(types.find(t=>String(t.id)===String(r.transaction_type_id))?.code||'')));
 const ledger=[...summary.ledger,...extra.map(r=>({...r,currency:wallets.find(w=>String(w.id)===String(r.wallet_id))?.currency_code||null}))];
 return {...summary,ledger,hasHistory:!!summary.hasHistory||ledger.length>0,flags:[...new Set([...summary.flags,...(extra.length?['ADDITIONAL_UNALLOCATED_LEDGER_EVIDENCE','BALANCE_NOT_RECONCILED']:[]),...(ledger.some(r=>r.currency!=='ZAR')?['LEDGER_CURRENCY_REVIEW']:[])])],outstandingCents:null,collectionsEnabled:false};
}

export function reconcileEvidence(snapshot,supplement,currentUsers,unmatchedIds,sourceMap){
 if(snapshot.sourceSha256!==supplement.sourceSha256)throw Error('Supplement belongs to another source');
 const t=snapshot.tables,plans=new Set(t.subscription_plan.filter(p=>/step.?up|boost/i.test(p.name)).map(p=>String(p.id)));
 if(!plans.size)throw Error('StepUp plan not identified');
 const payments=t.payment.filter(p=>plans.has(String(p.subscription_id)));
 const accounts=t.users.filter(u=>unmatchedIds.includes(String(u.id))).map(u=>reviewAccount(u,currentUsers,sourceMap));
 const ledger=t.wallet_transaction.filter(r=>/loan|repay|boost/i.test(String(r.reference_type||'')+' '+String(t.transaction_type.find(k=>String(k.id)===String(r.transaction_type_id))?.code||'')));
 const parse=v=>{try{return typeof v==='string'?JSON.parse(v):v||{};}catch{return {};}};
 const loans=t.loan_applications.map(loan=>{
  const id=String(loan.id),userId=String(loan.vendor_id),userPayments=payments.filter(p=>String(p.user_id)===userId);
  const repayments=t.loan_repayments.filter(r=>String(r.loan_id)===id),contracts=supplement.tables.loan_contracts.filter(c=>String(c.loan_application_id)===id);
  const boosts=t.boost_program_application.filter(b=>String(b.loan_application_id)===id||String(loan.boost_application_id)===String(b.id));
  const issues=['NO_VERIFIED_PER_LOAN_PAYMENT_ALLOCATION','CONTRACT_CURRENCY_NOT_RECORDED'];
  if(!['approved','disbursed','settled'].includes(loan.status))issues.push('LOAN_NOT_CONFIRMED_APPROVED');
  const funded=boosts.filter(b=>{const row=t.wallet_transaction.find(r=>String(r.id)===String(b.wallet_transaction_id));const wallet=row&&t.wallet.find(w=>String(w.id)===String(row.wallet_id));return row?.status==='completed'&&String(wallet?.user_id)===userId&&cents(row.amount)===cents(b.boost_amount);});
  if(funded.length!==1)issues.push('NO_UNIQUE_LINKED_DISBURSEMENT');
  if(!contracts.some(c=>c.signed_at))issues.push('NO_SIGNED_CONTRACT_DATE');
  if(!repayments.length&&!t.repayment_schedule.some(r=>String(r.loan_id)===id))issues.push('NO_REPAYMENT_SCHEDULE');
  const details=parse(supplement.tables.loan_applications.find(l=>String(l.id)===id)?.loan_summary);
  if(details.totalPayable!=null&&cents(details.totalPayable)!==cents(loan.total_repayment))issues.push('CONTRACT_TOTAL_DISAGREEMENT');
  return {loanId:id,sourceUserId:userId,recordedStatus:loan.status,principal:loan.loan_amount,contractTotal:loan.total_repayment,boostIds:boosts.map(b=>String(b.id)),linkedDisbursementIds:funded.map(b=>String(b.wallet_transaction_id)),contractIds:contracts.map(c=>String(c.id)),repaymentIds:repayments.map(r=>String(r.id)),candidateCompletedPaymentIds:userPayments.filter(p=>p.status==='completed').map(p=>String(p.id)),issues,outstandingCents:null,reconciled:false};
 });
 const completed=payments.filter(p=>p.status==='completed'),totals={},references=new Map();
 for(const p of completed){const n=cents(p.amount);if(n===null||n<0)throw Error('Invalid completed payment amount');const currency=p.currency||'UNSPECIFIED';totals[currency]=(totals[currency]||0)+n;if(!Number.isSafeInteger(totals[currency]))throw Error('Unsafe total');for(const field of ['transaction_id','payfast_payment_id'])if(p[field]){const key=field+':'+p[field];references.set(key,[...(references.get(key)||[]),String(p.id)]);}}
 const repeatedReferenceGroups=[...references.values()].filter(ids=>ids.length>1);
 return {version:1,sourceSha256:snapshot.sourceSha256,sourceDate:snapshot.sourceDate,collectionsEnabled:false,accounts,loans,payments,ledger,repeatedReferenceGroups,
  summary:{accountsReviewed:accounts.length,provenanceConfirmed:accounts.filter(a=>a.provenanceConfirmed).length,accountIssues:tally(accounts.flatMap(a=>a.flags)),loansReviewed:loans.length,balancesReconciled:0,loanIssues:tally(loans.flatMap(l=>l.issues)),paymentStatuses:tally(payments.map(p=>p.status)),recordedCompletedPaymentTotalsCents:totals,completedWithoutProviderReference:completed.filter(p=>!p.transaction_id&&!p.payfast_payment_id).length,repeatedProviderReferenceGroups:repeatedReferenceGroups.length,ledgerEntriesForReview:ledger.length},
  limitations:['Recorded completed totals are not certified repayments or outstanding balances. No per-loan allocation is inferred from dates, same member, descriptions or numeric reference coincidences.','Wallet credits may mirror payment rows. No ledger amount is added to or subtracted from a loan.','Contract, approval, disbursement and provider settlement evidence must agree before a balance can be certified.','No account link, password, status, financial record or collection setting was changed.']};
}
