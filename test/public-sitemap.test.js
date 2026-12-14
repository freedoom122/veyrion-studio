const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const site = path.join(__dirname, '../client');

test('each sitemap URL points to a public page with the same canonical link', () => {
  const xml = fs.readFileSync(path.join(site, 'sitemap.xml'), 'utf8');
  const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locations.length > 0);
  assert.equal(new Set(locations).size, locations.length);
  for (const location of locations) {
    const url = new URL(location);
    assert.equal(url.origin, 'https://veyrionstudios.com');
    assert.match(url.pathname, /^\/(?:[a-z][a-z-]*)?$/);
    assert.equal(url.search + url.hash, '');
    assert.doesNotMatch(url.pathname, /^\/(?:account|admin|reset-password|403|404)$/);
    const file = (url.pathname.slice(1) || 'index') + '.html';
    const html = fs.readFileSync(path.join(site, file), 'utf8');
    const head = html.split(/<\/head>/i, 1)[0];
    const canonicals = [...head.matchAll(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)/gi)].map((m) => m[1]);
    assert.deepEqual(canonicals, [location], file);
  }
});
