const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('../backend/node_modules/express');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const app = express();
  const root = path.resolve(__dirname, '../frontend/dist/duranki-login/browser');
  app.use(express.static(root));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  let browser;
  try {
    const origin = process.env.UI_ORIGIN || 'http://127.0.0.1:' + server.address().port;
    const {entityLogoUrl, communityPalette} = await import('../backend/src/community-palette.js');
    const state = {entityBranding:{'community:community-faithbridge-connect':{logoUrl:'/test-logo.png'}}};
    browser = await chromium.launch({channel:'msedge',headless:true});
    for (const width of [320,390,908,1440]) {
      const page = await browser.newPage({viewport:{width,height:800}});
      let member;
      const events=[];
      await page.context().route('https://inkolo.co.za/**',r=>r.fulfill({body:'Synthetic external destination'}));
      const services=['build-up-balance','catch-a-ride','parcel-deliveries'].map(serviceCode=>({serviceCode,status:'active',planLabel:serviceCode}));
      await page.addInitScript(() => sessionStorage.setItem('duranki_access_token','synthetic'));
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/test-logo.png') return route.fulfill({path:path.join(root,'trader-connect-logo.png')});
        if(url.pathname==='/api/platform/community/events'){
          if(route.request().method()==='POST'){const entry={id:'test',...route.request().postDataJSON()};events.push(entry);return route.fulfill({status:201,json:entry});}
          return route.fulfill({json:events.filter(e=>e.communityId===url.searchParams.get('communityId'))});
        }
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const responses = {
          '/api/auth/me':{id:99,roles:['Member'],firstName:'Test',lastName:'Member',communityMembershipAccess:{exempt:true}},
          '/api/platform/community/me':member,'/api/subscriptions':services,'/api/platform/profile':{},'/api/preferences/language':{language:'en'},
          '/api/heritage/access':{scopes:[],subscriptions:[],invitations:[]},'/api/service-pricing':{services:[]},
          '/api/platform/wallet':{availableBalance:0,transactions:[]},'/api/community-registration':{communities:[]}
        };
        return route.fulfill({contentType:'application/json',body:JSON.stringify(url.pathname in responses ? responses[url.pathname] : [])});
      });
      for (const [id,name] of Object.entries({'community-zuc':'Zion Unity Connect','community-ecosa':'ECOSA Connect',
        'community-ilembe-traders':'Trader Connect','community-faithbridge-connect':'MK Chaplains Connect','community-core-inkolo':'Inkolo Connect','new-community':'New Community'})) {
        const funeral=['community-ecosa','community-faithbridge-connect'].includes(id);
        const tenantLogoUrl=id==='community-zuc'?'/zuc-logo.png':id==='new-community'||id==='community-faithbridge-connect'?'':'/inkolo-connect-logo.png';
        const tenantId=tenantLogoUrl.startsWith('/inkolo-')?'tenant-inkolo':'other';
        member = {churchId:id,churchName:id==='community-ecosa'?'Ecosa':name,tenantName:'Test tenant',tenantLogoUrl,serviceConfiguration:{id,tenantId,serviceCodes:[],funeralAvailable:funeral},
          communityLogoUrl:entityLogoUrl(state,'community',id),communityPalette:communityPalette(state,{id})};
        for (const route of ['/community','/dashboard/member']) {
          await page.goto(origin+route+'?communityId='+id);
          const bar=page.locator('header.compact-member-bar');
          await bar.getByText(name,{exact:true}).first().waitFor();
          const left=bar.locator('.platform-mark');
          for(const img of await bar.locator('.platform-mark img,.community-mark img').all()){
            assert.equal(await img.evaluate(im=>getComputedStyle(im).mixBlendMode),'multiply');
          }
          if(tenantId==='tenant-inkolo'){
            assert.equal(await left.locator('a').getAttribute('href'),'https://inkolo.co.za/');
            assert.equal(await left.locator('a').getAttribute('target'),'_blank');
            assert.match(await left.locator('a').getAttribute('rel'),/noopener/);
            if(route==='/community'&&id==='community-ecosa'){
              const before=page.url();
              const [tab]=await Promise.all([page.context().waitForEvent('page'),left.locator('a').click()]);
              await tab.waitForURL('https://inkolo.co.za/');assert.equal(page.url(),before);await tab.close();
            }
          }
          assert.equal(await left.locator('img').count(),tenantLogoUrl?1:0);
          if(tenantLogoUrl)assert.equal(await left.locator('img').getAttribute('src'),tenantLogoUrl);
          else assert(await left.getByText('Test tenant',{exact:true}).isVisible());
          if(route==='/community'){
            assert.equal(await page.locator('.church-selector').count(),0);
            if(id==='community-ecosa')assert.equal(await page.locator('.church-hero h1').innerText(),'ECOSA');
            const strip=page.locator('.community-workspace-switcher'),cover=strip.getByRole('link',{name:'Funeral Cover',exact:true});
            assert.equal(await cover.count(),Number(funeral));
            if(funeral)assert.equal(await cover.getAttribute('href'),'/dashboard/funeral-application?communityId='+id);
            const links=strip.locator('.active-service-shortcut');await links.first().waitFor();
            assert(await page.getByRole('heading',{name:'My services',exact:true}).isVisible());
            assert.match(await strip.locator('a').last().innerText(),/More Services/);
            assert.equal(await page.locator('#duranki-page-location').count(),0);
            const banner=await page.locator('.church-hero').boundingBox(),quote=await page.locator('.verse-card').boundingBox();
            if(id==='community-ecosa')assert(banner.height<185,'ECOSA banner height: '+banner.height);
            assert(quote.y>=banner.y+banner.height-1,'Scripture overlaps the banner: '+JSON.stringify({id,width,banner,quote}));
            assert.equal(await links.count(),3);
            for(const link of await strip.locator('.service-logo-link').all()){
              const img=link.locator('img');
              await img.evaluate(im=>im.decode());
              const box=await link.boundingBox();assert(box.width===64&&box.height===56&&box.x>=0&&box.x+box.width<=width,'Tile layout');
              assert(await link.getAttribute('aria-label'));
            }
          }
          if (member.communityLogoUrl) {
            await page.waitForFunction(url=>{const images=document.querySelectorAll('header .community-brand-logo');
              return images.length===1 && images[0].getAttribute('src')===url && images[0].naturalWidth>0;},member.communityLogoUrl);
            const r=await bar.locator('.community-brand-logo').boundingBox();
            assert(Math.abs(r.x+r.width/2-width/2)<2,'Logo off centre');
          } else assert.equal(await bar.locator('.community-brand-logo').count(),0);
          await page.evaluate(()=>scrollTo(0,400));
          const b=await bar.boundingBox();
          assert(await page.evaluate(()=>scrollY>100) && b.y===0 && b.height<=72,'Bar did not remain compact and fixed');
          const button=bar.getByRole('button',{name:'Account menu'});
          await button.focus();await page.keyboard.press('Enter');
          assert.equal(await bar.getByRole('link',{name:'My payments'}).getAttribute('href'),'/payments/cycle?communityId='+id);
          assert(await bar.getByRole('button',{name:'My Profile',exact:true}).isVisible());
          await page.keyboard.press('Escape');assert(!await bar.locator('.account-panel').isVisible());
        }
      }
      member={churchId:'community-ecosa',churchName:'ECOSA Connect',canManageCommunity:true,serviceConfiguration:{id:'community-ecosa',tenantId:'tenant-inkolo',serviceCodes:[]}};
      await page.goto(origin+'/community?communityId=community-ecosa');
      await page.getByRole('button',{name:'Account menu'}).click();await page.getByRole('link',{name:'Community admin dashboard'}).click();
      await page.getByRole('heading',{name:'Community admin dashboard'}).waitFor();
      await page.getByLabel('Event name').fill('Synthetic community event');await page.getByLabel('Event date').fill('2026-12-21');await page.getByLabel('Venue').fill('Test hall');
      await page.getByRole('button',{name:'Publish event'}).click();await page.getByRole('heading',{name:'Synthetic community event'}).waitFor();
      await page.getByRole('button',{name:'Account menu'}).click();await page.getByRole('link',{name:'Member dashboard',exact:true}).click();
      await page.getByRole('heading',{name:'Synthetic community event'}).waitFor();assert(!new URL(page.url()).searchParams.has('workspace'));
      member=null;await page.goto(origin+'/community');await page.getByRole('button',{name:'Confirm my community'}).waitFor();
      await page.close();console.log(width+'px: tenant branding, aligned logos, scoped funeral link, ECOSA heading and confirmed/unjoined states passed');
    }
  } finally {await browser?.close();server.closeAllConnections();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
