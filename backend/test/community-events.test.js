import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createPlatformRouter} from '../src/platform-api.js';
import {needsMfa} from '../src/mfa.js';

test('community coordinator can publish and message within the assigned community; regular members can read and reply',async t=>{
  const state={users:[['1','Community Coordinator'],['2','Member'],['3','Member']].map(([id,role])=>({id,status:'active',roles:['Member',role],firstName:'Test',lastName:id})),
    tenantAccessDirectory:[{id:'tenant',name:'Tenant'}],brandingDirectory:['one','two'].map(id=>({id,name:id,tenantId:'tenant',kind:'community'})),
    memberCommunities:[['1','one'],['1','two'],['2','one'],['3','two']].map(([memberId,churchId])=>({memberId,churchId})),
    contacts:[],directMessages:[],communityCoordinators:[{userId:'1',communityId:'one',tenantId:'tenant',status:'active'}]};
  const app=express();app.use(express.json());app.use(createPlatformRouter({requireAuth:(r,_s,n)=>{r.auth={sub:r.get('x-test-user')};n();},
    readPlatformState:()=>state,updatePlatformState:async fn=>fn(state)}));app.use((e,_r,s,_n)=>s.status(e.status||500).json({message:e.message}));
  const srv=app.listen(0,'127.0.0.1');await new Promise(r=>srv.once('listening',r));t.after(()=>{srv.closeAllConnections();srv.close();});
  const req=(id,p,body)=>fetch('http://127.0.0.1:'+srv.address().port+'/community/'+p,{method:body?'POST':'GET',headers:{'x-test-user':id,'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
  const event={communityId:'one',title:'Choir practice',venue:'Hall',date:'2026-12-20',details:'Bring music'};
  assert(needsMfa(state.users[0]));
  assert.equal((await req('1','me?communityId=one').then(r=>r.json())).canManageCommunity,true);
  assert.equal((await req('1','events',event)).status,201);
  assert.equal((await req('2','events?communityId=one').then(r=>r.json()))[0].title,event.title);
  assert.equal((await req('2','events',event)).status,403);
  assert.equal((await req('1','events',{...event,communityId:'two'})).status,403);
  assert.equal((await req('1','events',{...event,date:'2026-02-31'})).status,400);
  assert.equal((await req('3','events?communityId=one')).status,403);
  assert.deepEqual(await req('3','events?communityId=two').then(r=>r.json()),[]);
  assert.equal((await req('1','conversations/2',{communityId:'one',text:'Hello'})).status,201);
  assert.equal((await req('2','contacts?communityId=one').then(r=>r.json()))[0].id,'1');
  assert.equal((await req('2','conversations/1',{communityId:'one',text:'Thanks'})).status,201);
  assert.equal((await req('1','conversations/3',{communityId:'one',text:'Not allowed'})).status,404);
  state.communityCoordinators[0].status='inactive';assert.equal((await req('1','events',event)).status,403);
  assert.equal(state.communityEventPosts.length,1);
});
