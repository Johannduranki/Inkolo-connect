import test from 'node:test';
import assert from 'node:assert/strict';
import {AccountIdentityLinks,validateIdentityLink} from '../src/account-identity-links.js';
import {identityHash} from '../src/stepup-history.js';
import {MysqlCycleBilling} from '../src/mysql-cycle-billing.js';

function fixture(){
 const users=['p','s'].map((id,i)=>({id,firstName:'Synthetic',lastName:'Member',telephoneNumber:'0600000001',status:i?'inactive':'active',roles:['Member'],importSource:'duranki-core',sourceUserId:String(i+1)}));
 const state={users,coreImport:{sourceUserMap:{1:'p',2:'s'}},memberCommunities:users.map(u=>({memberId:u.id,tenantId:'tenant',communityId:'community'}))};
 const row={primary_user_id:'p',secondary_user_id:'s',primary_identity_hash:identityHash(users[0]),secondary_identity_hash:identityHash(users[1]),primary_source_id:'1',secondary_source_id:'2',source_batch_id:'a'.repeat(64),collections_disabled:1};
 const pool={execute:async()=>[[row]]};
 return {state,row,pool,links:new AccountIdentityLinks(pool,()=>state,{enabled:true})};
}
test('canonical login is order-independent without mutating accounts',async()=>{
 const {state,links}=fixture(),before=JSON.stringify(state);
 assert.equal((await links.loginUser('+27 60 000 0001')).id,'p');
 assert.equal(JSON.stringify(state),before);state.users.reverse();
 assert.equal((await links.loginUser('0600000001')).id,'p');
 state.users.push({...state.users[0],id:'third'});assert.equal(await links.loginUser('0600000001'),null);
});
test('identity, role, scope and source changes fail closed',()=>{
 for(const change of [f=>f.state.users[1].status='active',f=>f.state.users[0].firstName='Changed',f=>f.state.users[1].roles.push('Platform Admin'),f=>f.state.coreImport.sourceUserMap[2]='other',f=>f.row.collections_disabled=0,f=>f.state.memberCommunities[1].communityId='other',f=>f.row.secondary_identity_hash='bad']){
  const f=fixture();change(f);assert.throws(()=>validateIdentityLink(f.row,f.state),{status:409});
 }
});
test('feature off never queries aliases; ambiguous phone fails closed',async()=>{
 const {state}=fixture(),links=new AccountIdentityLinks({execute(){throw Error('Unexpected DB call');}},()=>state);
 assert.equal(await links.forUser('p'),null);assert.equal(await links.loginUser('0600000001'),null);
 state.users.pop();assert.equal((await links.loginUser('0600000001')).id,'p');
});
test('missing schema and conflicting chains fail closed',async()=>{
 const f=fixture();f.pool.execute=async()=>{throw Object.assign(Error(),{code:'ER_NO_SUCH_TABLE'});};
 await assert.rejects(f.links.forUser('p'),{status:503});
 f.pool.execute=async sql=>[sql.includes('SELECT secondary_user_id')?[f.row,f.row]:[f.row]];
 await assert.rejects(f.links.forUser('p'),{status:409});
});
test('authenticated snake-case identity matches platform identity',()=>{
 const {state}=fixture(),u=state.users[0];
 assert.equal(identityHash(u),identityHash({id:u.id,first_name:u.firstName,last_name:u.lastName,telephone_number:u.telephoneNumber}));
});
test('billing preserves both owners and blocks all write entry points',async()=>{
 const {links}=fixture();let writes=0,providerCalls=0;
 const store={all:async(sql,...ids)=>{assert.deepEqual(ids,['p','s']);return [{id:'one',user_id:'p'},{id:'two',user_id:'s'}];},tx:fn=>fn(),request:async()=>({user_id:'s'}),get:async()=>({purpose:'wallet-top-up'}),run:async()=>writes++,checkout:async()=>writes++};
 const billing=new MysqlCycleBilling({store,identityLinks:links,readState:()=>({}),config:()=>({ready:true}),settings:()=>({recurringReady:true}),fetcher:async()=>providerCalls++});
 const rows=await billing.list('p');assert.deepEqual(rows.map(r=>r.sourceUserId),['p','s']);assert.ok(rows.every(r=>r.consolidationReview));
 await assert.rejects(billing.list('s'),{status:403});assert.deepEqual(await billing.active('p'),[]);
 for(const run of [()=>billing.start('p',{}),()=>billing.walletMonth('p',{}),()=>billing.checkout('request','p'),()=>billing.fulfil('request',{}),()=>billing.cancel('p','one')])await assert.rejects(run(),{status:409});
 assert.equal(writes,0);assert.equal(providerCalls,0);
});
test('ready recurring billing still skips both linked owners without dispatch',async()=>{
 const {links}=fixture();let writes=0,calls=0;
 const billing=new MysqlCycleBilling({identityLinks:links,store:{all:async()=>[{user_id:'p'},{user_id:'s'}],tx:async()=>writes++},readState:()=>({}),config:()=>({ready:true,mode:'live'}),settings:()=>({recurringReady:true}),fetcher:async()=>calls++});
 assert.deepEqual(await billing.renewDue(),{submitted:0});assert.equal(writes,0);assert.equal(calls,0);
});
