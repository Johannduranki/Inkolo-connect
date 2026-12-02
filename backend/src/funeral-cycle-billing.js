import {createHash} from 'node:crypto';
import {funeralScope} from './funeral-applications.js';
import {nextMonth} from './cycle-billing.js';
import {signCyclePayload} from './cycle-pay.js';
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
export const funeralPaymentTerms='funeral-cycle-month-v1';
const reference=(a,mode,period)=>`FUNERAL:${a.id}:${mode}:${period}`;

export class FuneralCycleBilling {
  constructor({store,readState,updateState,config,identityLinks,now=()=>new Date().toISOString()}){Object.assign(this,{store,readState,updateState,config,identityLinks,now});}
  application(userId,id,communityId){
    const s=this.readState(),scope=funeralScope(s,userId,communityId),user=s.users.find(u=>String(u.id)===String(userId));
    const a=(s.funeralApplications||[]).find(a=>a.id===id&&a.userId===String(userId)&&a.communityId===scope.communityId&&a.status==='submitted');
    if(user?.status!=='active'||!a)fail(404,'Funeral application not found.');
    if(a.paymentMethod!=='cycle')fail(409,'Use the payment method recorded on this application.');
    return a;
  }
  async details(userId,id,communityId){
    const a=this.application(userId,id,communityId),cfg=this.config(),group=await this.identityLinks?.forUser(userId);
    const requests=await this.store.all("SELECT r.*,i.period_start FROM cycle_request r JOIN cycle_intent i ON i.request_id=r.id WHERE i.purpose='funeral-premium' AND r.user_id=? AND r.reference LIKE ? ORDER BY r.created_at DESC",String(userId),`FUNERAL:${a.id}:%`);
    const review=a.paymentStatus==='review'||requests.some(r=>r.review_required);
    return {ready:cfg.ready&&!group&&!review,mode:cfg.mode,termsVersion:funeralPaymentTerms,
      reason:group?'Account consolidation requires review.':review?'A previous payment needs administrator review.':!cfg.ready?'Cycle Pay is awaiting developer configuration. No payment has been taken.':'',
      application:{id:a.id,communityId:a.communityId,coverName:a.coverName,planName:a.plan.name,amountCents:a.amountCents,currentPeriod:a.paidUntil||a.createdAt,paidUntil:a.paidUntil||'',paymentStatus:a.paymentStatus,coverStatus:a.coverStatus},
      requests:requests.map(r=>({id:r.id,status:r.status,mode:r.mode,periodStart:r.period_start,reviewRequired:!!r.review_required,amountCents:r.amount_cents,applied:!!this.readState().funeralPremiumReceipts?.[r.id]}))};
  }
  async start(userId,body){
    await this.identityLinks?.assertWritable(userId);
    const cfg=this.config();if(!cfg.ready)fail(503,'Cycle Pay is awaiting developer configuration. No payment was taken.');
    if(body.accepted!==true||body.termsVersion!==funeralPaymentTerms)fail(400,'Accept the funeral premium payment terms.');
    return this.store.tx(async()=>{
      const a=this.application(userId,body.applicationId,body.communityId);
      if(a.paymentStatus==='review')fail(409,'This application needs payment review.');
      if(await this.store.get('SELECT id FROM cycle_request WHERE user_id=? AND reference LIKE ? AND review_required=1 LIMIT 1',String(userId),`FUNERAL:${a.id}:%`))fail(409,'A previous funeral payment needs review.');
      if(body.amountCents!==a.amountCents||(body.previousPeriod||'')!==(a.paidUntil||''))fail(409,'Payment details changed. Refresh before paying.');
      if(a.paidUntil&&a.paidUntil>this.now())fail(409,'This premium period has already been paid.');
      const period=a.paidUntil||a.createdAt,ref=reference(a,cfg.mode,period);
      const existing=await this.store.get('SELECT * FROM cycle_request WHERE reference=?',ref);
      if(existing){if(existing.user_id!==String(userId)||existing.amount_cents!==a.amountCents||existing.review_required)fail(409,'Existing payment requires review.');return existing;}
      const request=await this.store.create({userId:String(userId),tenantId:a.tenantId,communityId:a.communityId,description:a.plan.name+' funeral premium (one month)',amountCents:a.amountCents,reference:ref},String(userId),cfg.mode);
      const key='funeral-'+createHash('sha256').update(ref).digest('hex');
      await this.store.run('INSERT INTO cycle_intent VALUES(?,?,?,?,?,?)',request.id,'funeral-premium',null,period,key,String(userId));
      await this.store.run('INSERT INTO cycle_consent VALUES(?,?,?,?,?)',request.id,String(userId),funeralPaymentTerms,a.amountCents,this.now());
      return request;
    });
  }
  async handles(id){return (await this.store.get('SELECT purpose FROM cycle_intent WHERE request_id=?',id))?.purpose==='funeral-premium';}
  rowApplication(state,row,intent){
    const a=(state.funeralApplications||[]).find(a=>row.reference===reference(a,row.mode,intent.period_start));
    if(!a||a.userId!==row.user_id||a.communityId!==row.community_id||a.tenantId!==row.tenant_id||a.amountCents!==row.amount_cents)fail(409,'Funeral payment allocation requires review.');
    return a;
  }
  async checkout(id,userId){return this.store.tx(async()=>{
    await this.identityLinks?.assertWritable(userId);
    const row=await this.store.request(id),intent=await this.store.get('SELECT * FROM cycle_intent WHERE request_id=?',id);
    if(!row||row.user_id!==String(userId)||intent?.purpose!=='funeral-premium')fail(404,'Payment request not found.');
    const a=this.rowApplication(this.readState(),row,intent);this.application(userId,a.id,a.communityId);
    if((a.paidUntil||a.createdAt)!==intent.period_start||a.paymentStatus==='review')fail(409,'This premium is no longer available for payment.');
    const cfg=this.config(),result=await this.store.checkout(id,userId,cfg),payload=JSON.parse(result.payload);
    payload.flowCompletionUrl=cfg.publicUrl+'/payments/cycle?'+new URLSearchParams({purpose:'funeral-premium',applicationId:a.id,communityId:a.communityId,requestId:id});
    result.payload=JSON.stringify(payload);result.signature=signCyclePayload(result.payload,cfg.paywallKey);return result;
  });}
  async fulfil(id){return this.store.tx(async()=>{
    const row=await this.store.request(id),intent=await this.store.get('SELECT * FROM cycle_intent WHERE request_id=?',id);
    if(!row||intent?.purpose!=='funeral-premium')return;
    await this.identityLinks?.assertWritable(row.user_id);
    if(row.review_required){
      if(row.mode==='live')await this.updateState(s=>{const a=this.rowApplication(s,row,intent);a.paymentStatus='review';});
      return;
    }
    if(row.status!=='CHARGED'||await this.store.get('SELECT request_id FROM cycle_fulfilment WHERE request_id=?',id))return;
    // The document receipt survives a later SQL rollback, preventing a retried callback extending cover twice.
    await this.updateState(s=>{
      s.funeralPremiumReceipts??={};if(s.funeralPremiumReceipts[id])return;
      const a=this.rowApplication(s,row,intent),valid=a.status==='submitted'&&(a.paidUntil||a.createdAt)===intent.period_start;
      const paidUntil=nextMonth(row.charged_at||this.now());
      s.funeralPremiumReceipts[id]={requestId:id,applicationId:a.id,userId:row.user_id,amountCents:row.amount_cents,mode:row.mode,periodStart:intent.period_start,paidUntil,providerId:row.provider_id,recordedAt:this.now(),review:!valid};
      if(row.mode==='live'){
        if(valid&&a.paymentStatus!=='review'){a.paymentStatus='cycle_paid';a.paidUntil=paidUntil;}
        else a.paymentStatus='review';
      }else a.sandboxPaymentStatus='confirmed';
      // An accepted premium is not an underwriting decision. Never activate insurance here.
    });
    await this.store.run('INSERT INTO cycle_fulfilment VALUES(?,?)',id,this.now());
  });}
}
