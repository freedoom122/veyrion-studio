'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const src = fs.readFileSync(path.join(__dirname, '../client/site-themes.js'), 'utf8');
const key = 'veyrion.site.theme';
const day = 86400000;

function boot(initial = {}) {
  const values = new Map(Object.entries(initial));
  const listeners = {};
  const root = { style: {}, setAttribute(name, value) { this[name] = value; } };
  const doc = { documentElement: root, readyState: 'loading', addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [] };
  const win = { matchMedia: () => ({ matches: false }), addEventListener(name, fn) { listeners[name] = fn; } };
  let now = 100 * day;
  vm.runInNewContext(src, { document: doc, window: win, Date: { now: () => now },
    localStorage: {
      getItem: k => values.get(k) ?? null,
      setItem: (k, v) => values.set(k, String(v)),
      removeItem: k => values.delete(k),
    },
  });
  return { values, root, listeners, win, travel(days) { now += days * day; } };
}

test('migrates a legacy appearance and stores a fixed 90-day expiry', () => {
  const t = boot({ 'veyrion.auth.theme': 'oled' });
  assert.equal(t.root['data-veyrion-theme'], 'oled');
  assert.equal(t.values.has('veyrion.auth.theme'), false);
  assert.deepEqual(JSON.parse(t.values.get(key)), { theme: 'oled', expiresAt: 190 * day });
  t.travel(89);
  assert.equal(t.win.VeyrionTheme.get(), 'oled');
  assert.equal(JSON.parse(t.values.get(key)).expiresAt, 190 * day);
  t.travel(1);
  assert.equal(t.win.VeyrionTheme.get(), 'dark');
  assert.equal(t.values.has(key), false);
});

test('rejects invalid saved data and responds to browser-storage changes', () => {
  for (const raw of ['null', '{bad-json', '{"theme":"other","expiresAt":999999999999}']) {
    const t = boot({ [key]: raw });
    assert.equal(t.values.has(key), false);
    assert.equal(t.root['data-veyrion-theme'], 'dark');
    t.win.VeyrionTheme.apply('light');
    assert.equal(JSON.parse(t.values.get(key)).expiresAt, 190 * day);
    t.values.clear();
    t.listeners.storage({ key: null });
    assert.equal(t.root['data-veyrion-theme'], 'dark');
  }
});
