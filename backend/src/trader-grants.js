import express from 'express';
import {randomUUID} from 'node:crypto';
import {communityPermissions} from './tenant-access.js';
import {inkoloTenantId,traderCommunityId,traderMemberCommunityId,traderAliases} from './trader-community-hierarchy.js';
import {transferBalances,moneyCents} from './wallet-security.js';

const community={id:traderCommunityId,tenantId:inkoloTenantId};
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
function authorize(s,id){
  const user=s.users.find(u=>String(u.id)===String(id));
  if(!communityPermissions(s,user,community).includes('grants.disburse'))fail(403,'Trader Connect grant permission required.');
}
function traders(s){
  const aliases=new Set([traderCommunityId,traderMemberCommunityId,...traderAliases(s)]);
  const ids=new Set((s.memberCommunities||[]).filter(m=>m.tenantId===inkoloTenantId&&aliases.has(m.communityId||m.churchId)).map(m=>String(m.memberId)));
  return s.users.filter(u=>ids.has(String(u.id))&&u.status==='active');
}
function fundingWallet(s){
  const rows=(s.wallets||[]).filter(w=>w.ownerType==='GRANT_FUND'&&w.ownerId===traderCommunityId);
  return rows.length===1&&rows[0].currency==='ZAR'&&rows[0].status==='ACTIVE'?rows[0]:null;
}
export function grantDirectory(s,actor){
  authorize(s,actor);const fund=fundingWallet(s);
  return {availableCents:fund?moneyCents(fund.availableBalance):null,traders:traders(s).map(u=>({id:String(u.id),name:[u.firstName,u.lastName].filter(Boolean).join(' ')}))};
}
export function disburse(s,actor,body){
  authorize(s,actor);
  const {recipientIds,amountCents}=body||{},round=String(body?.round||'').trim().toUpperCase();
  if(!/^[A-Z0-9][A-Z0-9-]{2,63}$/.test(round)||!Number.isSafeInteger(amountCents)||amountCents<1||amountCents>100000000||!Array.isArray(recipientIds)||!recipientIds.length||recipientIds.length>500||recipientIds.some(id=>typeof id!=='string')||new Set(recipientIds).size!==recipientIds.length)fail(400,'Enter a grant round, a positive amount and 1 to 500 distinct traders.');
  const ids=[...recipientIds].sort(),previous=(s.traderGrantBatches||[]).filter(b=>b.round===round);
  const replay=previous.find(b=>b.amountCents===amountCents&&b.recipientIds.length===ids.length&&b.recipientIds.every((id,i)=>id===ids[i]));
  if(replay)return {reference:replay.reference,totalCents:replay.totalCents,count:ids.length,replayed:true};
  const credited=new Set(previous.flatMap(b=>b.recipientIds));
  if(ids.some(id=>credited.has(id)))fail(409,'A selected trader has already received this grant round.');
  const eligible=new Set(traders(s).map(u=>String(u.id)));
  if(ids.some(id=>id===String(actor)||!eligible.has(id)))fail(403,'Select other active Trader Connect members only.');
  const fund=fundingWallet(s), totalCents=ids.length*amountCents;
  if(!fund||s.cycleWalletReview?.[fund.ownerId]||moneyCents(fund.availableBalance)<totalCents)fail(409,'The Trader Connect funding wallet is unavailable or insufficiently funded.');
  const wallets=new Map();
  for(const w of s.wallets)if(w.ownerType==='MEMBER')wallets.set(String(w.ownerId),wallets.has(String(w.ownerId))?null:w);
  const source={...fund},updates=[],reference='GRANT-'+randomUUID(),createdAt=new Date().toISOString(),amount=amountCents/100;
  for(const id of ids){
    const w=wallets.get(id);
    if(!w||w.id===fund.id||s.cycleWalletReview?.[id])fail(409,'A selected wallet is missing, ambiguous or on hold.');
    const [balance,availableBalance,credit,availableCredit]=transferBalances(source,w,amount);
    Object.assign(source,{balance,availableBalance});updates.push({w,balance:credit,availableBalance:availableCredit});
  }
  Object.assign(fund,{balance:source.balance,availableBalance:source.availableBalance});
  const ledger=s.walletTransactions??=[];
  const entry=(walletId,direction,value)=>({id:randomUUID(),walletId,transactionType:'GRANT',amount:value,direction,description:'Trader Connect grant '+round,reference,status:'SUCCESSFUL',createdAt});
  ledger.push(entry(fund.id,'OUT',totalCents/100));
  for(const {w,balance,availableBalance} of updates){Object.assign(w,{balance,availableBalance});ledger.push(entry(w.id,'IN',amount));}
  (s.traderGrantBatches??=[]).push({reference,round,recipientIds:ids,amountCents,totalCents,actorId:String(actor),createdAt});
  return {reference,totalCents,count:ids.length};
}
export function grantRouter({requireAuth,readState,updateState,databaseAvailable}){
  const router=express.Router();router.use(requireAuth);router.use((req,res,next)=>{res.set('Cache-Control','no-store');return databaseAvailable?res.sendStatus(503):next();});
  router.get('/',(req,res)=>res.json(grantDirectory(readState(),req.auth.sub)));
  router.post('/',async(req,res)=>res.json(await updateState(s=>disburse(s,req.auth.sub,req.body))));
  router.use((e,req,res,next)=>e.status?res.status(e.status).json({message:e.message}):next(e));return router;
}
