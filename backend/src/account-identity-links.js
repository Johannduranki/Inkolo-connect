import {identityHash} from './stepup-history.js';
import {normalizeImportPhone} from './core-user-import.js';
const fail=()=>{throw Object.assign(Error('Account consolidation requires review.'),{status:409});};
const name=u=>[u.firstName,u.lastName].map(v=>String(v||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()).join('|');
export function validateIdentityLink(row,state){
 const primary=state.users.find(u=>String(u.id)===row.primary_user_id),secondary=state.users.find(u=>String(u.id)===row.secondary_user_id);
 if(!primary||!secondary||primary===secondary||Number(row.collections_disabled)!==1||secondary.status!=='inactive')fail();
 if(!identityHash(primary)||identityHash(primary)!==row.primary_identity_hash||identityHash(secondary)!==row.secondary_identity_hash)fail();
 if(normalizeImportPhone(primary.telephoneNumber)!==normalizeImportPhone(secondary.telephoneNumber)||name(primary)!==name(secondary))fail();
 for(const [user,sourceId]of [[primary,row.primary_source_id],[secondary,row.secondary_source_id]]){
  if(user.importSource!=='duranki-core'||String(user.sourceUserId)!==sourceId||String(state.coreImport?.sourceUserMap?.[sourceId])!==String(user.id))fail();
  if(!user.roles?.length||user.roles.some(role=>role!=='Member'))fail();
 }
 const scope=id=>(state.memberCommunities||[]).filter(m=>String(m.memberId)===id).map(m=>m.tenantId+'|'+(m.communityId||m.churchId)).sort();
 if(JSON.stringify(scope(row.primary_user_id))!==JSON.stringify(scope(row.secondary_user_id)))fail();
 return {primaryId:row.primary_user_id,secondaryId:row.secondary_user_id,userIds:[row.primary_user_id,row.secondary_user_id],sourceIds:[row.primary_source_id,row.secondary_source_id],sourceBatchId:row.source_batch_id,collectionsDisabled:true};
}
export class AccountIdentityLinks{
 constructor(pool,readState,{enabled=false}={}){Object.assign(this,{pool,readState,enabled});}
 async forUser(id){
  if(!this.enabled)return null;
  let rows;
  try{[rows]=await this.pool.execute('SELECT * FROM duranki_account_identity_link WHERE primary_user_id=? OR secondary_user_id=?',[String(id),String(id)]);}catch(error){if(error.code==='ER_NO_SUCH_TABLE')throw Object.assign(Error('Account link storage has not been installed.'),{status:503});throw error;}
  if(!rows.length)return null;if(rows.length!==1)fail();
  const row=rows[0];
  const [connected]=await this.pool.execute('SELECT secondary_user_id FROM duranki_account_identity_link WHERE primary_user_id IN (?,?) OR secondary_user_id IN (?,?)',[row.primary_user_id,row.secondary_user_id,row.primary_user_id,row.secondary_user_id]);
  if(connected.length!==1)fail();
  return validateIdentityLink(row,this.readState());
 }
 async loginUser(phone){
  const state=this.readState(),number=normalizeImportPhone(phone),matches=state.users.filter(u=>normalizeImportPhone(u.telephoneNumber)===number);
  if(!matches.length)return null;
  const group=await this.forUser(matches[0].id);
  if(!group)return matches.length===1?matches[0]:null;
  if(matches.length!==group.userIds.length||matches.some(u=>!group.userIds.includes(String(u.id))))return null;
  return state.users.find(u=>String(u.id)===group.primaryId);
 }
 async assertWritable(id){if(await this.forUser(id))throw Object.assign(Error('Account consolidation is read-only. Collections and account changes are disabled.'),{status:409});}
}
