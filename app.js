/* جبل عمر — storefront behaviour
   Cart + orders live in localStorage on this device (no backend). */

(function () {
  'use strict';

  var STORE = window.JO_STORE || {};
  var PRODUCTS = window.JO_PRODUCTS || [];
  var CART_KEY = 'jo_cart_v1';
  var ORDERS_KEY = 'jo_orders_v1';
  var PAY_KEY = 'jo_pay_v1';

  /* طرق الدفع — للعرض بس دلوقتي، مفيش أي مبلغ بيتخصم على الموقع */
  var PAY = {
    cod: {
      label: 'الدفع عند الاستلام',
      note: 'هتدفع كاش للمندوب لما الطلب يوصلك. مفيش أي دفع على الموقع.',
      tag: ''
    },
    instapay: {
      label: 'InstaPay',
      note: 'هنبعتلك بيانات التحويل على واتساب، والمحل يأكد التحويل قبل ما يخرج الطلب. التحويل لسه مش متفعّل على الموقع.',
      tag: ' (تحت التفعيل)'
    },
    vodafone: {
      label: 'فودافون كاش',
      note: 'هنبعتلك رقم محفظة المحل على واتساب، والمحل يأكد التحويل قبل ما يخرج الطلب. التحويل لسه مش متفعّل على الموقع.',
      tag: ' (تحت التفعيل)'
    },
    card: {
      label: 'كارت (فيزا / ماستركارد)',
      note: 'الدفع بالكارت لسه مش متفعّل. متكتبش بيانات كارتك على الموقع — المحل هيكلمك لو حب يفعّله.',
      tag: ' (تحت التفعيل)'
    }
  };
  function payInfo(key) { return PAY[key] || PAY.cod; }

  var byId = {};
  PRODUCTS.forEach(function (p) { byId[p.id] = p; });

  /* ---------------- helpers ---------------- */
  function money(n) {
    return Number(n).toLocaleString('en-US') + ' ج.م';
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function waLink(text) {
    return 'https://wa.me/' + STORE.whatsappIntl + '?text=' + encodeURIComponent(text);
  }

  /* ---------------- toast ---------------- */
  var toastEl;
  var toastTimer;
  function toast(msg) {
    if (!toastEl) {
      toastEl = el('div', 'toast');
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2400);
  }

  /* ---------------- cart state ---------------- */
  function cartGet() { return read(CART_KEY, []); }
  function cartSet(items) {
    write(CART_KEY, items);
    paintCartCount();
    renderDrawer();
  }
  function cartCount() {
    return cartGet().reduce(function (sum, l) { return sum + l.qty; }, 0);
  }
  function cartSubtotal() {
    return cartGet().reduce(function (sum, l) {
      var p = byId[l.id];
      return sum + (p ? p.price * l.qty : 0);
    }, 0);
  }
  function addToCart(id, qty, silent) {
    qty = qty || 1;
    var items = cartGet();
    var line = items.filter(function (l) { return l.id === id; })[0];
    if (line) line.qty += qty; else items.push({ id: id, qty: qty });
    cartSet(items);
    if (!silent) {
      var p = byId[id];
      toast((p ? p.title.slice(0, 26) + '… ' : '') + 'اتضاف للسلة');
      openDrawer();
    }
  }
  function setQty(id, qty) {
    var items = cartGet();
    var line = items.filter(function (l) { return l.id === id; })[0];
    if (!line) return;
    line.qty = Math.max(1, Math.min(99, qty));
    cartSet(items);
  }
  function removeLine(id) {
    cartSet(cartGet().filter(function (l) { return l.id !== id; }));
  }

  function paintCartCount() {
    var n = cartCount();
    $$('[data-cart-count]').forEach(function (badge) {
      badge.textContent = n;
      badge.classList.toggle('is-on', n > 0);
    });
  }

  /* ---------------- cart drawer ---------------- */
  var drawer, scrim;
  function buildDrawer() {
    scrim = el('div', 'scrim');
    scrim.addEventListener('click', closeDrawer);
    document.body.appendChild(scrim);

    drawer = el('aside', 'drawer');
    drawer.setAttribute('aria-label', 'سلة المشتريات');
    drawer.innerHTML =
      '<div class="drawer-head"><h2>السلة</h2>' +
      '<button class="icon-btn" data-close-drawer aria-label="إغلاق السلة">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M6 6l12 12M18 6L6 18" stroke-linecap="round"/></svg></button></div>' +
      '<div class="drawer-body" data-drawer-body></div>' +
      '<div class="drawer-foot">' +
      '<div class="drawer-total"><span>الإجمالي</span><span data-drawer-total>0 ج.م</span></div>' +
      '<a class="btn btn-primary btn-block" href="cart.html">إتمام الطلب' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 5l-7 7 7 7" stroke-linecap="round" stroke-linejoin="round"/></svg></a>' +
      '</div>';
    document.body.appendChild(drawer);
    drawer.addEventListener('click', function (e) {
      if (e.target.closest('[data-close-drawer]')) closeDrawer();
    });
    renderDrawer();
  }

  function openDrawer() {
    if (!drawer) return;
    drawer.classList.add('is-open');
    scrim.classList.add('is-on');
    document.body.style.overflow = 'hidden';
  }
  function closeDrawer() {
    if (!drawer) return;
    drawer.classList.remove('is-open');
    scrim.classList.remove('is-on');
    document.body.style.overflow = '';
  }

  function renderDrawer() {
    if (!drawer) return;
    var body = $('[data-drawer-body]', drawer);
    var items = cartGet();
    if (!items.length) {
      body.innerHTML = '<div class="empty">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 7h12l-1 13H7L6 7z"/><path d="M9 7V5a3 3 0 016 0v2"/></svg>' +
        '<b>السلة فاضية</b><span>اختار من المنتجات وارجع هنا.</span>' +
        '<a class="btn btn-outline btn-sm" href="shop.html">روح للمتجر</a></div>';
      $('[data-drawer-total]', drawer).textContent = money(0);
      return;
    }
    body.innerHTML = items.map(function (l) {
      var p = byId[l.id];
      if (!p) return '';
      return '<div class="line" data-line="' + p.id + '">' +
        '<img src="img-' + p.image + '" alt="' + p.title + '" loading="lazy">' +
        '<div><div class="line-title">' + p.title + '</div>' +
        '<div class="line-meta">' + money(p.price) + ' × ' + l.qty + '</div>' +
        '<div class="qty" style="margin-top:6px">' +
        '<button data-qty="-1" aria-label="أقل">−</button><span>' + l.qty + '</span>' +
        '<button data-qty="1" aria-label="أكتر">+</button></div></div>' +
        '<div style="display:grid;gap:6px;justify-items:end">' +
        '<div class="line-price">' + money(p.price * l.qty) + '</div>' +
        '<button class="line-remove" data-remove>شيل</button></div></div>';
    }).join('');
    $('[data-drawer-total]', drawer).textContent = money(cartSubtotal());
  }

  document.addEventListener('click', function (e) {
    var qtyBtn = e.target.closest('[data-qty]');
    if (qtyBtn) {
      var line = qtyBtn.closest('[data-line]');
      var id = Number(line.getAttribute('data-line'));
      var cur = (cartGet().filter(function (l) { return l.id === id; })[0] || {}).qty || 1;
      setQty(id, cur + Number(qtyBtn.getAttribute('data-qty')));
      if (document.body.contains(line) && !line.closest('.drawer')) renderCartPage();
      return;
    }
    var rm = e.target.closest('[data-remove]');
    if (rm) {
      var wrap = rm.closest('[data-line]');
      removeLine(Number(wrap.getAttribute('data-line')));
      if (!wrap.closest('.drawer')) renderCartPage();
      return;
    }
    if (e.target.closest('[data-open-cart]')) {
      e.preventDefault();
      openDrawer();
    }
  });

  /* ---------------- product cards ---------------- */
  function cardHTML(p, opts) {
    opts = opts || {};
    var sale = p.oldPrice && p.oldPrice > p.price;
    var off = sale ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
    var badge = sale ? '<span class="badge badge-sale">-' + off + '%</span>' :
      (p.badge ? '<span class="badge">' + p.badge + '</span>' : '');
    return '<article class="card reveal" data-id="' + p.id + '" data-cat="' + p.category + '" data-price="' + p.price + '" data-title="' + p.title + '">' +
      '<div class="card-media">' + badge +
      '<a href="product.html?id=' + p.id + '" aria-label="' + p.title + '">' +
      '<img src="img-' + p.image + '" alt="' + p.title + '" loading="lazy" width="600" height="600"></a>' +
      '<button class="quick" data-quick="' + p.id + '">نظرة سريعة</button></div>' +
      '<div class="card-body">' +
      '<h3 class="card-title"><a href="product.html?id=' + p.id + '">' + p.title + '</a></h3>' +
      '<div class="card-meta">' + p.meta + '</div>' +
      '<div class="price-row"><span class="price">' + money(p.price) + '</span>' +
      (sale ? '<span class="price-old">' + money(p.oldPrice) + '</span>' : '') +
      '<button class="card-add" data-add="' + p.id + '" aria-label="أضف ' + p.title + ' للسلة">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg>' +
      '</button></div></div></article>';
  }

  document.addEventListener('click', function (e) {
    var add = e.target.closest('[data-add]');
    if (add) {
      e.preventDefault();
      addToCart(Number(add.getAttribute('data-add')), 1);
      return;
    }
    var quick = e.target.closest('[data-quick]');
    if (quick) {
      e.preventDefault();
      openQuick(Number(quick.getAttribute('data-quick')));
    }
  });

  /* ---------------- quick view ---------------- */
  var modal;
  function buildModal() {
    modal = el('div', 'modal');
    modal.innerHTML = '<div class="modal-scrim" data-close-modal></div>' +
      '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="qv-title">' +
      '<button class="modal-close" data-close-modal aria-label="إغلاق">' +
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 6l12 12M18 6L6 18" stroke-linecap="round"/></svg></button>' +
      '<div class="modal-media" data-qv-media></div><div class="modal-body" data-qv-body></div></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', function (e) {
      if (e.target.closest('[data-close-modal]')) closeQuick();
    });
  }
  function openQuick(id) {
    var p = byId[id];
    if (!p || !modal) return;
    var sale = p.oldPrice && p.oldPrice > p.price;
    $('[data-qv-media]', modal).innerHTML = '<img src="img-' + p.image + '" alt="' + p.title + '">';
    $('[data-qv-body]', modal).innerHTML =
      '<div class="card-meta">' + (p.badge || (sale ? 'عرض' : 'متاح')) + '</div>' +
      '<h3 id="qv-title">' + p.title + '</h3>' +
      '<div class="product-price"><span class="price">' + money(p.price) + '</span>' +
      (sale ? '<span class="price-old">' + money(p.oldPrice) + '</span>' : '') + '</div>' +
      '<dl class="spec">' + p.details.map(function (d) { return '<div><dt>' + d[0] + '</dt><dd>' + d[1] + '</dd></div>'; }).join('') + '</dl>' +
      '<div class="buy-row" style="margin-top:6px">' +
      '<button class="btn btn-primary" data-add="' + p.id + '">أضف للسلة</button>' +
      '<a class="btn btn-outline" href="product.html?id=' + p.id + '">كل التفاصيل</a></div>' +
      '<a class="btn btn-wa btn-block" target="_blank" rel="noopener" href="' + waLink('عايز أستفسر عن: ' + p.title) + '">اسأل على واتساب</a>';
    modal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }
  function closeQuick() {
    if (!modal) return;
    modal.classList.remove('is-open');
    document.body.style.overflow = '';
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeQuick(); closeDrawer(); closeMobileMenu(); }
  });

  /* ---------------- tabs (home) ---------------- */
  function initTabs() {
    var tabs = $$('.tabs .tab');
    if (!tabs.length) return;
    var grid = $('[data-tab-grid]');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) { t.setAttribute('aria-selected', String(t === tab)); });
        var cat = tab.getAttribute('data-cat');
        $$('.card', grid).forEach(function (card) {
          var show = cat === 'all' || card.getAttribute('data-cat') === cat;
          card.style.display = show ? '' : 'none';
        });
      });
    });
  }

  /* ---------------- shop: search, filter, sort, more ---------------- */
  var shopState = { cat: 'all', q: '', sort: 'new', shown: 8 };
  function initShop() {
    var grid = $('[data-shop-grid]');
    if (!grid) return;
    var cards = $$('.card', grid);
    var countEl = $('[data-shop-count]');
    var emptyEl = $('[data-shop-empty]');
    var moreBtn = $('[data-shop-more]');

    function apply() {
      var q = shopState.q.trim().toLowerCase();
      var list = cards.filter(function (c) {
        var okCat = shopState.cat === 'all' || c.getAttribute('data-cat') === shopState.cat;
        var okQ = !q || c.getAttribute('data-title').toLowerCase().indexOf(q) > -1;
        return okCat && okQ;
      });
      if (shopState.sort === 'low') list.sort(function (a, b) { return a.dataset.price - b.dataset.price; });
      if (shopState.sort === 'high') list.sort(function (a, b) { return b.dataset.price - a.dataset.price; });
      if (shopState.sort === 'new') list.sort(function (a, b) { return b.dataset.id - a.dataset.id; });

      cards.forEach(function (c) { c.style.display = 'none'; });
      list.forEach(function (c, i) {
        c.style.display = i < shopState.shown ? '' : 'none';
        grid.appendChild(c);
      });
      list.forEach(function (c) { c.classList.add('is-in'); });

      if (countEl) countEl.textContent = list.length + ' من ' + cards.length + ' منتج';
      if (emptyEl) emptyEl.hidden = list.length !== 0;
      if (moreBtn) moreBtn.hidden = list.length <= shopState.shown;
    }

    $$('.tabs .tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        $$('.tabs .tab').forEach(function (t) { t.setAttribute('aria-selected', String(t === tab)); });
        shopState.cat = tab.getAttribute('data-cat');
        shopState.shown = 8;
        apply();
      });
    });

    var search = $('[data-shop-search]');
    if (search) {
      var t;
      search.addEventListener('input', function () {
        clearTimeout(t);
        t = setTimeout(function () {
          shopState.q = search.value;
          shopState.shown = 8;
          apply();
        }, 140);
      });
    }
    var sort = $('[data-shop-sort]');
    if (sort) sort.addEventListener('change', function () { shopState.sort = sort.value; apply(); });
    if (moreBtn) moreBtn.addEventListener('click', function () { shopState.shown += 8; apply(); });

    apply();
  }

  /* ---------------- product page ---------------- */
  function initProduct() {
    var host = $('[data-product]');
    if (!host) return;
    var id = Number(new URLSearchParams(location.search).get('id')) || PRODUCTS[0].id;
    var p = byId[id] || PRODUCTS[0];
    document.title = p.title + ' | ' + STORE.name;

    var sale = p.oldPrice && p.oldPrice > p.price;
    host.innerHTML =
      '<div class="gallery reveal"><div class="gallery-main"><img src="img-' + p.image + '" alt="' + p.title + '" width="900" height="900"></div>' +
      '<div class="gallery-thumbs">' +
      '<button type="button" aria-label="الصورة الأساسية"><img src="img-' + p.image + '" alt=""></button>' +
      '</div></div>' +
      '<div class="product-info reveal" data-delay="1">' +
      '<div class="crumbs"><a href="index.html">الرئيسية</a><span>/</span><a href="shop.html">المتجر</a><span>/</span><span>' + p.meta + '</span></div>' +
      '<h1>' + p.title + '</h1>' +
      '<div class="product-price"><span class="price">' + money(p.price) + '</span>' +
      (sale ? '<span class="price-old">' + money(p.oldPrice) + '</span><span class="badge badge-sale" style="position:static">-' + Math.round((1 - p.price / p.oldPrice) * 100) + '%</span>' : '') +
      '</div>' +
      '<p style="color:var(--ink-2);font-size:14.5px">' + p.meta + ' — متاح في المحل، وتقدر تطلبه على واتساب ويوصلك.</p>' +
      '<div class="buy-row">' +
      '<div class="qty" style="min-height:48px"><button type="button" data-pq="-1" aria-label="أقل">−</button><span data-pqty>1</span><button type="button" data-pq="1" aria-label="أكتر">+</button></div>' +
      '<button class="btn btn-primary" data-padd="' + p.id + '">أضف للسلة</button>' +
      '<a class="btn btn-wa" target="_blank" rel="noopener" href="' + waLink('عايز أطلب: ' + p.title + ' (' + money(p.price) + ')') + '">اطلب على واتساب</a>' +
      '</div>' +
      '<dl class="spec">' + p.details.map(function (d) { return '<div><dt>' + d[0] + '</dt><dd>' + d[1] + '</dd></div>'; }).join('') + '</dl>' +
      '<div class="trust-mini">' +
      '<div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 7L9 18l-5-5" stroke-linecap="round" stroke-linejoin="round"/></svg><span>توصيل داخل الفيوم، وتدفع لما تستلم.</span></div>' +
      '<div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 7L9 18l-5-5" stroke-linecap="round" stroke-linejoin="round"/></svg><span>تقدر تعاين المنتج في المحل قبل الشراء.</span></div>' +
      '</div></div>';

    var qty = 1;
    var label = $('[data-pqty]', host);
    $$('[data-pq]', host).forEach(function (b) {
      b.addEventListener('click', function () {
        qty = Math.max(1, Math.min(99, qty + Number(b.getAttribute('data-pq'))));
        label.textContent = qty;
      });
    });
    var addBtn = $('[data-padd]', host);
    if (addBtn) addBtn.addEventListener('click', function () { addToCart(p.id, qty); });

    var related = $('[data-related]');
    if (related) {
      var same = PRODUCTS.filter(function (x) { return x.category === p.category && x.id !== p.id; }).slice(0, 4);
      if (same.length < 4) {
        PRODUCTS.filter(function (x) { return x.id !== p.id && same.indexOf(x) < 0; }).slice(0, 4 - same.length).forEach(function (x) { same.push(x); });
      }
      related.innerHTML = same.map(function (x) { return cardHTML(x); }).join('');
    }
  }

  /* ---------------- cart page ---------------- */
  function renderCartPage() {
    var host = $('[data-cart-page]');
    if (!host) return;
    var items = cartGet();
    var sub = cartSubtotal();
    var fee = sub > 0 && sub < (STORE.freeDeliveryFrom || 1e9) ? (STORE.deliveryFee || 0) : 0;

    if (!items.length) {
      host.innerHTML = '<div class="empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 7h12l-1 13H7L6 7z"/><path d="M9 7V5a3 3 0 016 0v2"/></svg>' +
        '<b>السلة فاضية</b><span>ضيف منتجات من المتجر وارجع هنا.</span>' +
        '<a class="btn btn-primary" href="shop.html">روح للمتجر</a></div>';
      var sum = $('[data-summary]');
      if (sum) sum.style.display = 'none';
      var co = $('[data-checkout]');
      if (co) co.style.display = 'none';
      return;
    }

    host.innerHTML = items.map(function (l) {
      var p = byId[l.id];
      if (!p) return '';
      return '<div class="line" data-line="' + p.id + '">' +
        '<img src="img-' + p.image + '" alt="' + p.title + '">' +
        '<div><div class="line-title">' + p.title + '</div><div class="line-meta">' + p.meta + '</div>' +
        '<div class="qty" style="margin-top:8px"><button data-qty="-1" aria-label="أقل">−</button><span>' + l.qty + '</span><button data-qty="1" aria-label="أكتر">+</button></div></div>' +
        '<div style="display:grid;gap:8px;justify-items:end"><div class="line-price">' + money(p.price * l.qty) + '</div>' +
        '<button class="line-remove" data-remove>شيل</button></div></div>';
    }).join('');

    var co2 = $('[data-checkout]');
    if (co2) co2.style.display = '';
    var sum = $('[data-summary]');
    if (sum) { sum.style.display = '';
      sum.hidden = false;
      $('[data-sub]', sum).textContent = money(sub);
      $('[data-fee]', sum).textContent = fee ? money(fee) : 'مجاني';
      $('[data-total]', sum).textContent = money(sub + fee);
      $('[data-free-hint]', sum).textContent = fee
        ? 'التوصيل مجاني للطلبات فوق ' + money(STORE.freeDeliveryFrom)
        : 'التوصيل علينا في الطلب ده';
    }
  }

  /* ---------------- payment picker ---------------- */
  function paySelected() {
    var on = $('[data-pay-group] .pay-opt.is-on');
    var key = on ? on.getAttribute('data-pay') : '';
    return PAY[key] ? key : 'cod';
  }
  function setPay(key, remember) {
    key = PAY[key] ? key : 'cod';
    $$('[data-pay-group] .pay-opt').forEach(function (b) {
      var isOn = b.getAttribute('data-pay') === key;
      b.classList.toggle('is-on', isOn);
      b.setAttribute('aria-checked', isOn ? 'true' : 'false');
    });
    var note = $('[data-pay-note]');
    if (note) note.textContent = payInfo(key).note;
    if (remember) write(PAY_KEY, key);
  }
  function initPayPicker() {
    var group = $('[data-pay-group]');
    if (!group) return;
    $$('.pay-opt', group).forEach(function (b) {
      b.addEventListener('click', function () { setPay(b.getAttribute('data-pay'), true); });
      b.addEventListener('keydown', function (e) {
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPay(b.getAttribute('data-pay'), true); }
      });
    });
    setPay(read(PAY_KEY, 'cod'), false);
  }

  function initCheckout() {
    var form = $('[data-checkout]');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var items = cartGet();
      if (!items.length) { toast('السلة فاضية'); return; }
      var name = $('#c-name').value.trim();
      var phone = $('#c-phone').value.trim();
      var address = $('#c-address').value.trim();
      var notes = $('#c-notes').value.trim();
      var bad = false;
      [['#c-name', name.length < 3], ['#c-phone', !/^0?1[0-9]{9}$/.test(phone.replace(/[\s-]/g, ''))], ['#c-address', address.length < 6]]
        .forEach(function (rule) {
          var field = $(rule[0]).closest('.field');
          field.classList.toggle('is-bad', !!rule[1]);
          if (rule[1]) bad = true;
        });
      if (bad) { toast('كمّل الاسم والموبايل والعنوان'); return; }

      var sub = cartSubtotal();
      var fee = sub < (STORE.freeDeliveryFrom || 1e9) ? (STORE.deliveryFee || 0) : 0;
      var no = 'JO-' + String(Date.now()).slice(-6);
      var pay = paySelected();
      var pay_ = payInfo(pay);
      var lines = items.map(function (l, i) {
        var p = byId[l.id];
        return (i + 1) + '. ' + p.title + ' × ' + l.qty + ' = ' + money(p.price * l.qty);
      }).join('\n');
      var msg = 'طلب جديد من موقع ' + STORE.name + '\n' +
        'رقم الطلب: ' + no + '\n' +
        'الاسم: ' + name + '\n' +
        'الموبايل: ' + phone + '\n' +
        'العنوان: ' + address + '\n' +
        (notes ? 'ملاحظات: ' + notes + '\n' : '') +
        'طريقة الدفع: ' + pay_.label + pay_.tag + '\n' +
        '----------------\n' + lines + '\n' +
        '----------------\n' +
        'الإجمالي: ' + money(sub + fee) + (fee ? ' (منها توصيل ' + money(fee) + ')' : ' (توصيل مجاني)');

      var orders = read(ORDERS_KEY, []);
      orders.unshift({
        no: no,
        date: new Date().toISOString(),
        name: name,
        phone: phone,
        address: address,
        notes: notes,
        total: sub + fee,
        payment: pay,
        status: 'sent',
        items: items.map(function (l) {
          var p = byId[l.id];
          return { id: l.id, title: p.title, qty: l.qty, price: p.price };
        })
      });
      write(ORDERS_KEY, orders.slice(0, 40));
      cartSet([]);
      window.open(waLink(msg), '_blank');
      toast('الطلب اتسجل — كمّل الإرسال على واتساب');
      setTimeout(function () { location.href = 'orders.html'; }, 900);
    });
  }

  /* ---------------- orders page ---------------- */
  function renderOrders() {
    var host = $('[data-orders]');
    if (!host) return;
    var orders = read(ORDERS_KEY, []);
    if (!orders.length) {
      host.innerHTML = '<div class="empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>' +
        '<b>مفيش طلبات لسه</b><span>أول ما تعمل طلب هيظهر هنا، وتقدر تتبعه برقمه.</span>' +
        '<a class="btn btn-primary" href="shop.html">ابدأ من المتجر</a></div>';
      return;
    }
    host.innerHTML = orders.map(function (o) {
      var d = new Date(o.date);
      var date = d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
      return '<div class="order-card">' +
        '<div class="order-top"><div><div class="order-id">' + o.no + '</div>' +
        '<div class="order-date">' + date + ' · ' + o.items.reduce(function (s, i) { return s + i.qty; }, 0) + ' قطعة</div></div>' +
        '<span class="status">اتبعت على واتساب</span></div>' +
        '<div class="order-pay"><span class="pay-chip">' + payInfo(o.payment).label + '</span>' +
        (payInfo(o.payment).tag ? '<span class="pay-chip pay-chip-demo">' + payInfo(o.payment).tag.replace(/[()]/g, '') + '</span>' : '') + '</div>' +
        '<div class="order-items">' + o.items.map(function (i) { return '<div>' + i.title + ' × ' + i.qty + '</div>'; }).join('') + '</div>' +
        '<div class="order-foot"><b>' + money(o.total) + '</b>' +
        '<a class="link-arrow" href="track.html?no=' + o.no + '">تتبع الطلب ←</a></div></div>';
    }).join('');
  }

  /* ---------------- tracking ---------------- */
  function initTrack() {
    var form = $('[data-track-form]');
    if (!form) return;
    var input = $('#t-no');
    var out = $('[data-track-out]');
    var params = new URLSearchParams(location.search);
    if (params.get('no')) input.value = params.get('no');

    function show() {
      var no = input.value.trim().toUpperCase();
      var order = read(ORDERS_KEY, []).filter(function (o) { return o.no.toUpperCase() === no; })[0];
      if (!order) {
        out.innerHTML = '<div class="notice">مفيش طلب بالرقم ده على الجهاز ده. الطلبات بتتسجل على المتصفح اللي عملت عليه الطلب.</div>';
        return;
      }
      var steps = [
        ['اتسجل على الموقع', 'الطلب اتحفظ واتبعت على واتساب المحل.'],
        ['المحل أكد الطلب', 'هنكلمك على الرقم اللي كتبته.'],
        ['خرج للتوصيل', 'مندوب المحل جاي في نفس اليوم أو اللي بعده.'],
        ['اتسلّم', 'تدفع لما تستلم.']
      ];
      var current = 1;
      out.innerHTML = '<div class="order-card"><div class="order-top"><div class="order-id">' + order.no + '</div>' +
        '<span class="status">' + money(order.total) + '</span></div>' +
        '<div class="order-date">طريقة الدفع: ' + payInfo(order.payment).label + payInfo(order.payment).tag + '</div>' +
        '<div class="timeline">' + steps.map(function (s, i) {
          return '<div class="tl-step' + (i <= current ? ' on' : '') + '"><span class="tl-dot">' + (i <= current ? '✓' : '') + '</span>' +
            '<div><b>' + s[0] + '</b><p>' + s[1] + '</p></div></div>';
        }).join('') + '</div>' +
        '<div class="notice">الحالة دي تجريبية — مفيش سيرفر بيتابع الطلب، التتبع بيقرأ من الطلبات المحفوظة على الجهاز ده.</div></div>';
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); show(); });
    if (input.value) show();
  }

  /* ---------------- quick order (orders page) ---------------- */
  function initQuickOrder() {
    var form = $('[data-quick-order]');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = $('#q-name').value.trim();
      var phone = $('#q-phone').value.trim();
      var want = $('#q-want').value.trim();
      if (name.length < 3 || !/^0?1[0-9]{9}$/.test(phone.replace(/[\s-]/g, '')) || want.length < 3) {
        toast('اكتب الاسم والموبايل واللي محتاجه');
        return;
      }
      var no = 'JO-' + String(Date.now()).slice(-6);
      var msg = 'طلب سريع من موقع ' + STORE.name + '\nرقم الطلب: ' + no + '\nالاسم: ' + name + '\nالموبايل: ' + phone + '\nالمطلوب: ' + want;
      var orders = read(ORDERS_KEY, []);
      orders.unshift({
        no: no, date: new Date().toISOString(), name: name, phone: phone,
        total: 0, payment: 'cod', status: 'sent',
        items: [{ id: 0, title: want, qty: 1, price: 0 }]
      });
      write(ORDERS_KEY, orders.slice(0, 40));
      window.open(waLink(msg), '_blank');
      toast('الطلب اتسجل');
      renderOrders();
      form.reset();
    });
  }

  /* ---------------- contact form ---------------- */
  function initContactForm() {
    var form = $('[data-contact-form]');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = $('#m-name').value.trim();
      var msg = $('#m-msg').value.trim();
      if (!name || !msg) { toast('اكتب اسمك ورسالتك'); return; }
      window.open(waLink('من الموقع — ' + name + ':\n' + msg), '_blank');
    });
  }

  /* ---------------- header / menu / reveal ---------------- */
  function initChrome() {
    var header = $('.site-header');
    if (header) {
      var onScroll = function () { header.classList.toggle('is-stuck', window.scrollY > 8); };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }
    var menu = $('.mobile-menu');
    var openBtn = $('[data-open-menu]');
    if (openBtn && menu) openBtn.addEventListener('click', function () {
      menu.classList.add('is-open');
      document.body.style.overflow = 'hidden';
    });
    $$('[data-close-menu]').forEach(function (b) { b.addEventListener('click', closeMobileMenu); });

    var items = $$('.reveal');
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
      items.forEach(function (n) { io.observe(n); });
    } else {
      items.forEach(function (n) { n.classList.add('is-in'); });
    }

    var rail = $('.rail');
    if (rail) {
      $$('[data-rail]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var dir = Number(btn.getAttribute('data-rail'));
          rail.scrollBy({ left: dir * rail.clientWidth * .8, behavior: 'smooth' });
        });
      });
    }

    var year = $('[data-year]');
    if (year) year.textContent = new Date().getFullYear();
  }
  function closeMobileMenu() {
    var menu = $('.mobile-menu');
    if (menu && menu.classList.contains('is-open')) {
      menu.classList.remove('is-open');
      document.body.style.overflow = '';
    }
  }

  /* ---------------- boot ---------------- */
  document.addEventListener('DOMContentLoaded', function () {
    buildDrawer();
    buildModal();
    paintCartCount();
    initChrome();
    initTabs();
    initShop();
    initProduct();
    renderCartPage();
    initPayPicker();
    initCheckout();
    renderOrders();
    initTrack();
    initQuickOrder();
    initContactForm();
  });

  window.JO = { addToCart: addToCart, money: money, waLink: waLink };
})();
