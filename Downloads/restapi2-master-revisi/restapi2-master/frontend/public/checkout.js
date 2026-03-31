(function () {
  var apiBase = String(window.API_BASE || '').replace(/\/$/, '');
  var state = {
    user: null,
    plan: null,
    orderMode: 'manual',
    redeem: null
  };

  function qs(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function getUserToken() {
    try {
      return String(localStorage.getItem('jg-user-token') || '').trim();
    } catch (e) {
      return '';
    }
  }

  function authHeaders(extra) {
    var headers = extra ? Object.assign({}, extra) : {};
    var token = getUserToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    return headers;
  }

  function setTheme(t) {
    t = t === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    var icon = document.getElementById('themeIcon');
    if (icon) icon.className = t === 'dark' ? 'fa fa-moon' : 'fa fa-sun';
    try { localStorage.setItem('jg-theme', t); } catch (e) {}
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function rp(value) {
    return 'Rp ' + Number(value || 0).toLocaleString('id-ID');
  }

  function setStatus(message, isError) {
    var box = document.getElementById('checkoutStatus');
    if (!box) return;
    if (!message) {
      box.className = 'status-box';
      box.textContent = '';
      return;
    }
    box.className = 'status-box show';
    box.style.borderColor = isError ? 'rgba(255,77,90,.28)' : 'var(--border2)';
    box.style.background = isError ? 'rgba(255,77,90,.08)' : 'rgba(165,200,158,.08)';
    box.textContent = message || '';
  }

  function getReturnPath() {
    try {
      var ref = document.referrer ? new URL(document.referrer, window.location.origin) : null;
      if (ref && ref.origin === window.location.origin) {
        if (/\/pricelist(?:\.html)?$/i.test(ref.pathname)) return '/pricelist';
        if (/\/(?:index|home)(?:\.html)?$/i.test(ref.pathname) || ref.pathname === '/') return '/home';
      }
    } catch (e) {}
    var src = String(qs('from') || '').trim().toLowerCase();
    if (src === 'pricelist') return '/pricelist';
    if (src === 'home') return '/home';
    return '/pricelist';
  }

  function storeReturnPath() {
    try { sessionStorage.setItem('jg-checkout-return', getReturnPath()); } catch (e) {}
  }

  function buildDocsLoginUrl() {
    var next = (window.location.pathname || '/checkout') + (window.location.search || '');
    return '/docs?next=' + encodeURIComponent(next);
  }

  function getBaseAmount() {
    return state.plan ? Number(state.plan.amount || 0) : 0;
  }

  function getActivePricing() {
    if (state.redeem && state.redeem.pricing) return state.redeem.pricing;
    var base = getBaseAmount();
    return {
      originalAmount: base,
      discountAmount: 0,
      finalAmount: base,
      discountPercent: 0
    };
  }

  function setInlineRedeemMessage(message, type) {
    var el = document.getElementById('redeemInlineMsg');
    if (!el) return;
    if (!message) {
      el.className = 'redeem-msg';
      el.textContent = '';
      return;
    }
    el.className = 'redeem-msg show ' + (type === 'err' ? 'err' : 'ok');
    el.textContent = message;
  }

  function showRedeemFeedback(message, ok, meta) {
    var modal = document.getElementById('redeemFeedbackModal');
    var title = document.getElementById('redeemFeedbackTitle');
    var body = document.getElementById('redeemFeedbackBody');
    var metaEl = document.getElementById('redeemFeedbackMeta');
    var icon = document.getElementById('redeemFeedbackIcon');
    if (!modal || !title || !body || !icon) return;

    title.textContent = ok ? 'Kode redeem berhasil' : 'Kode redeem belum bisa dipakai';
    body.textContent = message || '';
    icon.innerHTML = ok ? '<i class="fa-solid fa-circle-check"></i>' : '<i class="fa-solid fa-circle-xmark"></i>';
    icon.style.background = ok ? 'rgba(34,197,94,.12)' : 'rgba(239,68,68,.12)';
    icon.style.borderColor = ok ? 'rgba(34,197,94,.22)' : 'rgba(239,68,68,.22)';

    if (meta) {
      metaEl.style.display = 'block';
      metaEl.innerHTML = meta;
    } else {
      metaEl.style.display = 'none';
      metaEl.innerHTML = '';
    }

    modal.classList.add('show');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeRedeemFeedback() {
    var modal = document.getElementById('redeemFeedbackModal');
    if (!modal) return;
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
  }

  function renderPlan() {
    var wrap = document.getElementById('planSummary');
    if (!wrap) return;
    if (!state.plan) {
      wrap.innerHTML = '<p class="bill-sub">Plan tidak ditemukan.</p>';
      updateRedeemSummary();
      return;
    }

    var pricing = getActivePricing();
    var redeemBadge = state.redeem && state.redeem.redeem
      ? '<div class="price-discount"><i class="fa-solid fa-sparkles"></i> Promo ' + escapeHtml(state.redeem.redeem.code || '') + ' · -' + escapeHtml(String(pricing.discountPercent || state.redeem.redeem.percentOff || 0)) + '%</div>'
      : '';

    wrap.innerHTML = [
      '<h2 style="margin:12px 0 4px;font-size:30px;color:var(--text)">' + escapeHtml(state.plan.name) + '</h2>',
      '<p class="bill-sub" style="margin-bottom:14px">' + escapeHtml(state.plan.badge || state.plan.shortName || '') + '</p>',
      (pricing.discountAmount > 0 ? '<div class="price-strike">Harga normal ' + rp(pricing.originalAmount) + '</div>' : ''),
      '<div class="price-final">' + rp(pricing.finalAmount) + '</div>',
      redeemBadge,
      '<div class="kv">',
      '<div>Kuota</div><div><b>' + escapeHtml(String(state.plan.quotaLimit || 0)) + '</b></div>',
      '<div>Masa aktif</div><div><b>' + escapeHtml(String(state.plan.durationDays || 0)) + ' hari</b></div>',
      '<div>Total bayar</div><div><b>' + rp(pricing.finalAmount) + '</b></div>',
      '</div>',
      '<div style="margin-top:18px;color:var(--text)"><b>Fitur</b><ul style="margin:10px 0 0 18px;color:var(--text2);line-height:1.7">' +
        (Array.isArray(state.plan.features) ? state.plan.features.map(function (item) { return '<li>' + escapeHtml(item) + '</li>'; }).join('') : '') +
      '</ul></div>'
    ].join('');

    updateRedeemSummary();
  }

  function updateCheckoutVisibility() {
    var flow = document.getElementById('checkoutFlow');
    var createBtn = document.getElementById('createOrderBtn');
    var autoWrap = document.getElementById('autoMethodWrap');
    var isLoggedIn = !!state.user;

    if (flow) flow.hidden = !isLoggedIn;
    if (createBtn) createBtn.disabled = !isLoggedIn;
    if (autoWrap) autoWrap.style.display = isLoggedIn && state.orderMode === 'auto' ? 'grid' : 'none';
  }

  function renderUser() {
    var wrap = document.getElementById('userSummary');
    var loginNotice = document.getElementById('loginNotice');
    if (!wrap || !loginNotice) return;

    if (!state.user) {
      wrap.innerHTML = '';
      loginNotice.style.display = 'block';
      loginNotice.innerHTML = [
        '<b>Login diperlukan sebelum checkout.</b><br />',
        'Silakan login dulu agar pembelian dikaitkan ke akun REST API yang benar. Setelah login berhasil, metode pembayaran akan muncul otomatis.',
        '<div class="login-actions">',
        '<a class="btn-bill primary" href="' + escapeHtml(buildDocsLoginUrl()) + '" style="text-decoration:none;display:inline-flex;align-items:center">Login dulu</a>',
        '<a class="btn-bill ghost" href="' + escapeHtml(getReturnPath()) + '" style="text-decoration:none;display:inline-flex;align-items:center">Kembali</a>',
        '</div>'
      ].join('');
      setStatus('Silakan login dulu untuk melihat metode pembayaran.', false);
      updateCheckoutVisibility();
      return;
    }

    loginNotice.style.display = 'none';
    wrap.innerHTML = [
      '<div>Email akun</div><div><b>' + escapeHtml(state.user.email || '-') + '</b></div>',
      '<div>Plan saat ini</div><div><b>' + escapeHtml(state.user.planName || state.user.plan_key || '-') + '</b></div>',
      '<div>Kuota saat ini</div><div><b>' + escapeHtml(String(state.user.quota_limit || state.user.planQuotaLimit || 0)) + '</b></div>',
      '<div>API key</div><div><b>' + escapeHtml(state.user.api_key || 'akan dipakai dari akun login') + '</b></div>'
    ].join('');
    setStatus('', false);
    updateCheckoutVisibility();
  }

  function updateChoiceState() {
    var radios = document.querySelectorAll('input[name="orderMode"]');
    radios.forEach(function (radio) {
      var item = radio.closest('.choice-item');
      if (!item) return;
      item.classList.toggle('active', radio.checked);
    });
    updateCheckoutVisibility();
  }

  function updateRedeemSummary() {
    var pricing = getActivePricing();
    var original = document.getElementById('redeemOriginalAmount');
    var discount = document.getElementById('redeemDiscountAmount');
    var finalAmount = document.getElementById('redeemFinalAmount');
    var meta = document.getElementById('redeemMetaText');
    var clearBtn = document.getElementById('clearRedeemBtn');
    if (original) original.textContent = rp(pricing.originalAmount);
    if (discount) discount.textContent = rp(pricing.discountAmount);
    if (finalAmount) finalAmount.textContent = rp(pricing.finalAmount);
    if (clearBtn) clearBtn.disabled = !state.redeem;

    if (meta) {
      if (state.redeem && state.redeem.redeem) {
        meta.innerHTML = 'Kode <b>' + escapeHtml(state.redeem.redeem.code || '') + '</b> aktif untuk pembelian plan. Expired: <b>' + escapeHtml(state.redeem.redeem.expiresLabel || '-') + '</b>.';
      } else {
        meta.textContent = 'Belum ada kode redeem yang dipakai.';
      }
    }
  }

  function clearRedeemState(silent) {
    state.redeem = null;
    var input = document.getElementById('redeemCodeInput');
    if (input) input.value = '';
    setInlineRedeemMessage('', 'ok');
    updateRedeemSummary();
    renderPlan();
    if (!silent) showRedeemFeedback('Kode redeem direset. Total harga kembali ke harga normal.', true, null);
  }

  async function applyRedeemCode() {
    if (!state.plan) {
      showRedeemFeedback('Plan belum siap. Tunggu beberapa detik lalu coba lagi.', false, null);
      return;
    }

    var input = document.getElementById('redeemCodeInput');
    var btn = document.getElementById('applyRedeemBtn');
    var code = String(input && input.value ? input.value : '').trim();
    if (!code) {
      setInlineRedeemMessage('Masukkan kode redeem terlebih dahulu.', 'err');
      showRedeemFeedback('Masukkan kode redeem terlebih dahulu.', false, null);
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Mengecek';
    }

    try {
      var res = await fetch(apiBase + '/api/redeem-codes/preview', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          code: code,
          target: 'plan',
          amount: getBaseAmount()
        })
      });
      var json = await res.json().catch(function () { return {}; });
      if (!res.ok || json.status === false) throw new Error(json.message || 'Kode redeem tidak valid');

      state.redeem = {
        code: json.redeem && json.redeem.code ? json.redeem.code : code.toUpperCase(),
        redeem: json.redeem || null,
        pricing: json.pricing || null
      };
      setInlineRedeemMessage('Promo berhasil dipakai. Total checkout sudah diperbarui.', 'ok');
      updateRedeemSummary();
      renderPlan();
      showRedeemFeedback(
        'Potongan harga berhasil diterapkan ke pembelian plan ini.',
        true,
        'Kode: <b>' + escapeHtml(state.redeem.code) + '</b><br>Potongan: <b>' + escapeHtml(String((json.pricing && json.pricing.discountPercent) || (json.redeem && json.redeem.percentOff) || 0)) + '%</b><br>Expired: <b>' + escapeHtml((json.redeem && json.redeem.expiresLabel) || '-') + '</b>'
      );
    } catch (e) {
      state.redeem = null;
      updateRedeemSummary();
      renderPlan();
      setInlineRedeemMessage(e.message || 'Kode redeem tidak valid.', 'err');
      showRedeemFeedback(e.message || 'Kode redeem tidak valid.', false, null);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-check"></i> Terapkan';
      }
    }
  }

  async function loadPlans() {
    var planKey = String(qs('plan') || '').trim().toLowerCase();
    var res = await fetch(apiBase + '/api/purchase/plans', { credentials: 'include', headers: authHeaders() });
    var json = await res.json();
    var plans = Array.isArray(json.plans) ? json.plans : [];
    state.plan = plans.find(function (item) { return String(item.key || '').toLowerCase() === planKey; }) || null;
    renderPlan();
    if (!state.plan) setStatus('Plan tidak ditemukan. Kembali ke price list lalu pilih paket lagi.', true);
  }

  async function loadMe() {
    try {
      var res = await fetch(apiBase + '/auth/me', { credentials: 'include', headers: authHeaders() });
      if (!res.ok) throw new Error('not logged in');
      var json = await res.json();
      state.user = json && json.user ? json.user : null;
    } catch (e) {
      state.user = null;
    }
    renderUser();
  }

  async function createOrder() {
    if (!state.plan) {
      setStatus('Plan belum valid.', true);
      return;
    }
    if (!state.user) {
      setStatus('Anda harus login dulu sebelum membuat order.', true);
      updateCheckoutVisibility();
      return;
    }

    var btn = document.getElementById('createOrderBtn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Memproses...';
    }

    try {
      var purchaseMode = document.getElementById('purchaseMode').value;
      var note = document.getElementById('orderNote').value;
      var paymentMethod = document.getElementById('paymentMethod').value;
      var res = await fetch(apiBase + '/api/purchase/orders', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          planKey: state.plan.key,
          orderMode: state.orderMode,
          paymentMethod: state.orderMode === 'auto' ? paymentMethod : 'manual_chat',
          purchaseMode: purchaseMode || undefined,
          note: note || undefined,
          redeemCode: state.redeem && state.redeem.code ? state.redeem.code : undefined
        })
      });
      var json = await res.json();
      if (!res.ok) throw new Error(json && json.message ? json.message : 'Gagal membuat order');
      var orderId = json && json.order && json.order.orderId ? json.order.orderId : '';
      if (!orderId) throw new Error('Order ID tidak ditemukan dari server');
      try {
        sessionStorage.setItem('jg-order-return', getReturnPath());
        sessionStorage.setItem('jg-last-order-id', orderId);
      } catch (e) {}
      window.location.href = '/order?order=' + encodeURIComponent(orderId);
    } catch (e) {
      setStatus(e && e.message ? e.message : String(e), true);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Buat Order';
      }
      updateCheckoutVisibility();
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    storeReturnPath();
    setTheme((function(){ try { return localStorage.getItem('jg-theme') || 'dark'; } catch (e) { return 'dark'; } })());

    var themeBtn = document.getElementById('themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || 'dark';
      setTheme(cur === 'dark' ? 'light' : 'dark');
    });

    var closeBtn = document.getElementById('redeemFeedbackClose');
    if (closeBtn) closeBtn.addEventListener('click', closeRedeemFeedback);
    var feedbackModal = document.getElementById('redeemFeedbackModal');
    if (feedbackModal) {
      feedbackModal.addEventListener('click', function (e) {
        if (e.target === feedbackModal) closeRedeemFeedback();
      });
    }

    var radios = document.querySelectorAll('input[name="orderMode"]');
    radios.forEach(function (radio) {
      radio.addEventListener('change', function () {
        state.orderMode = this.value;
        updateChoiceState();
      });
    });
    updateChoiceState();

    document.getElementById('createOrderBtn').addEventListener('click', createOrder);
    document.getElementById('applyRedeemBtn').addEventListener('click', applyRedeemCode);
    document.getElementById('clearRedeemBtn').addEventListener('click', function () { clearRedeemState(false); });
    document.getElementById('redeemCodeInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyRedeemCode();
      }
    });

    loadPlans();
    loadMe();
    updateRedeemSummary();
  });
})();
