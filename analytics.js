/* Asoherbs free bundle: buying events, Clarity masking, Turnstile, WebP images.
   Privacy rule: events carry product IDs, package size, quantity and value only.
   No names, contact details, addresses, review text, referral codes or health details. */
(function () {
  'use strict';
  var CART_KEY = 'asoherbs_cart_v1';
  var config = { clarity_project_id: null, turnstile_site_key: null };
  var turnstileWidgets = {};
  var checkoutSeen = {};

  function pagePath() { return location.pathname || '/'; }
  function ga(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params || {}); } catch (e) {}
  }
  function meta(name, params, eventId) {
    try {
      if (typeof window.fbq !== 'function') return;
      if (eventId) window.fbq('track', name, params || {}, { eventID: eventId });
      else window.fbq('track', name, params || {});
    } catch (e) {}
  }
  function metaCustom(name, params) {
    try { if (typeof window.fbq === 'function') window.fbq('trackCustom', name, params || {}); } catch (e) {}
  }
  function cartItems(raw) {
    try {
      var parsed = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (i) { return i && i.product_id; }).map(function (i) {
        return {
          product_id: String(i.product_id).slice(0, 60),
          package_size: Number(i.package_size || 1) || 1,
          quantity: Math.max(1, Number(i.quantity || i.qty || 1) || 1),
          price: Math.max(0, Number(i.price || 0) || 0)
        };
      });
    } catch (e) { return []; }
  }
  function currentCart() {
    try { return cartItems(localStorage.getItem(CART_KEY)); } catch (e) { return []; }
  }
  function itemId(i) { return i.product_id + '_' + i.package_size; }
  function gaItems(items) {
    return items.map(function (i) {
      return { item_id: itemId(i), item_variant: String(i.package_size), price: i.price, quantity: i.quantity };
    });
  }
  function total(items) { return items.reduce(function (s, i) { return s + i.price * i.quantity; }, 0); }
  function count(items) { return items.reduce(function (s, i) { return s + i.quantity; }, 0); }

  function trackAdd(items) {
    if (!items.length) return;
    var value = total(items);
    ga('add_to_cart', { currency: 'NGN', value: value, items: gaItems(items), page_path: pagePath() });
    meta('AddToCart', {
      content_ids: items.map(itemId), content_type: 'product',
      value: value, currency: 'NGN', num_items: count(items)
    });
  }
  function trackCheckout(items) {
    if (!items.length) return;
    var fingerprint = items.map(function (i) { return itemId(i) + 'x' + i.quantity; }).join('|') + ':' + total(items);
    if (checkoutSeen[fingerprint]) return;
    checkoutSeen[fingerprint] = true;
    ga('begin_checkout', { currency: 'NGN', value: total(items), items: gaItems(items), page_path: pagePath() });
    meta('InitiateCheckout', {
      content_ids: items.map(itemId), content_type: 'product',
      value: total(items), currency: 'NGN', num_items: count(items)
    });
  }
  function trackLead(source) {
    ga('generate_lead', { lead_source: source, page_path: pagePath() });
    meta('Lead', { content_category: source });
  }
  function trackPurchase(orderNumber, amount, items) {
    if (!orderNumber || !(amount > 0)) return;
    var key = 'asoherbs_purchase_tracked_v1';
    var seen = [];
    try { seen = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) {}
    if (seen.indexOf(orderNumber) > -1) return;
    seen.push(orderNumber);
    try { localStorage.setItem(key, JSON.stringify(seen.slice(-20))); } catch (e) {}
    ga('purchase', {
      transaction_id: orderNumber, currency: 'NGN', value: amount,
      items: gaItems(items || []), page_path: pagePath()
    });
    meta('Purchase', {
      content_ids: (items || []).map(itemId), content_type: 'product',
      value: amount, currency: 'NGN', num_items: count(items || [])
    }, orderNumber);
  }

  /* AddToCart: compare cart before/after every save, covering all product pages. */
  try {
    var originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      var before = key === CART_KEY ? currentCart() : null;
      var result = originalSetItem.apply(this, arguments);
      if (before) {
        var after = cartItems(value);
        var added = [];
        after.forEach(function (item) {
          var old = before.filter(function (b) { return itemId(b) === itemId(item); })[0];
          var delta = item.quantity - (old ? old.quantity : 0);
          if (delta > 0) added.push({ product_id: item.product_id, package_size: item.package_size, quantity: delta, price: item.price });
        });
        trackAdd(added);
      }
      return result;
    };
  } catch (e) {}

  /* WhatsApp + checkout clicks (capture phase, before navigation). */
  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('a[href]');
    if (link) {
      var href = link.getAttribute('href') || '';
      if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(href)) {
        var isBusiness = href.indexOf('2349067894339') > -1;
        ga('whatsapp_click', { link_type: isBusiness ? 'business' : 'share', page_path: pagePath() });
        metaCustom('WhatsAppClick', { link_type: isBusiness ? 'business' : 'share' });
        if (isBusiness) trackLead('whatsapp');
      }
    }
    var button = event.target.closest && event.target.closest('button, a');
    if (button && /proceed to checkout|add to cart and checkout|buy now/i.test(button.textContent || '')) {
      /* Buy-now adds first; checkout event is also fired on initialize submit. */
      if (/checkout/i.test(button.textContent || '')) setTimeout(function () { trackCheckout(currentCart()); }, 50);
    }
  }, true);

  /* Clarity masking: mask every form and private dashboard/cart area before load. */
  function maskPrivate(root) {
    try {
      var scope = root && root.querySelectorAll ? root : document;
      scope.querySelectorAll('form, input, textarea, select, #cartOverlay, #checkoutOverlay, #dashboard, #payoutCard, #refLink, [data-private]')
        .forEach(function (el) { el.setAttribute('data-clarity-mask', 'true'); });
      if (scope !== document && scope.setAttribute && /^(FORM|INPUT|TEXTAREA|SELECT)$/.test(scope.tagName || '')) {
        scope.setAttribute('data-clarity-mask', 'true');
      }
    } catch (e) {}
  }
  function loadClarity(projectId) {
    if (!projectId || window.__ahClarityLoaded) return;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { loadClarity(projectId); }, { once: true });
      return;
    }
    window.__ahClarityLoaded = true;
    maskPrivate(document);
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
      t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
    })(window, document, 'clarity', 'script', projectId);
  }

  /* WebP/compressed images via Cloudflare Image Transformations, original fallback. */
  function optimizedImageUrl(src, width) {
    try {
      var url = new URL(src, location.href);
      if (!/\.(png|jpe?g)$/i.test(url.pathname)) return null;
      if (/asoherbs-logo|facebook\.com/i.test(url.href)) return null;
      var path = url.pathname.replace(/^\//, '');
      return 'https://www.asoherbs.com/cdn-cgi/image/width=' + width + ',quality=75,format=webp,onerror=redirect/' + path;
    } catch (e) { return null; }
  }
  function optimizeImage(img) {
    if (!img || img.dataset.ahOptimized) return;
    var src = img.getAttribute('src') || '';
    if (!src || /^data:/i.test(src)) return;
    img.dataset.ahOptimized = '1';
    img.decoding = 'async';
    if (!img.hasAttribute('loading') && !/logo/i.test(src)) img.loading = 'lazy';
    var optimized = optimizedImageUrl(src, 900);
    if (!optimized) return;
    img.dataset.ahOriginal = src;
    img.srcset = optimizedImageUrl(src, 480) + ' 480w, ' + optimized + ' 900w';
    img.sizes = '(max-width: 700px) 90vw, 600px';
    img.src = optimized;
  }
  document.addEventListener('error', function (event) {
    var img = event.target;
    if (img && img.tagName === 'IMG' && img.dataset.ahOriginal && img.src !== img.dataset.ahOriginal) {
      img.removeAttribute('srcset');
      img.src = img.dataset.ahOriginal;
    }
  }, true);
  function scan(root) {
    maskPrivate(root || document);
    try {
      var scope = root && root.querySelectorAll ? root : document;
      scope.querySelectorAll('img').forEach(optimizeImage);
      if (scope.tagName === 'IMG') optimizeImage(scope);
    } catch (e) {}
  }
  if (window.MutationObserver) {
    new MutationObserver(function (mutations) {
      mutations.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); }); });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  document.addEventListener('DOMContentLoaded', function () { scan(document); renderTurnstile(); });

  /* Turnstile widgets on public forms. */
  function renderTurnstile() {
    if (!config.turnstile_site_key || !window.turnstile) return;
    document.querySelectorAll('[data-turnstile]').forEach(function (el) {
      if (el.dataset.ahRendered) return;
      el.dataset.ahRendered = '1';
      turnstileWidgets[el.dataset.turnstile] = window.turnstile.render(el, {
        sitekey: config.turnstile_site_key,
        action: el.dataset.turnstile,
        theme: 'light'
      });
    });
  }
  function loadTurnstile() {
    if (!config.turnstile_site_key || window.__ahTurnstileLoading) return;
    window.__ahTurnstileLoading = true;
    window.__ahTurnstileReady = renderTurnstile;
    var script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__ahTurnstileReady';
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }
  function tokenFor(action) {
    var el = document.querySelector('[data-turnstile="' + action + '"]');
    var input = el && el.querySelector('input[name="cf-turnstile-response"]');
    return input ? input.value : '';
  }
  function resetTurnstile(action) {
    try {
      if (window.turnstile && turnstileWidgets[action] !== undefined) window.turnstile.reset(turnstileWidgets[action]);
    } catch (e) {}
  }

  /* Fetch hooks: inject Turnstile token, fire checkout/purchase/lead on real results. */
  var originalFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var path = '';
    try { path = new URL(url, location.href).pathname; } catch (e) {}
    var actionByPath = {
      '/api/reviews': 'reviews',
      '/api/rewards/register': 'rewards_register',
      '/api/rewards/login': 'rewards_login'
    };
    var action = actionByPath[path];
    var cartSnapshot = currentCart();
    if (action && init && typeof init.body === 'string') {
      try {
        var body = JSON.parse(init.body);
        if (!body.website) body.turnstile_token = tokenFor(action);
        init = Object.assign({}, init, { body: JSON.stringify(body) });
      } catch (e) {}
    }
    if (path === '/api/initialize') trackCheckout(cartSnapshot);
    return originalFetch.call(this, input, init).then(function (response) {
      if (action) resetTurnstile(action);
      try {
        response.clone().json().then(function (data) {
          if (!response.ok || !data) return;
          if (path === '/api/verify' && data.payment_status === 'paid') {
            trackPurchase(String(data.order_number || ''), Number(data.amount || total(cartSnapshot)), cartSnapshot);
          }
          if (path === '/api/rewards/register' && data.success) trackLead('rewards_register');
          if (path === '/api/reviews' && data.success) trackLead('review_submit');
        }).catch(function () {});
      } catch (e) {}
      return response;
    });
  };

  /* Public config: Clarity project ID + Turnstile site key (both public values). */
  originalFetch('/api/public-config', { credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      if (!data) return;
      config = data;
      loadClarity(config.clarity_project_id);
      loadTurnstile();
      if (document.readyState !== 'loading') renderTurnstile();
    })
    .catch(function () {});

  window.ahTrack = { addToCart: trackAdd, initiateCheckout: trackCheckout, lead: trackLead, purchase: trackPurchase };
  window.__ahOptimizedImageUrl = optimizedImageUrl;
})();
