import dotenv from 'dotenv';
import {integrationEnvironment} from './http-harness.js';
integrationEnvironment();
dotenv.config = () => ({parsed:{}});
Object.assign(process.env, {
  WHATSAPP_RECOVERY_ENABLED:'true', WHATSAPP_RECOVERY_ACCOUNT_SID:'AC'+'1'.repeat(32),
  WHATSAPP_RECOVERY_API_KEY:'SK'+'2'.repeat(32), WHATSAPP_RECOVERY_API_SECRET:'synthetic-only',
  WHATSAPP_RECOVERY_FROM:'whatsapp:+27710000000', WHATSAPP_RECOVERY_TEMPLATE_SID:'HX'+'3'.repeat(32),
  CYCLE_ENABLED:'false', CYCLE_RECURRING_ENABLED:'false', CYCLE_CARDS_ENABLED:'false', CYCLE_WALLET_TOPUPS_ENABLED:'false'
});
globalThis.fetch = async (url, options) => {
  if (url !== `https://api.twilio.com/2010-04-01/Accounts/${process.env.WHATSAPP_RECOVERY_ACCOUNT_SID}/Messages.json` || options.method !== 'POST') throw Error('External requests blocked');
  process.send({type:'synthetic-code',code:JSON.parse(options.body.get('ContentVariables'))['1']});
  return {ok:true,json:async()=>({sid:'synthetic-message',status:'queued'})};
};
try {
  const {createApp} = await import('../src/app.js');
  const app = createApp({databaseAvailable:true,accountStorage:'platform'});
  await app.locals.storageReady;
  app.locals.stopCycleBilling?.();
  app.listen(0,'127.0.0.1',function(){process.send({type:'ready',url:`http://127.0.0.1:${this.address().port}`});});
} catch(error) { process.send({type:'failure',message:error.message},()=>process.exit(1)); }
