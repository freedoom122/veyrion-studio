let styling;
function ensureStyles() {
  if (styling) return;
  styling = document.createElement('link');
  styling.rel = 'stylesheet';
  styling.href = '/admin/css/products.css?v=1';
  document.head.append(styling);
}
const statusText = { draft: 'Draft', active: 'Active', archived: 'Archived' };
const empty = { name: '', slug: '', price: '', currency: 'USD', status: 'draft', category_id: '', description_short: '', description_full: '', thumbnail: '' };

function slugify(name) {
  return name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100).replace(/-+$/g, '');
}

export async function showProducts(content, { api, escapeHtml: esc, logout }) {
  ensureStyles();
  const root = document.createElement('section');
  root.className = 'product-manager';
  root.innerHTML = [
    '<div class="section-head"><div><h2>Product catalog</h2><p>Draft products are private. Active products appear in the storefront. Archive to remove a product without deleting order history.</p></div><button type="button" class="primary-btn" id="product-add">Add product</button></div>',
    '<p class="form-message" id="product-notice" role="status" aria-live="polite"></p>',
    '<section class="panel product-editor" id="product-editor" aria-labelledby="product-editor-title" hidden>',
    '<h3 id="product-editor-title">Add product</h3>',
    '<form class="cms-form" id="product-form">',
    '<div class="cms-two"><label>Name<input name="name" minlength="2" maxlength="140" required></label><label>URL slug<input name="slug" maxlength="100" required aria-describedby="product-slug-hint" pattern="[a-z0-9]+(-[a-z0-9]+)*"><span class="form-hint" id="product-slug-hint">Changing an existing slug changes its public URL.</span></label></div>',
    '<div class="cms-two"><label>Price<input name="price" type="number" min="0" max="999999" step="0.01" required></label><label>Currency code<input name="currency" maxlength="3" pattern="[A-Za-z]{3}" required></label></div>',
    '<div class="cms-two"><label>Status<select name="status"><option value="draft">Draft (private)</option><option value="active">Active (listed)</option><option value="archived">Archived (unlisted)</option></select></label><label>Category<select name="category_id"><option value="">Uncategorized</option></select></label></div>',
    '<label>Short description<textarea name="description_short" rows="2" maxlength="280"></textarea></label>',
    '<label>Full description<textarea name="description_full" rows="4" maxlength="6000"></textarea></label>',
    '<label>Image URL or path<input name="thumbnail" maxlength="500" placeholder="https://… or /assets/…"></label>',
    '<div class="cms-form-actions"><button type="submit" class="primary-btn">Save product</button><button type="button" class="ghost-btn" id="product-cancel">Cancel</button></div>',
    '<p class="form-message" id="product-form-message" role="status" aria-live="polite"></p></form></section>',
    '<form id="product-filters" class="cms-form product-filters"><label>Search products<input name="q" type="search" maxlength="100" placeholder="Product name or description"></label>',
    '<label>Status<select name="status"><option value="">All statuses</option><option value="draft">Draft</option><option value="active">Active</option><option value="archived">Archived</option></select></label>',
    '<button type="submit" class="ghost-btn">Apply filters</button></form>',
    '<div class="panel table-wrap product-list" tabindex="0" role="region" aria-label="Products list"><table><thead><tr><th scope="col">Product</th><th scope="col">Price</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody id="product-rows"><tr><td class="loading-state" colspan="4">Loading products…</td></tr></tbody></table></div>',
    '<div class="product-pagination"><button type="button" class="ghost-btn" id="product-prev" disabled>Previous</button><output id="product-position" aria-live="polite"></output><button type="button" class="ghost-btn" id="product-next" disabled>Next</button></div>',
  ].join('');
  content.replaceChildren(root);

  const get = (selector) => root.querySelector(selector);
  const form = get('#product-form');
  const filterForm = get('#product-filters');
  const editor = get('#product-editor');
  const addButton = get('#product-add');
  const prev = get('#product-prev');
  const next = get('#product-next');
  const price = (item) => {
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: item.currency }).format(item.price); }
    catch (_) { return String(item.price) + ' ' + String(item.currency); }
  };
  let currentPage = 1;
  let products = [];
  let categories = [];
  let editing = null;
  let slugTyped = false;
  let opener = null;
  let busy = false;
  let loadId = 0;
  let ready = false;
  addButton.disabled = true;

  function note(selector, text, error) {
    const node = get(selector);
    node.textContent = text;
    node.classList.toggle('success', !error && Boolean(text));
  }
  async function handleFailure(error, messageSelector) {
    if (!root.isConnected) return;
    if (error.status === 401) return logout();
    note(messageSelector, error.message || 'The product request could not be completed.', true);
  }
  function showEditor(item, button) {
    if (busy) return;
    editing = item || null;
    opener = button;
    slugTyped = !!editing;
    const values = { ...empty, ...item };
    form.elements.category_id.replaceChildren(new Option('Uncategorized', ''), ...categories.map(c => new Option(c.name, String(c.id))));
    for (const [key, value] of Object.entries(values)) {
      if (Object.hasOwn(empty, key)) form.elements.namedItem(key).value = value ?? '';
    }
    get('#product-editor-title').textContent = editing ? 'Edit product' : 'Add product';
    note('#product-form-message', '', false);
    editor.hidden = false;
    form.elements.name.focus();
  }
  function hideEditor(restore) {
    editor.hidden = true;
    editing = null;
    if (restore) (opener?.isConnected ? opener : addButton).focus();
  }

  async function refresh(page = 1) {
    const id = ++loadId;
    prev.disabled = next.disabled = true;
    const params = new URLSearchParams({ page: String(page), q: filterForm.elements.q.value, status: filterForm.elements.status.value });
    try {
      const data = await api('/products?' + params);
      if (id !== loadId || !root.isConnected) return;
      ready = true;
      addButton.disabled = busy;
      products = data.items;
      categories = data.categories;
      currentPage = data.page;
      const markup = products.map(item => {
        const name = esc(item.name);
        return '<tr><td><div class="primary-cell">' + name + '</div><div class="secondary-cell">' + esc(item.slug) +
          (item.category_name ? ' · ' + esc(item.category_name) : '') + '</div></td><td>' + esc(price(item)) + '</td><td><span class="status-tag ' + esc(item.status) + '">' + esc(statusText[item.status] || item.status) +
          '</span></td><td><div class="row-actions"><button type="button" class="small-btn" data-edit="' + esc(item.id) + '" aria-label="Edit ' + name + '">Edit</button>' +
          (item.status === 'archived' ? '' : '<button type="button" class="ghost-btn" data-archive="' + esc(item.id) + '" aria-label="Archive ' + name + '">Archive</button>') +
          '</div></td></tr>';
      }).join('');
      get('#product-rows').innerHTML = markup || '<tr><td class="empty-state" colspan="4">No products match. Try changing the filter or add a new product.</td></tr>';
      get('#product-position').textContent = data.total + (data.total === 1 ? ' product' : ' products') + (data.totalPages ? ' · Page ' + currentPage + ' of ' + data.totalPages : '');
      prev.disabled = currentPage <= 1;
      next.disabled = currentPage >= data.totalPages;
    } catch (error) {
      if (id !== loadId || !root.isConnected) return;
      get('#product-rows').innerHTML = '<tr><td class="empty-state" colspan="4">Could not load products. Refresh or apply the filters to retry.</td></tr>';
      await handleFailure(error, '#product-notice');
    }
  }

  addButton.addEventListener('click', () => showEditor(null, addButton));
  get('#product-cancel').addEventListener('click', () => { if (!busy) hideEditor(true); });
  form.elements.name.addEventListener('input', () => { if (!slugTyped) form.elements.slug.value = slugify(form.elements.name.value); });
  form.elements.slug.addEventListener('input', () => { slugTyped = true; });
  filterForm.addEventListener('submit', event => { event.preventDefault(); if (!busy) { note('#product-notice', '', false); refresh(); } });
  prev.addEventListener('click', () => { if (!busy) refresh(currentPage - 1); });
  next.addEventListener('click', () => { if (!busy) refresh(currentPage + 1); });

  get('#product-rows').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    const item = products.find(p => String(p.id) === (button.dataset.edit || button.dataset.archive));
    if (!item) return;
    if (button.dataset.edit) return showEditor(item, button);
    if (!window.confirm('Archive “' + item.name + '”? It will be unlisted. Existing orders are kept.')) return;
    busy = true;
    button.disabled = addButton.disabled = true;
    try {
      await api('/products/' + item.id + '/archive', { method: 'PATCH' });
      if (!root.isConnected) return;
      if (editing?.id === item.id) hideEditor(false);
      note('#product-notice', 'Product archived.', false);
      await refresh(currentPage);
      addButton.disabled = !ready;
      if (root.isConnected) (get('[data-edit="' + item.id + '"]') || addButton).focus();
    } catch (error) {
      await handleFailure(error, '#product-notice');
    } finally { busy = false; addButton.disabled = !ready; button.disabled = false; }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(form));
    data.price = Number(data.price);
    data.category_id = data.category_id === '' ? null : Number(data.category_id);
    const item = editing;
    const submit = form.querySelector('button[type="submit"]');
    busy = true;
    submit.disabled = addButton.disabled = true;
    get('#product-cancel').disabled = true;
    note('#product-form-message', '', false);
    try {
      const saved = await api('/products' + (item ? '/' + item.id : ''), { method: item ? 'PUT' : 'POST', body: JSON.stringify(data) });
      if (!root.isConnected) return;
      hideEditor(false);
      note('#product-notice', item ? 'Product updated.' : 'Product added.', false);
      filterForm.reset();
      await refresh();
      addButton.disabled = !ready;
      if (root.isConnected) (get('[data-edit="' + saved.id + '"]') || addButton).focus();
    } catch (error) {
      await handleFailure(error, '#product-form-message');
    } finally {
      busy = false;
      submit.disabled = false;
      addButton.disabled = !ready;
      get('#product-cancel').disabled = false;
    }
  });
  await refresh();
}
