import test from 'node:test';import assert from 'node:assert/strict';import {allocate} from '../packages/domain/royalties.mjs';import {canPublish} from '../packages/domain/rights.mjs';
test('three party allocation',()=>assert.deepEqual(allocate(100000n,[{id:'artist',bps:5000},{id:'provider',bps:2000},{id:'platform',bps:3000}]).map(x=>x.amount),[50000n,30000n,20000n]));
test('rounding preserves pool',()=>assert.equal(allocate(7n,[{id:'a',bps:3333},{id:'b',bps:3333},{id:'c',bps:3334}]).reduce((s,x)=>s+x.amount,0n),7n));
test('zero receipts',()=>assert.equal(allocate(0n,[{id:'a',bps:10000}])[0].amount,0n));
test('reject duplicate and invalid splits',()=>{assert.throws(()=>allocate(2n,[{id:'a',bps:5000},{id:'a',bps:5000}]));assert.throws(()=>allocate(2n,[{id:'a',bps:9999}]))});
const base={status:'approved',assetStatus:'ready',rightsVerified:true};
test('independent rights',()=>assert.equal(canPublish({...base,licenseType:'independent'}),true));
test('free tier cannot publish without agreement',()=>assert.equal(canPublish({...base,licenseType:'partner'}),false));
test('partner rights expire',()=>{const t={...base,licenseType:'partner',agreementStatus:'active',consent:true,scopes:['ad_supported_streaming'],validFrom:'2026-01-01',validTo:'2027-01-01'};assert.equal(canPublish(t,Date.parse('2026-12-10')),true);assert.equal(canPublish(t,Date.parse('2027-01-01')),false)});
