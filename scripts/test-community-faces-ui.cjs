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
    for (const [name, width, height] of [['desktop',1440,1000], ['compact',900,650], ['short',1024,480], ['mobile',390,844]]) {
      const page = await browser.newPage({viewport: {width,height}, hasTouch: true});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/api/**', route => route.fulfill({status:200,json:{communities:[]}}));
      await page.goto(`http://127.0.0.1:${server.address().port}/login/`);
      const faces = page.locator('app-community-faces .face');
      assert.equal(await page.locator('.support a').getAttribute('href'), 'mailto:info@duranki.network');
      assert.equal(await faces.count(), 12);
      if (width > 800 && height > 500) {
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
        assert(support.y >= 0 && support.y + support.height <= height, 'Branding fits viewport');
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
