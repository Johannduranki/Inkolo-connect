import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import mysql from 'mysql2/promise';
import {sourceFields,prepareHistory,digest} from '../src/stepup-history.js';
import {importHistory,MysqlStepupHistory} from '../src/mysql-stepup-history.js';
test('isolated MariaDB historical import is append-only, verified, idempotent and rollback-safe',{skip:process.env.STEPUP_DB_TEST!=='1'},async()=>{
 if(process.env.DB_NAME!=='duranki_test_cards'||process.env.DB_HOST!=='127.0.0.1'||process.env.DB_PORT!=='13329')throw Error('Dedicated synthetic test DB required');
 const c=await mysql.createConnection({host:process.env.DB_HOST,port:13329,user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_NAME});
 try{
  const schema=await readFile(new URL('../database/025_stepup_history.sql',import.meta.url),'utf8');for(const sql of schema.split(';').filter(s=>s.trim()))await c.query(sql);
  const tables=Object.fromEntries(Object.keys(sourceFields).map(k=>[k,[]]));tables.users=[{id:1,first_name:'Synthetic',last_name:'History',phone_number:'0600000009'}];tables.subscription_plan=[{id:16,name:'StepUp Boost'}];tables.payment=[{id:1,user_id:1,subscription_id:16,amount:'123.45',currency:'ZAR',status:'completed'},{id:2,user_id:1,subscription_id:16,amount:'50.00',currency:'ZAR',status:'pending'}];
  const snapshot={version:1,sourceSha256:digest('synthetic-stepup-db'),sourceDate:'2026-09-14',tables,counts:Object.fromEntries(Object.entries(tables).map(([k,v])=>[k,v.length]))},history=prepareHistory(snapshot),manifest=digest(JSON.stringify(snapshot));
  await importHistory(c,history,manifest);
  assert.equal((await importHistory(c,history,manifest)).unchanged,true);
  const store=new MysqlStepupHistory(c),row=await store.member(history.batchId,1);assert.equal(row.summary.payments.length,2);assert.equal(row.summary.recordedPaymentTotals.ZAR,12345);assert.equal(row.summary.outstandingCents,null);
  await assert.rejects(importHistory(c,history,'b'.repeat(64)),/conflict/);
  await assert.rejects(importHistory(c,{...history,batchId:'c'.repeat(64)},manifest),/cutover/);
  const [[count]]=await c.query('SELECT COUNT(*) AS n FROM duranki_stepup_batch');assert.equal(Number(count.n),1);
  const list=await store.list(history.batchId,{search:'Synthetic',offset:0});assert.equal(list.total,1);
 }finally{await c.end();}
});
