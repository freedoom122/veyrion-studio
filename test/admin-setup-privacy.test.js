'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../server/controllers/adminAuthController.js'), 'utf8');
const ownerEmail = 'synthetic-owner@example.test';
function readSetupStatus({configured=true, owner=null, legacy=false}={}) {
  const module = {exports:{}};
  const context = {
    module, Buffer,
    process:{env:configured ? {ADMIN_EMAIL:ownerEmail, ADMIN_PASSWORD:'synthetic-bootstrap'} : {}},
    require(name) {
      switch (name) {
        case 'crypto': return require('node:crypto');
        case 'bcryptjs': return {compareSync:()=>legacy};
        case '../config/database': return {getDb:()=>({prepare:()=>({get:()=>owner})})};
        case '../config/email': return {sendEmail:()=>{throw new Error('Unexpected email')},isEmailConfigured:()=>false};
        case '../middleware/adminSession': return {};
        default: throw new Error('Unexpected require '+name);
      }
    }
  };
  vm.runInNewContext(source,context);
  let result;
  module.exports.setupStatus({}, {json(value){result=JSON.parse(JSON.stringify(value));}});
  assert.equal(result.success,true);
  assert.ok(!JSON.stringify(result).includes(ownerEmail));
  assert.ok(!Object.hasOwn(result.data,'email'));
  assert.ok(!JSON.stringify(result).includes('synthetic-bootstrap'));
  return result.data;
}

test('guest setup status reports availability but never owner email or key',()=>{
  let result=readSetupStatus();
  assert.equal(result.available,true);
  assert.equal(result.required,true);
  assert.equal(result.configured,true);
  result=readSetupStatus({configured:false});
  assert.equal(result.available,false);
  assert.equal(result.configured,false);
  result=readSetupStatus({owner:{password_hash:'synthetic-hash'}});
  assert.equal(result.available,false);
  assert.equal(result.required,false);
  result=readSetupStatus({owner:{password_hash:'synthetic-legacy-hash'},legacy:true});
  assert.equal(result.available,true);
  assert.equal(result.required,true);
});
