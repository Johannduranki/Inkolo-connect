import {createHmac, randomBytes, randomInt, timingSafeEqual} from 'node:crypto';
import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {hashPassword, passwordPolicy} from './password-security.js';

const ttl = 10 * 60 * 1000;
const hour = 60 * 60 * 1000;
const generic = 'If this account is eligible, a code will arrive on its registered WhatsApp number. Otherwise contact your administrator.';
const invalid = () => Object.assign(Error('The code is invalid or expired. Request a new code if needed.'), {status:400});
const unavailable = () => Object.assign(Error('WhatsApp password recovery is temporarily unavailable. Contact your administrator.'), {status:503});
export const recoveryPhone = value => {
  const digits = String(value ?? '').replace(/[\s()+-]/g, '');
  return /^27\d{9}$/.test(digits) ? `0${digits.slice(2)}` : digits;
};
export const passwordVersionAllowed = (user, claims) => !!user && user.status === 'active' &&
  (user.passwordVersion ?? 0) === (claims.passwordVersion ?? 0);
const eligible = user => user?.status === 'active' && !!user.passwordHash &&
  Array.isArray(user.roles) && user.roles.length > 0 && user.roles.every(role => role === 'Member');
const equal = (left, right) => typeof left === 'string' && typeof right === 'string' &&
  left.length === right.length && timingSafeEqual(Buffer.from(left), Buffer.from(right));

export function whatsappRecoverySender(env = process.env, request = fetch) {
  const {WHATSAPP_RECOVERY_ACCOUNT_SID: account, WHATSAPP_RECOVERY_API_KEY: key,
    WHATSAPP_RECOVERY_API_SECRET: secret, WHATSAPP_RECOVERY_FROM: from,
    WHATSAPP_RECOVERY_TEMPLATE_SID: template} = env;
  const ready = env.WHATSAPP_RECOVERY_ENABLED === 'true' && /^AC[a-f0-9]{32}$/i.test(account || '') &&
    /^SK[a-f0-9]{32}$/i.test(key || '') && !!secret && /^whatsapp:\+[1-9]\d{7,14}$/.test(from || '') && /^HX[a-f0-9]{32}$/i.test(template || '');
  return {ready, async send(phone, code) {
    if (!ready) throw unavailable();
    const response = await request(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
      headers:{Authorization:`Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`, 'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({From:from, To:`whatsapp:+27${phone.slice(1)}`, ContentSid:template, ContentVariables:JSON.stringify({'1':code})})
    });
    if (!response.ok) throw unavailable();
    const result = await response.json();
    if (!result.sid || result.error_code || ['failed','undelivered'].includes(result.status)) throw unavailable();
    // Acceptance is not a delivery receipt. Only possession of the code permits reset.
  }};
}

