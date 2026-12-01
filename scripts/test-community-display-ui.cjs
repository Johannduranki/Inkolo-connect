const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('../backend/node_modules/express');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function main() {
  const app = express();
  app.use(express.static(path.resolve(__dirname, '../frontend/dist/duranki-login/browser')));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({viewport:{width, height:900}}), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => sessionStorage.setItem('duranki_access_token', 'synthetic-display-test'));
      await page.route('**/api/**', route => {
        const request = route.request(), pathname = new URL(request.url()).pathname;
        if (pathname.endsWith('/presence/heartbeat') && request.method() === 'POST') return route.fulfill({json:{ok:true}});
        if (request.method() !== 'GET') { errors.push('Unexpected test request: ' + pathname); return route.abort(); }
        if (pathname.endsWith('/auth/me')) return route.fulfill({json:{id:123,firstName:'Synthetic',lastName:'Reviewer',status:'active',roles:['Platform Admin'],membershipType:'free'}});
        if (pathname.endsWith('/accounting')) return route.fulfill({json:{employees:[],supplierInvoices:[],ledgerEntries:[],fundMovements:[],payments:[],scopeCodes:[{id:'scope-test',scopeType:'TENANT',scopeId:'tenant-zuc',name:'ZUC',shortCode:'TEST-ZUC',status:'ACTIVE'}],tenantInvoices:[{id:'invoice-test',tenant:'ZUC',invoiceNumber:'TEST-ONLY',period:'Test period',issueDate:'2026-01-01',dueDate:'2026-01-31',subscriptionFee:1,serviceFees:0,vat:0,total:1,status:'Draft'}]}});
        return route.fulfill({status:200,json:[]});
      });
      await page.goto(origin + '/dashboard/accounting');
      await page.locator('.context-filters select option[value="ZUC"]').waitFor({state:'attached'});
      assert.equal(await page.locator('.context-filters select option[value="ZUC"]').innerText(), 'Zion Unity Connect');
      await page.locator('.context-filters select').first().selectOption('ZUC');
      assert.equal(await page.locator('.context-filters select').first().inputValue(), 'ZUC');
      await page.locator('nav button').filter({has:page.getByText('Invoices',{exact:true})}).click();
      const tenant = page.locator('select[name="invoiceTenant"]');
      assert.equal(await tenant.locator('option[value="ZUC"]').innerText(), 'Zion Unity Connect');
      await tenant.selectOption('ZUC'); assert.equal(await tenant.inputValue(), 'ZUC');
      assert.equal(await page.locator('tr').filter({hasText:'TEST-ONLY'}).locator('td').nth(1).innerText(), 'Zion Unity Connect');
      await page.reload();
      assert.equal(await page.locator('.context-filters select option[value="ZUC"]').innerText(), 'Zion Unity Connect');
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`${width}: PASS (mocked accounting API, original selector values preserved; no writes)`);
    }
  } finally { await browser.close(); server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
