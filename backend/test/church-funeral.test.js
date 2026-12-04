import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {churchState,churchApplication,child,syntheticId} from './fixtures/church-funeral.js';
import {submitFuneral} from '../src/funeral-applications.js';
import {createFuneralApplicationRouter} from '../src/funeral-applications.js';
import {churchCatalogueId,churchFuneralCatalogue,funeralCatalogue,publicFuneralPlan} from '../src/funeral-catalogue.js';
import {saveFuneralConfig,assignFuneralCatalogue,createFuneralConfigRouter} from '../src/funeral-cover-config.js';

test('flyer has eight correct price/cover combinations; costs are unknown, not invented',()=>{
 const c=churchFuneralCatalogue();assert.equal(c.plans.length,8);
 assert.deepEqual(c.plans.map(p=>p.sellingCents),[5400,6200,7000,7800,8600,10200,11800,13400]);
 for(const p of c.plans){assert.equal(p.costCents,null);assert.equal(p.maxChildren,p.type==='family'?3:0);const view=publicFuneralPlan(c,p);assert.equal(view.benefits.stillbornCents,p.coverAmountCents/4);assert.equal(view.benefits.churchServiceCents,250000);assert(!('costCents' in view));}
});
test('catalogue assignments are scoped and do not reprice existing applications or global plans',()=>{
 const s=churchState(),global=structuredClone(s.funeralCoverConfig),a=submitFuneral(s,'member',churchApplication());
 const c=structuredClone(s.funeralCoverCatalogues[churchCatalogueId]);c.plans[4].sellingCents=9000;
 saveFuneralConfig(s,'admin',c);assert.equal(a.amountCents,8600);assert.deepEqual(s.funeralCoverConfig,global);
 assert.equal(funeralCatalogue(s,{id:'unassigned'}).name,global.name);
 assignFuneralCatalogue(s,'admin',{communityId:'community-test',catalogueId:'',previousCatalogueId:churchCatalogueId});
 assert.equal(funeralCatalogue(s,{id:'community-test'}).name,global.name);assert.equal(a.paymentMethod,'cycle');
 assert.throws(()=>assignFuneralCatalogue(s,'admin',{communityId:'community-test',catalogueId:'unknown'}),{status:400});
 assert.throws(()=>submitFuneral(s,'member',churchApplication()),{status:409});
});
test('family accepts three children using ID or DOB and stores the separate stillborn benefit',()=>{
 const body=churchApplication(),one=child(),two={...child(),dateOfBirth:'',idNumber:syntheticId(child().dateOfBirth)};
 body.children=[one,two,child()];const a=submitFuneral(churchState(),'member',body);
 assert.equal(a.children.length,3);assert.equal(a.children[1].dateOfBirth,one.dateOfBirth);assert.equal(a.benefits.stillbornCents,500000);
 assert.equal(a.amountCents,8600);assert.equal(a.paymentStatus,'unpaid');assert.equal(a.coverStatus,'pending_provider_confirmation');
 assert.equal(a.member.firstName,'Synthetic');assert.equal(a.beneficiary.contactNumber,'0990000102');
});
test('new Single and Family applications require the beneficiary ID; errors never write a partial application',()=>{
 for(const type of ['single','family']){
  const body=churchApplication(type),valid=body.beneficiary.idNumber;
  for(const value of [undefined,'','invalid',Number(valid),valid.slice(0,-1),valid.slice(0,-1)+((Number(valid.at(-1))+1)%10),syntheticId('2001-02-31')]){
   const s=churchState();body.beneficiary.idNumber=value;
   assert.throws(()=>submitFuneral(s,'member',body),{status:400,message:/beneficiary/});assert.equal(s.funeralApplications?.length||0,0);
  }
  body.beneficiary.idNumber=valid;assert.equal(submitFuneral(churchState(),'member',body).beneficiary.idNumber,valid);
 }
});
test('member responses conceal the full beneficiary ID and legacy applications remain readable',async t=>{
 const state=churchState(),app=express(),body=churchApplication();app.use(express.json());
 app.use(createFuneralApplicationRouter({requireAuth:(r,s,next)=>{r.auth={sub:'member'};next();},resolveUser:async()=>state.users[0],readState:()=>state,updateState:fn=>fn(state)}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>{server.closeAllConnections();server.close();});
 const url='http://127.0.0.1:'+server.address().port+'/?communityId=community-test';
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(response.status,201);
 assert.deepEqual((await response.json()).beneficiary.idLastFour,body.beneficiary.idNumber.slice(-4));
 const saved=state.funeralApplications[0];assert.equal(saved.beneficiary.idNumber,body.beneficiary.idNumber);
 assert(!(await (await fetch(url)).text()).includes(body.beneficiary.idNumber));
 delete saved.beneficiary.idNumber;const before=structuredClone(saved);assert.deepEqual((await (await fetch(url)).json()).application,before);assert.deepEqual(saved,before);
});
test('single cover reuses member profile; missing contacts/beneficiary and invalid dependants fail without partial storage',()=>{
 const a=submitFuneral(churchState(),'member',churchApplication('single'));assert.equal(a.amountCents,5400);assert.equal(a.member.dateOfBirth,'1990-01-01');
 for(const modify of [
 b=>b.children=Array.from({length:4},child),b=>b.children=[{...child(),dateOfBirth:''}],
 b=>b.children=[{...child(),idNumber:'1111111111111'}],
 b=>b.children=[{...child(),dateOfBirth:'2010-01-01',idNumber:syntheticId('2011-01-01')}],
 b=>b.beneficiary=null,b=>b.applicant.address='',b=>b.catalogueId='',b=>{b.planId='church-single-20000';b.children=[child()];}
 ]){
  const s=churchState(),b=churchApplication();modify(b);const before=JSON.stringify(s);assert.throws(()=>submitFuneral(s,'member',b));assert.equal(JSON.stringify(s),before);
 }
});
test('age rules require student confirmation for ages 21 to 25 and reject ineligible adults',()=>{
 const year=new Date().getUTCFullYear(),body=churchApplication();
 body.children=[{...child(),dateOfBirth:(year-22)+'-01-01'}];
 assert.throws(()=>submitFuneral(churchState(),'member',body),{status:400});body.children[0].isStudent=true;
 assert.equal(submitFuneral(churchState(),'member',body).children[0].isStudent,true);
 body.children[0].dateOfBirth=(year-26)+'-01-01';assert.throws(()=>submitFuneral(churchState(),'member',body),{status:400});
 for(const date of [(year-17)+'-01-01',(year-81)+'-01-01']){const s=churchState();s.profiles[0].dateOfBirth=date;assert.throws(()=>submitFuneral(s,'member',churchApplication()),{status:400});}
});
test('only Duranki admins can view, edit and assign the community catalogue; stale assignments fail',async t=>{
 const state=churchState(),app=express();state.users.push({id:'admin',roles:['Platform Admin'],status:'active'},{id:'tenant',roles:['Tenant Admin'],status:'active'});
 app.use(express.json());app.use('/config',createFuneralConfigRouter({
  requireAuth:(req,res,next)=>{if(!req.get('x-user'))return res.sendStatus(401);req.auth={sub:req.get('x-user')};next();},
  resolveUser:async id=>state.users.find(u=>u.id===id),readState:()=>state,updateState:fn=>fn(state)
 }));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>{server.closeAllConnections();server.close();});
 const call=(path,user,body)=>fetch('http://127.0.0.1:'+server.address().port+'/config'+path,{method:body?'PUT':'GET',headers:{'x-user':user,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const assignment={communityId:'community-test',catalogueId:'',previousCatalogueId:churchCatalogueId};
 for(const user of ['member','tenant']){assert.equal((await call('/catalogues',user)).status,403);assert.equal((await call('/assignment',user,assignment)).status,403);assert.equal((await call('',user,churchFuneralCatalogue())).status,403);}
 assert.equal((await call('/catalogues','')).status,401);assert.equal((await call('/catalogues','admin')).status,200);
 assert.equal((await call('/assignment','admin',{...assignment,previousCatalogueId:''})).status,409);
 assert.equal((await call('/assignment','admin',assignment)).status,200);
 assert.equal(state.funeralCoverAssignments['community-test'],undefined);
 const response=await call('?catalogueId='+churchCatalogueId,'admin');assert.equal(response.status,200);assert.equal((await response.json()).plans.length,8);
});
