import {identityBirthDate} from './identity-birth-date.js';
const $=id=>document.getElementById(id),communityId=new URLSearchParams(location.search).get('communityId')||'';
let data,busy=false,draft;
const money=c=>'R'+(c/100).toFixed(2),church=()=>data?.productCode==='church-funeral-plan';
const coverAmount=new Intl.NumberFormat('en-GB');
$('back').href='/dashboard/member?communityId='+encodeURIComponent(communityId);
async function api(method='GET',body,path=''){
 const response=await fetch('/api/funeral-cover/member'+path+(method==='GET'?'?communityId='+encodeURIComponent(communityId):''),{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+(sessionStorage.getItem('duranki_access_token')||localStorage.getItem('duranki_access_token')||'')},body:body?JSON.stringify(body):undefined,cache:'no-store'});
 const result=await response.json();if(!response.ok)throw Error(result.message||'Unable to load funeral cover.');return result;
}
function field(container,key,text,type='text',required=true){
 const label=document.createElement('label'),input=document.createElement('input');label.textContent=text;input.type=type;input.dataset.field=key;input.required=required;input.maxLength=key==='idNumber'?13:200;
 if(type==='date'){input.min='1900-01-01';input.max=new Date().toISOString().slice(0,10);}
 if(key==='idNumber'){input.inputMode='numeric';input.pattern='[0-9]{13}';}
 label.append(input);container.append(label);return input;
}
const read=el=>Object.fromEntries([...el.querySelectorAll('input')].map(i=>[i.dataset.field,i.type==='checkbox'?i.checked:i.value.trim()]));
function person(container,prefix,dependant=false,spouse=false){
 field(container,'firstName',prefix+' first name');field(container,'lastName',prefix+' surname');
 const dob=field(container,'dateOfBirth',prefix+' date of birth','date');
 if(dependant){
  const id=field(container,'idNumber',prefix+(church()&&!spouse?' ID number or date of birth':' ID number (optional)'),'text',false);
  if(church()){
   const validate=()=>{
    const inferred=identityBirthDate(id.value);id.setCustomValidity(id.value&&!inferred?'Enter a valid South African ID number or leave it blank.':'');
    if(inferred&&(!dob.value||dob.dataset.inferred==='true')){dob.value=inferred;dob.dataset.inferred='true';}
    dob.required=!inferred;
    dob.setCustomValidity(inferred&&dob.value&&dob.value!==inferred?'The ID number and date of birth must match.':'');
   };
   id.addEventListener('input',validate);dob.addEventListener('input',()=>{dob.dataset.inferred='false';validate();});
   if(!spouse)field(container,'isStudent','Currently studying (required for ages 21 to 25)','checkbox',false);
  }
  if(spouse)field(container,'contactNumber','Spouse contact number (optional)','tel',false);
 }
}
function memberDetails(){
 const single=data.plans.find(p=>p.id===$('plan').value)?.type==='single',saved=data.member||{};
 for(const input of $('member').querySelectorAll('input')){const value=saved[input.dataset.field];if(value)input.value=value;input.readOnly=!!value;input.parentElement.hidden=single&&!!value;}
 $('registered-member').hidden=!single||!Object.keys(saved).length;$('registered-member').textContent=[saved.firstName,saved.lastName,saved.dateOfBirth].filter(Boolean).join(' ');
}
function benefitRows(plan){
 const b=plan.benefits;if(!b)return [];
 return [['Main member (18 to 80)',b.mainMemberCents],...(plan.type==='family'?[
 ['Spouse / partner (18 to 80)',b.spouseCents],['Children 14 to 20; up to 25 if studying',b.child14To25Cents],['Children 6 to 13',b.child6To13Cents],['Children 0 to 5',b.child0To5Cents],['Stillborn benefit',b.stillbornCents]
 ]:[]),['Church funeral service benefit',b.churchServiceCents],['Commuter accidental benefit: main member',b.commuterAdultCents],...(plan.type==='family'?[['Commuter accidental benefit: spouse',b.commuterAdultCents],['Commuter accidental benefit: child',b.commuterChildCents]]:[])];
}
function text(parent,tag,value){const node=document.createElement(tag);node.textContent=value;parent.append(node);return node;}
function family(){
 const plan=data.plans.find(p=>p.id===$('plan').value),isFamily=plan?.type==='family';
 $('family').hidden=!isFamily;
 for(const input of $('family').querySelectorAll('input'))input.disabled=!isFamily||!!(input.closest('#spouse')&&!$('include-spouse').checked);
 $('price').textContent=plan?money(plan.amountCents)+' per month':'';$('total').textContent=plan?money(plan.amountCents)+' per month':'Choose a plan';
 $('spouse-option').hidden=!plan?.includesSpouse;
 const oldCount=Math.min(Number($('child-count').value),plan?.maxChildren||0);$('child-count').replaceChildren();
 for(let n=0;n<=(plan?.maxChildren||0);n++)$('child-count').append(new Option(String(n),String(n)));
 $('child-count').value=String(oldCount);children();
 $('benefits').hidden=!church();$('benefits').replaceChildren();
 if(church()&&plan){
  const list=document.createElement('dl');list.className='benefit-list';
  for(const [label,amount] of benefitRows(plan)){text(list,'dt',label);text(list,'dd',money(amount));}$('benefits').append(list);
  if(isFamily)text($('benefits'),'p',"Up to 3 children, plus the stillborn benefit. Family cover includes a 3-month premium waiver on the main member's death.");
  text($('benefits'),'p','Additional benefits: Legal Assist, HIV Prevention & Trauma, Repatriation & Funeral Assist / Emergency Medical Assist and Discounted Food Voucher.');
  text($('benefits'),'p','Administered by Infussion Financial Services (Pty) Ltd. Underwritten by African Unity Life Ltd. Waiting periods, exclusions and full policy terms are awaiting provider confirmation.');
 }
 $('accepted').checked=false;memberDetails();
}
function children(){
 const count=Number($('child-count').value);
 while($('children').children.length>count)$('children').lastChild.remove();
 while($('children').children.length<count){const index=$('children').children.length+1,section=document.createElement('div'),fields=document.createElement('div');text(section,'h3','Child '+index);fields.className='fields';person(fields,'Child '+index,true);section.append(fields);$('children').append(section);}
}
function plans(){
 const type=$('cover-type-field').querySelector('input:checked')?.value;
 const available=church()?data.plans.filter(p=>p.type===type):data.plans;
 $('plan').replaceChildren(...available.map(p=>new Option(church()?'R'+coverAmount.format(p.coverAmountCents/100)+' / '+money(p.amountCents):p.name+' - '+(p.type==='single'?'Single':'Family')+' - '+money(p.amountCents)+' per month',p.id)));
 family();
}
function paymentUrl(a){return '/payments/cycle?'+new URLSearchParams({purpose:'funeral-premium',communityId:a.communityId,applicationId:a.id});}
async function load(){
 try{
  data=await api();$('title').textContent=data.name;$('logo').hidden=!data.logoUrl;if(data.logoUrl)$('logo').src=data.logoUrl;
  $('status').textContent=data.application?'Application recorded':data.plans.length?'Apply for funeral cover':'No plans are currently available. Contact your community administrator.';
  $('summary').hidden=!data.application;$('application').hidden=!!data.application||!data.plans.length;$('review-application').hidden=true;
  if(data.application){
   const a=data.application,until=a.paidUntil;
   $('paid').textContent=a.paymentStatus==='review'?'Payment requires administrator review':until?'Premium paid through '+new Date(until).toLocaleDateString('en-ZA'):'Premium unpaid';
   $('premium').textContent=a.paymentMethod==='cycle'?'Continue to Cycle Pay':'Pay monthly premium from wallet';
   $('premium').disabled=!!until&&Date.parse(until)>Date.now();
   $('summary-plan').textContent=a.plan.name+' - '+(a.plan.type==='single'?'Single':'Family')+' cover';$('summary-amount').textContent='Monthly amount payable: '+money(a.amountCents);return;
  }
  $('member').replaceChildren();person($('member'),'Member');$('spouse').replaceChildren();person($('spouse'),'Spouse',true,true);$('children').replaceChildren();$('include-spouse').checked=false;$('spouse').hidden=true;
  $('cover-type-field').hidden=!church();$('plan-label').textContent=church()?'Cover amount / monthly premium':'Cover plan';
  if(church()){
   const choices=[...$('cover-type-field').querySelectorAll('input')];
   for(const choice of choices){const enabled=data.plans.some(p=>p.type===choice.value);choice.disabled=!enabled;choice.parentElement.hidden=!enabled;if(!enabled)choice.checked=false;}
   if(!choices.some(choice=>choice.checked)){const first=choices.find(choice=>!choice.disabled);if(first)first.checked=true;}
  }
  for(const id of ['contact-section','beneficiary-section'])$(id).hidden=!church();
  $('applicant').replaceChildren();$('beneficiary').replaceChildren();
  if(church()){
   for(const [key,label,type,required] of [['idNumber','Member ID number (optional)','text',false],['telephoneNumber','Telephone number','tel',true],['email','Email (optional)','email',false],['address','Street address','text',true],['city','Town / city','text',true],['postalCode','Postal code (optional)','text',false]]){
    const input=field($('applicant'),key,label,type,required);input.value=data.applicant?.[key]||'';if(key==='idNumber'&&input.value)input.readOnly=true;
   }
   for(const [key,label,type] of [['firstName','First name','text'],['lastName','Surname','text'],['relationship','Relationship','text'],['contactNumber','Contact number','tel']])field($('beneficiary'),key,label,type);
   const id=field($('beneficiary'),'idNumber','Beneficiary ID number','text');
   id.autocomplete='off';
   id.oninput=()=>id.setCustomValidity(id.value&&!identityBirthDate(id.value)?'Enter a valid 13-digit South African ID number.':'');
   $('payment-note').textContent='After submitting, continue to Cycle Pay for one monthly premium. No automatic debits are authorised. Cover remains pending until the provider confirms acceptance and policy terms.';
  }
  plans();
 }catch(e){$('status').textContent=e.message;$('application').hidden=true;}
}
$('cover-type-field').onchange=plans;$('plan').onchange=family;$('child-count').onchange=children;
$('include-spouse').onchange=()=>{$('spouse').hidden=!$('include-spouse').checked;for(const i of $('spouse').querySelectorAll('input'))i.disabled=!$('include-spouse').checked;};
$('application').onsubmit=e=>{
 e.preventDefault();const plan=data.plans.find(p=>p.id===$('plan').value);if(!plan||busy)return;
 draft={communityId:data.communityId,revision:data.revision,catalogueId:data.catalogueId,planId:plan.id,member:read($('member')),spouse:plan.type==='family'&&$('include-spouse').checked?read($('spouse')):null,children:plan.type==='family'?[...$('children').children].map(read):[],accepted:$('accepted').checked,...(church()?{applicant:read($('applicant')),beneficiary:read($('beneficiary'))}:{})};
 const review=$('review-details');review.replaceChildren();text(review,'h3',plan.name);text(review,'p',money(plan.amountCents)+' per month');
 for(const [label,details] of [['Member',draft.member],['Contact details',draft.applicant],['Spouse / partner',draft.spouse],...draft.children.map((c,i)=>['Child '+(i+1),c]),['Beneficiary',draft.beneficiary]]){
  if(!details)continue;text(review,'h3',label);const list=document.createElement('dl');list.className='benefit-list';
  for(const [key,value]of Object.entries(details)){if(value==='')continue;text(list,'dt',key==='idNumber'?'ID number':key.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase()));text(list,'dd',label==='Beneficiary'&&key==='idNumber'?'*********'+value.slice(-4):typeof value==='boolean'?value?'Yes':'No':value);}review.append(list);
 }
 $('application').hidden=true;$('review-application').hidden=false;$('review-error').textContent='';$('confirm-submit').textContent=church()?'Submit and continue to Cycle Pay':'Submit funeral cover application';$('review-title').focus();
};
$('edit').onclick=()=>{$('review-application').hidden=true;$('application').hidden=false;};
$('confirm-submit').onclick=async()=>{
 if(busy||!draft)return;busy=true;$('confirm-submit').disabled=true;$('edit').disabled=true;
 try{const a=await api('POST',draft);if(a.paymentMethod==='cycle')location.assign(paymentUrl(a));else await load();}
 catch(e){$('review-error').textContent=e.message;}finally{busy=false;$('confirm-submit').disabled=false;$('edit').disabled=false;}
};
let premiumKey=crypto.randomUUID();
$('premium').onclick=async()=>{
 const a=data.application;if(a.paymentMethod==='cycle'){location.assign(paymentUrl(a));return;}
 if(busy||!confirm('Pay '+money(a.amountCents)+' from your wallet for one month of '+a.plan.name+'?'))return;busy=true;
 try{await api('POST',{applicationId:a.id,communityId:data.communityId,amountCents:a.amountCents,previousPeriod:a.paidUntil||'',idempotencyKey:premiumKey,accepted:true},'/premium');premiumKey=crypto.randomUUID();await load();}catch(e){$('status').textContent=e.message;}finally{busy=false;}
};
$('cancel').onclick=async()=>{if(busy||!confirm('Cancel this application? Your submitted details and payment history will be retained.'))return;busy=true;$('cancel').disabled=true;try{await api('POST',{id:data.application.id},'/cancel');await load();}catch(e){$('status').textContent=e.message;}finally{busy=false;$('cancel').disabled=false;}};
load();
