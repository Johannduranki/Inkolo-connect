(()=>{
 const query=new URLSearchParams(location.search);
 if(query.get('purpose')!=='funeral-premium')return;
 const $=id=>document.getElementById(id),applicationId=query.get('applicationId'),communityId=query.get('communityId');
 let data,busy=false;
 $('title').textContent='Funeral premium';
 const section=document.createElement('section');section.id='funeral-payment';
 section.innerHTML='<h2 id="funeral-plan"></h2><p id="funeral-price"></p><p id="funeral-state" role="status"></p><p>One monthly premium. No automatic debits. Payment does not activate cover; provider confirmation is still required.</p><form id="funeral-payment-form"><label class="billing-consent"><input id="funeral-consent" type="checkbox" required><span>I authorise the monthly premium shown as a single payment through Cycle Pay.</span></label><button id="funeral-pay" type="submit" disabled>Continue to Cycle Pay</button></form><p><a id="funeral-back">Back to my funeral application</a></p>';
 $('billing').before(section);$('funeral-back').href='/dashboard/funeral-application?communityId='+encodeURIComponent(communityId||'');
 async function api(path,body){const response=await fetch('/api/cycle/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(sessionStorage.getItem('duranki_access_token')||localStorage.getItem('duranki_access_token')||'')},body:body?JSON.stringify(body):undefined,cache:'no-store'}),result=await response.json();if(!response.ok)throw Error(result.message||'Payment unavailable.');return result;}
 async function load(){
  if(busy)return;busy=true;$('refresh').disabled=true;$('funeral-pay').disabled=true;
  try{
   data=await api('funeral?'+new URLSearchParams({applicationId,communityId}));
   const a=data.application,paid=a.paidUntil&&Date.parse(a.paidUntil)>Date.now(),current=data.requests.filter(r=>r.periodStart===a.currentPeriod&&r.mode===data.mode),confirmed=current.some(r=>r.status==='CHARGED'),sandboxConfirmed=current.some(r=>r.status==='CHARGED'&&r.mode==='sandbox');
   $('funeral-plan').textContent=a.coverName+' - '+a.planName;$('funeral-price').textContent='R'+(a.amountCents/100).toFixed(2)+' per month';
   $('notice').textContent=data.mode==='sandbox'?'Sandbox test mode. No real premium or insurance cover will be activated.':'Secure Cycle Pay checkout';
   $('funeral-state').textContent=data.reason||(paid?'Premium paid through '+new Date(a.paidUntil).toLocaleDateString('en-ZA')+'. Cover awaits provider confirmation.':sandboxConfirmed?'Sandbox payment confirmed. The real premium remains unpaid.':confirmed?'Payment confirmation is being reconciled. Do not pay again.':'Premium unpaid. Card details are entered only on Cycle Pay.');
   $('funeral-pay').disabled=!data.ready||paid||sandboxConfirmed||confirmed;
   $('funeral-consent').disabled=$('funeral-pay').disabled;
  }catch(e){data=null;$('notice').textContent=e.message;}finally{busy=false;$('refresh').disabled=false;}
 }
 $('funeral-payment-form').onsubmit=async event=>{
  event.preventDefault();if(busy||!data?.ready||!$('funeral-consent').checked)return;busy=true;$('funeral-pay').disabled=true;
  try{
   const a=data.application,request=await api('funeral',{applicationId,communityId,amountCents:a.amountCents,previousPeriod:a.paidUntil||'',accepted:true,termsVersion:data.termsVersion});
   const checkout=await api('requests/'+encodeURIComponent(request.id)+'/checkout',{});
   if(!['https://sandbox.cyclepay.net/pwv4/launch','https://payment.cyclepay.net/pwv4/launch'].includes(checkout.action))throw Error('Unexpected Cycle Pay checkout address.');
   const form=document.createElement('form');form.method='POST';form.action=checkout.action;
   for(const key of ['payload','signature']){const input=document.createElement('input');input.type='hidden';input.name=key;input.value=checkout[key];form.append(input);}document.body.append(form);form.submit();
  }catch(e){$('funeral-state').textContent=e.message;$('funeral-pay').disabled=false;}finally{busy=false;}
 };
 $('refresh').onclick=load;load();
})();
