const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=process.env.UI_ORIGIN||'http://127.0.0.1:13413',id='community-ecosa';
(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true});
 try{for(const width of [320,390,908,1440]){
  const ctx=await b.newContext({viewport:{width,height:800},serviceWorkers:'block'}),p=await ctx.newPage();
  const headerEntries=[];
  p.on('request',req=>{const url=new URL(req.url());if(req.resourceType()==='fetch' && /^\/login\/?$/.test(url.pathname))headerEntries.push(url.pathname);});
  const member={churchId:id,churchName:'ECOSA Connect',tenantName:'Inkolo Connect',tenantLogoUrl:'/inkolo-connect-logo.png',communityLogoUrl:'/communities/ecosa/church-logo.webp',serviceConfiguration:{id,tenantId:'tenant-inkolo',serviceCodes:['community','jobs','marketplace','funeral-cover']},communityPalette:{primaryColor:'#321347',secondaryColor:'#51266b',accentColor:'#dfbd72',backgroundColor:'#f6f2e9'}};
  const services=[['community','My Community'],['jobs','Job Search'],['marketplace','Buy and Sell'],['funeral-cover','Funeral Cover']].map(([code,name])=>({code,name,mode:'free'}));
  const api={'/api/auth/me':{id:99,firstName:'Test',lastName:'Member',roles:['Member']},'/api/platform/community/me':member,'/api/platform/profile':{},'/api/preferences/language':{language:'en'},'/api/subscriptions':[{serviceCode:'jobs',status:'active',amountCents:0},{serviceCode:'funeral',provider:'funeral',status:'pending',amountCents:5400}],'/api/service-pricing':{services},'/api/funeral-cover/member':{plans:[{}]},'/api/cycle/billing':{communities:[{id,name:'ECOSA Connect',communityPalette:member.communityPalette,services:[]}],subscriptions:[],mode:'sandbox'},'/api/heritage/access':{scopes:[],subscriptions:[],invitations:[]}};
  await ctx.addInitScript(()=>sessionStorage.setItem('duranki_access_token','synthetic'));
  api['/api/subscriptions'].push({serviceCode:'marketplace',status:'cancelled',communityId:id,amountCents:0},{serviceCode:'marketplace',status:'active',communityId:'other-community',amountCents:0});
  await ctx.route('**/api/**',r=>r.fulfill({json:api[new URL(r.request().url()).pathname]??[]}));
  await p.goto(origin+'/dashboard/member?communityId='+id);
  const bar=p.locator('header.compact-member-bar');
  async function checkButton(){
    const link=bar.getByRole('link',{name:'My community',exact:true});
    await link.locator('.home-symbol').evaluate(im=>im.decode());
    const style=await link.evaluate(a=>{const cs=getComputedStyle(a),box=a.getBoundingClientRect(),account=a.parentElement.querySelector('.account-trigger').getBoundingClientRect();return {fill:cs.backgroundColor,ink:cs.color,decoration:cs.textDecorationLine,width:box.width,height:box.height,right:box.right,next:account.left,aligned:Math.abs(box.y+box.height/2-account.y-account.height/2)<2}});
    assert(style.fill!=='rgba(0, 0, 0, 0)'&&style.ink==='rgb(255, 255, 255)'&&style.decoration==='none','Community link lacks its button styling: '+JSON.stringify({width,url:p.url(),style}));
    assert(style.height===44&&style.width>=44&&style.aligned&&style.right<=style.next,'Community and account buttons must align without overlap');
    assert.equal(await link.locator('.home-label').isVisible(),width>820);
  }
  await bar.getByText('ECOSA Connect',{exact:true}).waitFor();
  await checkButton();
  assert.equal(await bar.getByRole('link',{name:'My community',exact:true}).getAttribute('href'),'/community?communityId='+id);
  const explore=p.locator('.services-section');await explore.getByRole('heading',{name:'Buy and Sell',exact:true}).waitFor();
  for(const name of ['My Community','Job Search','Funeral Cover'])assert.equal(await explore.getByRole('heading',{name,exact:true}).count(),0);
  assert(await p.locator('.subscribed-banner').getByRole('heading',{name:'My Community',exact:true}).isVisible());
  assert(await p.getByRole('link',{name:'View application'}).isVisible());
  const geometry=()=>bar.evaluate(h=>[h,...h.querySelectorAll('.platform-mark img,.community-mark img,.account-trigger')].map(x=>{const r=x.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)}));
  const dimensions=await geometry();
  await bar.getByRole('button',{name:'Account menu'}).click();
  await bar.getByRole('link',{name:'My payments'}).click();
  await p.waitForURL('**/payments/cycle?communityId='+id);await bar.getByText('ECOSA Connect',{exact:true}).waitFor();
  assert.deepEqual(headerEntries,['/login/'],'Load the HTTPS directory entry without a proxy redirect');
  await checkButton();
  assert.equal(await bar.locator('.platform-mark a').getAttribute('href'),'https://inkolo.co.za/');
  const after=await geometry();
  if(Math.abs(after[1][1]-dimensions[1][1])>2)console.log(await bar.evaluate(h=>[...h.children].map(el=>[el.tagName,el.className,getComputedStyle(el).display])));
  for(let i=0;i<3;i++)assert(after[i].every((v,j)=>Math.abs(v-dimensions[i][j])<=2),'Payment header geometry differs at '+width+': '+JSON.stringify({dimensions,after}));
  assert.equal(await p.locator('body > header:visible').count(),0);
  await bar.getByRole('button',{name:'Account menu'}).click();assert(await bar.getByRole('button',{name:'My Profile'}).isVisible());
  assert.equal(await bar.locator('a[data-cycle-pay]').getAttribute('href'),'/payments/cycle?communityId='+id);
  await p.keyboard.press('Escape');await p.reload();await bar.getByText('ECOSA Connect',{exact:true}).waitFor();
  await bar.getByRole('link',{name:'My community',exact:true}).click();await p.waitForURL('**/community?communityId='+id);
  await p.goto(origin+'/dashboard/cycle');assert.equal(await p.locator('duranki-payment-header').count(),0);
  console.log(width+'px: available versus active services, pending cover, shared payment header, account menu, refresh and separate admin route passed.');
  await ctx.close();
 }} finally{await b.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
