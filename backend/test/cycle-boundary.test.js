import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {cycleConfig,publicCycleConfig,validCycleSignature,cycleUrls} from '../src/cycle-pay.js';

test('hosted checkout remains gated and only public metadata leaves the adapter',()=>{
  const env={CYCLE_ENABLED:'true',CYCLE_PAYWALL_SECRET:'synthetic-checkout',CYCLE_NOTIFICATION_SECRET:'synthetic-notify',CYCLE_PUBLIC_URL:'https://cycle.example.test'};
  const config=cycleConfig(env);
  assert.equal(config.ready,true);assert.equal(config.launchUrl,cycleUrls.sandbox);
  const publicInfo=publicCycleConfig(config);
  assert.equal(publicInfo.callbackUrl,'https://cycle.example.test/api/cycle/notifications');
  assert.ok(!JSON.stringify(publicInfo).includes('synthetic-'));
  assert.equal(cycleConfig({...env,CYCLE_MODE:'live'}).ready,false);
});
test('provider event signatures bind the original bytes, not just the transaction ID',()=>{
  const key='synthetic-notification',body=Buffer.from('{"id":"fixture","state":"pending"}');
  const signature=createHmac('sha256',key).update(body).digest('hex');
  assert.equal(validCycleSignature(body,signature,key),true);
  assert.equal(validCycleSignature(Buffer.from('{"id":"fixture","state":"approved"}'),signature,key),false);
  assert.equal(validCycleSignature(body,signature,''),false);
});