export class PasswordRecovery {
  constructor({readState, updateState, sender, secret, resolveAccount, revokeSessions,
    now = () => Date.now(), makeCode = () => String(randomInt(100000,1000000)), hash = hashPassword, onDeliveryFailure = () => {}}) {
    if (typeof secret !== 'string' || secret.length < 32) throw Error('Recovery requires a strong server secret.');
    Object.assign(this, {readState, updateState, sender, secret, resolveAccount, revokeSessions, now, makeCode, hash, onDeliveryFailure});
    this.pending = new Set();
  }
  digest(value) { return createHmac('sha256', this.secret).update(`password-recovery:v1:${value}`).digest('hex'); }
  fingerprint(user) { return this.digest(`${user.id}:${user.telephoneNumber}:${user.passwordHash}:${user.passwordVersion ?? 0}`); }
  async request(phoneValue, ip) {
    if (!this.sender.ready) throw unavailable();
    const phone = recoveryPhone(phoneValue);
    if (!/^0\d{9}$/.test(phone)) throw Object.assign(Error('Enter a valid South African telephone number.'), {status:400});
    const id = randomBytes(32).toString('hex'), code = this.makeCode(), now = this.now();
    const phoneKey = this.digest(`phone:${phone}`), ipKey = this.digest(`ip:${ip}`);
    const resolved = await this.resolveAccount(phone);
    await this.updateState(state => {
      const entries = (state.passwordRecovery || []).filter(item => item.created > now - hour);
      const phones = entries.filter(item => item.phoneKey === phoneKey);
      if (entries.length >= 1000 || phones.length >= 5 || phones.some(item => item.created > now - 60000) || entries.filter(item => item.ipKey === ipKey).length >= 20)
        throw Object.assign(Error('Too many requests. Please wait before trying again.'), {status:429});
      const user = resolved && state.users.find(item => String(item.id) === String(resolved.id));
      // Revalidate the identity under the document writer lock, not just before queuing.
      const unique = state.users.filter(item => recoveryPhone(item.telephoneNumber) === phone).length === 1;
      for (const item of phones) item.used = true;
      entries.push({id, phoneKey, ipKey, created:now, expires:now + ttl, attempts:0, used:false, ready:false,
        userId:eligible(user) && unique ? String(user.id) : null,
        fingerprint:eligible(user) && unique ? this.fingerprint(user) : null,
        codeHash:this.digest(`${id}:${code}`)});
      state.passwordRecovery = entries;
    });
    // All accounts get the same response before provider I/O, avoiding a delivery timing oracle.
    const deliver = Promise.resolve().then(async () => {
      const entry = this.readState().passwordRecovery.find(item => item.id === id);
      if (!entry?.userId) return;
      try {
        await this.sender.send(phone, code);
        await this.updateState(state => {
          const item = state.passwordRecovery.find(item => item.id === id);
          if (item && !item.used && item.expires > this.now()) item.ready = true;
        });
      } catch {
        this.onDeliveryFailure();
        await this.updateState(state => {
          const item = state.passwordRecovery.find(item => item.id === id);
          if (item) item.used = true;
        }).catch(() => {});
      }
    });
    this.pending.add(deliver);
    deliver.finally(() => this.pending.delete(deliver)).catch(() => {});
    return {challengeId:id, message:generic, expiresInSeconds:600, resendAfterSeconds:60};
  }
  async reset({challengeId, code, password}) {
    if (!this.sender.ready) throw unavailable();
    if (!passwordPolicy(password)) throw Object.assign(Error('Use a password of 15 to 1024 characters.'), {status:400});
    if (!/^[a-f0-9]{64}$/.test(challengeId || '') || !/^\d{6}$/.test(code || '')) throw invalid();
    const attempt = await this.updateState(state => {
      const item = (state.passwordRecovery || []).find(item => item.id === challengeId);
      if (!item || item.used || !item.ready || item.expires <= this.now() || item.attempts >= 5) return null;
      item.attempts++;
      const user = state.users.find(user => String(user.id) === item.userId);
      if (!eligible(user) || !equal(item.codeHash, this.digest(`${challengeId}:${code}`)) || item.fingerprint !== this.fingerprint(user)) return null;
      return {userId:item.userId, fingerprint:item.fingerprint, phone:recoveryPhone(user.telephoneNumber)};
    });
    if (!attempt) throw invalid();
    // Expensive hashing happens only after a valid code, outside the writer lock.
    const passwordHash = await this.hash(password);
    const currentAccount = await this.resolveAccount(attempt.phone);
    if (!currentAccount || String(currentAccount.id) !== attempt.userId) throw invalid();
    const changed = await this.updateState(state => {
      const item = (state.passwordRecovery || []).find(item => item.id === challengeId);
      const user = state.users.find(user => String(user.id) === attempt.userId);
      if (!item || item.used || item.expires <= this.now() || !eligible(user) || this.fingerprint(user) !== attempt.fingerprint) return false;
      if (state.users.filter(other => recoveryPhone(other.telephoneNumber) === recoveryPhone(user.telephoneNumber)).length !== 1) return false;
      user.passwordHash = passwordHash;
      // Password and token generation change in the same atomic document commit.
      user.passwordVersion = (user.passwordVersion ?? 0) + 1;
      for (const other of state.passwordRecovery) if (other.userId === attempt.userId) other.used = true;
      return true;
    });
    if (!changed) throw invalid();
    // Version checking already invalidates old/in-flight sessions, even if SQL cleanup fails.
    await this.revokeSessions(attempt.userId).catch(() => {});
    return {message:'Password updated. Sign in with your new password.'};
  }
}

export function passwordRecoveryRouter(service) {
  const router = Router();
  router.use(rateLimit({windowMs:15*60*1000, limit:40, standardHeaders:'draft-7', legacyHeaders:false,
    message:{message:'Too many recovery attempts. Please try again later.'}}));
  router.get('/status', (_req,res) => res.json({available:service.sender.ready}));
  router.post('/request', async (req,res,next) => {
    try { res.status(202).json(await service.request(req.body?.telephoneNumber, req.ip)); } catch (error) { next(error); }
  });
  router.post('/reset', async (req,res,next) => {
    try { res.json(await service.reset(req.body || {})); } catch (error) { next(error); }
  });
  return router;
}
