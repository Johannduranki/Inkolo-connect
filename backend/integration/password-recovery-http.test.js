import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import mysql from 'mysql2/promise';
import {integrationEnvironment} from './http-harness.js';
import {readSqlDocument,writeSqlDocument} from '../src/mysql-platform-store.js';
import {hashPassword} from '../src/password-security.js';

test('actual app and isolated MariaDB: recovery, login, session revocation and restart', {timeout:90000}, async t => {
  const env=integrationEnvironment();
  const pool=mysql.createPool({host:env.DB_HOST,port:+env.DB_PORT,user:env.DB_USER,password:env.DB_PASSWORD,database:env.DB_NAME});
  t.after(()=>pool.end());
  const original=await readSqlDocument(pool);
  assert.equal(original.state.users.length,0,'Use a freshly bootstrapped synthetic database only');
  const password='Old synthetic recovery password', next='New synthetic recovery password';
  original.state.users.push({id:987001,firstName:'Synthetic',lastName:'Recovery',telephoneNumber:'0710000001',roles:['Member'],status:'active',passwordHash:await hashPassword(password)});
  original.state.serviceSubscriptions.push({id:'synthetic-preserved-subscription',userId:987001,status:'active'});
  original.state.importedCommunities=[{id:'synthetic-ecosa',name:'Synthetic Ecosa',tenantId:'tenant-synthetic',tenantName:'Synthetic Tenant',status:'active'},
    {id:'synthetic-inactive',name:'Hidden Community',tenantId:'tenant-synthetic',tenantName:'Synthetic Tenant',status:'inactive'}];
  await writeSqlDocument(pool,'platform',original.state,original.revision+1,original.revision);
  let api;
  async function start() {
    const child=fork(new URL('./password-recovery-http-child.js',import.meta.url),[],{env,execArgv:[],stdio:['ignore','pipe','pipe','ipc']});
    let output='',code;
    child.stdout.on('data',data=>{output=(output+data).slice(-4000);});child.stderr.on('data',data=>{output=(output+data).slice(-4000);});
    child.on('message',message=>{if(message.type==='synthetic-code')code=message.code;});
    const exited=new Promise(resolve=>child.once('exit',resolve));
    const url=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Synthetic API timeout: '+output)),20000);
      child.on('message',message=>{if(message.type==='ready'){clearTimeout(timer);resolve(message.url);}if(message.type==='failure'){clearTimeout(timer);reject(Error(message.message));}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('Synthetic API exited: '+output));});
    }).catch(async error=>{child.kill();await exited;throw error;});
    return {url,get code(){return code;},async stop(){child.kill();await exited;}};
  }
  t.after(async()=>{if(api)await api.stop();});
  api=await start();
  const request=async(route,body,token)=>{
    const response=await fetch(api.url+'/api'+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
    return {status:response.status,data:await response.json()};
  };
  const login=await request('/auth/login',{telephoneNumber:'0710000001',password});
  assert.equal(login.status,200);const oldToken=login.data.accessToken;
  assert.equal((await request('/auth/me',null,oldToken)).status,200);
  const before=(await readSqlDocument(pool)).state;
  const response=await request('/auth/password-recovery/request',{telephoneNumber:'+27710000001'});
  assert.equal(response.status,202);
  for(let i=0;i<40;i++){if((await readSqlDocument(pool)).state.passwordRecovery?.[0]?.ready)break;await delay(50);}
  assert(api.code,'mocked provider received a code');
  const payload={challengeId:response.data.challengeId,code:api.code,password:next};
  assert.equal((await request('/auth/password-recovery/reset',{...payload,code:'000000'})).status,400);
  assert.equal((await request('/auth/password-recovery/reset',payload)).status,200);
  assert.equal((await request('/auth/password-recovery/reset',payload)).status,400);
  assert.equal((await request('/auth/me',null,oldToken)).status,401);
  assert.equal((await request('/auth/login',{telephoneNumber:'0710000001',password})).status,401);
  const newLogin=await request('/auth/login',{telephoneNumber:'0710000001',password:next});
  assert.equal(newLogin.status,200);assert.equal(newLogin.data.user.id,987001);
  assert.equal((await request('/auth/me',null,newLogin.data.accessToken)).status,200);
  const after=(await readSqlDocument(pool)).state;
  for(const key of Object.keys(before).filter(key=>!['users','passwordRecovery'].includes(key)))assert.deepEqual(after[key],before[key],key);
  const {["passwordHash"]:oldHash,...oldUser}=before.users[0];
  const {["passwordHash"]:newHash,passwordVersion,...newUser}=after.users[0];
  assert.notEqual(oldHash,newHash);assert.equal(passwordVersion,1);assert.deepEqual(oldUser,newUser);
  await api.stop();api=null;api=await start();
  assert.equal((await request('/auth/me',null,oldToken)).status,401);
  assert.equal((await request('/auth/me',null,newLogin.data.accessToken)).status,200);
  assert.equal((await request('/auth/password-recovery/reset',payload)).status,400);
  assert.equal((await request('/auth/login',{telephoneNumber:'0710000001',password:next})).status,200);
  const directory=await request('/auth/registration-communities');
  assert.equal(directory.status,200);assert(directory.data.communities.some(c=>c.id==='synthetic-ecosa'));
  assert(!directory.data.communities.some(c=>c.id==='synthetic-inactive'));
  assert(directory.data.communities.every(c=>Object.keys(c).sort().join(',')==='id,name,tenantName'));
  const signup=async communityId=>{
    const form=new FormData();
    for(const [key,value] of Object.entries({firstName:'Synthetic',lastName:'Community',telephoneNumber:'0710000002',password:'Synthetic registration password',privacyAccepted:'true',communityId}))form.append(key,value);
    return fetch(api.url+'/api/auth/register',{method:'POST',body:form});
  };
  const count=(await readSqlDocument(pool)).state.users.length;
  assert.equal((await signup('synthetic-inactive')).status,400);
  assert.equal((await readSqlDocument(pool)).state.users.length,count,'invalid community must roll back the entire signup');
  const signed=await signup('synthetic-ecosa');assert.equal(signed.status,201);const registered=await signed.json();
  const membership=await request('/platform/community/me/all',null,registered.accessToken);
  assert.equal(membership.status,200);assert(membership.data.some(m=>m.communityId==='synthetic-ecosa'||m.churchId==='synthetic-ecosa'));
  assert.equal((await signup('synthetic-ecosa')).status,409,'duplicate registration cannot duplicate identity or membership');
});
