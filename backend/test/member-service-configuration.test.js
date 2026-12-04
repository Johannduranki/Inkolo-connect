import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createPlatformRouter } from '../src/platform-api.js';

test('member configuration keeps membership boundaries and uses Duranki availability', async t => {
  const state = {users:[{id:'member',status:'active',roles:['Member']}],
    servicePricing:{wallet:{mode:'free',amountCents:0,enabled:true}},
    tenantAccessDirectory:[{id:'t',name:'Synthetic tenant',status:'active'},{id:'other-tenant',name:'Other synthetic tenant'}],
    brandingDirectory:[{kind:'community',id:'a',name:'Synthetic A',tenantId:'t'},
      {kind:'community',id:'b',name:'Synthetic B',tenantId:'t'},
      {kind:'community',id:'c',aliases:['old-c'],name:'Synthetic C',tenantId:'other-tenant'}],
    memberCommunities:[{memberId:'member',churchId:'a',tenantName:'Stale name'},
      {memberId:'member',churchId:'old-c',platformCommunityId:'c',tenantId:'other-tenant'},
      {memberId:'other',churchId:'b'}],
    entityBranding:{'community:c':{logoUrl:'/api/branding/images/'+'a'.repeat(64)},'tenant:t':{logoUrl:'/tenant-mark.png'}},
    cycleServiceAvailability:{tenants:[{id:'t',status:'active',serviceCodes:['wallet','jobs']}],
      communities:[{id:'a',tenantId:'t',status:'active',serviceCodes:['wallet','loans']}]} };
  const before = structuredClone(state);
  const app=express();
  app.use(createPlatformRouter({requireAuth:(req,_res,next)=>{req.auth={sub:'member'};next();},
    readPlatformState:()=>state,updatePlatformState:()=>{throw Error('Read must not write.');}}));
  const server=app.listen(0,'127.0.0.1'); await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const base=`http://127.0.0.1:${server.address().port}/community/me`;
  const response=await fetch(base+'?communityId=a');
  assert.equal(response.status,200);
  const primary=await response.json();
  assert.deepEqual(primary.serviceConfiguration,{id:'a',tenantId:'t',serviceCodes:['wallet'],walletFreeAccess:true});
  assert.equal(primary.tenantName,'Synthetic tenant');
  assert.equal(primary.tenantLogoUrl,'/tenant-mark.png');
  assert.match(primary.communityPalette.primaryColor,/^#[0-9a-f]{6}$/i);
  assert.equal(primary.communityLogoUrl,'');
  const secondary=await (await fetch(base+'?communityId=old-c')).json();
  assert.equal(secondary.tenantName,'Other synthetic tenant');
  assert.equal(secondary.tenantLogoUrl,'');
  assert.notDeepEqual(secondary.communityPalette,primary.communityPalette);
  assert.equal(secondary.serviceConfiguration.walletFreeAccess,false);
  assert.equal(secondary.communityLogoUrl,state.entityBranding['community:c'].logoUrl);
  assert.equal((await fetch(base+'?communityId=b')).status,403);
  assert.deepEqual(state,before);
  state.cycleServiceAvailability.tenants[0].serviceCodes.push('funeral-cover');
  state.cycleServiceAvailability.communities[0].serviceCodes.push('funeral-cover');
  state.servicePricing['funeral-cover']={enabled:true,mode:'paid',amountCents:100};
  state.funeralCoverAssignments={a:'church-funeral-plan'};
  state.funeralCoverCatalogues={'church-funeral-plan':{plans:[{enabled:true}]}};
  assert.equal((await (await fetch(base+'?communityId=a')).json()).serviceConfiguration.funeralAvailable,true);
  state.funeralCoverCatalogues['church-funeral-plan'].plans[0].enabled=false;
  assert.equal((await (await fetch(base+'?communityId=a')).json()).serviceConfiguration.funeralAvailable,undefined);
  state.servicePricing.wallet.mode='paid';
  assert.equal((await (await fetch(base+'?communityId=a')).json()).serviceConfiguration.walletFreeAccess,false);
  state.servicePricing.wallet.mode='free';
  state.cycleServiceAvailability.tenants[0].status='inactive';
  assert.deepEqual((await (await fetch(base+'?communityId=a')).json()).serviceConfiguration.serviceCodes,[]);
  delete state.cycleServiceAvailability;
  // No assignment must never mean every platform service is assigned.
  assert.deepEqual((await (await fetch(base+'?communityId=a')).json()).serviceConfiguration,{id:'a',tenantId:'t',serviceCodes:[],walletFreeAccess:false});
  state.brandingDirectory=[];
  const missing=await (await fetch(base+'?communityId=a')).json();
  assert.equal(missing.serviceConfiguration,null);
  assert.equal(missing.tenantName,'');
  assert.equal(missing.communityPalette,null);
});
