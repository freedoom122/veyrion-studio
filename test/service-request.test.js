const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const { isOptionalCallbackNumber, prepareServiceRequest } = require('../server/utils/serviceRequest');

test('accepts a blank or plausible local or international callback number', () => {
  for (const phone of ['', '+40 (755) 000-000', '0755 000 000']) assert.equal(isOptionalCallbackNumber(phone), true);
  for (const phone of ['123', '7777777\nFake header', '+1234567890123456', '1234567+8', 'abc1234567']) assert.equal(isOptionalCallbackNumber(phone), false);
});

test('both short and long requests use account email and keep the callback in the stored request', () => {
  for (const brief of ['Screen cracked', 'Long request. '.repeat(500)]) {
    const req = { body: { email: 'untrusted@example.test', phone: '+40 755 000 000', brief }, user: { email: 'verified@example.test' } };
    prepareServiceRequest(req);
    assert.equal(req.body.email, 'verified@example.test');
    assert.equal(req.body.brief, 'Callback phone: +40 755 000 000\n\n' + brief);
  }
  const req = { body: { brief: 'Battery' }, user: { email: 'verified@example.test' } };
  prepareServiceRequest(req);
  assert.equal(req.body.brief, 'Battery');
});

test('request routes keep server auth and a non-empty description, without requiring form email or a word count', () => {
  const source = fs.readFileSync(require.resolve('../server/routes/api'), 'utf8');
  for (const [route, schema, limiter] of [['contact','contactSchema','contactLimiter'],['bookings','bookingSchema','bookingLimiter']]) {
    const block = source.split('const ' + schema + ' = z.object({')[1].split('});')[0];
    assert.match(block, /brief: z\.string\(\)\.trim\(\)\.min\(1\),/);
    assert.doesNotMatch(block, /email:|min\(40\)|max\(5000\)/);
    assert.match(source, new RegExp("router\\.post\\('/" + route + "', " + limiter + ", requireCustomerAuth, validate\\(" + schema + "\\)"));
  }
  assert.equal((source.match(/prepareServiceRequest\(req\);/g) || []).length, 2);
});
