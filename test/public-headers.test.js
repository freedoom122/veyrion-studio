'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const config = fs.readFileSync(path.resolve(__dirname, '../client/_headers'), 'utf8');

// Model the documented Cloudflare Pages rule ordering, append and detach
// behavior for the exact and wildcard paths this configuration uses.
function headersFor(pathname) {
  const values = new Map();
  let applies = false;
  for (const raw of config.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (!/^\s/.test(raw)) {
      applies = line === '/*' || line === pathname;
      continue;
    }
    if (!applies) continue;
    if (line.startsWith('! ')) {
      values.delete(line.slice(2).toLowerCase());
      continue;
    }
    const split = line.indexOf(':');
    assert.ok(split > 0, 'Invalid header directive: ' + line);
    const key = line.slice(0, split).toLowerCase();
    const value = line.slice(split+1).trim();
    values.set(key, values.has(key) ? values.get(key)+', '+value : value);
  }
  return values;
}

test('Pages baseline limits framing, plugin objects and unused sensitive browser features', () => {
  for (const url of ['/', '/fixproof', '/contact', '/assets/style.css']) {
    const h = headersFor(url);
    assert.equal(h.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(h.get('content-security-policy'), "frame-ancestors 'self'; base-uri 'self'; object-src 'none'");
    assert.equal(h.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
    assert.ok(!h.has('cache-control'));
    assert.ok(!h.has('set-cookie'));
  }
  assert.doesNotMatch(config, /(?:script-src|style-src|connect-src|default-src|set-cookie)/i);
});

test('both password recovery routes preserve strict framing and private responses', () => {
  for (const url of ['/reset-password', '/reset-password.html']) {
    const h = headersFor(url);
    assert.equal(h.get('x-frame-options'), 'DENY');
    assert.equal(h.get('content-security-policy'), "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
    assert.equal(h.get('cache-control'), 'no-store');
    assert.equal(h.get('referrer-policy'), 'no-referrer');
    assert.equal(h.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(h.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
  }
});

test('the hosted animation scripts include exact integrity hashes and anonymous CORS', () => {
  const page = fs.readFileSync(path.resolve(__dirname, '../client/index.html'), 'utf8');
  const expected = new Map([
    ['gsap.min.js', 'sha384-g4NTh/Iv5PPU4xPyhEWqPcwtNXOvdaDI8LLnyYfyNZOjKJeYQyjzQ9X5275eBjpt'],
    ['ScrollTrigger.min.js', 'sha384-Z3REaz79l2IaAZqJsSABtTbhjgOUYyV3p90XNnAPCSHg3EMTz1fouunq9WZRtj3d']
  ]);
  const scripts = [...page.matchAll(/<script\b[^>]*\bsrc="https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@3\.12\.5\/dist\/([^"]+)"[^>]*>/g)];
  assert.equal(scripts.length, expected.size);
  for (const [tag, filename] of scripts) {
    assert.ok(expected.has(filename), 'Unexpected GSAP script');
    assert.ok(tag.includes('integrity="' + expected.get(filename) + '"'));
    assert.match(tag, /\bcrossorigin="anonymous"/);
    expected.delete(filename);
  }
  assert.equal(expected.size, 0);
});
