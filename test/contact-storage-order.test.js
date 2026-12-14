'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '../server/controllers/contactController.js'), 'utf8');

function harness({ notify = true, storageOk = true, mirrorOk = true, mailOk = true } = {}) {
  const calls = [];
  const sent = [];
  const module = { exports: {} };
  const ctx = {
    module,
    AbortSignal,
    process: { env: { SUPABASE_URL: 'https://storage.invalid', SUPABASE_PUBLISHABLE_KEY: 'mock',
      CONTACT_NOTIFY_EMAIL: notify ? 'owner@example.test' : '' } },
    console: { error() {} },
    fetch: async (_url, init) => {
      calls.push('supabase');
      assert.equal(init.method, 'POST');
      assert.equal(JSON.parse(init.body).user_id, 'mock-customer');
      return { ok: storageOk, status: storageOk ? 201 : 503, text: async () => 'storage unavailable' };
    },
    require(name) {
      if (name === '../config/email') return { sendEmail: async message => {
        calls.push('mail');
        sent.push(message);
        if (!mailOk) throw new Error('mail unavailable');
      }};
      if (name === '../config/database') return { getDb: () => ({ prepare(sql) {
        return { run() {
          if (!mirrorOk) throw new Error('local database unavailable');
          if (sql.includes('INSERT INTO')) calls.push('local-mirror');
        }};
      }}) };
      throw new Error('Unmocked dependency: ' + name);
    }
  };
  vm.runInNewContext(source, ctx);
  const req = { body: { name: 'Example Visitor', email: 'visitor@example.test', company: '', type: 'Automation', brief: 'Mock submission' },
    headers: {}, customerAccessToken: 'mock', user: { id: 'mock-customer' } };
  const res = { statusCode: 0, body: null, status(n) { this.statusCode = n; return this; }, json(b) { this.body = b; return this; } };
  return { calls, sent, res, submit: () => module.exports.submit(req, res, error => { throw error; }) };
}
test('missing notification recipient fails without saving an enquiry', async () => {
  const h = harness({ notify: false });
  await h.submit();
  assert.equal(h.res.statusCode, 503);
  assert.equal(h.res.body.error.code, 'EMAIL_UNAVAILABLE');
  assert.deepEqual(h.calls, []);
});
test('failed authoritative storage does not create a local record or send email', async () => {
  const h = harness({ storageOk: false });
  await h.submit();
  assert.equal(h.res.statusCode, 503);
  assert.equal(h.res.body.error.code, 'STORAGE_UNAVAILABLE');
  assert.deepEqual(h.calls, ['supabase']);
});
test('confirmed storage mirrors the record and preserves recipient and acknowledgement', async () => {
  const h = harness();
  await h.submit();
  assert.equal(h.res.statusCode, 200);
  assert.equal(h.res.body.notification, 'sent');
  assert.deepEqual(h.calls, ['supabase','local-mirror','mail','mail']);
  assert.deepEqual(h.sent.map(message => [message.to, message.replyTo]), [
    ['owner@example.test','visitor@example.test'], ['visitor@example.test','owner@example.test']
  ]);
});
test('failure of the best-effort mirror does not block working notifications', async () => {
  const h = harness({ mirrorOk: false });
  await h.submit();
  assert.equal(h.res.statusCode, 200);
  assert.deepEqual(h.calls, ['supabase','mail','mail']);
});
test('notification failure still returns 202 after the accepted enquiry is saved', async () => {
  const h = harness({ mailOk: false });
  await h.submit();
  assert.equal(h.res.statusCode, 202);
  assert.equal(h.res.body.notification, 'pending');
  assert.deepEqual(h.calls, ['supabase','local-mirror','mail']);
});
