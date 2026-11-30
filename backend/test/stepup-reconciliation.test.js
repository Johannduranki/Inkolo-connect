import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewAccount,additionalLedger,reconcileEvidence} from '../src/stepup-reconciliation.js';

test('original provenance identifies inactive duplicates without granting access or changing accounts',()=>{
 const source={id:1,first_name:'Synthetic',last_name:'Member',phone_number:'0600000001'},users=[{id:2000001,sourceUserId:1,importSource:'duranki-core',firstName:'Synthetic',lastName:'Member',telephoneNumber:'0600000001',status:'inactive'},{id:99,telephoneNumber:'0600000001'}],before=JSON.stringify(users);
 const review=reviewAccount(source,users,{1:2000001});assert.equal(review.provenanceConfirmed,true);assert.ok(review.flags.includes('DUPLICATE_CURRENT_TELEPHONE'));assert.ok(review.flags.includes('CURRENT_ACCOUNT_INACTIVE'));assert.equal(JSON.stringify(users),before);
 assert.equal(reviewAccount(source,users,{1:99}).provenanceConfirmed,false);
});
test('invalid number and changed names remain explicit review cases',()=>{
 const review=reviewAccount({id:1,first_name:'First',last_name:'Source',phone_number:'123'},[{id:9,sourceUserId:1,importSource:'duranki-core-superuser',firstName:'Different',lastName:'Name',telephoneNumber:'123',status:'active'}],{1:9});assert.equal(review.provenanceConfirmed,true);assert.ok(review.flags.includes('INVALID_SOURCE_TELEPHONE'));assert.ok(review.flags.includes('NAME_DIFFERENCE'));
});
test('ledger projection includes credit-labelled loan repayments once without treating them as paid debt',()=>{
 const summary={ledger:[{id:1,amount:'100.00'}],flags:[]},before=JSON.stringify(summary);
 const result=additionalLedger(summary,[{id:1,reference_type:'Loan Repayment'},{id:2,wallet_id:7,reference_type:'Loan Repayment',amount:'200.00'},{id:3,reference_type:'membership Fee'}],[{id:7,currency_code:'Isaka'}],[]);
 assert.equal(result.ledger.length,2);assert.equal(result.ledger[1].currency,'Isaka');assert.equal(result.outstandingCents,null);assert.equal(result.collectionsEnabled,false);assert.ok(result.flags.includes('ADDITIONAL_UNALLOCATED_LEDGER_EVIDENCE'));assert.equal(JSON.stringify(summary),before);
});
test('payments cannot be allocated by same member or dates; duplicate provider references are flagged not deducted',()=>{
 const tables={users:[],subscription_plan:[{id:16,name:'StepUp Boost'}],payment:[{id:1,user_id:7,subscription_id:16,status:'completed',amount:'100.00',currency:'ZAR',transaction_id:'synthetic-duplicate'},{id:2,user_id:7,subscription_id:16,status:'completed',amount:'100.00',currency:'ZAR',transaction_id:'synthetic-duplicate'},{id:3,user_id:7,subscription_id:16,status:'failed',amount:'200.00',currency:'ZAR'}],wallet_transaction:[],transaction_type:[],loan_applications:[{id:1,vendor_id:7,status:'pending',loan_amount:'1000.00',total_repayment:'1100.00'}],loan_repayments:[],boost_program_application:[],repayment_schedule:[],wallet:[]};
 const source={sourceSha256:'a',tables},supplement={sourceSha256:'a',tables:{loan_contracts:[],loan_applications:[]}},report=reconcileEvidence(source,supplement,[],[],{});
 assert.equal(report.summary.balancesReconciled,0);assert.equal(report.loans[0].outstandingCents,null);assert.equal(report.summary.recordedCompletedPaymentTotalsCents.ZAR,20000);assert.equal(report.summary.repeatedProviderReferenceGroups,1);assert.deepEqual(report.loans[0].candidateCompletedPaymentIds,['1','2']);assert.throws(()=>reconcileEvidence(source,{...supplement,sourceSha256:'wrong'},[],[],{}));
});
