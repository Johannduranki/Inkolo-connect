(() => {
  const $ = id => document.getElementById(id), node = (tag, text) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; return n; };
  const money = cents => new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' }).format(cents / 100);
  let directory, data, admin = new URLSearchParams(location.search).get('admin') === '1', requestNumber = 0;
  const statusNames = { pending:'Pending manual review', approved:'Account approved', rejected:'Application rejected', collecting:'Collecting group orders', ready_manual:'Ready for manual submission', submitted_manual:'Submitted to supplier manually', fulfilled:'Fulfilled', cancelled:'Cancelled' };
  async function api(action = '', body, query = '') {
    const token = sessionStorage.getItem('duranki_access_token') || localStorage.getItem('duranki_access_token');
    const r = await fetch('/api/wholesalers' + (action ? '/' + action : '') + query, { method: body ? 'POST' : 'GET', headers: { Authorization:'Bearer ' + token, 'Content-Type':'application/json' }, body: body ? JSON.stringify(body) : undefined, cache:'no-store' });
    const result = await r.json(); if (!r.ok) throw Error(result.message || 'Request failed. Please sign in again.'); return result;
  }
  function field(form, label, type = 'text') { const l=node('label',label), i=node('input'); i.type=type; i.required=true; l.append(i); form.append(l); return i; }
  function button(label, run) { const b=node('button',label); b.type='button'; b.className='secondary'; b.onclick=()=>label.startsWith('Edit ')?run():perform(b,run); return b; }
  async function perform(button, run) { button.disabled=true; $('message').textContent=''; try { await run(); await load(); $('message').textContent='Saved successfully.'; } catch(e) { $('message').textContent=e.message; } finally { button.disabled=false; } }
  function table(target, headings, rows) { const t=node('table'), head=node('thead'), tr=node('tr'), body=node('tbody'); for(const h of headings) tr.append(node('th',h)); head.append(tr); for(const row of rows){ const tr=node('tr'); for(const cell of row){const td=node('td'); td.append(cell instanceof Node ? cell : node('span',cell ?? ''));tr.append(td);}body.append(tr);}t.append(head,body);$(target).replaceChildren(rows.length?t:node('p','No records yet.')); }
  function amount(value) { if (!/^\d+(\.\d{1,2})?$/.test(value)) throw Error('Use a positive amount with at most two decimal places.'); return Math.round(Number(value)*100); }
  const supplierName=id=>data.suppliers.find(s=>s.id===id)?.name||id;
  function traderOffer(o) {
    const box=node('article');box.className='item';box.append(node('h3',o.product),node('small',supplierName(o.supplierId)+' / '+o.unit));
    const prices=node('div');prices.className='price-pair';for(const [label,cents] of [['Shop price',o.unitPriceCents],['Subscriber price',o.subscriberUnitCents]]){const col=node('div');col.append(node('small',label),node('strong',money(cents)));prices.append(col);}box.append(prices);
    if(data.discountEligible&&data.orderingOpen){const form=node('form'),q=field(form,'Quantity','number'),total=node('strong'),b=node('button','Pay from wallet and order');q.min='1';q.max='1000000';q.step='1';q.value='1';q.oninput=()=>total.textContent='Order total: '+money(Number(q.value)*o.subscriberUnitCents);q.oninput();form.append(total,b);form.onsubmit=e=>{e.preventDefault();if(b.disabled)return;const communityId=$('scope').value,quantity=Number(q.value),pending=JSON.stringify(['stock-checkout',data.memberId,communityId,o.id,o.revision,quantity]),requestId=sessionStorage.getItem(pending)||crypto.randomUUID();sessionStorage.setItem(pending,requestId);perform(b,async()=>{await api('order',{communityId,offerId:o.id,offerRevision:o.revision,walletAmountCents:o.subscriberUnitCents*quantity,mode:'individual',quantity,requestId});sessionStorage.removeItem(pending);});};box.append(form);}return box;
  }
  let expandedInvoice='';
  function batchForm(box,b,label,buttonLabel,action,values,numeric){
    const form=node('form'),input=field(form,label,numeric?'number':'text'),submit=node('button',buttonLabel);
    if(numeric){input.min=String(numeric.min);input.max=String(numeric.max);input.step='1';}else input.maxLength=120;
    form.append(submit);form.onsubmit=e=>{e.preventDefault();if(submit.disabled)return;expandedInvoice=b.id;perform(submit,()=>api(action,{batchId:b.id,...values(input.value)}));};box.append(form);
  }
  function renderDispatch(){
    const pending=$('pending-batches'),invoices=$('invoices');pending.replaceChildren();invoices.replaceChildren();
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],form=node('form'),legend=node('fieldset'),save=node('button','Save ordering days');legend.append(node('legend','Weekly ordering days (South African time)'));for(const day of days){const label=node('label'),check=node('input');check.type='checkbox';check.value=day;check.checked=data.orderDays.includes(day);label.append(check,day);legend.append(label);}form.append(legend,save);form.onsubmit=e=>{e.preventDefault();const selected=[...legend.querySelectorAll(':checked')].map(c=>c.value);if(selected.length!==2){$('message').textContent='Choose exactly two ordering days.';return;}perform(save,()=>api('ordering-days',{days:selected}));};pending.append(form);
    const receipts=new Map(data.orders.filter(o=>o.traderReceipt).map(o=>[o.id,o.traderReceipt]));
    for(const p of data.pendingBatches){const row=node('p');row.append(node('strong',supplierName(p.supplierId)+' · '+p.count+' paid orders '),button('Create bulk order',()=>api('issue-batch',{supplierId:p.supplierId,revision:p.revision})));pending.append(row);}
    if(!data.pendingBatches.length)pending.append(node('p','No paid orders awaiting dispatch.'));
    for(const b of [...data.batches].reverse()){
      const box=node('details'),doc=node('article'),lines=node('table');
      const outstanding=new Set(b.deliveries.filter(d=>!receipts.has(d.orderId)).map(d=>d.memberId)),traders=new Set(b.deliveries.map(d=>d.memberId));
      box.append(node('summary',b.supplierName+' / '+new Date(b.issuedAt).toLocaleDateString()+' / '+money(b.totalCents)+' / '+(traders.size-outstanding.size)+' of '+traders.size+' traders collected'));
      doc.append(node('h3','Invoice '+b.invoice),node('p',b.issuer+' to '+b.billTo+' | Wholesaler: '+b.supplierName+' | '+new Date(b.issuedAt).toLocaleDateString()));
      const header=node('tr');for(const v of ['Product','Unit','Quantity','Unit price','Amount'])header.append(node('th',v));lines.append(header);
      for(const i of b.items){const tr=node('tr');for(const v of [i.product,i.unit,i.quantity,money(i.unitCents),money(i.amountCents)])tr.append(node('td',v));lines.append(tr);}
      doc.append(lines,node('strong','Invoice total: '+money(b.totalCents)));const print=node('button','Print invoice');print.type='button';print.onclick=()=>{doc.classList.add('invoice-print');try{window.print();}finally{doc.classList.remove('invoice-print');}};
      box.open=b.id===expandedInvoice;
      doc.append(node('p',b.settlement?'Settled · '+b.settlement.reference+' · '+new Date(b.settlement.recordedAt).toLocaleDateString():'Settlement not recorded'));
      box.append(doc,print);
      if(!b.settlement)batchForm(box,b,'External payment reference','Mark invoice settled','settle-invoice',reference=>({reference}));
      box.append(node('h3','Delivery by trader'));
      const members=new Map();for(const d of b.deliveries){if(!members.has(d.memberId)){const section=node('div');section.append(node('strong',(d.name||'Trader')+' / '+d.memberId));members.set(d.memberId,section);box.append(section);}const section=members.get(d.memberId),received=d.confirmation?.received??null;
        section.append(node('p',d.product+' ('+d.unit+') · Order '+d.orderId+' · '+(received===null?'Not confirmed':received+' received')+' / '+d.quantity+' ordered'));
        const proof=receipts.get(d.orderId);section.append(node('p',proof?'Trader confirmed collection: '+new Date(proof.at).toLocaleString():'Awaiting trader confirmation'));
        if(received!==d.quantity)batchForm(section,b,'Total quantity received so far','Confirm receipt','confirm-delivery',v=>({orderId:d.orderId,received:Number(v),previousReceived:received}),{min:received??0,max:d.quantity});}
      invoices.append(box);
    }
  }
  function render() {
    $('membership').replaceChildren();$('applications-section').hidden=!!data.traderShop;$('suppliers').closest('section').hidden=!!data.traderShop;
    if(data.traderShop){const fee=data.monthlyFeeCents; $('membership').append(node('strong',data.discountEligible?'Ordering subscription active':fee?'Wholesale Ordering: '+money(fee)+' per month':'Browse prices • ordering not yet configured'));if(fee&&!data.discountEligible){const a=node('a','Subscribe to order');a.href='/payments/cycle?service=wholesale-ordering&communityId='+encodeURIComponent($('scope').value);$('membership').append(' ',a);}}
    if(data.traderShop)$('membership').append(node('p',data.orderDays.length?'Order on '+data.orderDays.join(' and ')+' (South African time).':'Ordering days have not been set.'));
    $('setup').hidden=!admin; $('groups-section').hidden=!admin; $('orders-title').textContent=admin?'Tenant orders':'My orders';
    const sf=$('supplier-form'), of=$('offer-form');
    const traderAdmin=admin && data.tenantId==='tenant-trader-connect';
    $('supplier-access').hidden=!traderAdmin;
    $('batch-section').hidden=!traderAdmin;
    if(traderAdmin)renderDispatch();
    $('access-form').elements.supplierId.replaceChildren(...data.suppliers.filter(s=>s.active).map(s=>new Option(s.name,s.id)));
    const special=of.elements.subscriberPrice;special.parentElement.hidden=!traderAdmin;special.required=traderAdmin;
    for(const key of ['discount','threshold','thresholdType']){of.elements[key].parentElement.hidden=traderAdmin;of.elements[key].required=!traderAdmin;}
    of.elements.supplierId.replaceChildren(...data.suppliers.map(s=>{const o=node('option',s.name);o.value=s.id;return o;}));
    $('suppliers').replaceChildren(...data.suppliers.map(s=>{
      const box=node('article');box.className='item';box.append(node('h3',s.name),node('p',s.contact||'Contact your tenant administrator'),node('p',s.active?'Manual account applications':'Unavailable for new orders'));
      if(admin) box.append(button('Edit wholesaler',()=>{sf.elements.id.value=s.id;sf.elements.revision.value=s.revision;sf.elements.name.value=s.name;sf.elements.contact.value=s.contact;sf.elements.active.checked=s.active;sf.scrollIntoView({behavior:'smooth',block:'center'});}));
      else { const application=data.applications.find(a=>a.supplierId===s.id); if(application) box.append(node('strong',statusNames[application.status])); else {const form=node('form'), business=field(form,'Business / trading name');business.maxLength=160;const b=node('button','Apply for supplier account');form.append(b);form.onsubmit=e=>{e.preventDefault();perform(b,()=>api('apply',{supplierId:s.id,communityId:$('scope').value,businessName:business.value}));};box.append(form);} }
      return box;
    }));
    if(!data.suppliers.length) $('suppliers').append(node('p','No wholesalers configured for this tenant.'));
    $('offers').replaceChildren(...data.offers.map(o=>{
      if(data.traderShop)return traderOffer(o);
      const box=node('article');box.className='item';const threshold=o.thresholdType==='quantity'?o.threshold+' '+o.unit:money(o.threshold);
      box.append(node('h3',o.product),node('p',supplierName(o.supplierId)),node('strong','Normal price: '+money(o.unitPriceCents)+' / '+o.unit));
      if(traderAdmin)box.append(node('p','Subscriber price: '+money(o.subscriberUnitCents??Math.floor(o.unitPriceCents*(10000-o.discountBps)/10000))+' / '+o.unit));
      else if(admin||data.discountEligible) box.append(node('p','Subscriber price: '+money(o.unitPriceCents-Math.floor(o.unitPriceCents*o.discountBps/10000))+' / '+o.unit+' ('+(o.discountBps/100)+'% discount from '+threshold+')'));
      else {const link=node('a','Subscribe to Buy and Sell for discounted prices');link.href='/payments/cycle?communityId='+encodeURIComponent($('scope').value);box.append(node('p','Normal pricing - no active paid Buy and Sell subscription.'),link);}
      box.append(node('p','Closes '+new Date(o.closesAt).toLocaleString()));
      if(admin) box.append(button('Edit offer',()=>{for(const k of ['id','revision','supplierId','product','unit','thresholdType'])of.elements[k].value=o[k];of.elements.subscriberPrice.value=((o.subscriberUnitCents??Math.floor(o.unitPriceCents*(10000-o.discountBps)/10000))/100).toFixed(2);of.elements.price.value=(o.unitPriceCents/100).toFixed(2);of.elements.discount.value=(o.discountBps/100).toFixed(2);thresholdLabel();of.elements.threshold.value=o.thresholdType==='value'?(o.threshold/100).toFixed(2):o.threshold;const dt=new Date(o.closesAt);of.elements.closesAt.value=new Date(dt.getTime()-dt.getTimezoneOffset()*60000).toISOString().slice(0,16);of.scrollIntoView({behavior:'smooth',block:'center'});}));
      else {
        const group=data.groups.find(g=>g.offerId===o.id), form=node('form'), q=field(form,'Quantity ('+o.unit+')','number');q.min='1';q.max='1000000';q.step='1';q.value='1';
        const l=node('label','Order type'), mode=node('select');for(const [v,t]of [['individual','Individual order'],['group','Join community bulk order']]){const opt=node('option',t);opt.value=v;mode.append(opt);}l.append(mode);form.append(l);
        const preview=node('p'), b=node('button','Place manual order request');let requestId=crypto.randomUUID();
        const update=()=>{const quantity=Number(q.value), count=mode.value==='group'?(group?.quantity||0)+quantity:quantity;const reached=(o.thresholdType==='quantity'?count:count*o.unitPriceCents)>=o.threshold;const sub=quantity*o.unitPriceCents;preview.textContent=(mode.value==='group'?'Estimated total: ':'Order total: ')+money(sub-(reached?Math.floor(sub*o.discountBps/10000):0))+(mode.value==='group'?' - discount locks when the admin closes the group.':'');b.disabled=!data.applications.some(a=>a.supplierId===o.supplierId&&a.status==='approved')||new Date(o.closesAt)<=new Date()||(mode.value==='group'&&group?.closed);};q.oninput=mode.onchange=update;update();
        if(group) box.append(node('p','Group: '+group.quantity+' units from '+group.traders+' traders'+(group.closed?' - closed':'')));
        form.append(preview,b);form.onsubmit=e=>{e.preventDefault();perform(b,async()=>{await api('order',{communityId:$('scope').value,offerId:o.id,quantity:Number(q.value),mode:mode.value,requestId});requestId=crypto.randomUUID();});};box.append(form);
      } return box;
    }));
    if(!data.offers.length)$('offers').append(node('p','No offers configured.'));
    table('applications',['Wholesaler','Business','Member','Status','Supplier account reference','Review'],data.applications.map(a=>{
      const actions=node('div');if(admin&&a.status==='pending'){const form=node('form'), ref=field(form,'Confirmed supplier account reference');ref.maxLength=160;const approve=node('button','Approve');form.append(approve);form.onsubmit=e=>{e.preventDefault();perform(approve,()=>api('review',{id:a.id,status:'approved',supplierReference:ref.value}));};actions.append(form,button('Reject',()=>api('review',{id:a.id,status:'rejected',supplierReference:''})));}return[supplierName(a.supplierId),a.businessName,a.userId,statusNames[a.status],a.supplierReference,actions];
    }));
    table('groups',['Offer','Community','Quantity','Threshold progress','Action'],data.groups.filter(g=>g.quantity||g.closed).map(g=>{const o=data.offers.find(o=>o.id===g.offerId);const b=button(g.closed?'Closed':'Close group and lock discount',()=>api('close-group',{offerId:g.offerId,communityId:g.communityId}));b.disabled=g.closed||!g.qualified;return[o.product,g.communityId,g.quantity,o.thresholdType==='quantity'?g.progress+' / '+g.threshold:money(g.progress)+' / '+money(g.threshold),b];}));
    table('orders',['Order / product','Quantity / type','Status','Total','Supplier reference','Action'],data.orders.map(o=>{
      const actions=node('div');if(admin&&o.status==='ready_manual'){const form=node('form'),ref=field(form,'Supplier order reference');ref.maxLength=160;const b=node('button','Mark submitted manually');form.append(b);form.onsubmit=e=>{e.preventDefault();perform(b,()=>api('status',{id:o.id,status:'submitted_manual',supplierReference:ref.value}));};actions.append(form);}
      if(admin&&!o.batchId&&o.status==='submitted_manual')actions.append(button('Mark fulfilled',()=>api('status',{id:o.id,status:'fulfilled'})));
      if(!o.batchId&&(admin||!o.closedAt)&&(['collecting','ready_manual'].includes(o.status)||(admin&&o.status==='submitted_manual')))actions.append(button('Cancel request',()=>api('status',{id:o.id,status:'cancelled'})));
      if(o.pickup){actions.append(node('p','Pickup: '+o.pickup.date+' · '+o.pickup.place+(o.pickup.readyAt?' · Ready':' · Scheduled')));}
      if(o.traderReceipt)actions.append(node('p','Collection confirmed by trader: '+new Date(o.traderReceipt.at).toLocaleString()));
      else if(!admin&&o.pickup?.readyAt){actions.append(button('I received my order',()=>{if(!confirm('Confirm you collected all '+o.quantity+' × '+o.product+' ('+o.unit+')?'))throw Error('Collection not confirmed.');return api('acknowledge-pickup',{orderId:o.id,received:o.quantity,accepted:true});}));}
      return[o.id.slice(0,8)+' / '+o.product,o.quantity+' / '+o.mode,statusNames[o.status]+(o.receivedQuantity!=null?' · '+o.receivedQuantity+' of '+o.quantity+' received':''),o.quote?money(o.quote.totalCents):'Pending group closure',o.supplierReference||'Not submitted',actions];
    }));
  }
  function clear() { $('batch-section').hidden=true; for(const id of ['membership','suppliers','offers','applications','groups','orders'])$(id).replaceChildren();$('setup').hidden=true; }
  async function load() { const request=++requestNumber; clear(); if(!$('scope').value){$('message').textContent=admin?'No managed tenants available.':'No joined community has Buy and Sell enabled.';return;} const query='?'+(admin?'tenantId':'communityId')+'='+encodeURIComponent($('scope').value);try{const result=await api('',undefined,query);if(request!==requestNumber)return;data=result;render();}catch(e){if(request===requestNumber)$('message').textContent=e.message;} }
  function chooseMode(){admin=admin&&directory.tenants.length>0;$('admin-tab').hidden=!directory.tenants.length;$('platform-link').hidden=!directory.platformAdmin;$('shop-tab').setAttribute('aria-pressed',String(!admin));$('admin-tab').setAttribute('aria-pressed',String(admin));$('scope-label').firstChild.textContent=admin?'Tenant':'Community';const rows=admin?directory.tenants:directory.communities;const selected=new URLSearchParams(location.search).get(admin?'tenantId':'communityId');$('scope').replaceChildren(...rows.map(r=>{const o=node('option',r.name||r.id);o.value=r.id;return o;}));if(rows.some(r=>r.id===selected))$('scope').value=selected;load();}
  $('access-form').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;perform(e.submitter,async()=>{await api('supplier-login',Object.fromEntries(new FormData(form)));form.reset();});};
  const sf=$('supplier-form'),of=$('offer-form');
  sf.onsubmit=e=>{e.preventDefault();const f=sf.elements;perform(e.submitter,async()=>{await api('supplier',{tenantId:$('scope').value,id:f.id.value||undefined,revision:Number(f.revision.value),name:f.name.value,contact:f.contact.value,active:f.active.checked});sf.reset();});};
  function thresholdLabel(){const f=of.elements,byValue=f.thresholdType.value==='value';$('threshold-label').firstChild.textContent=byValue?'Minimum order value (ZAR)':'Minimum quantity';f.threshold.step=byValue?'0.01':'1';f.threshold.min=byValue?'0.01':'1';}
  of.elements.thresholdType.onchange=thresholdLabel;
  of.onsubmit=e=>{e.preventDefault();perform(e.submitter,async()=>{const f=of.elements;await api('offer',{id:f.id.value||undefined,revision:Number(f.revision.value),supplierId:f.supplierId.value,product:f.product.value,unit:f.unit.value,unitPriceCents:amount(f.price.value),...(data.tenantId==='tenant-trader-connect'?{subscriberUnitCents:amount(f.subscriberPrice.value),discountBps:1,thresholdType:'quantity',threshold:1}:{discountBps:amount(f.discount.value),thresholdType:f.thresholdType.value,threshold:f.thresholdType.value==='value'?amount(f.threshold.value):Number(f.threshold.value)}),closesAt:new Date(f.closesAt.value).toISOString()});of.reset();thresholdLabel();});};
  $('new-supplier').onclick=()=>sf.reset();$('new-offer').onclick=()=>{of.reset();thresholdLabel();};
  $('scope').onchange=()=>{sf.reset();of.reset();load();};$('refresh').onclick=load;$('shop-tab').onclick=()=>{admin=false;chooseMode();};$('admin-tab').onclick=()=>{admin=true;chooseMode();};
  api().then(result=>{directory=result;chooseMode();}).catch(e=>{$('message').textContent=e.message+' ';const a=node('a','Sign in');a.href='/login';$('message').append(a);});
})();
