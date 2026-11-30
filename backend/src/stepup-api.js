import express from 'express';
import {platformAdmin} from './tenant-access.js';
import {identityHash} from './stepup-history.js';

// Deliberately excludes raw identity, contract documents, card tokens and payment identifiers.
export function statement(row){
 const s=row.summary;
 const pick=(items,fields)=>(items||[]).map(item=>Object.fromEntries([...fields,'sourceUserId'].map(k=>[k,item[k]??null])));
 return {id:row.source_id,name:row.display_name,hasHistory:!!row.has_history,flags:s.flags,outstandingCents:null,collectionsEnabled:false,
  recordedPaymentTotals:s.recordedPaymentTotals,sourceAccounts:row.sourceAccounts||[row.source_id],
  memberships:pick(s.memberships,['id','community_id','status']),
  subscriptions:pick(s.subscriptions,['id','subscription_plan_id','status','last_payment','next_payment']),
  loans:pick(s.loans,['id','loan_amount','total_repayment','monthly_repayment','repayment_term','status','created']),
  boosts:pick(s.boosts,['id','boost_amount','status','submitted','wallet_transaction_id']),
  repayments:pick(s.repayments,['id','loan_id','due_date','amount','status']),
  payments:pick(s.payments,['id','amount','currency','status','payment_date']),
  ledger:pick(s.ledger,['id','amount','currency','status','processed','transaction_type_id']),
  schedules:pick(s.schedules,['id','loan_id','day','amount']),
  contracts:pick(s.contracts,['id','loan_application_id','signed_at'])};
}
export function createStepupRouter({requireAuth,resolveUser,store,identityLinks}){
 const ownMember=async(batch,user)=>{
  const group=await identityLinks?.forUser(user.id);
  if(group)return store.linkedMember(batch,group,user);
  const row=await store.member(batch,user.id,true);
  return row?.identity_hash===identityHash(user)?row:null;
 };
 const router=express.Router();
 router.use(requireAuth);
 router.use(async(req,res,next)=>{
  try{
   res.set('Cache-Control','no-store');
   const user=await resolveUser(req.auth.sub);
   if(!user||user.status!=='active')return res.sendStatus(403);
   req.historyUser=user;req.historyAdmin=platformAdmin(user);
   if(!['GET','HEAD'].includes(req.method))return res.status(405).set('Allow','GET, HEAD').json({message:'Historical review only. Collections and changes are disabled.'});
   next();
  }catch(error){next(error);}
 });
 router.get('/access',async(req,res,next)=>{try{
  const batch=await store.batch();
  const member=batch&&await ownMember(batch.id,req.historyUser);
  const linked=!!member;
  res.json({admin:req.historyAdmin,hasHistory:linked&&!!member.has_history,collectionsEnabled:false,sourceDate:batch?.sourceDate||null});
 }catch(error){next(error);}});
 router.get('/members',async(req,res,next)=>{try{
  if(!req.historyAdmin)return res.sendStatus(403);
  const {search='',offset='0',all='false'}=req.query;
  if(typeof search!=='string'||search.length>100||typeof offset!=='string'||!/^\d{1,7}$/.test(offset)||!['false','true'].includes(all))return res.sendStatus(400);
  const batch=await store.batch();if(!batch)return res.status(503).json({message:'Historical backup has not been imported.'});
  res.json({...await store.list(batch.id,{search,offset:Number(offset),historyOnly:all!=='true'}),sourceDate:batch.sourceDate,counts:batch.counts,collectionsEnabled:false});
 }catch(error){next(error);}});
 router.get('/statement/:id',async(req,res,next)=>{try{
  if(req.params.id!=='me'&&!req.historyAdmin)return res.sendStatus(403);
  const batch=await store.batch();if(!batch)return res.status(503).json({message:'Historical backup has not been imported.'});
  const own=req.params.id==='me',row=own?await ownMember(batch.id,req.historyUser):await store.member(batch.id,req.params.id);
  if(!row)return res.status(404).json({message:'No verified historical account link. Please ask Duranki to review your account.'});
  res.json({...statement(row),sourceDate:batch.sourceDate});
 }catch(error){next(error);}});
 router.use((error,_req,res,_next)=>res.status(503).json({message:'Historical records are temporarily unavailable. No payment has been taken.'}));
 return router;
}
