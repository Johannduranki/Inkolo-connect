(() => {
  if(new URLSearchParams(location.search).get('purpose')==='funeral-premium')return;
  if(location.pathname.replace(/\/$/,'')!=='/payments/cycle')return;
  const section=document.createElement('section');section.id='payment-methods';
  section.innerHTML=`<div class="methods-heading"><div><p class="eyebrow">CYCLE PAY</p><h2>My payment methods</h2></div><button id="card-add" type="button" disabled>Add card</button></div>
    <p id="card-status" role="status" aria-live="polite">Loading payment methods...</p><div id="card-list" class="method-list"></div>
    <dialog id="card-dialog" aria-labelledby="card-dialog-title"><form id="card-form"><h2 id="card-dialog-title">Add card</h2><p id="card-dialog-copy"></p><label class="card-consent"><input id="card-accept" type="checkbox" required><span id="card-consent-copy"></span></label><p id="card-error" role="alert"></p><div class="card-actions"><button id="card-close" type="button">Cancel</button><button id="card-confirm" type="submit">Continue to Cycle Pay</button></div></form></dialog>`;
  document.querySelector('#billing').before(section);
  const $=id=>section.querySelector('#'+id),dialog=$('card-dialog');
  let data,operation,selected,key,busy=false;
  async function api(path='',method='GET',body){
    const token=sessionStorage.getItem('duranki_access_token')||localStorage.getItem('duranki_access_token');
    if(!token)throw Error('Sign in to manage your payment methods.');
    const r=await fetch('/api/cycle/payment-methods'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store'});
    const value=await r.json();if(!r.ok)throw Error(value.message||'Payment methods are unavailable.');return value;
  }
  function open(action,card){
    operation=action;selected=card;key=crypto.randomUUID();$('card-accept').checked=false;$('card-error').textContent='';
    $('card-dialog-title').textContent=action==='remove'?'Remove card':action==='replace'?'Replace card':'Add card';
    $('card-dialog-copy').textContent=action==='remove'?`${card.brand} ending ${card.lastFour}. Paid access stays available. Payments already submitted may still complete.`:data.mode==='sandbox'?'Sandbox card setup. Use only Cycle Pay test cards.':'Cycle Pay may place a temporary R1 verification hold. Duranki requests its release after verification.';
    $('card-consent-copy').textContent=action==='remove'?'Remove this saved card and stop matching future renewals.':action==='replace'?'Save my replacement card with Cycle Pay and use it for my existing authorised renewals. My agreed amounts stay unchanged.':'Save my card securely with Cycle Pay for future payments that I authorise. Adding a card does not subscribe me to a service.';
    $('card-confirm').textContent=action==='remove'?'Remove card':'Continue to Cycle Pay';dialog.showModal();
  }
  async function load(){
    $('card-add').disabled=true;
    try{
      data=await api();$('card-list').replaceChildren();
      $('card-add').disabled=!data.ready||data.setups.length>0;
      $('card-status').textContent=!data.ready?'Saved cards are awaiting secure provider configuration.':data.setups.some(s=>['REVIEW','REVERSING'].includes(s.state))?'Card verification needs review. No new verification will be started.':data.setups.length?'Card setup is pending. Refresh after returning from Cycle Pay.':data.cards.length?(data.mode==='sandbox'?'Sandbox payment methods':'Saved securely with Cycle Pay'):'No saved cards yet.';
      for(const card of data.cards){
        const item=document.createElement('article');item.className='payment-method';
        const title=document.createElement('h3');title.textContent=`${card.brand} ending ${card.lastFour}`;
        const detail=document.createElement('p');detail.textContent=`Expires ${card.expiry} | ${card.state==='ACTIVE'?'Ready':'Removal pending at Cycle Pay'}`;
        const actions=document.createElement('div');actions.className='card-actions';
        for(const [action,label] of [['replace','Replace'],['remove',card.state==='REMOVING'?'Retry removal':'Remove']]){
          const button=document.createElement('button');button.type='button';button.textContent=label;button.setAttribute('aria-label',`${label} card ending ${card.lastFour}`);button.disabled=!data.ready||(action==='replace'&&(card.state!=='ACTIVE'||data.setups.length>0));button.onclick=()=>open(action,card);actions.append(button);
        }
        item.append(title,detail,actions);$('card-list').append(item);
      }
    }catch(e){$('card-status').textContent=e.message;}
  }
  $('card-add').onclick=()=>open('add');$('card-close').onclick=()=>{if(!busy)dialog.close();};
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  $('card-form').onsubmit=async e=>{
    e.preventDefault();if(busy||!$('card-accept').checked)return;busy=true;$('card-confirm').disabled=true;$('card-close').disabled=true;
    try{
      if(operation==='remove'){
        const result=await api('/'+encodeURIComponent(selected.id),'DELETE');dialog.close();await load();$('card-status').textContent=result.message;
      }else{
        const checkout=await api('/setup','POST',{idempotencyKey:key,termsVersion:data.termsVersion,accepted:true,...(selected?{replaceId:selected.id}:{})});
        if(!['https://sandbox.cyclepay.net/pwv4/launch','https://payment.cyclepay.net/pwv4/launch'].includes(checkout.action))throw Error('Unexpected checkout address.');
        const form=document.createElement('form');form.method='POST';form.action=checkout.action;
        for(const name of ['payload','signature']){const input=document.createElement('input');input.type='hidden';input.name=name;input.value=checkout[name];form.append(input);}
        document.body.append(form);form.submit();
      }
    }catch(e){$('card-error').textContent=e.message;}
    finally{busy=false;$('card-confirm').disabled=false;$('card-close').disabled=false;}
  };
  document.getElementById('refresh').addEventListener('click',load);load();
})();
