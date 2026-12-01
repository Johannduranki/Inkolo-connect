import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startApi, integrationEnvironment } from '../backend/integration/http-harness.js';
import { readSqlDocument } from '../backend/src/mysql-platform-store.js';
import { verifyPassword } from '../backend/src/password-security.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const mysql = require('../backend/node_modules/mysql2/promise');
const env = integrationEnvironment();
const pool = mysql.createPool({host:env.DB_HOST,port:+env.DB_PORT,user:env.DB_USER,password:env.DB_PASSWORD,database:env.DB_NAME});
let api, browser;
const accounts = [];
async function storedState() {
  const connection = await pool.getConnection();
  try { await connection.beginTransaction(); const result = await readSqlDocument(connection); await connection.commit(); return result.state; }
  finally { connection.release(); }
}
try {
  assert.equal((await storedState()).users.length, 0, 'Use a fresh disposable database, never existing accounts');
  api = await startApi();
  const health = await fetch(api.url + '/api/health').then(r => r.json());
  assert.equal(health.accountStorage, 'platform-document');
  assert.equal(health.platformStorage, 'mariadb');
  browser = await chromium.launch({channel:'msedge',headless:true});
  for (const width of [1440, 390]) {
    const page = await browser.newPage({viewport:{width,height:900}}), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(api.url).origin ? route.continue() : route.abort());
    await page.goto(api.url + '/login');
    await page.locator('#accountPassword').fill('Earlier login entry must not become a new password');
    await page.getByRole('button',{name:'Register',exact:true}).click();
    assert.equal(await page.getByLabel('Create your password',{exact:true}).inputValue(), '');
    assert.equal(await page.getByLabel('Confirm your password',{exact:true}).inputValue(), '');
    const phone = width === 1440 ? '0710000051' : '0710000052';
    const password = `  Test member ${width} chooses this password!  `;
    await page.getByLabel('Name',{exact:true}).fill('Synthetic');
    await page.getByLabel('Surname',{exact:true}).fill('Registration');
    await page.getByLabel('Telephone number',{exact:true}).fill(phone);
    await page.getByLabel('Create your password',{exact:true}).fill(password);
    await page.getByLabel('Confirm your password',{exact:true}).fill('A mismatching test password');
    await page.getByLabel('I have read and accept the Duranki Privacy Policy.',{exact:true}).check();
    await page.locator('#signup-community option[value="community-ilembe-traders"]').waitFor({state:'attached'});
    await page.locator('#signup-community').selectOption('community-ilembe-traders');
    await page.getByRole('button',{name:'Register and continue',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'The passwords do not match.'}).waitFor();
    assert.equal((await storedState()).users.length, accounts.length, 'Mismatched passwords must not register');
    await page.getByLabel('Create your password',{exact:true}).fill('too short');
    await page.getByLabel('Confirm your password',{exact:true}).fill('too short');
    await page.getByRole('button',{name:'Register and continue',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'Use a password of at least 15 characters.'}).waitFor();
    assert.equal((await storedState()).users.length, accounts.length, 'Short passwords must not register');
    await page.getByLabel('Create your password',{exact:true}).fill(password);
    await page.getByLabel('Confirm your password',{exact:true}).fill(password);
    const pending = page.waitForResponse(r => new URL(r.url()).pathname === '/api/auth/register' && r.request().method() === 'POST');
    await page.getByRole('button',{name:'Register and continue',exact:true}).click();
    const response = await pending;
    assert.equal(response.status(), 201, 'Registration must commit successfully');
    const registered = await response.json();
    await page.waitForURL(url => url.pathname === '/community');
    const state = await storedState(), saved = state.users.find(u => String(u.id) === String(registered.user.id));
    assert(saved); assert.equal(saved.telephoneNumber, phone);
    assert.equal(saved.firstName, 'Synthetic'); assert.equal(saved.lastName, 'Registration');
    assert.deepEqual(saved.roles, ['Member']);
    assert.match(saved.passwordHash, /^scrypt-v1:/);
    assert(await verifyPassword(password, saved.passwordHash));
    assert.equal(await verifyPassword(password.trim(), saved.passwordHash), false, 'Do not silently alter a chosen password');
    assert.equal(JSON.stringify(state).includes(password), false, 'Never persist a plaintext password');
    assert.equal(JSON.stringify(registered).includes('passwordHash'), false);
    assert(state.memberCommunities.some(m => String(m.memberId) === String(saved.id) && m.tenantId === 'tenant-inkolo'));
    assert(state.profiles.some(p => String(p.userId) === String(saved.id) && p.telephoneNumber === phone));
    assert.equal(state.wallets.find(w => w.ownerId === String(saved.id)).balance, 0);
    const privacy = await fetch(api.url+'/api/auth/registration-details',{headers:{Authorization:'Bearer '+registered.accessToken}}).then(r=>r.json());
    assert.equal(privacy.privacy.accepted, true);
    assert.equal(await page.evaluate(value => JSON.stringify({...localStorage,...sessionStorage}).includes(value), password), false);
    accounts.push({id:saved.id,phone,password,hash:saved.passwordHash});
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`${width}: real registration persisted profile, consent, membership and hashed user-chosen password in isolated MariaDB`);
  }
  const beforeRestart = JSON.stringify(await storedState());
  await api.stop(); api = await startApi();
  assert.equal(JSON.stringify(await storedState()), beforeRestart, 'API restart must preserve every platform record');
  for (const account of accounts) {
    const page = await browser.newPage();
    await page.goto(api.url + '/login');
    await page.getByLabel('Telephone number',{exact:true}).fill(account.phone);
    await page.getByLabel('Password',{exact:true}).fill('Incorrect test password');
    let pending = page.waitForResponse(r => new URL(r.url()).pathname === '/api/auth/login');
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    assert.equal((await pending).status(),401);
    await page.getByLabel('Password',{exact:true}).fill(account.password);
    pending = page.waitForResponse(r => new URL(r.url()).pathname === '/api/auth/login');
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    const response = await pending; assert.equal(response.status(),200);
    const signed = await response.json(); assert.equal(signed.user.id,account.id);
    await page.waitForURL(url => url.pathname === '/community');
    const duplicate = new FormData();
    for (const [key,value] of Object.entries({firstName:'Synthetic',lastName:'Duplicate',telephoneNumber:account.phone,password:'Another password cannot replace it',privacyAccepted:'true'})) duplicate.append(key,value);
    assert.equal((await fetch(api.url+'/api/auth/register',{method:'POST',body:duplicate})).status,409);
    const state = await storedState(); assert.equal(state.users.length,accounts.length);
    assert.equal(state.users.find(u=>u.id===account.id).passwordHash,account.hash);
    await page.close();
  }
  const prior = JSON.stringify(await storedState());
  await api.disconnectDatabase();
  const invalid = new FormData();
  for (const [key,value] of Object.entries({firstName:'Synthetic',lastName:'Unavailable',telephoneNumber:'0710000053',password:'Never stored while disconnected',privacyAccepted:'true'})) invalid.append(key,value);
  assert.equal((await fetch(api.url+'/api/auth/register',{method:'POST',body:invalid})).status,503);
  assert.equal(JSON.stringify(await storedState()),prior,'Unavailable storage must not report a successful signup');
  console.log('PASS: actual browser signup/login, wrong-password rejection, duplicate protection, restart persistence and unavailable-database failure; no working accounts or external providers used');
} finally {
  await browser?.close();
  await api?.stop();
  await pool.end();
}
