'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const publicDir = path.resolve(__dirname, '../client');

function* filesIn(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* filesIn(file);
    else if (entry.isFile()) yield file;
  }
}

test('the public JavaScript bundle does not contain Node-only controllers', () => {
  const internalModule = /^\s*(?:module\.exports\s*=|(?:const|let|var)\s+[^;\n]+?\s*=\s*require\s*\(['"][^'"]*\/config\/)/m;
  for (const file of filesIn(publicDir)) {
    if (!file.endsWith('.js')) continue;
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), internalModule, path.relative(publicDir, file));
  }
});

test('both service request forms use account email and keep optional company, phone and delayed-email notice', () => {
  for (const file of ['index.html', 'contact.html']) {
    const html = fs.readFileSync(path.join(publicDir, file), 'utf8');
    const form = html.match(/<form id="contact-form"[\s\S]*?<\/form>/)?.[0];
    assert.ok(form, file);
    assert.doesNotMatch(form, /type="email"|name="email"|minlength="40"/, file);
    assert.match(form, /<label for="cf-phone">Phone number \(optional\)<\/label>/, file);
    assert.match(form, /<input type="tel" id="cf-phone" name="phone" autocomplete="tel" maxlength="32"/, file);
    assert.match(form, /data-service="phone-repair">Phone Repair \/ Diagnostics/, file);
    const company = html.match(/<input\b(?=[^>]*\bid="cf-company")[^>]*>/i);
    assert.ok(company, file);
    assert.doesNotMatch(company[0], /\srequired(?:\s|=|>)/i, file);
    assert.match(html, /<p\s+id="form-notification-pending"\s+hidden>/, file);
  }
});
