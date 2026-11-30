import {createHash} from 'node:crypto';
export const digest=value=>createHash('sha256').update(value).digest('hex');
const phone=v=>{let s=String(v||'').replace(/[\s()+-]/g,'');if(s.startsWith('27'))s='0'+s.slice(2);return /^0\d{9}$/.test(s)?s:'';};
const name=v=>String(v||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export function identityHash(u){
  const number=phone(u.telephoneNumber??u.phone_number??u.telephone_number),first=name(u.firstName??u.first_name),last=name(u.lastName??u.last_name);
  return number&&first&&last?digest(JSON.stringify([String(u.id),number,first,last])):null;
}
export function cents(v){
  const match=/^(-?)(\d{1,12})(?:\.(\d{1,2}))?$/.exec(String(v));
  if(!match)return null;
  const result=(Number(match[2])*100+Number((match[3]||'').padEnd(2,'0')))*(match[1]?-1:1);
  return Number.isSafeInteger(result)?result:null;
}
export const sourceFields={
  users:['id','community_id','first_name','last_name','phone_number','status'],
  members:['id','user_id','community_id','first_name','last_name','status'],
  community:['id','tenant_id','name','slug','status'],
  vendor_eligibility:['id','vendor_id','community_id','is_eligible','approved_loan_amounts','credit_score'],
  boost_program_application:['id','vendor_id','community_id','tenant_id','loan_application_id','wallet_transaction_id','boost_amount','status','tc_accepted','terms_accepted','submitted','reviewed','repayments_deadline'],
  loan_applications:['id','vendor_id','community_id','tenant_id','loan_amount','interest_rate','repayment_term','monthly_repayment','total_repayment','status','boost_application_id','created','updated'],
  loan_contracts:['id','loan_application_id','signed_at','signed_by','created'],
  loan_repayments:['id','loan_id','due_date','amount','status','created_at','updated_at'],
  repayment_schedule:['id','loan_id','agent_id','day','amount','created_at'],
  daily_repayment:['id','payment_id','operator_id','consent_received'],
  payment:['id','user_id','subscription_id','amount','payment_date','status','payfast_payment_id','invoice_number','reference_code','currency','payment_method','transaction_id'],
  wallet:['id','user_id','community_id','tenant_id','balance','available_balance','pending_amount','currency_code','status'],
  wallet_transaction:['id','wallet_id','transaction_type_id','amount','balance_before','balance_after','reference_id','reference_type','status','processed','created'],
  transaction_type:['id','code','name','is_credit'],
  subscription_plan:['id','name','price'],
  user_subscription:['id','user_id','subscription_plan_id','status','last_payment','next_payment']
};
export function prepareHistory(snapshot,currentUsers=[]){
  if(snapshot.version!==1||!/^[a-f0-9]{64}$/.test(snapshot.sourceSha256||'')||!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.sourceDate||''))throw Error('Invalid historical source manifest');
  const tables=snapshot.tables,records=[],counts={};
  if(!tables||Object.keys(tables).some(key=>!Object.hasOwn(sourceFields,key)))throw Error('Unknown source table');
  for(const [table,fields] of Object.entries(sourceFields)){
    const rows=tables?.[table];if(!Array.isArray(rows)||snapshot.counts?.[table]!==rows.length)throw Error('Source table count mismatch: '+table);
    const ids=new Set();counts[table]=rows.length;
    for(const row of rows){
      const id=String(row.id);if(!/^\d+$/.test(id)||ids.has(id)||Object.keys(row).some(k=>!fields.includes(k)))throw Error('Invalid source record in '+table);
      ids.add(id);
    }
  }
  const index=rows=>new Map(rows.map(r=>[String(r.id),r]));
  const users=index(tables.users),loans=index(tables.loan_applications),wallets=index(tables.wallet),payments=index(tables.payment);
  const owner=(table,r)=>{
    if(table==='users')return r.id;
    if(['members','payment','wallet','user_subscription'].includes(table))return r.user_id;
    if(['vendor_eligibility','boost_program_application','loan_applications'].includes(table))return r.vendor_id;
    if(['loan_repayments','repayment_schedule'].includes(table))return loans.get(String(r.loan_id))?.vendor_id;
    if(table==='loan_contracts')return loans.get(String(r.loan_application_id))?.vendor_id;
    if(table==='wallet_transaction')return wallets.get(String(r.wallet_id))?.user_id;
    if(table==='daily_repayment')return payments.get(String(r.payment_id))?.user_id;
    return null;
  };
  const relatedTypes=new Set(tables.transaction_type.filter(r=>/loan|repay|boost/i.test(r.code+' '+r.name)).map(r=>String(r.id)));
  const boostTransactions=new Set(tables.boost_program_application.map(r=>String(r.wallet_transaction_id)));
  const stepPlans=new Set(tables.subscription_plan.filter(r=>/step.?up|boost/i.test(r.name)).map(r=>String(r.id)));
  if(!stepPlans.size)throw Error('StepUp subscription plan not identified');
  const groups=new Map(tables.users.map(u=>[String(u.id),{loans:[],boosts:[],repayments:[],payments:[],ledger:[],contracts:[],schedules:[]}]));
  let orphanRecords=0;
  for(const [table,rows]of Object.entries(tables))for(const r of rows){
    const userId=owner(table,r),sourceUserId=userId==null?null:String(userId);
    if(sourceUserId&&!users.has(sourceUserId))orphanRecords++;
    const json=JSON.stringify(r);records.push({table,id:String(r.id),userId:sourceUserId,json,sha256:digest(json)});
    const g=groups.get(sourceUserId);if(!g)continue;
    if(table==='loan_applications')g.loans.push(r);
    if(table==='boost_program_application')g.boosts.push(r);
    if(table==='loan_repayments')g.repayments.push(r);
    if(table==='loan_contracts')g.contracts.push(r);
    if(table==='repayment_schedule')g.schedules.push(r);
    if(table==='payment'&&stepPlans.has(String(r.subscription_id)))g.payments.push(r);
    if(table==='wallet_transaction'&&(relatedTypes.has(String(r.transaction_type_id))||boostTransactions.has(String(r.id))))g.ledger.push({...r,currency:wallets.get(String(r.wallet_id))?.currency_code||null});
  }
  const sourceNumbers=new Map(),currentNumbers=new Map();
  for(const u of tables.users){const p=phone(u.phone_number);if(p)sourceNumbers.set(p,(sourceNumbers.get(p)||0)+1);}
  for(const u of currentUsers){const p=phone(u.telephoneNumber);if(p)currentNumbers.set(p,(currentNumbers.get(p)||0)+1);}
  const current=new Map(currentUsers.map(u=>[phone(u.telephoneNumber),u])),members=[];
  for(const u of tables.users){
    const id=String(u.id),g=groups.get(id),hash=identityHash(u),p=phone(u.phone_number);
    const candidate=current.get(p);
    const linked=hash&&candidate&&name(candidate.firstName)===name(u.first_name)&&name(candidate.lastName)===name(u.last_name)&&sourceNumbers.get(p)===1&&currentNumbers.get(p)===1;
    const flags=new Set(),hasHistory=Object.values(g).some(rows=>rows.length);
    if(!linked)flags.add('ACCOUNT_LINK_REVIEW');
    if(hasHistory)flags.add('BALANCE_NOT_RECONCILED');
    if(g.loans.some(l=>l.status==='pending')&&g.boosts.some(b=>b.wallet_transaction_id))flags.add('APPROVAL_STATUS_CONFLICT');
    if(g.payments.length)flags.add('PAYMENTS_NOT_ALLOCATED_TO_LOANS');
    if(g.loans.length>1)flags.add('MULTIPLE_LOAN_APPLICATIONS');
    if(g.loans.length&&!g.repayments.length&&!g.schedules.length)flags.add('REPAYMENT_SCHEDULE_MISSING');
    if(g.loans.length)flags.add('CONTRACT_CURRENCY_NOT_RECORDED');
    if(g.ledger.some(r=>r.currency!=='ZAR'))flags.add('LEDGER_CURRENCY_REVIEW');
    if(g.boosts.some(b=>b.wallet_transaction_id&&!g.ledger.some(r=>String(r.id)===String(b.wallet_transaction_id)&&r.status==='completed')))flags.add('DISBURSEMENT_LINK_REVIEW');
    const references=g.payments.filter(r=>r.status==='completed').map(r=>r.transaction_id||r.payfast_payment_id||r.invoice_number).filter(Boolean);
    if(new Set(references).size!==references.length)flags.add('DUPLICATE_PAYMENT_REFERENCE');
    const totals={};
    for(const r of g.payments.filter(r=>r.status==='completed')){
      const amount=cents(r.amount),currency=r.currency||'UNSPECIFIED';
      if(amount===null||amount<0){flags.add('INVALID_PAYMENT_AMOUNT');continue;}
      totals[currency]=(totals[currency]||0)+amount;
      if(!Number.isSafeInteger(totals[currency]))throw Error('Source amount exceeds safe range');
    }
    const summary={...g,recordedPaymentTotals:totals,outstandingCents:null,collectionsEnabled:false,flags:[...flags],hasHistory};
    members.push({sourceId:id,currentUserId:linked?String(candidate.id):null,identityHash:linked?identityHash(candidate):null,name:[u.first_name,u.last_name].filter(Boolean).join(' ').slice(0,220)||'Unnamed source member',traderMember:tables.members.some(m=>String(m.user_id)===id&&String(m.community_id)==='2'),summary});
  }
  return {batchId:snapshot.sourceSha256,sourceDate:snapshot.sourceDate,counts,orphanRecords,records,members};
}
