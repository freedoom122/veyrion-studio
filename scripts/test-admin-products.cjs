/* Offline integration test: runs the real route/session handlers against an isolated SQLite database. */
const assert = require('node:assert/strict');
const path = require('node:path');
const initSqlJs = require('sql.js');
const express = require('express');
const cookieParser = require('cookie-parser');

async function run() {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  raw.exec('PRAGMA foreign_keys = ON');
  const db = {
    exec: sql => raw.exec(sql),
    pragma: sql => raw.exec('PRAGMA ' + sql),
    prepare(sql) {
      function read(params) {
        const statement = raw.prepare(sql);
        try {
          statement.bind(params);
          const rows = [];
          while (statement.step()) rows.push(statement.getAsObject());
          return rows;
        } finally { statement.free(); }
      }
      return {
        all: (...params) => read(params),
        get: (...params) => read(params)[0],
        run(...params) {
          raw.run(sql, params);
          const changes = raw.getRowsModified();
          return { changes, lastInsertRowid: raw.exec('SELECT last_insert_rowid()')[0].values[0][0] };
        },
      };
    },
  };
  const root = path.resolve(__dirname, '..');
  const databaseFile = path.join(root, 'server/config/database.js');
  // Prevent real local or remote DB access even if a production environment is present.
  require.cache[databaseFile] = { id: databaseFile, filename: databaseFile, loaded: true, exports: { getDb: () => db } };
  process.env.ADMIN_EMAIL = 'owner@example.test';
  delete process.env.ADMIN_PASSWORD;
  process.env.JWT_SECRET = 'fixture-local-only-signing-key-not-used-by-test-requests';

  let server;
  try {
    require('../server/database/migrate').migrate();
    require('../server/database/secureAdmin').migrateSecureAdmin();
    const adminId = db.prepare("INSERT INTO users (email, password_hash, name, role, email_verified) VALUES (?, ?, ?, 'superadmin', 1)").run(
      'owner@example.test', 'fixture-no-login', 'Fixture owner',
    ).lastInsertRowid;
    const token = 'isolated-test-owner-session';
    const { hashToken } = require('../server/middleware/adminSession');
    db.prepare("INSERT INTO admin_sessions (user_id, token_hash, expires_at) VALUES (?, ?, datetime('now', '+1 hour'))").run(adminId, hashToken(token));
    const category = db.prepare("INSERT INTO categories (name, slug) VALUES ('Fixture category', 'fixture-category')").run().lastInsertRowid;

    const app = express();
    app.use(express.json(), cookieParser());
    app.use('/api/v1/admin', require('../server/routes/api/admin'));
    app.use('/api/v1/products', require('../server/routes/api/products'));
    app.use((error, _req, res, _next) => {
      res.status(Number(error.statusCode || error.status) || 500).json({ success: false, error: { message: error.message } });
    });
    server = await new Promise(resolve => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const origin = 'http://127.0.0.1:' + server.address().port;
    async function request(url, options = {}) {
      const headers = { 'Content-Type': 'application/json' };
      if (options.cookie !== false) headers.Cookie = 'veyrion_admin_session=' + token;
      if (options.method && options.method !== 'GET') headers.Origin = options.origin || origin;
      const response = await fetch(origin + url, { method: options.method || 'GET', headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
      return { status: response.status, cache: response.headers.get('cache-control'), json: await response.json() };
    }
    const a = '/api/v1/admin/products';
    const p = '/api/v1/products';
    const data = { name: 'Fixture product', slug: 'fixture-product', price: 18.21, currency: 'EUR', status: 'draft', category_id: category, description_short: 'Fixture only', thumbnail: '/assets/fixture.svg' };
    assert.equal((await request(a, { cookie: false })).status, 401);
    assert.equal((await request(a, { method: 'POST', cookie: false, body: data })).status, 401);
    assert.equal((await request(a, { method: 'POST', origin: 'https://other.example.test', body: data })).status, 403);
    db.prepare('UPDATE users SET must_change_password = 1 WHERE id = ?').run(adminId);
    assert.equal((await request(a)).status, 423);
    db.prepare('UPDATE users SET must_change_password = 0 WHERE id = ?').run(adminId);

    let result = await request(a, { method: 'POST', body: { ...data, status: 'published' } });
    assert.equal(result.status, 400);
    result = await request(a, { method: 'POST', body: { ...data, category_id: category + 100, price: 2.123 } });
    assert.equal(result.status, 400);
    result = await request(a, { method: 'POST', body: { ...data, download_file_path: '/do-not-accept' } });
    assert.equal(result.status, 201);
    assert.equal(result.cache, 'no-store');
    const productId = result.json.data.id;
    assert.equal(db.prepare('SELECT download_file_path FROM products WHERE id=?').get(productId).download_file_path, null);
    assert.equal((await request(p + '/' + data.slug, { cookie: false })).status, 404);
    assert.equal((await request(a, { method: 'POST', body: data })).status, 409);

    const list = await request(a + '?q=Fixture&status=draft&page=2');
    assert.equal(list.json.data.items.length, 1);
    assert.equal(list.json.data.page, 1);
    assert.equal(list.json.data.categories.find(c => c.id === category).name, 'Fixture category');
    db.prepare('UPDATE products SET version = ? WHERE id = ?').run('9.9.9', productId);
    result = await request(a + '/' + productId, { method: 'PUT', body: { ...data, name: 'Updated fixture', status: 'active', thumbnail: '' } });
    assert.equal(result.status, 200);
    assert.equal(result.json.data.name, 'Updated fixture');
    assert.equal(db.prepare('SELECT version FROM products WHERE id=?').get(productId).version, '9.9.9');
    assert.equal((await request(p + '/' + data.slug, { cookie: false })).status, 200);

    const orderId = db.prepare("INSERT INTO orders (order_number,user_id,status,total_amount) VALUES (?,?, 'paid',?)").run('FIXTURE-ONLY', adminId, data.price).lastInsertRowid;
    db.prepare('INSERT INTO order_items (order_id,product_id,unit_price,total_price) VALUES (?,?,?,?)').run(orderId, productId, data.price, data.price);
    result = await request(a + '/' + productId + '/archive', { method: 'PATCH' });
    assert.equal(result.status, 200);
    assert.equal(result.json.data.status, 'archived');
    assert.equal(db.prepare('SELECT product_id FROM order_items WHERE order_id=?').get(orderId).product_id, productId);
    assert.equal((await request(p + '/' + data.slug, { cookie: false })).status, 404);
    assert.equal((await request(p + '/', { cookie: false })).json.data.some(x => x.id === productId), false);
    assert.equal((await request(a + '?status=archived')).json.data.items[0].id, productId);
    await request(a + '/' + productId + '/archive', { method: 'PATCH' });
    assert.deepEqual(db.prepare("SELECT action FROM admin_logs WHERE entity_type='product' ORDER BY id").all().map(row => row.action),
      ['product_created', 'product_updated', 'product_archived']);
    assert.equal((await request(a + '/' + productId + '/archive', { method: 'PATCH', cookie: false })).status, 401);
    console.log('Admin product tests passed: owner/CSRF gates, validation, draft, publish, update, archive, order retention, and audit.');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    raw.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
