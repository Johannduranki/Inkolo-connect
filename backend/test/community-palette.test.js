import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createCycleRouter} from '../src/cycle-api.js';
import {communityPalette,entityLogoUrl} from '../src/community-palette.js';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

test('Ecosa uses the bundled website crest and palette only for its own community; saved branding wins',async()=>{
  const c={id:'community-ecosa'};
  assert.deepEqual(communityPalette({},c),{primaryColor:'#321347',secondaryColor:'#51266b',accentColor:'#dfbd72',backgroundColor:'#f6f2e9'});
  const url=entityLogoUrl({},'community',c.id);
  assert.equal(url,'/communities/ecosa/church-logo.webp');
  const bytes=await readFile(new URL('../../frontend/public'+url,import.meta.url));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'5f0851591c460bb4db2a22af50c5397d84bda3308989b703d02ca9cd0afe166e');
  assert.equal(entityLogoUrl({},'tenant',c.id),'');
  assert.equal(entityLogoUrl({},'community','community-zuc'),'/zuc-logo.png');
  assert.equal(entityLogoUrl({entityBranding:{'community:community-ecosa':{logoUrl:'/saved'}}},'community',c.id),'/saved');
});

test('member bar uses owned logo assets, preserves saved logos and honours scoped legacy branding',async()=>{
  for(const [id,file] of Object.entries({'community-zuc':'zuc-logo.png','community-ilembe-traders':'trader-connect-logo.png','community-core-inkolo':'inkolo-connect-logo.png'})){
    assert.equal(entityLogoUrl({},'community',id),'/'+file);
    const png=await readFile(new URL('../../frontend/public/'+file,import.meta.url));assert.equal(png.toString('ascii',1,4),'PNG');
  }
  const c={id:'community-ilembe-traders',tenantId:'t',aliases:['legacy']};
  const state={churches:[{id:'legacy',tenantId:'other',branding:{logoUrl:'/other'}},{id:'legacy',tenantId:'t',branding:{logoUrl:'/local'}}]};
  assert.equal(entityLogoUrl(state,'community',c.id,c),'/local');
  assert.equal(entityLogoUrl({},'community','new-community'),'');
  assert.equal(entityLogoUrl({entityBranding:{'community:community-faithbridge-connect':{logoUrl:'/custom'}}},'community','community-faithbridge-connect'),'/custom');
});

test('current community IDs have distinct palettes and a rename does not change the result',()=>{
  const ids=['community-core-inkolo','community-zuc','community-ilembe-traders','community-ecosa','community-faithbridge-connect'];
  assert.equal(new Set(ids.map(id=>communityPalette({},{id}).primaryColor)).size,ids.length);
  assert.deepEqual(communityPalette({},{id:ids[4],name:'FaithBridge'}),communityPalette({},{id:ids[4],name:'MK Chaplains Connect'}));
  assert.equal(communityPalette({},null),null);
  const fresh=communityPalette({},{id:'new-community'});
  assert.deepEqual(fresh,communityPalette({},{id:'new-community'}));
  for(const v of Object.values(fresh))assert.match(v,/^#[a-f0-9]{6}$/i);
});

test('reads saved colours via canonical ID and aliases without copying another tenant or exposing other branding fields',()=>{
  const c={id:'community-ilembe-traders',tenantId:'tenant-inkolo',aliases:['trader-ilembe']};
  const state={churches:[{id:'trader-ilembe',tenantId:'other',branding:{primaryColor:'#ff0000'}},
    {id:'trader-ilembe',branding:{logoUrl:'private',primaryColor:'#010203',accentColor:'url(unsafe)'}}],
    importedCommunities:[{id:'trader-ilembe',platformCommunityId:c.id,branding:{secondaryColor:'#234567'}}]};
  const before=structuredClone(state),theme=communityPalette(state,c);
  assert.deepEqual(theme,{primaryColor:'#010203',secondaryColor:'#234567',accentColor:'#facc15',backgroundColor:'#effaf3'});
  assert.deepEqual(before,state);
});

test('payment choices carry only joined community palettes without changing collection readiness',async t=>{
  const state={tenantAccessDirectory:[{id:'t',name:'Tenant',status:'active'}],
    importedCommunities:[{id:'old-a',platformCommunityId:'a',name:'A',tenantId:'t'},{id:'b',name:'B',tenantId:'t'}],
    churches:[{id:'old-a',branding:{primaryColor:'#402250'}}],
    memberCommunities:[{memberId:'7',churchId:'old-a',tenantId:'t'}]};
  const app=express();
  app.use(createCycleRouter({store:{},config:()=>({ready:false,mode:'sandbox'}),readState:()=>state,
    requireAuth:(req,_res,next)=>{req.auth={sub:'7'};next();},resolveUser:()=>({status:'active',roles:['Member']}),
    billing:{list:()=>[],settings:()=>({recurringReady:false,topUpsEnabled:false}),enabled:()=>false}}));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  t.after(()=>{server.closeAllConnections();server.close();});
  const r=await fetch('http://127.0.0.1:'+server.address().port+'/billing');assert.equal(r.status,200);
  const data=await r.json();assert.deepEqual(data.communities.map(c=>c.id),['a']);
  assert.equal(data.communities[0].communityPalette.primaryColor,'#402250');
  assert.deepEqual([data.ready,data.recurringReady,data.topUpsEnabled],[false,false,false]);
});
