const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const express = require('../backend/node_modules/express');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function main() {
  const app = express();
  app.use(express.static(path.resolve(__dirname, '../frontend/dist/duranki-login/browser')));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const output = process.env.FACES_SCREENSHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'duranki-faces-'));
  fs.mkdirSync(output, {recursive: true});
  let browser;
  try {
    browser = await chromium.launch({channel: 'msedge', headless: true});
    for (const [name, width, height] of [['desktop',1440,1000], ['compact',900,650], ['short',1024,480], ['mobile',390,844], ['narrow',320,740]]) {
      const page = await browser.newPage({viewport: {width,height}, hasTouch: true});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/api/**', route => route.fulfill({status:200,json:{communities:[]}}));
      await page.goto(`http://127.0.0.1:${server.address().port}/login/`);
      const faces = page.locator('app-community-faces .face');
      const toolbarLogo = page.locator('.login-toolbar-logo');
      assert(await toolbarLogo.evaluate(img => img.complete && img.naturalWidth > 0));
      assert.equal(await page.locator('.login-card img[alt="Duranki"]').count(), 1);
      const logoRect = await toolbarLogo.boundingBox();
      const languageRect = await page.locator('.login-language-toolbar app-language-selector').boundingBox();
      const eyebrowRect = await page.locator('.login-card .eyebrow').boundingBox();
      if(width>360) assert(logoRect.x+logoRect.width+15<=languageRect.x, 'Logo has space before language selector');
      else assert(logoRect.y+logoRect.height+11<=languageRect.y, 'Narrow screens stack without overlap');
      assert(eyebrowRect.y>=Math.max(logoRect.y+logoRect.height,languageRect.y+languageRect.height)+23, 'Account access has breathing room');
      assert.equal(await page.locator('.support a').getAttribute('href'), 'mailto:info@duranki.network');
      assert.equal(await faces.count(), 12);
      assert.match(await page.locator('.form-panel').evaluate(el => getComputedStyle(el).animationName), /brand-colour-shadows$/);
      assert.equal(await page.locator('.login-card').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await page.locator('.form-panel').evaluate(el => getComputedStyle(el).animationName), 'none');
      await page.emulateMedia({reducedMotion:'no-preference'});
      assert.equal(await page.locator('.community-invitation p').count(), 0);
      assert.equal(await page.locator('.community-message').textContent(), "Together, we're building a future of opportunity and financial inclusion.");
      assert.equal(await page.locator('.brand-slogan').count(), 0);
      assert.equal(await page.locator('.brand-panel').getByText('Join a community', {exact:true}).count(), 0);
      assert.equal(await page.locator('.brand-panel').getByText('Sign in / Register', {exact:true}).count(), 0);
      if (width > 800 && height > 500) {
        assert.match(await page.locator('.brand-panel').evaluate(el => getComputedStyle(el).animationName), /brand-colour-shadows$/);
        const initialPosition = await page.locator('.brand-panel').evaluate(el => getComputedStyle(el).backgroundPosition);
        await page.waitForFunction(position => getComputedStyle(document.querySelector('.brand-panel')).backgroundPosition !== position, initialPosition);
        await page.emulateMedia({reducedMotion:'reduce'});
        assert.equal(await page.locator('.brand-panel').evaluate(el => getComputedStyle(el).animationName), 'none');
        await page.emulateMedia({reducedMotion:'no-preference'});
        const boxes = await faces.evaluateAll(elements => elements.map(element => {
          const {x,y,width,height} = element.getBoundingClientRect();
          return {x,y,width,height};
        }));
        assert(Math.max(...boxes.map(box => box.width)) >= (height > 700 ? 80 : 50), 'Featured portraits fit available height');
        const invitation = await page.locator('.community-invitation').boundingBox();
        assert(invitation.y >= 0, 'Invitation fits above portraits');
        const firstFaceTop = Math.min(...boxes.map(box => box.y));
        assert(firstFaceTop - invitation.y - invitation.height >= 25, 'Heading has clear space before portraits');
        assert.match(await page.locator('.community-invitation').innerText(), /Join the movement/);
        const logoBox = await page.locator('.logo-frame').boundingBox();
        assert(Math.abs(logoBox.width-logoBox.height)<1, 'Logo frame must remain a circle');
        assert(boxes.some(box => box.y > logoBox.y + logoBox.height), 'Faces extend below logo');
        for (const box of boxes) {
          assert(Math.hypot(box.x+box.width/2-logoBox.x-logoBox.width/2,box.y+box.height/2-logoBox.y-logoBox.height/2) > (box.width+logoBox.width)/2, 'Faces clear the central logo');
        }
        for (let i=0; i<boxes.length; i++) for (let j=i+1; j<boxes.length; j++) {
          const a=boxes[i], b=boxes[j];
          assert(Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2) > (a.width+b.width)/2+3, 'Portraits must not overlap');
        }
        let previous = '';
        for (let i=0; i<12; i++) {
          await faces.nth(i).hover();
          await page.waitForFunction(index => document.querySelectorAll('.face')[index].getAttribute('aria-expanded') === 'true', i);
          assert.equal(await faces.nth(i).getAttribute('aria-expanded'), 'true');
          const message = await page.locator('#community-story').innerText();
          assert(message.length > 10);
          assert(!message.includes('Illustrative'));
          assert.notEqual(message, previous);
          previous = message;
        }
        await faces.first().focus();
        await page.waitForFunction(() => document.querySelector('.face').getAttribute('aria-expanded') === 'true');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#community-story').isVisible(), false);
        await page.mouse.move(width - 10, 10);
        await faces.nth(1).tap();
        await page.waitForFunction(() => document.querySelectorAll('.face')[1].getAttribute('aria-expanded') === 'true');
        assert((await page.locator('#community-story').innerText()).length > 10);
        const story = await page.locator('#community-story').boundingBox();
        const logo = await page.locator('.brand-center').boundingBox();
        assert(story.y + story.height <= logo.y, 'Story must not overlap logo');
        const support = await page.locator('.brand-panel .support').boundingBox();
        await page.screenshot({path: path.join(output,name+'.png')});
        assert(support.y >= 0 && support.y + support.height <= height, `Branding fits ${name} viewport: ${JSON.stringify(support)}`);
        await page.screenshot({path: path.join(output,name+'.png')});
        const before = await page.locator('.brand-panel').boundingBox();
        await page.getByRole('button',{name:'Register',exact:true}).click();
        await page.locator('.form-panel').evaluate(el => {el.scrollTop = el.scrollHeight;});
        assert.deepEqual(await page.locator('.brand-panel').boundingBox(), before);
      } else {
        assert.equal(await faces.first().isVisible(), false);
        await page.screenshot({path:path.join(output,name+'.png')});
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS: 12 portraits, hover/focus/tap/Escape, fixed branding, desktop/compact/short/mobile layouts; mocked APIs only. Screenshots: '+output);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => {console.error(error);process.exitCode=1;});
