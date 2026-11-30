import {randomUUID, createHmac} from 'node:crypto';
import {encrypt, decrypt, billingConfig} from './cycle-billing.js';
import {signCyclePayload, validCycleSignature} from './cycle-pay.js';

const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
export const cardTerms='cycle-card-v1';
export const cardSettings=(env=process.env)=>({...billingConfig(env),enabled:env.CYCLE_CARDS_ENABLED==='true',verified:env.CYCLE_CARDS_PROVIDER_VERIFIED==='true'});
const publicMethod=r=>({id:r.id,brand:r.brand,lastFour:r.last_four,expiry:r.expiry,state:r.state});
const profileId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(value);

export class CyclePaymentMethods {
  constructor({store,config,settings=cardSettings,fetcher=fetch,now=()=>new Date().toISOString()}){Object.assign(this,{store,config,settings,fetcher,now});}
  ready(){
    const c=this.config(),s=this.settings();
    return c.ready&&s.enabled&&s.verified&&s.recurringReady&&s.apiUrl===(c.mode==='sandbox'?'https://sandbox.cyclepay.net/api/v3':'https://api.cyclepay.net/api/v3');
  }
  requireReady(){if(!this.ready())fail(503,'Saved cards are awaiting secure provider configuration and sandbox acceptance.');}
  fingerprint(token){return createHmac('sha256',this.settings().tokenKey).update(token).digest('hex');}
  async api(path,method='GET',body){
    const c=this.config(),s=this.settings();this.requireReady();
    const json=body===undefined?'':JSON.stringify(body),timestamp=String(Math.floor(Date.parse(this.now())/1000)),requestPath='/api/v3'+path;
    const signature=createHmac('sha256',s.password).update(s.caller+c.merchant+timestamp+requestPath+json).digest('hex');
    const r=await this.fetcher(s.apiUrl+path,{method,headers:{'Content-Type':'application/json','X-MerchantAccount':c.merchant,'X-CallerName':s.caller,'X-HMAC-Timestamp':timestamp,'X-HMAC-Signature':signature},...(json?{body:json}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});
    if(method==='DELETE'&&r.status===404)return {};
    if(!r.ok)fail(502,'Cycle Pay could not confirm the operation. Refresh before retrying.');
    if(method==='DELETE'||r.status===204)return {};
    return r.json();
  }
  async list(userId){
    const c=this.config();
    try{
      const cards=await this.store.all("SELECT * FROM cycle_payment_method WHERE user_id=? AND merchant=? AND mode=? AND state<>'REMOVED'",String(userId),c.merchant,c.mode);
      const setups=await this.store.all("SELECT id,state FROM cycle_card_setup WHERE user_id=? AND merchant=? AND mode=? AND state NOT IN ('COMPLETE','DECLINED','CANCELLED')",String(userId),c.merchant,c.mode);
      return {ready:!!this.ready(),mode:c.mode,termsVersion:cardTerms,cards:cards.map(publicMethod),setups};
    }catch(e){if(e.code==='ER_NO_SUCH_TABLE')fail(503,'Saved-card storage has not been installed. Existing payments are unchanged.');throw e;}
  }
  async owned(userId,id){
    const c=this.config(),r=await this.store.get('SELECT * FROM cycle_payment_method WHERE id=? AND user_id=? AND merchant=? AND mode=?',id,String(userId),c.merchant,c.mode);
    if(!r)fail(404,'Payment method not found.');return r;
  }
  async start(userId,body){
    this.requireReady();
    if(Object.keys(body).some(k=>!['accepted','termsVersion','idempotencyKey','replaceId'].includes(k)))fail(400,'Card details must be entered only on Cycle Pay.');
    if(body.accepted!==true||body.termsVersion!==cardTerms)fail(400,'Accept the saved-card terms.');
    if(!/^[a-zA-Z0-9-]{16,100}$/.test(body.idempotencyKey||''))fail(400,'A valid setup request key is required.');
    return this.store.tx(async()=>{
      const c=this.config();let row=await this.store.get('SELECT * FROM cycle_card_setup WHERE user_id=? AND client_key=?',String(userId),body.idempotencyKey);
      if(row&&(row.replace_id!==(body.replaceId||null)||row.mode!==c.mode||row.merchant!==c.merchant))fail(409,'This request key was used for a different setup.');
      if(!row){
        if(body.replaceId&&(await this.owned(userId,body.replaceId)).state!=='ACTIVE')fail(409,'Only an active card can be replaced.');
        const pending=await this.store.get("SELECT id FROM cycle_card_setup WHERE user_id=? AND merchant=? AND mode=? AND state IN ('PENDING','REVERSING','REVIEW')",String(userId),c.merchant,c.mode);
        if(pending)fail(409,'A card setup is already pending. Refresh its status before starting another.');
        row={id:randomUUID(),user_id:String(userId),merchant:c.merchant,mode:c.mode,replace_id:body.replaceId||null,state:'PENDING',created_at:this.now()};
        await this.store.run('INSERT INTO cycle_card_setup(id,user_id,merchant,mode,client_key,replace_id,state,consent_version,created_at) VALUES(?,?,?,?,?,?,?,?,?)',row.id,row.user_id,row.merchant,row.mode,body.idempotencyKey,row.replace_id,row.state,cardTerms,row.created_at);
      }
      if(row.state!=='PENDING'||Date.parse(this.now())-Date.parse(row.created_at)>30*60000)fail(409,'This setup cannot be reopened. Refresh its status.');
      const payload=JSON.stringify({merchantAccount:c.merchant,timestamp:Math.floor(Date.parse(this.now())/1000),chargeId:row.id,price:'1.00',currency:'ZAR',description:'Duranki card verification',customerId:row.user_id,customerCountry:'ZA',customerLocale:'en_ZA',mode:'DEEP_LINK',paymentMethod:'CREDIT_CARD',savePaymentProfile:true,doFundsAuthOnly:true,recurrence:{type:'INITIAL'},callbackUrl:c.publicUrl+'/api/cycle/notifications',flowCompletionUrl:c.publicUrl+'/payments/cycle?cardSetup='+row.id+'#payment-methods'});
      return {id:row.id,action:c.launchUrl,payload,signature:signCyclePayload(payload,c.paywallKey)};
    });
  }
  async changeSubscriptions(row,replacement){
    const subs=await this.store.all('SELECT id,token FROM cycle_subscription WHERE user_id=? AND mode=? AND token IS NOT NULL AND cancelled_at IS NULL',row.user_id,row.mode);
    for(const sub of subs){
      if(this.fingerprint(decrypt(sub.token,this.settings().tokenKey))!==row.fingerprint)continue;
      if(replacement)await this.store.run('UPDATE cycle_subscription SET token=? WHERE id=?',replacement,sub.id);
      else await this.store.run("UPDATE cycle_subscription SET token=NULL,cancelled_at=?,state=CASE WHEN state='REVIEW' THEN state ELSE 'CANCELLED' END WHERE id=?",this.now(),sub.id);
    }
  }
  async remove(userId,id){
    this.requireReady();
    const row=await this.store.tx(async()=>{
      const r=await this.owned(userId,id);if(r.state==='REMOVED')return r;
      if(!['ACTIVE','REMOVING'].includes(r.state))fail(409,'This card needs review.');
      await this.changeSubscriptions(r,null);
      await this.store.run("UPDATE cycle_payment_method SET state='REMOVING' WHERE id=?",r.id);
      // Stop an older setup callback from restoring a card the member removed.
      await this.store.run("UPDATE cycle_card_setup SET cancelled_at=? WHERE replace_id=? AND state IN ('PENDING','REVERSING','REVIEW')",this.now(),r.id);
      return r;
    });
    if(row.state!=='REMOVED'){
      await this.api('/paymentprofiles/'+encodeURIComponent(decrypt(row.token,this.settings().tokenKey)),'DELETE');
      await this.store.tx(()=>this.store.run("UPDATE cycle_payment_method SET state='REMOVED',token=NULL WHERE id=?",row.id));
    }
    return {removed:true,message:'Card removed. Matching future renewals stopped; paid access remains. Payments already submitted may still complete.'};
  }
  async notify(raw,signature){
    const c=this.config();
    if(!validCycleSignature(raw,signature,c.notificationKey))fail(403,'Invalid callback signature.');
    let event;try{event=JSON.parse(raw.toString('utf8'));}catch{fail(400,'Invalid callback JSON.');}
    if(typeof event?.id!=='string')fail(400,'Invalid notification.');
    let row;
    try{row=await this.store.get('SELECT * FROM cycle_card_setup WHERE id=?',event.id);}catch(e){if(e.code==='ER_NO_SUCH_TABLE')return null;throw e;}
    if(!row)return null;
    if(row.merchant!==c.merchant||row.mode!==c.mode||event.merchantAccount!==row.merchant||event.customer?.id!==row.user_id||event.lineItem?.currency!=='ZAR'||Number(event.lineItem?.amount)!==1)fail(409,'Card setup notification does not match.');
    if(['COMPLETE','DECLINED','CANCELLED'].includes(row.state))return {ok:true,duplicate:true};
    if(['DECLINED','CANCELLED'].includes(event.status)){
      await this.store.tx(()=>this.store.run("UPDATE cycle_card_setup SET state=? WHERE id=? AND state='PENDING'",event.status,row.id));return {ok:true};
    }
    if(event.status!=='AUTHORIZED')return {ok:true,pending:true};
    const token=this.settings().profilePath.split('.').reduce((v,k)=>Object.hasOwn(v||{},k)?v[k]:undefined,event);
    if(!profileId(token)||!event.transactions?.some(t=>t.type==='AUTHORIZE'&&t.state==='APPROVED'&&t.currency==='ZAR'&&Number(t.amount)===1))fail(409,'A verified card authorisation is required.');
    this.requireReady();
    const profile=await this.api('/paymentprofiles/'+encodeURIComponent(token));
    if(profile.id!==token||profile.customer?.id!==row.user_id)fail(409,'Payment profile ownership mismatch.');
    const card=profile.payment||{},digits=String(card.cardNumber||'').replace(/\D/g,''),last=String(card.last4||digits.slice(-4));
    const brand=String(card.cardType||'Card'),expiry=String(card.expirationDate||'');
    if(!/^\d{4}$/.test(last)||!/^[A-Za-z][A-Za-z -]{0,29}$/.test(brand))fail(409,'Provider card display details are invalid.');
    if(!/^(0[1-9]|1[0-2])\/\d{4}$/.test(expiry))fail(409,'Provider card expiry requires review.');
    const encrypted=encrypt(token,this.settings().tokenKey),fingerprint=this.fingerprint(token);
    const dispatch=await this.store.tx(async()=>{
      row=await this.store.get('SELECT * FROM cycle_card_setup WHERE id=?',event.id);
      if(row.state!=='PENDING')return false;
      const existing=await this.store.get('SELECT id FROM cycle_payment_method WHERE merchant=? AND mode=? AND fingerprint=?',c.merchant,c.mode,fingerprint);
      if(existing)fail(409,'This payment profile is already registered.');
      await this.store.run("UPDATE cycle_card_setup SET state='REVERSING',token=?,fingerprint=?,brand=?,last_four=?,expiry=? WHERE id=?",encrypted,fingerprint,brand,last,expiry,row.id);return true;
    });
    if(!dispatch)return {ok:true,pending:true};
    try{
      // Persist dispatch first: a timeout must never create a second authorisation/reversal.
      const result=await this.api('/charges/'+encodeURIComponent(row.id),'POST',{command:'AUTH_REVERSAL',memo:'Release card verification authorisation'});
      if(!['AUTH_REVERSED','REVERSED'].includes(result.status))throw Error('Reversal confirmation pending');
      const pending=await this.store.get('SELECT * FROM cycle_card_setup WHERE id=?',row.id);
      if(pending.cancelled_at){
        await this.api('/paymentprofiles/'+encodeURIComponent(token),'DELETE');
        await this.store.tx(()=>this.store.run("UPDATE cycle_card_setup SET state='CANCELLED',token=NULL WHERE id=?",row.id));
        return {ok:true,cancelled:true};
      }
      await this.store.tx(async()=>{
        const fresh=await this.store.get('SELECT * FROM cycle_card_setup WHERE id=?',row.id);
        if(fresh.state!=='REVERSING')return;
        if(fresh.cancelled_at)throw Error('Replacement cancellation requires review');
        const old=fresh.replace_id?await this.owned(fresh.user_id,fresh.replace_id):null;
        if(old&&old.state!=='ACTIVE')throw Error('Replacement card is no longer active');
        const id=randomUUID();
        await this.store.run('INSERT INTO cycle_payment_method(id,user_id,merchant,mode,token,fingerprint,brand,last_four,expiry,state,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,fresh.user_id,fresh.merchant,fresh.mode,fresh.token,fresh.fingerprint,fresh.brand,fresh.last_four,fresh.expiry,'ACTIVE',this.now());
        if(old){await this.changeSubscriptions(old,fresh.token);await this.store.run("UPDATE cycle_payment_method SET state='REMOVING' WHERE id=?",old.id);}
        await this.store.run("UPDATE cycle_card_setup SET state='COMPLETE',method_id=?,token=NULL WHERE id=?",id,fresh.id);
      });
    }catch{
      await this.store.tx(()=>this.store.run("UPDATE cycle_card_setup SET state='REVIEW' WHERE id=? AND state='REVERSING'",row.id));
      return {ok:true,review:true};
    }
    if(row.replace_id){try{await this.remove(row.user_id,row.replace_id);}catch{return {ok:true,removalPending:true};}}
    return {ok:true};
  }
}
