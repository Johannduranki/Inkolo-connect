const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const express=require('../backend/node_modules/express');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=path.resolve(__dirname,'../frontend/dist/duranki-login/browser');
const output=process.env.RECOVERY_SCREENSHOTS || fs.mkdtempSync(path.join(os.tmpdir(),'duranki-recovery-ui-'));
async function main(){
  fs.mkdirSync(output,{recursive:true});
  const app=express();app.use(express.static(root));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const origin=process.env.UI_ORIGIN || `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser=await chromium.launch({channel:'msedge',headless:true});
    for(const [name,width,height] of [['desktop',1440,1000],['mobile',390,844],['narrow',320,740]]){
      const page=await browser.newPage({viewport:{width,height}}),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      let requestStatus=202,resetStatus=400,resetCalls=0;
      await page.route('**/api/**',route=>{
        const url=new URL(route.request().url());
        if(url.pathname.endsWith('/registration-communities'))return route.fulfill({json:{communities:[{id:'community-zuc',name:'ZUC Community',tenantName:'ZUC'},{id:'test-trader',name:'Trader Connect test',tenantName:'Inkolo test'},{id:'community-faithbridge-connect',name:'FaithBridge Connect',tenantName:'Ingwe test'},{id:'community-ecosa',name:'Ecosa',tenantName:'Inkolo test'}]}});
        if(url.pathname.endsWith('/password-recovery/request'))return route.fulfill({status:requestStatus,json:requestStatus===202?{challengeId:'a'.repeat(64),message:'Generic response',resendAfterSeconds:60}:{message:'Unavailable'}});
        if(url.pathname.endsWith('/password-recovery/reset')){resetCalls++;return route.fulfill({status:resetStatus,json:{message:'Synthetic reset result'}});}
        return route.fulfill({status:401,json:{message:'Synthetic unauthenticated request'}});
      });
      await page.goto(origin+'/login');
      await page.getByRole('button',{name:'Forgot password?',exact:true}).click();
      await page.getByLabel('Registered WhatsApp number').fill('0710000001');
      await page.getByRole('button',{name:'Send WhatsApp code',exact:true}).click();
      await page.getByLabel('WhatsApp verification code').waitFor();
      assert(await page.getByRole('button',{name:/Send a new code/}).isDisabled());
      await page.getByLabel('WhatsApp verification code').fill('123456');
      await page.getByLabel('New password',{exact:true}).fill('Synthetic password for UI only');
      await page.getByLabel('Confirm new password').fill('Different synthetic password');
      await page.getByRole('button',{name:'Reset password',exact:true}).click();
      await page.getByRole('alert').filter({hasText:'The passwords do not match.'}).waitFor();assert.equal(resetCalls,0);
      await page.getByLabel('Confirm new password').fill('Synthetic password for UI only');
      await page.getByRole('button',{name:'Reset password',exact:true}).click();
      await page.getByRole('alert').filter({hasText:'invalid or expired'}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      // No secrets are visible: the code here is a synthetic mocked value.
      await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});
      resetStatus=200;await page.getByRole('button',{name:'Reset password',exact:true}).click();
      await page.getByRole('status').filter({hasText:'Password updated.'}).waitFor();
      assert.equal(await page.locator('input[type=password]').count(),0);
      await page.getByRole('button',{name:'Back to sign in',exact:true}).click();
      await page.getByRole('button',{name:'Forgot password?',exact:true}).click();
      requestStatus=503;await page.getByLabel('Registered WhatsApp number').fill('0710000001');
      await page.getByRole('button',{name:'Send WhatsApp code',exact:true}).click();
      await page.getByRole('alert').filter({hasText:'temporarily unavailable'}).waitFor();
      requestStatus=429;await page.getByRole('button',{name:'Send WhatsApp code',exact:true}).click();
      await page.getByRole('alert').filter({hasText:'Too many attempts'}).waitFor();
      await page.reload();await page.getByRole('button',{name:'Forgot password?',exact:true}).waitFor();
      await page.getByRole('button',{name:'Register',exact:true}).click();
      await page.locator('#signup-community option[value="community-ecosa"]').waitFor({state:'attached'});
      assert.equal(await page.locator('#signup-community option').count(),5);
      assert.deepEqual(await page.locator('#signup-community option').allTextContents(),['Choose your community','Ecosa Connect','MK Chaplains Connect','Trader Connect test','Zion Unity Connect']);
      await page.getByLabel('Choose your community',{exact:true}).selectOption('community-faithbridge-connect');
      assert.equal(await page.locator('#signup-community').inputValue(),'community-faithbridge-connect');
      const fit=await page.locator('#signup-community').evaluate(el=>{
        const style=getComputedStyle(el),context=document.createElement('canvas').getContext('2d');
        context.font=style.font;
        return {text:context.measureText(el.selectedOptions[0].textContent).width,available:el.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-24};
      });
      assert(fit.text<=fit.available,'Selected community name must fit beside the dropdown arrow');
      await page.getByLabel('Choose your community',{exact:true}).selectOption('community-zuc');
      assert.equal(await page.locator('#signup-community').inputValue(),'community-zuc');
      await page.locator('.login-card h2').scrollIntoViewIfNeeded();
      await page.screenshot({path:path.join(output,name+'-registration.png')});
      await page.getByLabel('Choose your community',{exact:true}).selectOption('community-ecosa');
      assert.equal(await page.locator('#signup-community').inputValue(),'community-ecosa');
      assert.equal(await page.getByText('Join Trader Connect as a trader',{exact:true}).count(),0);
      await page.locator('#signup-community').scrollIntoViewIfNeeded();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await page.screenshot({path:path.join(output,name+'-community.png')});
      assert.deepEqual(errors,[]);await page.close();
      console.log(name+': PASS (production assets, mocked API; no real messages or password changes)');
    }
    console.log('Screenshots: '+output);
  } finally { await browser?.close();server.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
