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
