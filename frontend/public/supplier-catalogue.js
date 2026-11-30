const $=id=>document.getElementById(id), token=()=>sessionStorage.getItem('duranki_access_token')||localStorage.getItem('duranki_access_token');
const money=new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'});
let current=null;
async function api(path,body){
  const r=await fetch('/api/wholesalers/'+path,{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token(),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  if(r.status===401){location.replace('/login');throw Error('Please sign in.');}
  const data=await r.json();if(!r.ok)throw Error(data.message||'Request failed.');return data;
}
function product(name,unit,shop,subscriber,closes){
  function cents(v){if(!/^\d+(\.\d{1,2})?$/.test(v))throw Error('Enter ZAR amounts with up to two decimal places.');return Math.round(Number(v)*100);}
  const date=new Date(closes);if(!Number.isFinite(date.getTime()))throw Error('Enter a valid closing date and time.');
  return {product:name,unit,unitPriceCents:cents(shop),subscriberUnitCents:cents(subscriber),closesAt:date.toISOString()};
}
function clear(){current=null;$('product').reset();$('editor').textContent='New product';}
function pickupControls(parent,b){
 const form=document.createElement('form'),button=document.createElement('button');
 const input=(name,type)=>{const label=document.createElement('label'),i=document.createElement('input');label.textContent=name;i.type=type;i.required=true;label.append(i);form.append(label);return i;};
 let send;
 if(!b.pickup){const date=input('Pickup date','date'),place=input('Pickup location','text');place.maxLength=240;button.textContent='Schedule pickup';send=()=>api('schedule-pickup',{batchId:b.id,revision:b.revision,date:date.value,place:place.value});}
 else{const p=document.createElement('p');p.textContent=b.pickup.date+' · '+b.pickup.place+(b.pickup.readyAt?' · Ready for collection':' · Scheduled');parent.append(p);if(b.pickup.readyAt)return;button.textContent='Mark ready for collection';send=()=>api('pickup-ready',{batchId:b.id});}
 form.append(button);form.onsubmit=async e=>{e.preventDefault();button.disabled=true;try{await send();await load();$('message').textContent='Pickup updated.';}catch(err){$('message').textContent=err.message;}finally{button.disabled=false;}};parent.append(form);
}
async function load(){
 const {name,offers,batches,pending}=await api('mine');$('batches').replaceChildren();for(const batch of batches||[]){const box=document.createElement('details'),title=document.createElement('summary');title.textContent=new Date(batch.issuedAt).toLocaleDateString()+' / '+batch.invoice;box.append(title);for(const line of batch.items){const p=document.createElement('p');p.textContent=line.quantity+' × '+line.product+' ('+line.unit+')';box.append(p);}pickupControls(box,batch);$('batches').append(box);}if(pending){const p=document.createElement('strong');p.textContent=pending.count+' paid orders awaiting dispatch';$('batches').append(p);pickupControls($('batches'),pending);}if(!pending&&!batches?.length)$('batches').textContent='No bulk orders yet.';$('heading').textContent=name+' catalogue';$('workspace').hidden=false;
 $('rows').replaceChildren(...offers.map(o=>{const tr=document.createElement('tr');for(const v of [o.product,o.unit,money.format(o.unitPriceCents/100),money.format(o.subscriberUnitCents/100),new Date(o.closesAt).toLocaleString()]){tr.insertCell().textContent=v;}
 const edit=document.createElement('button');edit.className='secondary';edit.textContent='Edit';edit.onclick=()=>{const f=$('product').elements;current={id:o.id,revision:o.revision};f.product.value=o.product;f.unit.value=o.unit;f.shop.value=(o.unitPriceCents/100).toFixed(2);f.subscriber.value=(o.subscriberUnitCents/100).toFixed(2);const date=new Date(o.closesAt);f.closesAt.value=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);$('editor').textContent='Edit product';f.product.focus();};tr.insertCell().append(edit);return tr;}));
}
async function submit(e,items){e.preventDefault();const b=e.submitter;b.disabled=true;try{const result=await api('my-products',{items:await items()});clear();$('upload').reset();await load();$('message').textContent='Published '+result.saved+' product(s).';}catch(err){$('message').textContent=err.message;}finally{b.disabled=false;}}
$('product').onsubmit=e=>submit(e,()=>{const f=$('product').elements;return [{...product(f.product.value,f.unit.value,f.shop.value,f.subscriber.value,f.closesAt.value),...current}];});
$('upload').onsubmit=e=>submit(e,async()=>{const file=$('upload').elements.file.files[0];if(file.size>128000)throw Error('Upload a file smaller than 128 KB.');const [head,...lines]=(await file.text()).trimEnd().replace(/^\uFEFF/,'').split(/\r?\n/);if(head!=='Product\tUnit\tShop ZAR\tSubscriber ZAR\tCloses (YYYY-MM-DDTHH:mm)')throw Error('Use the supplied template headings.');return lines.map((line,i)=>{try{const fields=line.split('\t');if(fields.length!==5)throw Error('Expected five columns.');return product(...fields);}catch(err){throw Error('Row '+(i+2)+': '+err.message);}});});
$('clear').onclick=clear;
$('logout').onclick=async()=>{try{await fetch('/api/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+token()}});}finally{for(const storage of [sessionStorage,localStorage])storage.removeItem('duranki_access_token');location.replace('/login');}};
load().catch(e=>$('message').textContent=e.message);
