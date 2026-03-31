(function () {
  var apiBase = String(window.API_BASE || '').replace(/\/$/, '');
  var orderId = new URLSearchParams(window.location.search).get('order') || '';
  var timer = null;
  var countdownTimer = null;
  var successTimer = null;
  var successCountdownTimer = null;
  var currentOrder = null;
  var successHandled = false;

  function getUserToken() {
    try { return String(localStorage.getItem('jg-user-token') || '').trim(); } catch (e) { return ''; }
  }

  function authHeaders(extra) {
    var headers = extra ? Object.assign({}, extra) : {};
    var token = getUserToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    return headers;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRupiah(num) {
    return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
  }

  function setTheme(t) {
    t = t === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    var icon = document.getElementById('themeIcon');
    if (icon) icon.className = t === 'dark' ? 'fa fa-moon' : 'fa fa-sun';
    try { localStorage.setItem('jg-theme', t); } catch (e) {}
  }

  function getReturnPath() {
    try {
      return sessionStorage.getItem('jg-order-return') || sessionStorage.getItem('jg-checkout-return') || '/pricelist';
    } catch (e) {
      return '/pricelist';
    }
  }

  function goBackToOrigin() {
    window.location.replace(getReturnPath());
  }

  function goToProfile() {
    window.location.replace('/docs#profile');
  }

  function setQrCode(text) {
    var holder = document.getElementById('qrisHolder');
    if (!holder) return;
    holder.innerHTML = '';
    if (!text || typeof QRCode === 'undefined') {
      holder.innerHTML = '<div class="muted">QR tidak tersedia.</div>';
      return;
    }
    new QRCode(holder, { text: text, width: 240, height: 240 });
  }

  function getExpiryTime(order) {
    var iso = order && (order.localExpiredAt || (order.payment && (order.payment.localExpiredAt || order.payment.expiredAt)));
    if (!iso) return 0;
    var ts = new Date(iso).getTime();
    return Number.isFinite(ts) ? ts : 0;
  }

  function startCountdown(order) {
    if (countdownTimer) clearInterval(countdownTimer);
    var expiry = getExpiryTime(order);
    var el = document.getElementById('countdownText');
    if (!el || !expiry || ['DONE', 'CANCELLED'].indexOf(order.status) !== -1) return;

    function renderCountdown() {
      var diff = expiry - Date.now();
      if (diff <= 0) {
        el.textContent = '00:00';
        if (countdownTimer) clearInterval(countdownTimer);
        if (currentOrder && currentOrder.status !== 'DONE' && currentOrder.status !== 'CANCELLED') {
          loadOrder(true).catch(function () {});
        }
        return;
      }
      var totalSec = Math.ceil(diff / 1000);
      var min = String(Math.floor(totalSec / 60)).padStart(2, '0');
      var sec = String(totalSec % 60).padStart(2, '0');
      el.textContent = min + ':' + sec;
    }

    renderCountdown();
    countdownTimer = setInterval(renderCountdown, 1000);
  }

  async function closeOrderAndRedirect(targetFn) {
    if (successTimer) clearTimeout(successTimer);
    if (successCountdownTimer) clearInterval(successCountdownTimer);
    try {
      await fetch(apiBase + '/api/purchase/orders/' + encodeURIComponent(orderId) + '/close', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders()
      });
    } catch (e) {}
    try {
      history.replaceState({}, document.title, '/order');
      sessionStorage.removeItem('jg-last-order-id');
    } catch (e) {}
    targetFn();
  }

  function showSuccessPopup(order) {
    if (successHandled) return;
    successHandled = true;

    var overlay = document.getElementById('successOverlay');
    var detail = document.getElementById('successDetail');
    var redirectInfo = document.getElementById('redirectInfo');
    var okBtn = document.getElementById('successOkBtn');
    if (!overlay || !detail || !redirectInfo || !okBtn) return;

    var pricing = order.pricing || null;
    detail.innerHTML = [
      '<div>Plan</div><div><b>' + escapeHtml(order.plan && order.plan.name ? order.plan.name : order.planKey) + '</b></div>',
      (pricing && Number(pricing.discountAmount || 0) > 0) ? '<div>Harga normal</div><div><b>' + formatRupiah(pricing.originalAmount || order.amount) + '</b></div>' : '',
      (pricing && Number(pricing.discountAmount || 0) > 0) ? '<div>Promo redeem</div><div><b>' + escapeHtml(String(pricing.percentOff || 0)) + '% · ' + escapeHtml(pricing.redeemCode || '-') + '</b></div>' : '',
      '<div>Total</div><div><b>' + formatRupiah(order.amount) + '</b></div>',
      '<div>Mode apply</div><div><b>' + escapeHtml(order.purchaseMode || '-') + '</b></div>',
      '<div>Status</div><div><b>Sukses</b></div>'
    ].join('');

    overlay.classList.add('show');
    overlay.setAttribute('aria-hidden', 'false');

    okBtn.onclick = function () {
      closeOrderAndRedirect(goToProfile);
    };

    var left = 10;
    redirectInfo.textContent = 'Anda akan diarahkan ke halaman profile dalam ' + left + ' detik.';
    successCountdownTimer = setInterval(function () {
      left -= 1;
      redirectInfo.textContent = 'Anda akan diarahkan ke halaman profile dalam ' + Math.max(0, left) + ' detik.';
      if (left <= 0) clearInterval(successCountdownTimer);
    }, 1000);

    successTimer = setTimeout(function () {
      closeOrderAndRedirect(goToProfile);
    }, 10000);
  }

  function renderOrder(order) {
    currentOrder = order;
    document.title = 'Order ' + order.orderId;

    var detail = document.getElementById('orderDetail');
    var statusText = {
      AWAITING_MANUAL: 'Menunggu Anda chat owner dan menyelesaikan pembayaran manual.',
      PENDING: 'Menunggu pembayaran masuk.',
      PROCESSING: 'Pembayaran sudah terdeteksi, plan sedang diterapkan ke akun Anda.',
      DONE: 'Selesai. Plan sudah diterapkan ke akun Anda.',
      FAILED: 'Order gagal diproses otomatis. Anda bisa cek ulang atau hubungi owner.',
      CANCELLED: 'Order dibatalkan.'
    }[order.status] || order.status;

    var pricing = order.pricing || null;
    detail.innerHTML = [
      '<div class="kv">',
      '<div>Order ID</div><div><b>' + escapeHtml(order.orderId) + '</b></div>',
      '<div>Email</div><div><b>' + escapeHtml(order.email || '-') + '</b></div>',
      '<div>Plan</div><div><b>' + escapeHtml(order.plan && order.plan.name ? order.plan.name : order.planKey) + '</b></div>',
      '<div>Mode order</div><div><b>' + escapeHtml(order.orderMode) + '</b></div>',
      '<div>Mode apply</div><div><b>' + escapeHtml(order.purchaseMode) + '</b></div>',
      (pricing && Number(pricing.discountAmount || 0) > 0) ? '<div>Harga normal</div><div><b>' + formatRupiah(pricing.originalAmount || order.amount) + '</b></div>' : '',
      (pricing && Number(pricing.discountAmount || 0) > 0) ? '<div>Promo redeem</div><div><b>' + escapeHtml(String(pricing.percentOff || 0)) + '% · ' + escapeHtml(pricing.redeemCode || '-') + '</b></div>' : '',
      '<div>Total</div><div><b>' + formatRupiah(order.amount) + '</b></div>',
      '<div>Status</div><div><b>' + escapeHtml(order.status) + '</b></div>',
      '</div>',
      '<div class="status-panel" style="margin-top:18px">' + escapeHtml(statusText) + '</div>',
      order.applyResult ? (
        '<div class="done-box" style="margin-top:18px">' +
          '<b>Hasil aktivasi</b><br />' +
          'Plan aktif: <b>' + escapeHtml(order.applyResult.nextPlanKey || '-') + '</b><br />' +
          'Mode: <b>' + escapeHtml(order.applyResult.mode || '-') + '</b><br />' +
          'Kuota baru: <b>' + escapeHtml(String(order.applyResult.quotaLimit || 0)) + '</b><br />' +
          'Expired: <b>' + escapeHtml(order.applyResult.expiresAt || '-') + '</b>' +
        '</div>'
      ) : ''
    ].join('');

    var paymentArea = document.getElementById('paymentArea');
    var payment = order.payment || null;
    if (!paymentArea) return;

    if (order.orderMode === 'manual') {
      paymentArea.innerHTML = [
        '<div class="kv">',
        '<div>Metode</div><div><b>Manual Chat Owner</b></div>',
        (pricing && Number(pricing.discountAmount || 0) > 0) ? '<div>Harga normal</div><div><b>' + formatRupiah(pricing.originalAmount || order.amount) + '</b></div>' : '',
        (pricing && Number(pricing.discountAmount || 0) > 0) ? '<div>Promo redeem</div><div><b>' + escapeHtml(String(pricing.percentOff || 0)) + '% · ' + escapeHtml(pricing.redeemCode || '-') + '</b></div>' : '',
        '<div>Total</div><div><b>' + formatRupiah(order.amount) + '</b></div>',
        '<div>WhatsApp</div><div><b>' + escapeHtml(order.manualWhatsappUrl || '-') + '</b></div>',
        '</div>',
        '<div class="status-panel" style="margin-top:18px">Klik tombol di bawah untuk lanjut ke owner. Setelah owner mengonfirmasi pembayaran dari dashboard, status order akan berubah menjadi DONE.</div>',
        order.manualWhatsappUrl ? '<div style="margin-top:18px"><a class="btn-order primary" style="text-decoration:none;display:inline-flex;align-items:center" target="_blank" rel="noopener" href="' + escapeHtml(order.manualWhatsappUrl) + '"><i class="fa fa-whatsapp" style="margin-right:8px"></i>Chat owner sekarang</a></div>' : ''
      ].join('');
    } else {
      paymentArea.innerHTML = [
        '<div class="kv">',
        '<div>Provider</div><div><b>' + escapeHtml(order.paymentProvider || 'pakasir') + '</b></div>',
        '<div>Metode</div><div><b>' + escapeHtml(order.paymentMethod || '-') + '</b></div>',
        (pricing && Number(pricing.discountAmount || 0) > 0) ? '<div>Harga normal</div><div><b>' + formatRupiah(pricing.originalAmount || order.amount) + '</b></div>' : '',
        (pricing && Number(pricing.discountAmount || 0) > 0) ? '<div>Promo redeem</div><div><b>' + escapeHtml(String(pricing.percentOff || 0)) + '% · ' + escapeHtml(pricing.redeemCode || '-') + '</b></div>' : '',
        '<div>Total</div><div><b>' + formatRupiah(payment && payment.totalPayment ? payment.totalPayment : order.amount) + '</b></div>',
        '<div>Status provider</div><div><b>' + escapeHtml(order.providerStatus && order.providerStatus.status ? order.providerStatus.status : '-') + '</b></div>',
        '<div>Kadaluarsa</div><div><b>' + escapeHtml(payment && payment.expiredAt ? payment.expiredAt : '-') + '</b></div>',
        '</div>',
        '<div class="qris-box"><div id="qrisHolder"></div></div>',
        '<div class="countdown-box">Batas pembayaran: <b id="countdownText">05:00</b></div>',
        '<p class="muted">Scan QRIS di atas dari e-wallet / m-banking Anda. Jika pembayaran berhasil, halaman ini akan berubah otomatis saat dicek ulang.</p>'
      ].join('');
      setQrCode(payment && payment.paymentNumber ? payment.paymentNumber : '');
      startCountdown(order);
    }

    var cancelBtn = document.getElementById('cancelBtn');
    var checkBtn = document.getElementById('checkBtn');
    if (cancelBtn) cancelBtn.style.display = ['DONE', 'CANCELLED'].indexOf(order.status) !== -1 ? 'none' : 'inline-flex';
    if (checkBtn) checkBtn.style.display = order.orderMode === 'auto' && order.status !== 'DONE' && order.status !== 'CANCELLED' ? 'inline-flex' : 'none';

    if (order.status === 'DONE') {
      showSuccessPopup(order);
    }
    if (order.status === 'CANCELLED' && order.orderMode === 'auto') {
      setTimeout(goBackToOrigin, 1200);
    }
  }

  async function loadOrder(forceCheck) {
    if (!orderId) {
      document.getElementById('orderDetail').innerHTML = '<div class="status-panel">Order ID tidak ditemukan.</div>';
      document.getElementById('paymentArea').innerHTML = '<div class="status-panel">Order ID tidak ditemukan.</div>';
      return;
    }
    var path = apiBase + '/api/purchase/orders/' + encodeURIComponent(orderId) + (forceCheck ? '?sync=1' : '?sync=1');
    var res = await fetch(path, { credentials: 'include', headers: authHeaders() });
    var json = await res.json();
    if (!res.ok) throw new Error(json && json.message ? json.message : 'Gagal memuat order');
    renderOrder(json.order);
  }

  async function cancelOrder() {
    if (!currentOrder) return;
    if (!window.confirm('Batalkan order ini?')) return;
    var res = await fetch(apiBase + '/api/purchase/orders/' + encodeURIComponent(orderId) + '/cancel', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders()
    });
    var json = await res.json();
    if (!res.ok) {
      alert(json && json.message ? json.message : 'Gagal membatalkan order');
      return;
    }
    renderOrder(json.order);
    setTimeout(goBackToOrigin, 500);
  }

  async function checkPayment() {
    var res = await fetch(apiBase + '/api/purchase/orders/' + encodeURIComponent(orderId) + '/check', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders()
    });
    var json = await res.json();
    if (!res.ok) {
      alert(json && json.message ? json.message : 'Gagal cek pembayaran');
      return;
    }
    renderOrder(json.order);
  }

  function setupAutoRefresh() {
    if (timer) clearInterval(timer);
    timer = setInterval(function () {
      if (!currentOrder) return;
      if (['DONE', 'CANCELLED'].indexOf(currentOrder.status) !== -1) return;
      loadOrder(true).catch(function () {});
    }, 5000);
  }

  document.addEventListener('DOMContentLoaded', function () {
    setTheme((function(){ try { return localStorage.getItem('jg-theme') || 'dark'; } catch (e) { return 'dark'; } })());
    var themeBtn = document.getElementById('themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || 'dark';
      setTheme(cur === 'dark' ? 'light' : 'dark');
    });

    document.getElementById('refreshBtn').addEventListener('click', function () {
      loadOrder(true).catch(function (e) { alert(e.message || String(e)); });
    });
    document.getElementById('checkBtn').addEventListener('click', function () {
      checkPayment().catch(function (e) { alert(e.message || String(e)); });
    });
    document.getElementById('cancelBtn').addEventListener('click', function () {
      cancelOrder().catch(function (e) { alert(e.message || String(e)); });
    });
    loadOrder(true).catch(function (e) {
      document.getElementById('orderDetail').innerHTML = '<div class="status-panel">' + escapeHtml(e.message || String(e)) + '</div>';
      document.getElementById('paymentArea').innerHTML = '<div class="status-panel">Gagal memuat payment detail.</div>';
    });
    setupAutoRefresh();
  });
})();
