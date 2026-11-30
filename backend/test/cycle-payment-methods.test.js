import test from 'node:test';
import assert from 'node:assert/strict';
import {CyclePaymentMethods,cardSettings} from '../src/cycle-payment-methods.js';
import {cycleConfig} from '../src/cycle-pay.js';

test('saved cards are disabled by default and do not expose configuration secrets',async()=>{
  const methods=new CyclePaymentMethods({store:{all:async()=>[]},config:()=>cycleConfig({}),settings:()=>cardSettings({})});
  assert.equal(methods.ready(),false);
  assert.deepEqual(await methods.list('synthetic'),{ready:false,mode:'sandbox',termsVersion:'cycle-card-v1',cards:[],setups:[]});
  await assert.rejects(methods.start('synthetic',{}),{status:503});
});
test('missing additive tables report unavailable without changing existing payments',async()=>{
  const methods=new CyclePaymentMethods({store:{all:async()=>{throw Object.assign(Error(),{code:'ER_NO_SUCH_TABLE'});}},config:()=>cycleConfig({})});
  await assert.rejects(methods.list('synthetic'),{status:503});
});
