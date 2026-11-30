import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import {digest,prepareHistory} from '../src/stepup-history.js';
import {MysqlStepupHistory,verifyHistory} from '../src/mysql-stepup-history.js';
import {readSqlDocument} from '../src/mysql-platform-store.js';
import {reconcileEvidence} from '../src/stepup-reconciliation.js';
const [directory,configuration]=process.argv.slice(2);if(!directory||!configuration)throw Error('Usage: reconcile-stepup-history.mjs PRIVATE_DIRECTORY LOCAL_CONFIG');
const read=async f=>JSON.parse(await readFile(f,'utf8')),snapshot=await read(path.join(directory,'history.private.json')),supplement=await read(path.join(directory,'reconciliation-source.private.json')),config=await read(configuration);
if(!['127.0.0.1','localhost'].includes(config.DB_HOST))throw Error('Local audit only');
if(digest(await readFile(path.join(directory,'source.sql')))!==snapshot.sourceSha256)throw Error('Source checksum mismatch');
const c=await mysql.createConnection({host:config.DB_HOST,port:config.DB_PORT,user:config.DB_USER,password:config.DB_PASSWORD,database:config.DB_NAME});
try{
 await c.query('SET TRANSACTION READ ONLY');await c.beginTransaction();
 const before=await readSqlDocument(c);
 const [[batch]]=await c.execute('SELECT manifest_sha256 FROM duranki_stepup_batch WHERE id=?',[snapshot.sourceSha256]);
 if(!batch||batch.manifest_sha256!==digest(await readFile(path.join(directory,'history.private.json'))))throw Error('Imported source manifest mismatch');
 const [unmatched]=await c.execute('SELECT source_id FROM duranki_stepup_member WHERE batch_id=? AND current_user_id IS NULL',[snapshot.sourceSha256]);
 const report=reconcileEvidence(snapshot,supplement,before.state.users,unmatched.map(r=>r.source_id),before.state.coreImport?.sourceUserMap);
 await verifyHistory(c,prepareHistory(snapshot,before.state.users));
 const store=new MysqlStepupHistory(c);let displayedLedgerEntries=0,displayedMembers=0;
 for(let offset=0;;offset+=50){const page=await store.list(snapshot.sourceSha256,{offset});for(const member of page.members){const detail=await store.member(snapshot.sourceSha256,member.id);displayedLedgerEntries+=detail.summary.ledger.length;displayedMembers++;}if(offset+50>=page.total)break;}
 report.summary.displayedHistoryMembers=displayedMembers;report.summary.displayedLedgerEntries=displayedLedgerEntries;report.summary.immutableArchiveVerified=true;
 report.auditAt=new Date().toISOString();report.platformSha256=before.sha256;
 await c.commit();
 const target=path.join(directory,'reconciliation-'+Date.now());
 await writeFile(target+'.private.json',JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
 const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const rows=(data,columns)=>'<div class="scroll"><table><thead><tr>'+columns.map(([k,label])=>'<th>'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+data.map(r=>'<tr>'+columns.map(([k])=>'<td>'+esc(Array.isArray(r[k])?r[k].join(', '):r[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private StepUp reconciliation review</title><style>body{font:16px/1.5 system-ui;max-width:1200px;margin:24px auto;padding:16px;color:#173c48}table{border-collapse:collapse;width:100%}th,td{padding:10px;text-align:left;border:1px solid #ccd9dc;vertical-align:top;overflow-wrap:anywhere}.scroll{overflow:auto}th{background:#eaf3f4}li{margin:8px 0}</style><h1>Private StepUp reconciliation review</h1><p>Backup: '+esc(report.sourceDate)+' | Collections disabled | No balances certified</p><p>Confidential member information. Keep outside source control and the public SOP library.</p><h2>Findings</h2><pre>'+esc(JSON.stringify(report.summary,null,2))+'</pre><ul>'+report.limitations.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul><h2>Unmatched accounts</h2>'+rows(report.accounts,[['sourceUserId','Source ID'],['name','Name'],['documentedCurrentUserId','Original mapped ID'],['currentStatus','Current status'],['flags','Review flags'],['action','Next step']])+'<h2>Loan-by-loan review</h2>'+rows(report.loans,[['loanId','Loan ID'],['sourceUserId','Source member'],['recordedStatus','Status'],['principal','Recorded principal'],['contractTotal','Recorded contract total'],['candidateCompletedPaymentIds','Member payments (NOT allocated)'],['issues','Blocking evidence gaps']])+'</html>';
 await writeFile(target+'.html',html,{flag:'wx',mode:0o600});
 console.log(JSON.stringify({...report.summary,report:target+'.html',collectionsEnabled:false,databaseWrites:0}));
}finally{await c.end();}
