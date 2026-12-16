'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

function fixture(file, { path = '/api/v1/contact', signedIn = true, search = '?service=screen' } = {}) {
  const script = fs.readFileSync(require.resolve('../client/' + file), 'utf8');
  const code = script.split('  function initContactForm() {')[1].split('  /* ===')[0];
  const element = (value) => ({ value, focus() {}, addEventListener() {}, classList: { add() {} }, parentElement: { querySelector: () => null } });
  const button = { textContent: 'Send', disabled: false };
  const submit = {};
  const elements = { name: element('QA Customer'), phone: element(''), company: element(''), type: element(''), brief: element('Cracked screen') };
  elements.type.options = [{ value: 'Screen Repair', dataset: { service: 'screen' } }];
  if (path.endsWith('bookings')) Object.assign(elements, { preferredDate: element('2027-01-15'), preferredTime: element('12:00'), timezone: element('UTC') });
  const form = { elements, dataset: {}, addEventListener: (type, f) => { submit[type] = f; }, querySelector: () => button, getAttribute: () => path };
  const success = { querySelector: () => null };
  let authCalls = 0;
  const calls = [];
  vm.runInNewContext('function initContactForm() {' + code + '\ninitContactForm();', {
    $: (q) => q === '#contact-form' ? form : q === '#form-success' ? success : null,
    $$: () => [], location: { search }, URLSearchParams, Intl, Date,
    API_BASE: '', requireCustomerAuth: () => { authCalls++; return signedIn; }, authHeaders: x => x,
    fetch: (url, opts) => { calls.push({url, payload: JSON.parse(opts.body)}); return Promise.resolve({ok:true,json:async()=>({success:true})}); }
  });
  return { elements, submit: () => submit.submit({ preventDefault() {} }), calls, authCalls: () => authCalls };
}

for (const file of ['app.js', 'app-auth-fixed.js']) {
  test(file + ': a signed-out request asks for login before sending anything', () => {
    const f = fixture(file, { signedIn: false });
    f.submit();
    assert.equal(f.authCalls(), 1);
    assert.equal(f.calls.length, 0);
  });

  test(file + ': the requested repair is selected and a short description sends without email', () => {
    const f = fixture(file);
    f.submit();
    assert.deepEqual(f.calls, [{url:'/api/v1/contact',payload:{name:'QA Customer',phone:'',company:'',type:'Screen Repair',brief:'Cracked screen',website:''}}]);
  });

  test(file + ': phone stays optional, unknown query values are ignored and long descriptions are accepted', () => {
    const f = fixture(file, { search: '?service=unknown' });
    assert.equal(f.elements.type.value, '');
    f.elements.type.value = 'Other';
    f.elements.phone.value = 'bad phone';
    f.submit();
    assert.equal(f.calls.length, 0);
    f.elements.phone.value = '+40 755 000 000';
    f.elements.brief.value = 'Request details. '.repeat(400);
    f.submit();
    assert.equal(f.calls[0].payload.phone, '+40 755 000 000');
    assert.ok(f.calls[0].payload.brief.length > 5000);
  });

  test(file + ': call requests still carry preferred date, time and time zone', () => {
    const f = fixture(file, { path: '/api/v1/bookings' });
    f.elements.type.value = 'Automation';
    f.submit();
    assert.equal(f.calls[0].url, '/api/v1/bookings');
    assert.equal(f.calls[0].payload.preferredDate, '2027-01-15');
    assert.equal(f.calls[0].payload.preferredTime, '12:00');
    assert.ok(f.calls[0].payload.timezone);
    assert.equal(f.calls[0].payload.email, undefined);
  });
}

test('every repair and service request link selects an existing Contact option', () => {
  const contact = fs.readFileSync(require.resolve('../client/contact.html'), 'utf8');
  const categories = new Set([...contact.matchAll(/<option data-service="([^"]+)"/g)].map(m=>m[1]));
  for (const page of ['phone-repair.html','services.html']) {
    const html = fs.readFileSync(require.resolve('../client/' + page), 'utf8');
    const slugs = [...html.matchAll(/href="\/contact\?service=([^#]+)#contact-form"/g)].map(m=>m[1]);
    assert.ok(slugs.length >= 8);
    for (const slug of slugs) assert.ok(categories.has(slug), slug);
  }
  const repair = fs.readFileSync(require.resolve('../client/phone-repair.html'), 'utf8');
  assert.match(repair, /<address>Strada Beclenuț 19A<br>425100 Beclean, Romania<\/address>/);
  assert.match(repair, /href="tel:\+40755628706"/);
  assert.match(repair, /href="https:\/\/wa\.me\/40755628706"/);
});
