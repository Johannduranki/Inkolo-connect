(()=>{
  const $=id=>document.getElementById(id);let config,logoUrl='',busy=false,directory;
  const token=()=>sessionStorage.getItem('duranki_access_token')||localStorage.getItem('duranki_access_token')||'';
  async function api(path='',method='GET',body){const form=body instanceof FormData;const response=await fetch('/api/funeral-cover/config'+path,{method,headers:{Authorization:'Bearer '+token(),...(!form?{'Content-Type':'application/json'}:{})},body:body?(form?body:JSON.stringify(body)):undefined,cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.message||'Configuration unavailable.');return data;}
  function lock(value){busy=value;for(const button of document.querySelectorAll('button'))button.disabled=value;$('logo').disabled=value;}
  function input(type,value){const el=document.createElement('input');el.type=type;el.value=String(value);return el;}
  function label(text,control){const node=document.createElement('label');node.append(document.createTextNode(text),control);return node;}
  function plan(row){const article=document.createElement('article');article.className='plan';article.dataset.id=row.id;
    const heading=document.createElement('div');heading.className='heading';const title=document.createElement('h3');title.textContent=row.name||'New plan';const remove=document.createElement('button');remove.type='button';remove.className='remove';remove.textContent='Remove plan';remove.onclick=()=>{if(confirm('Remove this plan from the configuration? Existing cover will not be changed.'))article.remove();};heading.append(title,remove);
    const fields=document.createElement('div');fields.className='fields';const name=input('text',row.name);name.required=true;name.maxLength=100;name.dataset.field='name';name.oninput=()=>title.textContent=name.value||'New plan';
    const type=document.createElement('select');type.dataset.field='type';for(const [value,text] of [['single','Individual'],['family','Family']]){const option=document.createElement('option');option.value=value;option.textContent=text;type.append(option);}type.value=row.type;
    const children=input('number',row.maxChildren);children.min='0';children.max='20';children.step='1';children.required=true;children.dataset.field='maxChildren';
    const cost=input('number',row.costCents===null?'':(row.costCents/100).toFixed(2)),sell=input('number',(row.sellingCents/100).toFixed(2));for(const el of [cost,sell]){el.min='0';el.max='1000000';el.step='0.01';el.required=true;}cost.required=false;cost.placeholder='Not configured';cost.dataset.field='cost';sell.dataset.field='sell';const markup=document.createElement('output');markup.className='margin';
    const update=()=>markup.textContent=cost.value===''?'Cost not configured':'R'+(Number(sell.value)-Number(cost.value)).toFixed(2)+' per month';cost.oninput=update;sell.oninput=update;update();
    fields.append(label('Plan name',name),label('Cover type',type),label('Maximum children included',children),label('Monthly cost (ZAR)',cost),label('Monthly selling price (ZAR)',sell),label('Markup',markup));
    const checks=document.createElement('div');checks.className='checks';const spouse=input('checkbox','');spouse.checked=row.includesSpouse;spouse.dataset.field='includesSpouse';const enabled=input('checkbox','');enabled.checked=row.enabled;enabled.dataset.field='enabled';checks.append(label('Includes spouse / partner',spouse),label('Enabled in configuration',enabled));
    const sync=()=>{const single=type.value==='single';children.disabled=single;spouse.disabled=single;if(single){children.value='0';spouse.checked=false;}};type.onchange=sync;sync();if(config?.catalogueId==='church-funeral-plan'){type.disabled=true;children.disabled=true;spouse.disabled=true;const cover=input('text','R'+(row.coverAmountCents/100).toFixed(2));cover.readOnly=true;fields.prepend(label('Benefit amount',cover));}article.append(heading,fields,checks);$('plans').append(article);
  }
  function render(data){config=data;$('name').value=data.name;logoUrl=data.logoUrl;$('preview').src=logoUrl||'/service-funeral-general.png';$('plans').replaceChildren();data.plans.forEach(plan);$('config').hidden=false;$('add').hidden=!!data.catalogueId;}
  async function load(){if(busy)return;lock(true);try{render(await api('?catalogueId='+encodeURIComponent($('catalogue').value)));$('status').textContent='Duranki configuration';}catch(e){$('config').hidden=true;$('status').textContent=e.message;}finally{lock(false);}}
  $('reload').onclick=()=>{if(!config||confirm('Reload saved settings and discard unsaved changes?'))load();};
  $('add').onclick=()=>plan({id:'plan-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''),name:'',type:'family',maxChildren:4,includesSpouse:true,costCents:0,sellingCents:0,enabled:false});
  $('remove-logo').onclick=()=>{logoUrl='';$('preview').src='/service-funeral-general.png';$('logo').value='';};
  $('logo').onchange=async()=>{const file=$('logo').files[0];if(!file)return;if(!['image/png','image/jpeg'].includes(file.type)||file.size>2*1024*1024){$('status').textContent='Choose a PNG or JPG up to 2 MB.';return;}lock(true);try{const form=new FormData();form.append('logo',file);const uploaded=await api('/logo','POST',form);logoUrl=uploaded.logoUrl;$('preview').src=logoUrl;$('status').textContent='Logo uploaded. Save configuration to use it.';}catch(e){$('status').textContent=e.message;}finally{lock(false);}};
  $('config').onsubmit=async e=>{e.preventDefault();if(busy)return;lock(true);try{const cents=value=>{if(!/^\d+(\.\d{1,2})?$/.test(value))throw Error('Use non-negative prices with up to two decimals.');return Math.round(Number(value)*100);};const plans=[...document.querySelectorAll('.plan')].map(row=>{const field=name=>row.querySelector('[data-field="'+name+'"]');return {...config.plans.find(p=>p.id===row.dataset.id),id:row.dataset.id,name:field('name').value,type:field('type').value,maxChildren:Number(field('maxChildren').value),includesSpouse:field('includesSpouse').checked,enabled:field('enabled').checked,costCents:field('cost').value===''?null:cents(field('cost').value),sellingCents:cents(field('sell').value)};});render(await api('','PUT',{catalogueId:config.catalogueId||'',revision:config.revision,name:$('name').value,logoUrl,plans}));$('status').textContent='Configuration saved. Existing cover and payments are unchanged.';}catch(error){$('status').textContent=error.message;}finally{lock(false);}};
  async function loadDirectory(){
    directory=await api('/catalogues');
    for(const id of ['catalogue','assignment-catalogue']){const previous=$(id).value;$(id).replaceChildren(...directory.catalogues.map(c=>new Option(c.name,c.id)));$(id).value=previous;}
    const previous=$('assignment-community').value;
    $('assignment-community').replaceChildren(...directory.communities.map(c=>new Option(c.name+' - '+c.tenantName,c.id)));
    if(directory.communities.some(c=>c.id===previous))$('assignment-community').value=previous;
    assignment();$('catalogue-settings').hidden=false;
  }
  function assignment(){$('assignment-catalogue').value=directory.communities.find(c=>c.id===$('assignment-community').value)?.catalogueId||'';}
  $('assignment-community').onchange=assignment;$('catalogue').onchange=load;
  $('assignment').onsubmit=async event=>{
    event.preventDefault();if(busy)return;lock(true);
    try{const community=directory.communities.find(c=>c.id===$('assignment-community').value);
      await api('/assignment','PUT',{communityId:community.id,previousCatalogueId:community.catalogueId,catalogueId:$('assignment-catalogue').value});await loadDirectory();
      $('status').textContent='Assignment saved. Existing applications and payments remain unchanged.';
    }catch(e){$('status').textContent=e.message;}finally{lock(false);}
  };
  loadDirectory().then(load).catch(e=>$('status').textContent=e.message);
})();
