const express = require('express');
const { getDb } = require('../../../config/database');
const Product = require('../../../models/Product');

const router = express.Router();
const statuses = new Set(['draft', 'active', 'archived']);
const pageSize = 25;
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

function fail(res, status, code, message) {
  return res.status(status).json({ success: false, error: { code, message } });
}
function limitedText(value, field, max, min = 0) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new Error(field + (min ? ' must be ' + min + '–' + max + ' characters.' : ' must be ' + max + ' characters or fewer.'));
  }
  return value.trim();
}
function optionalThumbnail(value) {
  const clean = limitedText(value, 'Image URL', 500);
  if (!clean) return null;
  if (/^\/(?![\/\\])[a-zA-Z0-9._~/%?&=+\-]+$/.test(clean)) return clean;
  try {
    const url = new URL(clean);
    if (url.protocol === 'https:' && url.hostname && !url.username && !url.password) return url.href;
  } catch (_) {}
  throw new Error('Use an HTTPS image URL or a same-site path starting with /.');
}
function cleanProduct(body, db) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Product details are required.');
  const name = limitedText(body.name, 'Name', 140, 2);
  const slug = limitedText(body.slug, 'URL slug', 100, 1).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('Use letters, numbers and single hyphens for the URL slug.');
  // These names belong to existing API routes, so they cannot be product URLs.
  if (['admin', 'categories'].includes(slug)) throw new Error('That URL slug is reserved.');
  const price = body.price;
  const cents = Math.round(price * 100);
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 999999 || Math.abs(cents - price * 100) > 0.000001) {
    throw new Error('Enter a non-negative price with up to two decimal places.');
  }
  const currency = limitedText(body.currency, 'Currency', 3, 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Use a three-letter currency code, for example EUR.');
  if (!statuses.has(body.status)) throw new Error('Choose a valid product status.');
  const category = body.category_id == null ? null : body.category_id;
  if (category !== null && (!Number.isSafeInteger(category) || category < 1 ||
      !db.prepare('SELECT id FROM categories WHERE id = ?').get(category))) throw new Error('Choose an existing category.');
  return {
    name, slug, price: cents / 100, currency, status: body.status, category_id: category,
    description_short: limitedText(body.description_short ?? '', 'Short description', 280),
    description_full: limitedText(body.description_full ?? '', 'Full description', 6000),
    thumbnail: optionalThumbnail(body.thumbnail ?? ''),
  };
}

function productId(req) {
  const raw = req.params.id;
  const id = Number(raw);
  return /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(id) ? id : null;
}
function toAdminProduct(row) {
  // Do not surface internal download paths, metadata or content not edited by this manager.
  const { id, name, slug, price, currency, status, category_id, category_name, description_short, description_full, thumbnail } = row;
  return { id, name, slug, price, currency, status, category_id, category_name, description_short, description_full, thumbnail };
}
function logChange(db, req, action, saved) {
  db.prepare("INSERT INTO admin_logs (admin_id,action,entity_type,entity_id,new_values,ip_address,user_agent) VALUES (?,?,'product',?,?,?,?)")
    .run(req.user.id, action, saved.id, JSON.stringify({ slug: saved.slug, status: saved.status }), req.ip || '', String(req.get('user-agent') || '').slice(0, 500));
}
function duplicateSlug(db, slug, ignoredId) {
  const existing = db.prepare('SELECT id FROM products WHERE slug = ?').get(slug);
  return existing && existing.id !== ignoredId;
}

router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const status = typeof req.query.status === 'string' && statuses.has(req.query.status) ? req.query.status : '';
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
    let result = Product.list({ page, limit: pageSize, search, status, sort: 'created_at' });
    const boundedPage = Math.max(1, Math.min(result.totalPages, page));
    if (boundedPage !== page) result = Product.list({ page: boundedPage, limit: pageSize, search, status, sort: 'created_at' });
    const categories = db.prepare('SELECT id, name FROM categories ORDER BY sort_order, name').all();
    res.json({ success: true, data: { items: result.products.map(toAdminProduct), categories, total: result.total, page: boundedPage, totalPages: result.totalPages } });
  } catch (error) { next(error); }
});

function save(req, res, next, editing) {
  try {
    const db = getDb();
    const id = editing ? productId(req) : null;
    if (editing && !id) return fail(res, 400, 'INVALID_ID', 'Invalid product ID.');
    if (editing && !Product.findById(id)) return fail(res, 404, 'NOT_FOUND', 'Product not found.');
    let body;
    try { body = cleanProduct(req.body, db); }
    catch (error) { return fail(res, 400, 'INVALID_PRODUCT', error.message); }
    if (duplicateSlug(db, body.slug, id)) return fail(res, 409, 'SLUG_EXISTS', 'That URL slug is already in use.');
    const saved = editing ? Product.update(id, body) : Product.create({
      ...body, download_file_path: null, changelog: null, requirements: null, tags: null, metadata_json: null,
    });
    logChange(db, req, editing ? 'product_updated' : 'product_created', saved);
    res.status(editing ? 200 : 201).json({ success: true, data: toAdminProduct(saved) });
  } catch (error) { next(error); }
}
router.post('/', (req, res, next) => save(req, res, next, false));
router.put('/:id', (req, res, next) => save(req, res, next, true));
router.patch('/:id/archive', (req, res, next) => {
  try {
    const id = productId(req);
    if (!id) return fail(res, 400, 'INVALID_ID', 'Invalid product ID.');
    const current = Product.findById(id);
    if (!current) return fail(res, 404, 'NOT_FOUND', 'Product not found.');
    if (current.status === 'archived') return res.json({ success: true, data: toAdminProduct(current) });
    const saved = Product.update(id, { status: 'archived' });
    logChange(getDb(), req, 'product_archived', saved);
    res.json({ success: true, data: toAdminProduct(saved) });
  } catch (error) { next(error); }
});

module.exports = router;
