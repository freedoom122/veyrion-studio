'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('Pages baseline limits framing, plugin objects and unused sensitive browser features', () => {
  const config = fs.readFileSync(path.resolve(__dirname, '../client/_headers'), 'utf8');
  assert.match(config, /^\/\*\s*$/m);
  assert.match(config, /^\s*X-Frame-Options: SAMEORIGIN$/m);
  assert.match(config, /^\s*Content-Security-Policy: frame-ancestors 'self'; base-uri 'self'; object-src 'none'$/m);
  assert.match(config, /^\s*Permissions-Policy: camera=\(\), microphone=\(\), geolocation=\(\)$/m);
  assert.doesNotMatch(config, /(?:script-src|style-src|connect-src|default-src|cache-control|set-cookie)/i);
});

test('the hosted animation scripts include integrity and anonymous CORS', () => {
  const page = fs.readFileSync(path.resolve(__dirname, '../client/index.html'), 'utf8');
  const scripts = [...page.matchAll(/<script\b[^>]*\bsrc="https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@[^"]+"[^>]*>/g)];
  assert.equal(scripts.length, 2);
  for (const [tag] of scripts) {
    assert.match(tag, /\bintegrity="sha384-[a-zA-Z0-9+/]{64}"/);
    assert.match(tag, /\bcrossorigin="anonymous"/);
  }
});
