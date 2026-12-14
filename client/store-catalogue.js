(() => {
  'use strict';
  const grid = document.getElementById('catalogue-grid');
  const status = document.getElementById('catalogue-status');
  const more = document.getElementById('catalogue-more');
  const renderOrigin = 'https://veyrion-studio.onrender.com';
  const apiOrigin = ['localhost','127.0.0.1'].includes(location.hostname) ? location.origin : renderOrigin;
  let page = 1;
  let total = 0;
  let pending = false;
  const seen = new Set();

  function append(tag, text, parent, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function priceFor(product) {
    if (typeof product.price !== 'number' || !Number.isFinite(product.price) || product.price < 0 ||
        !/^[A-Z]{3}$/.test(product.currency)) return 'Ask about pricing';
    try {
      return new Intl.NumberFormat(navigator.language, {style:'currency',currency:product.currency}).format(product.price);
    } catch { return 'Ask about pricing'; }
  }
  function show(product) {
    if (!product || !Number.isInteger(product.id) || typeof product.name !== 'string' || seen.has(product.id)) return;
    seen.add(product.id);
    const card = append('li','',grid,'catalogue-card');
    append('h2',product.name,card);
    if (typeof product.description_short === 'string' && product.description_short.trim()) {
      append('p',product.description_short,card);
    }
    append('p',priceFor(product),card,'catalogue-price');
    const link = append('a','Enquire about this product',card);
    link.href = typeof product.slug === 'string' && product.slug.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.slug)
      ? '/contact?product=' + encodeURIComponent(product.slug) : '/contact';
    link.setAttribute('aria-label','Enquire about ' + product.name);
  }

  async function load() {
    if (pending) return;
    pending = true;
    more.disabled = true;
    status.textContent = 'Loading products…';
    try {
      const url = new URL('/api/v1/products', apiOrigin);
      url.search = new URLSearchParams({page:String(page),limit:'24'}).toString();
      const response = await fetch(url,{headers:{Accept:'application/json'},cache:'no-store',credentials:'omit'});
      if (!response.ok) throw new Error('Catalogue unavailable');
      const body = await response.json();
      const meta = body.meta;
      if (!body.success || !Array.isArray(body.data) || !meta || !Number.isInteger(meta.total) || !Number.isInteger(meta.totalPages)) throw new Error('Unexpected response');
      body.data.forEach(show);
      total = meta.total;
      more.hidden = page >= meta.totalPages;
      more.textContent = 'Show more products';
      page++;
      status.textContent = total === 0 ? 'No products are listed yet.' : 'Showing ' + seen.size + ' of ' + total + ' products.';
    } catch {
      status.textContent = 'Products couldn’t be loaded right now. You can retry or contact Veyrion.';
      more.hidden = false;
      more.textContent = 'Retry';
    } finally { pending = false; more.disabled = false; }
  }
  more.addEventListener('click',load);
  load();
})();
