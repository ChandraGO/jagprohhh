(function () {
  var apiBase = String(window.API_BASE || '').replace(/\/$/, '');
  var state = {
    settings: { unitPrice: 1000, description: '' },
    user: null,
    redeem: null
  };

  function getUserToken() {
    try {
      return String(localStorage.getItem('jg-user-token') || localStorage.getItem('jg_token') || '').trim();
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

  function qtyValue() {
    var qty = Number((document.getElementById('qty') || {}).value || 0);
    if (!Number.isFinite(qty) || qty < 1) qty = 1;
    return qty;
  }

  function setStatus(message, ok) {
    var el = document.getElementById('statusBox');
    if (!el) return;
    if (!message) {
      el.className = 'status';
      el.innerHTML = '';
      return;
    }
    el.className = 'status show';
    el.style.borderColor = ok ? 'rgba(34,197,94,.25)' : 'rgba(239,68,68,.25)';
    el.style.background = ok ? 'rgba(34,197,94,.08)' : 'rgba(239,68,68,.08)';
    el.innerHTML = message;
  }

  async function api(path, opts) {
    var r = await fetch(apiBase + path, Object.assign({
      credentials: 'include',
      headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders())
    }, opts || {}));
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok || j.status === false) throw new Error(j.message || ('Request failed (' + r.status + ')'));
    return j;
  }

  function baseAmount() {
    return qtyValue() * Number(state.settings.unitPrice || 0);
  }

  function pricingState() {
    if (state.redeem && state.redeem.pricing) return state.redeem.pricing;
    var base = baseAmount();
    return { originalAmount: base, discountAmount: 0, finalAmount: base, discountPercent: 0 };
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

  function renderRedeemSummary() {
    var pricing = pricingState();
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
        meta.innerHTML = 'Kode <b>' + escapeHtml(state.redeem.redeem.code || '') + '</b> aktif untuk pembelian access key. Expired: <b>' + escapeHtml(state.redeem.redeem.expiresLabel || '-') + '</b>.';
      } else {
        meta.textContent = 'Belum ada kode redeem yang dipakai.';
      }
    }
  }

  function renderSummary() {
    var qty = qtyValue();
    document.getElementById('sumQty').textContent = String(qty);
    var pricing = pricingState();
    document.getElementById('sumAmount').textContent = rp(pricing.finalAmount);
    renderRedeemSummary();
  }

  function clearRedeemState(silent) {
    state.redeem = null;
    var input = document.getElementById('redeemCodeInput');
    if (input) input.value = '';
    setInlineRedeemMessage('', 'ok');
    renderSummary();
    if (!silent) showRedeemFeedback('Kode redeem direset. Total harga kembali ke harga normal.', true, null);
  }

  async function applyRedeemCode() {
    var input = document.getElementById('redeemCodeInput');
    var btn = document.getElementById('applyRedeemBtn');
    var code = String(input && input.value || '').trim();
    if (!code) {
      setInlineRedeemMessage('Masukkan kode redeem terlebih dahulu.', 'err');
      showRedeemFeedback('Masukkan kode redeem terlebih dahulu.', false, null);
      return;
    }
    if (btn) btn.disabled = true;
    try {
      var json = await api('/api/redeem-codes/preview', {
        method: 'POST',
        body: JSON.stringify({ code: code, target: 'access_key', amount: baseAmount() })
      });
      state.redeem = {
        code: String((json.redeem && json.redeem.code) || code).trim().toUpperCase(),
        redeem: json.redeem || null,
        pricing: json.pricing || null
      };
      setInlineRedeemMessage('Kode redeem berhasil diterapkan. Total otomatis diperbarui.', 'ok');
      renderSummary();
      showRedeemFeedback(
        'Potongan harga berhasil diterapkan untuk pembelian access key.',
        true,
        'Kode: <b>' + escapeHtml(state.redeem.code) + '</b><br>Potongan: <b>' + escapeHtml(String((json.pricing && json.pricing.discountPercent) || (json.redeem && json.redeem.percentOff) || 0)) + '%</b><br>Expired: <b>' + escapeHtml((json.redeem && json.redeem.expiresLabel) || '-') + '</b>'
      );
    } catch (e) {
      state.redeem = null;
      setInlineRedeemMessage(e.message || 'Kode redeem tidak valid.', 'err');
      renderSummary();
      showRedeemFeedback(e.message || 'Kode redeem tidak valid.', false, null);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function load() {
    try {
      var me = await api('/auth/me');
      if (!me || !me.user) throw new Error('Login dulu untuk order access key');
      state.user = me.user || null;
      var conf = await api('/api/access-key/config');
      state.settings = conf.settings || state.settings;
      document.getElementById('unitPrice').textContent = rp(state.settings.unitPrice || 0);
      document.getElementById('settingsDesc').textContent = state.settings.description || 'Harga dan detail access key diatur dari dashboard admin.';
      renderSummary();
      setStatus('', true);
    } catch (e) {
      setStatus((e.message || 'Gagal memuat halaman') + '. Silakan login terlebih dahulu lewat halaman Docs.', false);
    }
  }

  async function createOrder() {
    var btn = document.getElementById('btnCreate');
    if (btn) btn.disabled = true;
    try {
      var payload = { qty: qtyValue() };
      if (state.redeem && state.redeem.code) payload.redeemCode = state.redeem.code;
      var out = await api('/api/access-key/orders', { method: 'POST', body: JSON.stringify(payload) });
      var order = out.order || {};
      var pricing = order.pricing || (state.redeem && state.redeem.pricing) || null;
      var expiresText = order.expiresAt ? new Date(order.expiresAt).toLocaleString('id-ID') : '10 menit ke depan';
      var pricingHtml = pricing && Number(pricing.discountAmount || 0) > 0
        ? '<br><b>Harga normal:</b> ' + rp(pricing.originalAmount || 0) + '<br><b>Promo redeem:</b> ' + escapeHtml(String(pricing.percentOff || 0)) + '% (' + rp(pricing.discountAmount || 0) + ')<br><b>Kode redeem:</b> ' + escapeHtml(pricing.redeemCode || '-')
        : '';
      var actionBtn = order.manualWhatsappUrl ? '<div style="margin-top:12px"><a class="btnx primary" href="' + order.manualWhatsappUrl + '" target="_blank" rel="noopener" style="display:inline-flex;text-decoration:none"><i class="fa-solid fa-paper-plane"></i>&nbsp;Lanjut Bayar</a></div>' : '';
      setStatus(
        'Request pembayaran manual berhasil dibuat.<br><br><b>Order ID:</b> ' + escapeHtml(order.orderId || '-') +
        '<br><b>Total:</b> ' + rp(order.amount || 0) +
        pricingHtml +
        '<br><b>Key awal:</b> random unik akan dibuat setelah admin approve pembayaran.' +
        '<br><b>Batas konfirmasi:</b> ' + escapeHtml(expiresText) +
        '<br><br>Segera transfer dalam 10 menit. Jika tidak ada konfirmasi, request akan auto ditolak, pembayaran tidak sah, dan kamu wajib request lagi. Antar request ada jeda 20 menit, maksimal 3 kali dalam 6 jam.' +
        actionBtn,
        true
      );
    } catch (e) {
      setStatus(e.message || 'Gagal membuat order', false);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    setTheme((function(){ try { return localStorage.getItem('jg-theme') || 'dark'; } catch (e) { return 'dark'; } })());
    document.getElementById('themeBtn')?.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || 'dark';
      setTheme(cur === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('qty').addEventListener('input', function () {
      if (qtyValue() < 1) this.value = '1';
      if (state.redeem && state.redeem.code) {
        applyRedeemCode();
      } else {
        renderSummary();
      }
    });
    document.getElementById('btnCreate').addEventListener('click', createOrder);
    document.getElementById('applyRedeemBtn').addEventListener('click', applyRedeemCode);
    document.getElementById('clearRedeemBtn').addEventListener('click', function () { clearRedeemState(false); });
    document.getElementById('redeemCodeInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        applyRedeemCode();
      }
    });
    document.getElementById('redeemFeedbackClose').addEventListener('click', closeRedeemFeedback);
    document.getElementById('redeemFeedbackModal').addEventListener('click', function (ev) {
      if (ev.target === this) closeRedeemFeedback();
    });
    load();
  });
})();
