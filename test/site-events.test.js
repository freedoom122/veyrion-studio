'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validate, projectPublic, eventStore } = require('../server/services/siteEvents');
const now = new Date('2027-01-03T10:00:00.000Z');
function payload(obj) {
  return {
    title: 'Studio open day', description: 'Meet the team', location: '', url: 'https://veyrionstudios.com/',
    startsAt: '2027-01-03T12:00:00.000Z', endsAt: '', status: 'published', announce: true, ...obj
  };
}
function fakeDb() {
  let value;
  return { prepare(sql) {
    if (sql.startsWith('SELECT')) return { get(key) {
      assert.equal(key, 'site_events_v1');
      return value ? { value } : undefined;
    }};
    assert.match(sql, /ON CONFLICT\(key\) DO UPDATE/);
    assert.match(sql, /is_public=0/);
    return { run(key, json) { assert.equal(key, 'site_events_v1'); value = json; } };
  }};
}
test('checks scheduling and rejects unsafe link scheme or invalid dates', () => {
  assert.throws(() => validate(payload({ url: 'javascript:example' })), /HTTPS/);
  assert.throws(() => validate(payload({ url: 'https://user:pass@example.com' })), /HTTPS/);
  assert.throws(() => validate(payload({ startsAt:'2027-02-31T12:00:00.000Z' })), /valid UTC/);
  assert.throws(() => validate(payload({ endsAt:'2027-01-03T11:00:00.000Z' })), /after the start/);
  assert.throws(() => validate(payload({ title: ' ' })), /title/);
  assert.equal(validate(payload({ title: '  Studio open day  ' })).title, 'Studio open day');
});
test('public listing excludes drafts and ended entries, orders upcoming, picks next marked announcement', () => {
  const events = eventStore(fakeDb());
  const draft = events.put(null, payload({ status:'draft' }), now);
  const old = events.put(null, payload({ startsAt:'2027-01-03T08:00:00.000Z' }), now);
  const active = events.put(null, payload({ startsAt:'2027-01-03T09:00:00.000Z', endsAt:'2027-01-03T11:00:00.000Z', announce:false }), now);
  const next = events.put(null, payload({ startsAt:'2027-01-03T12:00:00.000Z' }), now);
  events.put(null, payload({ startsAt:'2027-01-04T12:00:00.000Z' }), now);
  const view = projectPublic(events.list(), now);
  assert.deepEqual(view.events.slice(0, 2).map(e => e.id), [active.id, next.id]);
  assert.equal(view.announcement.id, next.id);
  assert.ok(!view.events.some(e => e.id === draft.id || e.id === old.id));
  assert.ok(view.events.every(e => !('status' in e) && !('announce' in e)));
});
test('owner CRUD changes only the identified event and rejects invalid IDs', () => {
  const events = eventStore(fakeDb());
  const first = events.put(null, payload(), now);
  const second = events.put(null, payload({ title:'Other' }), now);
  const updated = events.put(first.id, payload({ title:'Edited',status:'draft' }), now);
  assert.equal(updated.id, first.id);
  assert.equal(events.list().length, 2);
  assert.throws(() => events.put('bad', payload()), /not found/);
  events.remove(first.id);
  assert.deepEqual(events.list().map(e => e.id), [second.id]);
  assert.throws(() => events.remove(first.id), /not found/);
});
