const {chromium}=require(process.argv[2]||'playwright');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../frontend/dist/duranki-login/browser');
const evidence=path.resolve(process.argv[3]||path.join(__dirname,'../../tmp/card-ui'));
fs.mkdirSync(evidence,{recursive:true});
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,'.'+(pathname==='/payments/cycle'?'/payments/cycle/index.html':pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'})[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=process.env.UI_ORIGIN||`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({headless:true,channel:'msedge'});
  try{
    for(const [name,width,height] of [['desktop',1440,1000],['mobile',390,844]]){
      const page=await browser.newPage({viewport:{width,height}}),errors=[],actions=[];let cards=[],ready=true;
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>sessionStorage.setItem('duranki_access_token','synthetic-only'));
      await page.route('**/api/**',async route=>{
        const req=route.request(),u=new URL(req.url());let body={};
        if(u.pathname==='/api/cycle/payment-methods')body={ready,mode:'sandbox',termsVersion:'cycle-card-v1',cards,setups:[]};
        else if(u.pathname.endsWith('/payment-methods/setup')){actions.push(req.postDataJSON());body={action:'https://sandbox.cyclepay.net/pwv4/launch',payload:'synthetic',signature:'synthetic'};}
        else if(req.method()==='DELETE'){actions.push('remove');cards=[];body={removed:true,message:'Card removed.'};}
        else if(u.pathname.endsWith('/billing'))body={ready:false,mode:'sandbox',communities:[],subscriptions:[]};
        else if(u.pathname.endsWith('/requests'))body={ready:false,requests:[]};
        await route.fulfill({json:body});
      });
      await page.route('https://sandbox.cyclepay.net/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Mock Cycle hosted page</h1>'}));
      await page.goto(origin+'/payments/cycle');await page.getByText('No saved cards yet.').waitFor();
      await page.locator('#card-add').click();await page.locator('#card-confirm').click();assert.equal(actions.length,0);
      await page.locator('#card-accept').check();await page.locator('#card-confirm').click();await page.getByText('Mock Cycle hosted page').waitFor();assert.equal(actions[0].accepted,true);
      cards=[{id:'synthetic-card',brand:'Visa',lastFour:'4242',expiry:'12/2030',state:'ACTIVE'}];
      await page.goto(origin+'/payments/cycle');await page.getByRole('heading',{name:'Visa ending 4242'}).waitFor();
      await page.locator('#payment-methods').scrollIntoViewIfNeeded();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
      await page.screenshot({path:path.join(evidence,name+'.png'),fullPage:true});
      await page.getByRole('button',{name:'Replace card ending 4242'}).click();
      await page.screenshot({path:path.join(evidence,name+'-replace.png')});
      await page.locator('#card-accept').check();await page.locator('#card-confirm').click();await page.getByText('Mock Cycle hosted page').waitFor();assert.equal(actions[1].replaceId,'synthetic-card');
      await page.goto(origin+'/payments/cycle');await page.getByRole('button',{name:'Remove card ending 4242'}).click();await page.locator('#card-accept').check();await page.locator('#card-confirm').click();await page.getByText('Card removed.',{exact:true}).waitFor();assert.equal(actions[2],'remove');
      ready=false;await page.reload();await page.getByText('Saved cards are awaiting secure provider configuration.').waitFor();assert.equal(await page.locator('#card-add').isDisabled(),true);
      assert.deepEqual(errors,[]);await page.close();console.log(name+': add, replace, remove, consent, disabled state and overflow passed (mock APIs only)');
    }
  }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
