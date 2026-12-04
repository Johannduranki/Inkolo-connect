import express from 'express';
import {payMonth} from './wallet-checkout.js';
import {randomUUID} from 'node:crypto';
import {identityBirthDate} from './identity-birth-date.js';
import {memberServiceScope,serviceEnabled} from './service-scope.js';
import {funeralCatalogue,publicFuneralPlan,churchCatalogueId} from './funeral-catalogue.js';
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
export function registeredFuneralMember(state,userId){
 const user=state.users?.find(u=>String(u.id)===String(userId));
 const profile=state.profiles?.find(p=>String(p.userId)===String(userId));
 const registration=state.registrationDetails?.find(p=>String(p.userId)===String(userId))?.details;
 const result={};
 for(const key of ['firstName','lastName'])if(typeof user?.[key]==='string'&&user[key].trim()&&user[key].trim().length<=100)result[key]=user[key].trim();
 for(const dob of [profile?.dateOfBirth,registration?.dateOfBirth]){
  if(typeof dob!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(dob))continue;
  const date=new Date(dob+'T00:00:00Z');
  if(Number.isFinite(+date)&&date.toISOString().slice(0,10)===dob&&date<=new Date()&&date.getUTCFullYear()>=1900){result.dateOfBirth=dob;break;}
 }
 if(!result.dateOfBirth){const inferred=identityBirthDate(profile?.idNumber)||identityBirthDate(registration?.idNumber);if(inferred)result.dateOfBirth=inferred;}
 return result;
}
export function funeralScope(state,userId,communityId){
 const scope=memberServiceScope(state,userId,communityId);
 if(!scope.community||!serviceEnabled(state,scope.community,'funeral-cover'))fail(403,'Funeral cover is not enabled for your community.');
 return scope;
}
export function funeralSummary(a){return {id:a.id,provider:'funeral',communityId:a.communityId,serviceCode:'funeral',planCode:a.plan.id,planLabel:a.plan.name,amountCents:a.amountCents,status:'pending',subscribedAt:a.createdAt};}
export function funeralSubscriptions(state,userId,communityId){return (state.funeralApplications||[]).filter(a=>a.userId===String(userId)&&a.communityId===communityId&&a.status==='submitted').map(funeralSummary);}
export function submitFuneral(state,userId,body){
 const scope=funeralScope(state,userId,body?.communityId),config=funeralCatalogue(state,scope.community);
 if(!config||body.revision!==config.revision)fail(409,'Plans have changed. Reload and review the current price.');
 if((body.catalogueId||'')!==(config.catalogueId||''))fail(409,'Cover assignment changed. Reload the current plans.');
 const church=config.productCode===churchCatalogueId;
 const plan=config.plans.find(p=>p.id===body.planId&&p.enabled);
 if(!plan)fail(400,'Choose an available cover plan.');
 if((state.serviceSubscriptions||[]).some(s=>String(s.userId)===String(userId)&&s.serviceCode==='funeral'&&s.status==='active'&&(!s.communityId||s.communityId===scope.communityId)))fail(409,'Existing funeral cover is recorded. Contact your administrator before changing plans.');
 if((state.funeralApplications||[]).some(a=>a.userId===String(userId)&&a.communityId===scope.communityId&&a.status==='submitted'))fail(409,'You already have a funeral cover application in this community.');
 if(body.accepted!==true)fail(400,'Confirm the application details and monthly amount.');
 const person=(p,label,dependant=false,spouse=false)=>{
  const firstName=typeof p?.firstName==='string'?p.firstName.trim():'',lastName=typeof p?.lastName==='string'?p.lastName.trim():'';
  if(!firstName||!lastName||firstName.length>100||lastName.length>100)fail(400,'Enter valid names for '+label+'.');
  const inferred=identityBirthDate(p?.idNumber),dob=p?.dateOfBirth||inferred,date=new Date(dob+'T00:00:00Z');
  if(typeof dob!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(dob)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==dob||date>new Date()||date.getUTCFullYear()<1900)fail(400,'Enter a valid date of birth for '+label+'.');
  const details={firstName,lastName,dateOfBirth:dob};
  if(church){
   if(p?.idNumber&&(!inferred||inferred!==dob))fail(400,'The ID and birth date for '+label+' must be valid and match.');
   const today=new Date().toISOString().slice(0,10),age=Number(today.slice(0,4))-Number(dob.slice(0,4))-(today.slice(5)<dob.slice(5)?1:0);
   if(!dependant||spouse){if(age<18||age>80)fail(400,'The member and spouse must be aged 18 to 80.');}
   else{if(age>25||(age>20&&p.isStudent!==true))fail(400,'Children must be aged 0 to 20, or up to 25 if studying.');details.isStudent=p.isStudent===true;}
  }
  if(dependant&&p.idNumber!=null&&p.idNumber!==''){
   if(typeof p.idNumber!=='string'||!/^\d{13}$/.test(p.idNumber.trim()))fail(400,'Enter a 13-digit ID number for '+label+' or leave it blank.');
   details.idNumber=p.idNumber.trim();
  }
  if(spouse&&p.contactNumber!=null&&p.contactNumber!==''){
   if(typeof p.contactNumber!=='string'||p.contactNumber.length>30)fail(400,'Enter a valid spouse contact number or leave it blank.');
   const contact=p.contactNumber.trim().replace(/[\s()-]/g,'');
   if(!/^\+?\d{7,15}$/.test(contact))fail(400,'Enter a valid spouse contact number or leave it blank.');
   details.contactNumber=contact;
  }
  return details;
 };
 const member=person({...body.member,...registeredFuneralMember(state,userId)},'the member');
 if(!Array.isArray(body.children)||body.children.length>plan.maxChildren)fail(400,'The number of children exceeds this plan limit.');
 if(plan.type==='single'&&(body.spouse||body.children.length))fail(400,'Individual cover cannot include dependants.');
 if(body.spouse&&!plan.includesSpouse)fail(400,'This plan does not include a spouse.');
 const spouse=body.spouse?person(body.spouse,'the spouse',true,true):null,children=body.children.map((p,i)=>person(p,'child '+(i+1),true));
 const row={id:randomUUID(),userId:String(userId),tenantId:scope.tenantId,communityId:scope.communityId,coverName:config.name,logoUrl:config.logoUrl,configRevision:config.revision,plan:{id:plan.id,name:plan.name,type:plan.type,maxChildren:plan.maxChildren,includesSpouse:plan.includesSpouse},amountCents:plan.sellingCents,member,spouse,children,status:'submitted',paymentStatus:'unpaid',coverStatus:'pending_provider_confirmation',createdAt:new Date().toISOString(),accepted:true};
 if(church){
  const clean=(value,label,required=true,max=200)=>{if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))fail(400,'Enter '+label+'.');return value.trim();};
  const phone=(value,label)=>{const number=clean(value,label).replace(/[\s()-]/g,'');if(!/^\+?\d{7,15}$/.test(number))fail(400,'Enter a valid '+label+'.');return number;};
  const saved=registeredFuneralContact(state,userId),input={...body.applicant};
  const idNumber=saved.idNumber||input.idNumber||'';
  if(idNumber&&identityBirthDate(idNumber)!==member.dateOfBirth)fail(400,'The member ID and birth date must match.');
  row.applicant={idNumber,telephoneNumber:phone(input.telephoneNumber||saved.telephoneNumber,'member telephone number'),email:clean(input.email||saved.email||'','email',false),address:clean(input.address||saved.address,'street address'),city:clean(input.city||saved.city,'town or city'),postalCode:clean(input.postalCode||saved.postalCode||'','postal code',false,20)};
  if(row.applicant.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.applicant.email))fail(400,'Enter a valid email address or leave it blank.');
  const b=body.beneficiary;
  if(!identityBirthDate(b?.idNumber))fail(400,'Enter a valid 13-digit South African ID number for the beneficiary.');
  row.beneficiary={firstName:clean(b?.firstName,'beneficiary first name',true,100),lastName:clean(b?.lastName,'beneficiary surname',true,100),relationship:clean(b?.relationship,'beneficiary relationship',true,100),contactNumber:phone(b?.contactNumber,'beneficiary contact number'),idNumber:b.idNumber.trim()};
  Object.assign(row,{catalogueId:config.catalogueId,productCode:churchCatalogueId,paymentMethod:'cycle',benefits:publicFuneralPlan(config,plan).benefits,nominatedChurch:scope.community.name});
  row.plan.coverAmountCents=plan.coverAmountCents;
 }
 (state.funeralApplications??=[]).push(row);return row;
}
export function registeredFuneralContact(state,userId){
 const user=state.users?.find(u=>String(u.id)===String(userId))||{},profile=state.profiles?.find(p=>String(p.userId)===String(userId))||{},registration=state.registrationDetails?.find(p=>String(p.userId)===String(userId))?.details||{};
 return Object.fromEntries(['idNumber','telephoneNumber','email','address','city','postalCode'].map(key=>[key,profile[key]||user[key]||registration[key]||'']));
}
export function createFuneralApplicationRouter({requireAuth,resolveUser,readState,updateState}){
 const memberView=row=>{
  if(!row?.beneficiary?.idNumber)return row;
  const {idNumber,...beneficiary}=row.beneficiary;
  return {...row,beneficiary:{...beneficiary,idLastFour:idNumber.slice(-4)}};
 };
 const router=express.Router();router.use(requireAuth);router.use(async(req,res,next)=>{try{res.set('Cache-Control','no-store');if((await resolveUser(req.auth.sub))?.status!=='active')return res.sendStatus(403);next();}catch(e){next(e);}});
 router.get('/',(req,res,next)=>{try{
  const state=readState(),scope=funeralScope(state,req.auth.sub,req.query.communityId),config=funeralCatalogue(state,scope.community);
  res.json({communityId:scope.communityId,communityName:scope.community.name,member:registeredFuneralMember(state,req.auth.sub),applicant:registeredFuneralContact(state,req.auth.sub),catalogueId:config?.catalogueId||'',productCode:config?.productCode||'',paymentMethod:config?.paymentMethod||'wallet',revision:config?.revision||0,name:config?.name||'Funeral Cover',logoUrl:config?.logoUrl||'',plans:(config?.plans||[]).filter(p=>p.enabled).map(p=>publicFuneralPlan(config,p)),application:memberView((state.funeralApplications||[]).find(a=>a.userId===String(req.auth.sub)&&a.communityId===scope.communityId&&a.status==='submitted')||null)});
 }catch(e){next(e);}});
 router.post('/premium',async(req,res,next)=>{try{const id=String(req.auth.sub),b=req.body||{};res.json(await updateState(s=>{const scope=funeralScope(s,id,b.communityId),a=(s.funeralApplications||[]).find(a=>a.id===b.applicationId&&a.userId===id&&a.communityId===scope.communityId&&a.status==='submitted');if(!a)fail(404,'Application unavailable.');if(a.paymentMethod==='cycle')fail(409,'Use Cycle Pay for this funeral premium.');if(!['unpaid','wallet_paid'].includes(a.paymentStatus))fail(409,'Existing premium payment requires review.');const r=payMonth(s,id,'funeral:'+a.id,scope.communityId,a.amountCents,{...b,tenantId:scope.tenantId,description:a.plan.name+' funeral premium'});a.paymentStatus='wallet_paid';if(!a.paidUntil||a.paidUntil<r.paidUntil)a.paidUntil=r.paidUntil;return r;}));}catch(e){next(e);}});
 router.post('/',async(req,res,next)=>{try{res.status(201).json(memberView(await updateState(s=>submitFuneral(s,req.auth.sub,req.body))));}catch(e){next(e);}});
 router.post('/cancel',async(req,res,next)=>{try{await updateState(s=>{const a=(s.funeralApplications||[]).find(a=>a.id===req.body?.id&&a.userId===String(req.auth.sub)&&a.status==='submitted');if(!a)fail(404,'Application not found.');a.status='cancelled';a.cancelledAt=new Date().toISOString();});res.json({cancelled:true});}catch(e){next(e);}});
 router.use((e,req,res,next)=>e.status?res.status(e.status).json({message:e.message}):next(e));return router;
}
