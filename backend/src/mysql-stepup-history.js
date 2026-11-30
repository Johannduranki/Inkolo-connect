import {digest} from './stepup-history.js';
import {additionalLedger} from './stepup-reconciliation.js';

export async function importHistory(connection,history,manifestSha256){
 const lock='duranki-stepup-history-import';
 const [[locked]]=await connection.query('SELECT GET_LOCK(?,10) AS acquired',[lock]);
 if(Number(locked.acquired)!==1)throw Error('Another historical import is running');
 try{
  await connection.beginTransaction();
  const [[existing]]=await connection.execute('SELECT * FROM duranki_stepup_batch WHERE id=?',[history.batchId]);
  if(existing){
   if(existing.manifest_sha256!==manifestSha256)throw Error('Source manifest conflict');
   await verifyHistory(connection,history);
   await connection.commit();return {unchanged:true};
  }
  const [[other]]=await connection.query('SELECT COUNT(*) AS n FROM duranki_stepup_batch');
  if(Number(other.n))throw Error('A source batch already exists. A reviewed cutover is required for a newer backup.');
  await connection.execute('INSERT INTO duranki_stepup_batch(id,source_date,manifest_sha256,counts_json,created_at) VALUES(?,?,?,?,?)',[history.batchId,history.sourceDate,manifestSha256,JSON.stringify({...history.counts,orphanRecords:history.orphanRecords}),new Date().toISOString()]);
  for(const row of history.records)await connection.execute('INSERT INTO duranki_stepup_record(batch_id,source_table,source_id,source_user_id,row_sha256,row_json) VALUES(?,?,?,?,?,?)',[history.batchId,row.table,row.id,row.userId,row.sha256,row.json]);
  for(const member of history.members)await connection.execute('INSERT INTO duranki_stepup_member(batch_id,source_id,current_user_id,identity_hash,display_name,trader_member,has_history,summary_json) VALUES(?,?,?,?,?,?,?,?)',[history.batchId,member.sourceId,member.currentUserId,member.identityHash,member.name,Number(member.traderMember),Number(member.summary.hasHistory),JSON.stringify(member.summary)]);
  await verifyHistory(connection,history);
  await connection.commit();return {unchanged:false};
 }catch(error){await connection.rollback();throw error;}
 finally{await connection.query('SELECT RELEASE_LOCK(?)',[lock]);}
}
export async function verifyHistory(connection,history){
 const [rows]=await connection.execute('SELECT source_table,source_id,row_sha256,row_json FROM duranki_stepup_record WHERE batch_id=?',[history.batchId]);
 const expected=new Map(history.records.map(r=>[r.table+':'+r.id,r.sha256]));
 if(rows.length!==expected.size||rows.some(r=>expected.get(r.source_table+':'+r.source_id)!==r.row_sha256||digest(r.row_json)!==r.row_sha256))throw Error('Historical record verification failed');
 const [members]=await connection.execute('SELECT * FROM duranki_stepup_member WHERE batch_id=?',[history.batchId]);
 const sourceMembers=new Map(history.members.map(m=>[m.sourceId,m]));
 if(members.length!==sourceMembers.size||members.some(row=>{const m=sourceMembers.get(row.source_id);return !m||row.current_user_id!==m.currentUserId||row.identity_hash!==m.identityHash||row.display_name!==m.name||Boolean(row.trader_member)!==m.traderMember||Boolean(row.has_history)!==m.summary.hasHistory||row.summary_json!==JSON.stringify(m.summary);}))throw Error('Historical member verification failed');
}
export class MysqlStepupHistory{
 constructor(pool){this.pool=pool;}
 async batch(){const [[row]]=await this.pool.query('SELECT id,source_date,counts_json FROM duranki_stepup_batch ORDER BY created_at DESC LIMIT 1');return row?{id:row.id,sourceDate:row.source_date,counts:JSON.parse(row.counts_json)}:null;}
 async member(batch,id,own=false){
  const [[row]]=await this.pool.execute('SELECT * FROM duranki_stepup_member WHERE batch_id=? AND '+(own?'current_user_id':'source_id')+'=?',[batch,String(id)]);
  if(!row)return null;
  // Project additional evidence from the immutable archive; never rewrite the imported summary.
  const [evidence]=await this.pool.execute("SELECT source_table,row_json FROM duranki_stepup_record WHERE batch_id=? AND ((source_user_id=? AND source_table IN ('wallet_transaction','wallet')) OR source_table='transaction_type')",[batch,row.source_id]);
  const records=table=>evidence.filter(r=>r.source_table===table).map(r=>JSON.parse(r.row_json));
  const summary=additionalLedger(JSON.parse(row.summary_json),records('wallet_transaction'),records('wallet'),records('transaction_type'));
  return {...row,has_history:Number(summary.hasHistory),summary};
 }
 async list(batch,{search='',offset=0,historyOnly=true}={}){
  const hasHistory="(m.has_history=1 OR EXISTS (SELECT 1 FROM duranki_stepup_record r WHERE r.batch_id=m.batch_id AND r.source_user_id=m.source_id AND r.source_table='wallet_transaction' AND LOWER(JSON_UNQUOTE(JSON_EXTRACT(r.row_json,'$.reference_type'))) REGEXP 'loan|repay|boost'))";
  const where='m.batch_id=?'+(historyOnly?' AND '+hasHistory:'')+' AND (LOCATE(?,LOWER(m.display_name))>0 OR m.source_id=?)';
  const args=[batch,search.toLowerCase(),search];
  const [[count]]=await this.pool.execute('SELECT COUNT(*) AS n FROM duranki_stepup_member m WHERE '+where,args);
  const [rows]=await this.pool.execute('SELECT m.source_id,m.display_name,m.current_user_id,'+hasHistory+' AS has_history FROM duranki_stepup_member m WHERE '+where+' ORDER BY m.display_name,m.source_id LIMIT 50 OFFSET '+offset,args);
  return {total:Number(count.n),offset,limit:50,members:rows.map(r=>({id:r.source_id,name:r.display_name,linked:!!r.current_user_id,hasHistory:!!r.has_history}))};
 }
 async linkedMember(batch,group,user){
  if(batch!==group.sourceBatchId||String(user.id)!==group.primaryId)return null;
  const rows=[];
  for(let index=0;index<group.sourceIds.length;index++){
   const row=await this.member(batch,group.sourceIds[index]);
   if(!row||(row.current_user_id&&row.current_user_id!==group.userIds[index]))return null;
   rows.push(row);
  }
  const summary={flags:['LINKED_ACCOUNT_REVIEW'],recordedPaymentTotals:{},outstandingCents:null,collectionsEnabled:false,hasHistory:true};
  for(const key of ['loans','boosts','repayments','payments','ledger','contracts','schedules'])summary[key]=rows.flatMap(row=>row.summary[key].map(item=>({...item,sourceUserId:row.source_id})));
  summary.flags=[...new Set([...summary.flags,...rows.flatMap(row=>row.summary.flags).filter(f=>f!=='ACCOUNT_LINK_REVIEW')])];
  const [archived]=await this.pool.execute("SELECT source_table,source_user_id,row_json FROM duranki_stepup_record WHERE batch_id=? AND source_user_id IN (?,?) AND source_table IN ('members','user_subscription') ORDER BY source_table,source_id",[batch,...group.sourceIds]);
  for(const [key,table]of [['memberships','members'],['subscriptions','user_subscription']])summary[key]=archived.filter(r=>r.source_table===table).map(r=>({...JSON.parse(r.row_json),sourceUserId:r.source_user_id}));
  return {source_id:rows[0].source_id,display_name:rows[0].display_name,has_history:1,identity_hash:null,sourceAccounts:group.sourceIds,summary};
 }
}
