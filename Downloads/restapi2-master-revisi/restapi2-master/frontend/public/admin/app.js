const $ = (id) => document.getElementById(id);

let cachedKeys = [];
let cachedFeatures = [];
let editingId = null;
let accessOrderCache = [];
let accessKeySettingsCache = null;
let announcementSettingsCache = null;
let announcementAdminCache = [];
let changelogAdminCache = [];
let redeemCodeCache = [];
const ACCESS_ORDER_HIDDEN_KEY = "jg-admin-access-order-hidden";
const ACCESS_ORDER_PENDING_KEY = "jg-admin-access-order-pending";
let hiddenAccessOrderIds = [];
let pendingAccessOrderDismissals = {};
const accessOrderHideTimers = new Map();

function getToken() {
  return localStorage.getItem("admin_token");
}

function setToken(t) {
  if (t) localStorage.setItem("admin_token", t);
  else localStorage.removeItem("admin_token");
}

async function api(path, opts = {}) {
  const token = getToken();
  const headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
  if (token) headers["Authorization"] = "Bearer " + token;

  const BASE = (window.API_BASE || "").replace(/\/$/, "");
  const url = path.startsWith("http") ? path : `${BASE}${path}`;

  const r = await fetch(url, Object.assign({}, opts, { headers }));
  const j = await r.json().catch(() => ({}));

  if (!r.ok || j.status === false) {
    const msg = j.message || `Request failed (${r.status})`;
    throw new Error(msg);
  }
  return j;
}

function setMessageBox(id, text, kind = "ok") {
  const el = $(id);
  if (!el) return;

  el.style.display = "block";
  el.textContent = text;
  el.style.borderColor = kind === "err" ? "rgba(239,68,68,.25)" : "rgba(34,197,94,.25)";
  el.style.background = kind === "err" ? "rgba(239,68,68,.08)" : "rgba(34,197,94,.08)";
}

function setText(id, text) {
  const el = $(id);
  if (!el) return;
  el.textContent = text == null ? '' : String(text);
}

function showMsg(text, kind = "ok") {
  setMessageBox("msg", text, kind);
  setMessageBox("accessMsg", text, kind);
}

function showFeatureMsg(text, kind = "ok") {
  setMessageBox("featureMsg", text, kind);
}

function fmtDate(s) {
  if (!s) return "-";
  try {
    return new Date(s).toLocaleString("id-ID", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    }).replace(/\./g, ':');
  } catch {
    return String(s);
  }
}

function formatDaysRemaining(days) {
  if (days === null || days === undefined || days === "") return "-";
  if (Number(days) < 0) return "Expired";
  return `${days} hari`;
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function readStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStoredJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function formatRupiah(value) {
  return 'Rp ' + Number(value || 0).toLocaleString('id-ID');
}

function normalizeAccessOrderId(order) {
  return String(order?.orderId || order?.id || '').trim();
}

function normalizeAccessOrderStatus(order) {
  return String(order?.status || '').trim().toUpperCase();
}

function persistAccessOrderState() {
  writeStoredJson(ACCESS_ORDER_HIDDEN_KEY, hiddenAccessOrderIds);
  writeStoredJson(ACCESS_ORDER_PENDING_KEY, pendingAccessOrderDismissals);
}

function updateAccessKeySummary() {
  const activeOrders = Array.isArray(accessOrderCache)
    ? accessOrderCache.filter((order) => {
        const orderId = normalizeAccessOrderId(order);
        if (!orderId) return false;
        if (hiddenAccessOrderIds.includes(orderId)) return false;
        if (pendingAccessOrderDismissals[orderId]) return true;
        return !['DONE', 'REJECTED', 'CANCELLED'].includes(normalizeAccessOrderStatus(order));
      })
    : [];

  if ($('accessStatPrice')) $('accessStatPrice').textContent = formatRupiah(accessKeySettingsCache?.unitPrice || 0);
  if ($('accessStatManual')) $('accessStatManual').textContent = accessKeySettingsCache?.manualPaymentEnabled ? 'Aktif' : 'Nonaktif';
  if ($('accessStatPending')) $('accessStatPending').textContent = String(activeOrders.length);
}

function finalizeAccessOrderHide(orderId, rerender = true) {
  if (!orderId) return;
  delete pendingAccessOrderDismissals[orderId];
  if (!hiddenAccessOrderIds.includes(orderId)) hiddenAccessOrderIds.unshift(orderId);
  const existingTimer = accessOrderHideTimers.get(orderId);
  if (existingTimer) clearTimeout(existingTimer);
  accessOrderHideTimers.delete(orderId);
  persistAccessOrderState();
  if (rerender) applyAccessOrderSearch();
}

function cleanupExpiredAccessOrderHides() {
  const now = Date.now();
  Object.keys(pendingAccessOrderDismissals).forEach((orderId) => {
    const meta = pendingAccessOrderDismissals[orderId];
    if (!meta || !Number(meta.hideAt)) {
      delete pendingAccessOrderDismissals[orderId];
      return;
    }
    if (Number(meta.hideAt) <= now) finalizeAccessOrderHide(orderId, false);
  });
  persistAccessOrderState();
}

function scheduleAccessOrderHide(order) {
  const orderId = normalizeAccessOrderId(order);
  if (!orderId) return;
  const existingTimer = accessOrderHideTimers.get(orderId);
  if (existingTimer) clearTimeout(existingTimer);

  pendingAccessOrderDismissals[orderId] = {
    hideAt: Date.now() + 30000,
    status: normalizeAccessOrderStatus(order)
  };
  persistAccessOrderState();

  const timer = setTimeout(() => finalizeAccessOrderHide(orderId), 30000);
  accessOrderHideTimers.set(orderId, timer);
}

function restoreAccessOrderHideTimers() {
  hiddenAccessOrderIds = Array.isArray(readStoredJson(ACCESS_ORDER_HIDDEN_KEY, [])) ? readStoredJson(ACCESS_ORDER_HIDDEN_KEY, []) : [];
  pendingAccessOrderDismissals = readStoredJson(ACCESS_ORDER_PENDING_KEY, {});
  cleanupExpiredAccessOrderHides();
  Object.keys(pendingAccessOrderDismissals).forEach((orderId) => {
    const meta = pendingAccessOrderDismissals[orderId];
    const remaining = Math.max(0, Number(meta?.hideAt || 0) - Date.now());
    const timer = setTimeout(() => finalizeAccessOrderHide(orderId), remaining || 1);
    accessOrderHideTimers.set(orderId, timer);
  });
}

function logoutAdmin() {
  setToken(null);
  window.location.href = "/admin-login";
}

function openEditModal(keyObj) {
  if (!keyObj) return;
  const keyId = keyObj.id ?? keyObj._id ?? keyObj.keyId ?? "";
  if (!keyId) {
    showMsg("ID key tidak ditemukan", "err");
    return;
  }
  window.location.href = `/dashboard/edit?id=${encodeURIComponent(keyId)}`;
}

function openUpgradePage(keyObj) {
  if (!keyObj) return;
  const keyId = keyObj.id ?? keyObj._id ?? keyObj.keyId ?? "";
  if (!keyId) {
    showMsg("ID key tidak ditemukan", "err");
    return;
  }
  window.location.href = `/dashboard/upgrade?id=${encodeURIComponent(keyId)}`;
}

function closeEditModal() {
  editingId = null;
}

async function saveEditModal() {
  throw new Error("Edit popup sudah dinonaktifkan. Gunakan halaman edit form.");
}

function buildRow(k) {
  const name = escapeHtml(k.name || "-");
  const key = escapeHtml(k.key ?? k.apikey ?? k.apiKey ?? "-");
  const used = escapeHtml(String(k.quotaUsed ?? 0));
  const lim = escapeHtml(String(k.quotaLimit ?? "∞"));
  const expMain = escapeHtml(k.expiresAt ? fmtDate(k.expiresAt) : "-");
  const expSub = escapeHtml(formatDaysRemaining(k.daysRemaining));
  const last = escapeHtml(k.lastUsedAt ? fmtDate(k.lastUsedAt) : "-");
  const id = escapeHtml(k.id ?? k._id ?? k.keyId ?? "");
  const userLine = k.userEmail
    ? `<div class="name-sub">${escapeHtml(k.userName || k.userEmail.split('@')[0])} • ${escapeHtml(k.userEmail)}</div>`
    : '<div class="name-sub">API key umum</div>';
  const planLine = k.currentPlanName
    ? `<div class="name-sub"><i class="fa ${escapeHtml(k.currentPlanIcon || 'fa-leaf')}"></i> ${escapeHtml(k.currentPlanName)}</div>`
    : '';
  const statusBadge = k.enabled
    ? '<span class="badge on"><i class="fa fa-circle-check"></i> enabled</span>'
    : '<span class="badge off"><i class="fa fa-circle-xmark"></i> disabled</span>';

  const toggleText = k.enabled ? "Disable" : "Enable";
  const toggleIcon = k.enabled ? "fa-ban" : "fa-circle-check";

  return `
    <tr>
      <td data-label="Fitur">
        <div class="name-cell">
          <div class="name-main">${name}</div>
          <div class="name-sub">ID: ${id}</div>${userLine}${planLine}
        </div>
      </td>

      <td data-label="API Key">
        <div class="mono-wrap">
          <code>${key}</code>
        </div>
      </td>

      <td data-label="Status">${statusBadge}</td>

      <td data-label="Used / Limit">
        <div class="meta-stack">
          <div class="usage-box">
            <span>${used}</span>
            <span>/</span>
            <span>${lim}</span>
          </div>
          <div class="meta-sub">Pemakaian / batas total</div>
        </div>
      </td>

      <td data-label="Expired">
        <div class="meta-stack">
          <div class="meta-main">${expMain}</div>
          <div class="meta-sub">Sisa: ${expSub}</div>
        </div>
      </td>

      <td data-label="Last used">
        <div class="meta-stack">
          <div class="meta-main">${last}</div>
          <div class="meta-sub">Aktivitas terakhir</div>
        </div>
      </td>

      <td data-label="Aksi">
        <div class="actions">
          <button class="btn2 sm" data-act="edit" data-id="${id}">
            <i class="fa fa-pen"></i>
            Edit
          </button>

          <button class="btn2 sm" data-act="upgrade" data-id="${id}">
            <i class="fa fa-arrow-trend-up"></i>
            Upgrade
          </button>

          <button class="btn2 sm" data-act="toggle" data-id="${id}">
            <i class="fa ${toggleIcon}"></i>
            ${toggleText}
          </button>

          <button class="btn2 sm danger" data-act="delete" data-id="${id}">
            <i class="fa fa-trash"></i>
            Delete
          </button>
        </div>
      </td>
    </tr>
  `;
}

function render(list) {
  const tb = $("tbody");
  if (!tb) return;

  if (!Array.isArray(list) || !list.length) {
    tb.innerHTML = `
      <tr>
        <td colspan="7" class="empty-state">Tidak ada data yang cocok.</td>
      </tr>
    `;
    updateStats([]);
    return;
  }

  tb.innerHTML = list.map(buildRow).join("");

  tb.querySelectorAll("button[data-act]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const act = btn.getAttribute("data-act");
      const id = btn.getAttribute("data-id");

      try {
        if (act === "edit") {
          const cur = cachedKeys.find((x) => String(x.id ?? x._id ?? x.keyId ?? "") === String(id));
          if (!cur) throw new Error("Data key tidak ditemukan");
          openEditModal(cur);
          return;
        }

        if (act === "upgrade") {
          const cur = cachedKeys.find((x) => String(x.id ?? x._id ?? x.keyId ?? "") === String(id));
          if (!cur) throw new Error("Data key tidak ditemukan");
          if (!cur.userId) throw new Error("Upgrade hanya tersedia untuk akun user");
          openUpgradePage(cur);
          return;
        }

        if (act === "toggle") {
          const cur = cachedKeys.find((x) => String(x.id ?? x._id ?? x.keyId ?? "") === String(id));
          if (!cur) throw new Error("Data key tidak ditemukan");

          await api(`/admin/apikeys/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ enabled: !cur.enabled })
          });

          await refresh();
          showMsg(`Status API key berhasil diubah`, "ok");
          return;
        }

        if (act === "delete") {
          if (!confirm("Hapus API key ini?")) return;

          await api(`/admin/apikeys/${id}`, { method: "DELETE" });
          await refresh();
          showMsg("API key berhasil dihapus", "ok");
        }
      } catch (e) {
        showMsg(e.message || "Terjadi kesalahan", "err");
      }
    });
  });

  updateStats(list);
}



async function loadAccessKeySettings() {
  try {
    const j = await api('/admin/access-key/settings');
    const s = j.settings || {};
    accessKeySettingsCache = s;
    if ($('akUnitPrice')) $('akUnitPrice').value = Number(s.unitPrice || 0);
    if ($('akManualWa')) $('akManualWa').value = s.manualWhatsappNumber || '';
    if ($('akManualEnabled')) $('akManualEnabled').value = String(!!s.manualPaymentEnabled);
    if ($('akDescription')) $('akDescription').value = s.description || '';
    updateAccessKeySummary();
  } catch (e) {
    showMsg(e.message || 'Gagal load setting access key', 'err');
  }
}

function getFilteredAccessOrders() {
  cleanupExpiredAccessOrderHides();
  const query = String($('accessOrderSearch')?.value || '').trim().toLowerCase();

  return (Array.isArray(accessOrderCache) ? accessOrderCache : []).filter((order) => {
    const orderId = normalizeAccessOrderId(order);
    const status = normalizeAccessOrderStatus(order);
    const isPendingHide = !!pendingAccessOrderDismissals[orderId];

    if (hiddenAccessOrderIds.includes(orderId)) return false;
    if (!isPendingHide && ['DONE', 'REJECTED', 'CANCELLED'].includes(status)) return false;

    if (!query) return true;
    const haystack = [
      order.orderId,
      order.accessKeyName,
      order.email,
      order.accessKeyValue,
      order.status,
      order.notes
    ].map((value) => String(value || '').toLowerCase()).join(' ');

    return haystack.includes(query);
  });
}

function renderAccessOrders(list) {
  accessOrderCache = Array.isArray(list) ? list : [];
  const tb = $('accessOrderTbody');
  if (!tb) return;

  const filtered = getFilteredAccessOrders();
  updateAccessKeySummary();

  if (!filtered.length) {
    tb.innerHTML = '<tr><td colspan="6" class="empty-state">Tidak ada order access key yang perlu diproses.</td></tr>';
    return;
  }

  tb.innerHTML = filtered.map(function(o){
    const orderId = normalizeAccessOrderId(o);
    const status = normalizeAccessOrderStatus(o);
    const pendingHide = pendingAccessOrderDismissals[orderId];
    const statusClass = status === 'DONE' ? 'ok' : (status === 'REJECTED' || status === 'CANCELLED' ? 'err' : 'info');
    const accessKeyPreview = escapeHtml((o.accessKeyValue || (o.result && o.result.applied && o.result.applied.accessKeyValue) || 'random saat approve'));
    const orderMeta = pendingHide
      ? '<div class="order-countdown">Status final. Baris ini akan hilang otomatis 30 detik setelah tombol dipencet.</div>'
      : '<div class="order-countdown">Approval hanya menampilkan order yang masih aktif.</div>';
    const actionHtml = pendingHide
      ? '<div class="order-action-state">' +
          '<span class="status-pill ' + statusClass + '"><i class="fa ' + (status === 'DONE' ? 'fa-circle-check' : 'fa-circle-xmark') + '"></i> ' + escapeHtml(status) + '</span>' +
          orderMeta +
        '</div>'
      : '<div class="actions">' +
          '<button class="btn2 sm" data-ak-act="confirm" data-id="' + escapeHtml(orderId) + '"><i class="fa fa-circle-check"></i> Confirm</button>' +
          '<button class="btn2 sm danger" data-ak-act="reject" data-id="' + escapeHtml(orderId) + '"><i class="fa fa-xmark"></i> Reject</button>' +
        '</div>';

    return '<tr>' +
      '<td data-label="Order"><div class="name-cell"><div class="name-main">' + escapeHtml(orderId || '-') + '</div><div class="name-sub">' + escapeHtml(o.accessKeyName || '-') + '</div></div></td>' +
      '<td data-label="User"><div class="name-cell"><div class="name-main">' + escapeHtml(o.email || '-') + '</div><div class="mono-wrap"><code>' + accessKeyPreview + '</code></div></div></td>' +
      '<td data-label="Qty">' + escapeHtml(String(o.qty || 0)) + '</td>' +
      '<td data-label="Total">' + formatRupiah(o.amount || 0) + '</td>' +
      '<td data-label="Status"><span class="status-pill ' + statusClass + '"><i class="fa ' + (status === 'DONE' ? 'fa-circle-check' : status === 'REJECTED' || status === 'CANCELLED' ? 'fa-circle-xmark' : 'fa-clock') + '"></i> ' + escapeHtml(status || '-') + '</span></td>' +
      '<td data-label="Aksi">' + actionHtml + '</td>' +
    '</tr>';
  }).join('');

  tb.querySelectorAll('button[data-ak-act]').forEach(function(btn){
    btn.addEventListener('click', async function(){
      const orderId = btn.getAttribute('data-id');
      const act = btn.getAttribute('data-ak-act');
      const rowButtons = btn.parentElement ? Array.from(btn.parentElement.querySelectorAll('button')) : [btn];
      rowButtons.forEach((el) => { el.disabled = true; });
      try {
        const note = prompt(act === 'confirm' ? 'Catatan approval (opsional):' : 'Alasan reject (opsional):', '') || '';
        const j = await api('/admin/access-key/orders/' + encodeURIComponent(orderId) + '/' + (act === 'confirm' ? 'confirm' : 'reject'), {
          method: 'POST',
          body: JSON.stringify({ note })
        });
        const updatedOrder = j.order || { orderId, status: act === 'confirm' ? 'DONE' : 'REJECTED' };
        scheduleAccessOrderHide(updatedOrder);
        await loadAccessOrders();
        showMsg('Order access key berhasil di-' + (act === 'confirm' ? 'confirm' : 'reject') + '. Baris akan hilang otomatis dalam 30 detik.', 'ok');
      } catch (e) {
        rowButtons.forEach((el) => { el.disabled = false; });
        showMsg(e.message || 'Aksi order access key gagal', 'err');
      }
    });
  });
}

function applyAccessOrderSearch() {
  renderAccessOrders(accessOrderCache);
}

async function loadAccessOrders() {
  try {
    const j = await api('/admin/access-key/orders');
    accessOrderCache = j.orders || [];
    renderAccessOrders(accessOrderCache);
  } catch (e) {
    showMsg(e.message || 'Gagal load order access key', 'err');
  }
}

function updateStats(list) {
  const total = Array.isArray(list) ? list.length : 0;
  const enabled = Array.isArray(list) ? list.filter((x) => !!x.enabled).length : 0;
  const disabled = total - enabled;

  if ($("statTotal")) $("statTotal").textContent = total;
  if ($("statEnabled")) $("statEnabled").textContent = enabled;
  if ($("statDisabled")) $("statDisabled").textContent = disabled;
  if ($("loadedBadge")) $("loadedBadge").textContent = total;
}

async function refresh() {
  const btn = $("btnRefresh");
  const topBtn = $("btnRefreshTop");

  const old1 = btn ? btn.innerHTML : "";
  const old2 = topBtn ? topBtn.innerHTML : "";

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Loading...';
  }

  if (topBtn) {
    topBtn.disabled = true;
    topBtn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Refreshing...';
  }

  try {
    const j = await api("/admin/apikeys");
    cachedKeys = j.keys || [];
    applySearch();
    showMsg(`Loaded ${cachedKeys.length} keys`, "ok");
  } catch (e) {
    showMsg(e.message || "Gagal load data", "err");

    if ((e.message || "").toLowerCase().includes("unauthorized") || /invalid token|jwt|token/i.test(e.message || "")) {
      logoutAdmin();
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = old1 || '<i class="fa fa-rotate-right"></i> Refresh';
    }
    if (topBtn) {
      topBtn.disabled = false;
      topBtn.innerHTML = old2 || '<i class="fa fa-rotate-right"></i> Refresh Data';
    }
  }
}

async function exportCsv() {
  const token = getToken();
  if (!token) throw new Error("Token admin tidak ditemukan, silakan login ulang.");

  const btn = $("btnExportCsv");
  const old = btn ? btn.innerHTML : "";

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Exporting...';
  }

  try {
    const r = await fetch((window.API_BASE || "") + "/admin/export-users", {
      headers: {
        Authorization: "Bearer " + token
      }
    });

    if (!r.ok) {
      let j = null;
      try {
        j = await r.json();
      } catch (_) {}
      throw new Error(j?.message || `Export gagal (${r.status})`);
    }

    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = "users.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = old || '<i class="fa fa-file-csv"></i> Export CSV';
    }
  }
}

function applySearch() {
  const q = ($("searchInput")?.value || "").toLowerCase().trim();

  const list = !q
    ? cachedKeys
    : cachedKeys.filter((k) =>
        String(k.name || "").toLowerCase().includes(q) ||
        String(k.userEmail || "").toLowerCase().includes(q) ||
        String(k.userName || "").toLowerCase().includes(q) ||
        String(k.key || k.apikey || k.apiKey || "").toLowerCase().includes(q)
      );

  render(list);
}

async function createKey() {
  const name = ($("inName")?.value || "").trim();
  const quotaLimit = ($("inQuota")?.value || "").trim();
  const daysActive = ($("inDays")?.value || "").trim();
  const limitPerMinute = ($("inMinute")?.value || "").trim();
  const customKey = ($("inCustom")?.value || "").trim();

  if (!name) return showMsg("Nama wajib diisi", "err");
  if (!quotaLimit) return showMsg("Limit wajib diisi", "err");
  if (!daysActive) return showMsg("Jumlah hari wajib diisi", "err");

  const body = {
    name,
    quotaLimit: Number(quotaLimit),
    daysActive: Number(daysActive),
    limitPerMinute: limitPerMinute ? Number(limitPerMinute) : null,
    customKey: customKey || null
  };

  const btn = $("btnCreate");
  const old = btn ? btn.innerHTML : "";

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Creating...';
  }

  try {
    const j = await api("/admin/apikeys", {
      method: "POST",
      body: JSON.stringify(body)
    });

    showMsg(`Created: ${j.apikey?.key || "API key baru berhasil dibuat"}`, "ok");

    if ($("inName")) $("inName").value = "";
    if ($("inQuota")) $("inQuota").value = "";
    if ($("inDays")) $("inDays").value = "";
    if ($("inMinute")) $("inMinute").value = "";
    if ($("inCustom")) $("inCustom").value = "";

    await refresh();
  } catch (e) {
    showMsg(e.message || "Gagal membuat API key", "err");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = old || '<i class="fa fa-plus"></i> Create Key';
    }
  }
}

function buildFeatureRow(feature) {
  const endpoint = escapeHtml(feature.endpoint || "-");
  const name = escapeHtml(feature.name || "-");
  const category = escapeHtml(feature.category || "-");
  const method = escapeHtml(feature.method || "GET");
  const description = escapeHtml(feature.description || "-");
  const updated = escapeHtml(feature.updatedAt ? fmtDate(feature.updatedAt) : "-");
  const statusClass = feature.enabled ? "active" : "disabled";
  const statusLabel = feature.enabled ? "aktif" : "disable";
  const btnLabel = feature.enabled ? "Disable" : "Aktifkan";
  const btnIcon = feature.enabled ? "fa-toggle-off" : "fa-toggle-on";
  const exclusiveClass = feature.exclusive ? "exclusive" : "regular";
  const exclusiveLabel = feature.exclusive ? "eksklusif" : "regular";
  const exclusiveBtnLabel = feature.exclusive ? "Jadikan Regular" : "Jadikan Eksklusif";
  const exclusiveBtnIcon = feature.exclusive ? "fa-key" : "fa-gem";
  const encodedEndpoint = encodeURIComponent(feature.endpoint || "");

  return `
    <tr>
      <td data-label="Nama">
        <div class="name-cell">
          <div class="name-main">${name}</div>
          <div class="name-sub">Kategori: ${category}</div>
          <div class="feature-meta">${description}</div>
        </div>
      </td>
      <td data-label="Endpoint">
        <div class="feature-endpoint">
          <div class="feature-meta">${method}</div>
          <code>${endpoint}</code>
        </div>
      </td>
      <td data-label="Status">
        <span class="feature-badge ${statusClass}"><i class="fa ${feature.enabled ? "fa-circle-check" : "fa-circle-xmark"}"></i>${statusLabel}</span>
      </td>
      <td data-label="Akses">
        <span class="feature-badge ${exclusiveClass}"><i class="fa ${feature.exclusive ? "fa-gem" : "fa-key"}"></i>${exclusiveLabel}</span>
      </td>
      <td data-label="Updated">${updated}</td>
      <td data-label="Aksi">
        <div class="feature-actions">
          <button class="btn2 sm ${feature.enabled ? "" : "primary"}" data-feature-toggle="${encodedEndpoint}" data-next-enabled="${feature.enabled ? "0" : "1"}">
            <i class="fa ${btnIcon}"></i>
            ${btnLabel}
          </button>
          <button class="btn2 sm ${feature.exclusive ? "gold" : ""}" data-feature-exclusive-toggle="${encodedEndpoint}" data-next-exclusive="${feature.exclusive ? "0" : "1"}">
            <i class="fa ${exclusiveBtnIcon}"></i>
            ${exclusiveBtnLabel}
          </button>
        </div>
      </td>
    </tr>
  `;
}

function updateFeatureStats(list) {
  const total = Array.isArray(list) ? list.length : 0;
  const active = Array.isArray(list) ? list.filter((item) => item.enabled).length : 0;
  const disabled = total - active;
  const exclusive = Array.isArray(list) ? list.filter((item) => item.exclusive).length : 0;

  if ($("featTotal")) $("featTotal").textContent = total;
  if ($("featActive")) $("featActive").textContent = active;
  if ($("featDisabled")) $("featDisabled").textContent = disabled;
  if ($("featExclusive")) $("featExclusive").textContent = exclusive;
  if ($("featureLoadedBadge")) $("featureLoadedBadge").textContent = total;
}

function renderFeatureList(list) {
  const tb = $("featureTbody");
  if (!tb) return;

  if (!Array.isArray(list) || !list.length) {
    tb.innerHTML = '<tr><td colspan="6" class="empty-state">Tidak ada fitur yang cocok.</td></tr>';
    updateFeatureStats([]);
    return;
  }

  tb.innerHTML = list.map(buildFeatureRow).join("");
  updateFeatureStats(list);

  tb.querySelectorAll("button[data-feature-toggle]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const endpoint = decodeURIComponent(btn.getAttribute("data-feature-toggle") || "");
      const nextEnabled = btn.getAttribute("data-next-enabled") === "1";
      const current = cachedFeatures.find((item) => String(item.endpoint) === String(endpoint));
      if (!current) {
        showFeatureMsg("Data fitur tidak ditemukan", "err");
        return;
      }

      const old = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Menyimpan...';

      try {
        await api("/admin/features", {
          method: "PATCH",
          body: JSON.stringify({
            endpoint,
            enabled: nextEnabled,
            maintenanceMessage: current.maintenanceMessage || "Fitur sedang dimatikan, kemungkinan sedang maintenance."
          })
        });
        await refreshFeatures();
        showFeatureMsg(nextEnabled ? "Fitur berhasil diaktifkan" : "Fitur berhasil dinonaktifkan", "ok");
      } catch (e) {
        showFeatureMsg(e.message || "Gagal menyimpan status fitur", "err");
      } finally {
        btn.disabled = false;
        btn.innerHTML = old;
      }
    });
  });

  tb.querySelectorAll("button[data-feature-exclusive-toggle]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const endpoint = decodeURIComponent(btn.getAttribute("data-feature-exclusive-toggle") || "");
      const nextExclusive = btn.getAttribute("data-next-exclusive") === "1";
      const current = cachedFeatures.find((item) => String(item.endpoint) === String(endpoint));
      if (!current) {
        showFeatureMsg("Data fitur tidak ditemukan", "err");
        return;
      }

      const old = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Menyimpan...';

      try {
        await api("/admin/features", {
          method: "PATCH",
          body: JSON.stringify({
            endpoint,
            exclusive: nextExclusive,
            enabled: current.enabled,
            maintenanceMessage: current.maintenanceMessage || "Fitur sedang dimatikan, kemungkinan sedang maintenance."
          })
        });
        await refreshFeatures();
        showFeatureMsg(nextExclusive ? "Fitur berhasil dijadikan eksklusif" : "Fitur kembali jadi regular", "ok");
      } catch (e) {
        showFeatureMsg(e.message || "Gagal menyimpan status eksklusif fitur", "err");
      } finally {
        btn.disabled = false;
        btn.innerHTML = old;
      }
    });
  });
}

function applyFeatureSearch() {
  const q = ($("featureSearch")?.value || "").toLowerCase().trim();
  const list = !q
    ? cachedFeatures
    : cachedFeatures.filter((item) =>
        String(item.name || "").toLowerCase().includes(q) ||
        String(item.category || "").toLowerCase().includes(q) ||
        String(item.endpoint || "").toLowerCase().includes(q)
      );
  renderFeatureList(list);
}

async function refreshFeatures() {
  const btn = $("btnRefreshFeatures");
  const old = btn ? btn.innerHTML : "";
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Loading...';
  }

  try {
    const j = await api("/admin/features");
    cachedFeatures = Array.isArray(j.features) ? j.features : [];
    applyFeatureSearch();
  } catch (e) {
    showFeatureMsg(e.message || "Gagal memuat data fitur", "err");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = old || '<i class="fa fa-rotate-right"></i> Refresh Fitur';
    }
  }
}

function showSettingsMsg(text, kind = "ok") {
  setMessageBox("settingsMsg", text, kind);
}

function showChangelogMsg(text, kind = "ok") {
  setMessageBox("changelogMsg", text, kind);
}

function getNoticeTagClass(label) {
  const input = String(label || '').trim().toLowerCase();
  if (!input) return 'tag-tone-1';
  if (/(disable|disabled|urgent|darurat|error|down|gangguan)/.test(input)) return 'tag-tone-5';
  if (/(maintenance|pemeliharaan|perbaikan)/.test(input)) return 'tag-tone-3';
  if (/(new|baru|endpoint|release|launch)/.test(input)) return 'tag-tone-4';
  if (/(update|upgrade|improve|improvement|patch)/.test(input)) return 'tag-tone-2';
  if (/(announcement|pengumuman|notice|info|informasi)/.test(input)) return 'tag-tone-1';
  let sum = 0;
  for (let i = 0; i < input.length; i += 1) sum += input.charCodeAt(i);
  return 'tag-tone-' + ((sum % 8) + 1);
}

function renderNoticeLabelDatalist(labels) {
  const list = $("noticeLabelList");
  if (!list) return;
  list.innerHTML = (labels || []).map((label) => `<option value="${escapeHtml(label)}"></option>`).join('');
}

function applyAnnouncementSettingsForm(settings) {
  announcementSettingsCache = settings || null;
  if ($('noticePopupEnabled')) $('noticePopupEnabled').value = (settings?.enabled === false ? 'false' : 'true');
  if ($('noticePopupMax')) $('noticePopupMax').value = String(settings?.maxItems || 5);
  if ($('noticePopupLabels')) $('noticePopupLabels').value = Array.isArray(settings?.labels) ? settings.labels.join(', ') : '';
  renderNoticeLabelDatalist(Array.isArray(settings?.labels) ? settings.labels : []);
}

function renderAnnouncementAdminList(items) {
  const wrap = $('noticeAdminList');
  if (!wrap) return;
  if (!Array.isArray(items) || !items.length) {
    wrap.innerHTML = '<div class="notice-empty">Belum ada pengumuman yang dibuat.</div>';
    return;
  }
  wrap.innerHTML = items.map((item) => {
    const label = escapeHtml(item.label || 'Pengumuman');
    const title = escapeHtml(item.title || 'Pengumuman');
    const content = escapeHtml(item.content || '-');
    const createdAt = fmtDate(item.createdAt);
    const state = item.enabled === false ? 'Nonaktif' : 'Aktif';
    return `
      <div class="notice-admin-item">
        <div class="notice-admin-head">
          <div>
            <div class="notice-admin-meta">
              <span class="notice-pill ${getNoticeTagClass(item.label)}">${label}</span>
              <span>${escapeHtml(state)}</span>
              <span>${escapeHtml(createdAt)}</span>
            </div>
            <h3 class="notice-admin-title">${title}</h3>
          </div>
          <div class="notice-admin-actions">
            <button class="btn2 danger" type="button" data-delete-announcement="${escapeHtml(item.id)}"><i class="fa fa-trash"></i><span>Hapus</span></button>
          </div>
        </div>
        <div class="notice-admin-content">${content}</div>
      </div>`;
  }).join('');

  wrap.querySelectorAll('[data-delete-announcement]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete-announcement');
      if (!id) return;
      try {
        await api(`/admin/notices/${encodeURIComponent(id)}`, { method: 'DELETE' });
        showSettingsMsg('Pengumuman berhasil dihapus', 'ok');
        await loadAdminAnnouncements();
      } catch (e) {
        showSettingsMsg(e.message || 'Gagal menghapus pengumuman', 'err');
      }
    });
  });
}

async function loadAnnouncementSettings() {
  const j = await api('/admin/notices/settings');
  applyAnnouncementSettingsForm(j.settings || {});
  return j.settings || {};
}

async function loadAdminAnnouncements() {
  const j = await api('/admin/notices');
  announcementAdminCache = Array.isArray(j.announcements) ? j.announcements : [];
  applyAnnouncementSettingsForm(j.settings || announcementSettingsCache || {});
  renderAnnouncementAdminList(announcementAdminCache);
  return announcementAdminCache;
}

async function saveAnnouncementSettings() {
  await api('/admin/notices/settings', {
    method: 'PATCH',
    body: JSON.stringify({
      enabled: String($('noticePopupEnabled')?.value || 'true') === 'true',
      maxItems: Number($('noticePopupMax')?.value || 5),
      labels: String($('noticePopupLabels')?.value || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    })
  });
  showSettingsMsg('Setting popup pengumuman berhasil disimpan', 'ok');
  await loadAnnouncementSettings();
}

async function createAnnouncement() {
  await api('/admin/notices', {
    method: 'POST',
    body: JSON.stringify({
      label: $('noticeLabel')?.value || '',
      title: $('noticeTitle')?.value || '',
      content: $('noticeContent')?.value || ''
    })
  });
  if ($('noticeTitle')) $('noticeTitle').value = '';
  if ($('noticeContent')) $('noticeContent').value = '';
  showSettingsMsg('Pengumuman berhasil dibuat', 'ok');
  await loadAdminAnnouncements();
}

function renderChangelogAdminList(items) {
  const wrap = $('changelogAdminList');
  if (!wrap) return;
  if (!Array.isArray(items) || !items.length) {
    wrap.innerHTML = '<div class="notice-empty">Belum ada changelog.</div>';
    return;
  }
  wrap.innerHTML = items.map((item) => {
    const label = escapeHtml(item.label || 'Update');
    const title = escapeHtml(item.title || item.label || 'Changelog');
    const content = escapeHtml(item.content || '-');
    const createdAt = fmtDate(item.createdAt);
    return `
      <div class="notice-admin-item">
        <div class="notice-admin-head">
          <div>
            <div class="notice-admin-meta">
              <span class="notice-pill ${getNoticeTagClass(item.label)}">${label}</span>
              <span>${escapeHtml(createdAt)}</span>
            </div>
            <h3 class="notice-admin-title">${title}</h3>
          </div>
          <div class="notice-admin-actions">
            <button class="btn2 danger" type="button" data-delete-changelog="${escapeHtml(item.id)}"><i class="fa fa-trash"></i><span>Hapus</span></button>
          </div>
        </div>
        <div class="notice-admin-content">${content}</div>
      </div>`;
  }).join('');

  wrap.querySelectorAll('[data-delete-changelog]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete-changelog');
      if (!id) return;
      try {
        await api(`/admin/notices/changelog/list/${encodeURIComponent(id)}`, { method: 'DELETE' });
        showChangelogMsg('Changelog berhasil dihapus', 'ok');
        await loadAdminChangelog();
      } catch (e) {
        showChangelogMsg(e.message || 'Gagal menghapus changelog', 'err');
      }
    });
  });
}

async function loadAdminChangelog() {
  const j = await api('/admin/notices/changelog/list');
  changelogAdminCache = Array.isArray(j.changelogs) ? j.changelogs : [];
  renderChangelogAdminList(changelogAdminCache);
  return changelogAdminCache;
}

async function createChangelogEntry() {
  await api('/admin/notices/changelog/list', {
    method: 'POST',
    body: JSON.stringify({
      label: $('changelogLabel')?.value || 'Update',
      title: $('changelogTitle')?.value || '',
      content: $('changelogContent')?.value || ''
    })
  });
  if ($('changelogTitle')) $('changelogTitle').value = '';
  if ($('changelogContent')) $('changelogContent').value = '';
  showChangelogMsg('Changelog berhasil dibuat', 'ok');
  await loadAdminChangelog();
}



function redeemTargetLabel(value) {
  const target = String(value || 'all').toLowerCase();
  if (target === 'plan') return 'Limit / Plan';
  if (target === 'access_key') return 'Access Key';
  return 'Semua pembelian';
}

function renderRedeemCodeList(items) {
  const wrap = $('redeemCodeList');
  if (!wrap) return;
  if (!Array.isArray(items) || !items.length) {
    wrap.innerHTML = '<div class="settings-empty">Belum ada kode redeem.</div>';
    return;
  }
  wrap.innerHTML = items.map((item) => {
    const expiredText = item.isExpired ? 'Expired' : (item.expiresLabel || 'Tanpa batas waktu');
    const state = item.isActive ? 'Aktif' : 'Nonaktif';
    const tone = item.isActive && !item.isExpired ? 'tag-tone-4' : 'tag-tone-5';
    return `
      <div class="notice-admin-item redeem-code-item">
        <div class="notice-admin-head">
          <div>
            <div class="notice-admin-meta">
              <span class="notice-pill ${tone}">${escapeHtml(item.code || '-')}</span>
              <span>${escapeHtml(redeemTargetLabel(item.appliesTo))}</span>
              <span>${escapeHtml(state)}</span>
              <span>${escapeHtml(expiredText)}</span>
            </div>
            <h3 class="notice-admin-title">Diskon ${Number(item.percentOff || 0)}%</h3>
          </div>
          <div class="notice-admin-actions">
            <button class="btn2 danger" type="button" data-delete-redeem="${escapeHtml(item.id)}"><i class="fa fa-trash"></i><span>Hapus</span></button>
          </div>
        </div>
        <div class="notice-admin-content">${escapeHtml(item.note || 'Tanpa catatan')}</div>
      </div>`;
  }).join('');

  wrap.querySelectorAll('[data-delete-redeem]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete-redeem');
      if (!id) return;
      try {
        await api(`/admin/redeem-codes/${encodeURIComponent(id)}`, { method: 'DELETE' });
        showSettingsMsg('Kode redeem berhasil dihapus', 'ok');
        await loadRedeemCodes();
      } catch (e) {
        showSettingsMsg(e.message || 'Gagal menghapus kode redeem', 'err');
      }
    });
  });
}

async function loadRedeemCodes() {
  const j = await api('/admin/redeem-codes');
  redeemCodeCache = Array.isArray(j.codes) ? j.codes : [];
  renderRedeemCodeList(redeemCodeCache);
  return redeemCodeCache;
}

async function createRedeemCode() {
  const code = $('redeemCodeInput')?.value || '';
  const appliesTo = $('redeemTargetInput')?.value || 'plan';
  const percentOff = Number($('redeemPercentInput')?.value || 0);
  const expiresAt = $('redeemExpiresInput')?.value || '';
  const isActive = String($('redeemStatusInput')?.value || 'true') === 'true';
  const note = $('redeemNoteInput')?.value || '';

  await api('/admin/redeem-codes', {
    method: 'POST',
    body: JSON.stringify({ code, appliesTo, percentOff, expiresAt, isActive, note })
  });

  if ($('redeemCodeInput')) $('redeemCodeInput').value = '';
  if ($('redeemPercentInput')) $('redeemPercentInput').value = '';
  if ($('redeemExpiresInput')) $('redeemExpiresInput').value = '';
  if ($('redeemNoteInput')) $('redeemNoteInput').value = '';
  if ($('redeemStatusInput')) $('redeemStatusInput').value = 'true';
  if ($('redeemTargetInput')) $('redeemTargetInput').value = 'plan';
  showSettingsMsg('Kode redeem berhasil dibuat', 'ok');
  await loadRedeemCodes();
}

function formatBytesLabel(value) {
  const bytes = Number(value || 0);
  if (!bytes) return "0 B";
  if (bytes >= 1024 * 1024 * 1024) return (Math.round((bytes / 1024 / 1024 / 1024) * 100) / 100) + " GB";
  if (bytes >= 1024 * 1024) return (Math.round((bytes / 1024 / 1024) * 100) / 100) + " MB";
  if (bytes >= 1024) return (Math.round((bytes / 1024) * 100) / 100) + " KB";
  return bytes + " B";
}

function renderCleanupTargets(targets) {
  const wrap = $("settingsTargetList");
  if (!wrap) return;
  if (!Array.isArray(targets) || !targets.length) {
    wrap.innerHTML = '<div class="settings-empty">Belum ada target cleanup yang terdeteksi.</div>';
    return;
  }

  wrap.innerHTML = targets.map((item) => {
    const sizeLabel = escapeHtml(item.sizeLabel || formatBytesLabel(item.bytes || 0));
    const pathLabel = escapeHtml(item.path || '-');
    const detail = `${Number(item.files || 0)} file · ${Number(item.dirs || 0)} folder`;
    return `
      <div class="settings-target-item">
        <div class="settings-target-main">
          <code>${pathLabel}</code>
          <span>${escapeHtml(detail)}</span>
        </div>
        <div class="settings-target-size">${sizeLabel}</div>
      </div>
    `;
  }).join('');
}

function renderCleanupReport(payload) {
  const box = $("settingsCleanupReport");
  if (!box) return;
  if (!payload || !payload.summary) {
    box.innerHTML = 'Belum ada cleanup yang dijalankan.';
    return;
  }

  const summary = payload.summary || {};
  const beforeDisk = payload.before && payload.before.disk ? payload.before.disk : null;
  const afterDisk = payload.after && payload.after.disk ? payload.after.disk : null;
  const reportItems = Array.isArray(payload.report) ? payload.report.filter((item) => item.cleaned && Number(item.bytes || 0) > 0) : [];
  const reportHtml = reportItems.length
    ? '<br><br>' + reportItems.map((item) => `• <code>${escapeHtml(item.path || '-')}</code> — ${escapeHtml(item.sizeLabel || formatBytesLabel(item.bytes || 0))}`).join('<br>')
    : '';

  box.innerHTML =
    `Total dibersihkan: <b>${escapeHtml(summary.cleanedLabel || formatBytesLabel(summary.cleanedBytes || 0))}</b><br>` +
    `File: <b>${Number(summary.cleanedFiles || 0)}</b> · Folder: <b>${Number(summary.cleanedDirs || 0)}</b><br>` +
    `Disk /tmp sebelum: <b>${beforeDisk ? escapeHtml((beforeDisk.usedGb || 0) + 'G / ' + (beforeDisk.totalGb || 0) + 'G') : '-'}</b><br>` +
    `Disk /tmp sesudah: <b>${afterDisk ? escapeHtml((afterDisk.usedGb || 0) + 'G / ' + (afterDisk.totalGb || 0) + 'G') : '-'}</b>` +
    reportHtml;
}

function applyCleanupPreview(cleanup) {
  const disk = cleanup && cleanup.disk ? cleanup.disk : null;
  const targets = Array.isArray(cleanup?.targets) ? cleanup.targets : [];

  if (disk) {
    setText('settingsDiskValue', `${disk.usedGb || 0}G / ${disk.totalGb || 0}G`);
    setText('settingsDiskPercent', `${Number(disk.percent || 0).toFixed(1)}% terpakai · tersedia ${disk.availableGb || 0}G`);
  } else {
    setText('settingsDiskValue', '-');
    setText('settingsDiskPercent', 'Data disk belum tersedia');
  }

  setText('settingsCleanupValue', cleanup?.reclaimableLabel || formatBytesLabel(cleanup?.reclaimableBytes || 0));
  setText('settingsCleanupMeta', `${targets.length} target cleanup aplikasi terdeteksi`);
  setText('settingsTargetCount', String(targets.length));
  renderCleanupTargets(targets);
}

async function loadDiskCleanupPreview(showSuccessMessage = false) {
  const btn = $('btnRefreshDiskCleanup');
  const old = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i><span>Memuat...</span>';
  }

  try {
    const j = await api('/admin/system/cleanup-preview');
    applyCleanupPreview(j.cleanup || {});
    if (showSuccessMessage) showSettingsMsg('Informasi disk berhasil diperbarui', 'ok');
    return j.cleanup || {};
  } catch (e) {
    showSettingsMsg(e.message || 'Gagal memuat preview disk cleanup', 'err');
    throw e;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = old || '<i class="fa fa-rotate-right"></i><span>Refresh Info</span>';
    }
  }
}

async function runDiskCleanup() {
  const btn = $('btnCleanupDisk');
  const old = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i><span>Membersihkan...</span>';
  }

  try {
    const j = await api('/admin/system/cleanup-disk', { method: 'POST' });
    applyCleanupPreview(j.after || {});
    renderCleanupReport(j);
    showSettingsMsg((j.message || 'Disk cleanup selesai') + ' · ' + (j.summary?.cleanedLabel || '0 B'), 'ok');
  } catch (e) {
    showSettingsMsg(e.message || 'Gagal menjalankan cleanup disk', 'err');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = old || '<i class="fa fa-broom"></i><span>Bersihkan Disk</span>';
    }
  }
}

function setAdminPage(page, syncHash = true) {
  const pageMap = {
    dashboard: 'Admin Dashboard',
    access: 'Access Key',
    features: 'Fitur',
    guide: 'Panduan',
    changelog: 'Changelog',
    settings: 'Setting'
  };
  const safePage = Object.prototype.hasOwnProperty.call(pageMap, page) ? page : 'dashboard';
  document.body.setAttribute('data-admin-page', safePage);
  document.querySelectorAll('.admin-page').forEach((el) => {
    el.classList.toggle('active', el.id === `page-${safePage}`);
  });
  document.querySelectorAll('.admin-nav-btn[data-page]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-page') === safePage);
  });
  const bread = $('adminBreadLabel');
  if (bread) bread.textContent = pageMap[safePage];
  if (syncHash) {
    const nextHash = safePage === 'dashboard' ? '' : `#${safePage}`;
    if (window.location.hash !== nextHash) {
      history.replaceState(null, '', nextHash || window.location.pathname);
    }
  }
}

function syncPageFromHash() {
  const raw = String(window.location.hash || "").replace(/^#/, "").trim().toLowerCase();
  setAdminPage(raw || "dashboard", false);
}

document.addEventListener("DOMContentLoaded", () => {
  restoreAccessOrderHideTimers();
  const themeBtn = $("themeBtn");
  const themeIcon = $("themeIcon");
  const adminLayout = $("adminLayout");
  const sidebarToggleBtn = $("sidebarToggleBtn");
  const sidebarToggleIcon = $("sidebarToggleIcon");
  const mobileMenuBtn = $("mobileMenuBtn");
  const mobileSideBackdrop = $("mobileSideBackdrop");

  function isMobileSidebarMode() {
    return window.innerWidth <= 920;
  }
  function closeMobileSidebar() {
    adminLayout?.classList.remove("sidebar-open");
  }
  function openMobileSidebar() {
    adminLayout?.classList.add("sidebar-open");
  }

  function setTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    if (themeIcon) themeIcon.className = theme === "dark" ? "fa fa-moon" : "fa fa-sun";
    try { localStorage.setItem("jg-admin-theme", theme); } catch (e) {}
  }

  function syncAdminSidebar(collapsed) {
    if (!adminLayout) return;
    const nextCollapsed = !isMobileSidebarMode() && !!collapsed;
    adminLayout.classList.toggle("sidebar-collapsed", nextCollapsed);
    if (sidebarToggleBtn) {
      sidebarToggleBtn.setAttribute("aria-expanded", nextCollapsed ? "false" : "true");
      sidebarToggleBtn.title = nextCollapsed ? "Show sidebar" : "Hide sidebar";
      const txt = sidebarToggleBtn.querySelector("span");
      if (txt) txt.textContent = nextCollapsed ? "Show Sidebar" : "Hide Sidebar";
    }
    if (sidebarToggleIcon) {
      sidebarToggleIcon.className = nextCollapsed ? "fa-solid fa-chevron-right" : "fa-solid fa-chevron-left";
    }
  }

  setTheme((function(){ try { return localStorage.getItem("jg-admin-theme") || "dark"; } catch (e) { return "dark"; } })());
  const storedSidebar = localStorage.getItem("jg-admin-sidebar-collapsed");
  syncAdminSidebar(storedSidebar ? storedSidebar === "1" : (window.innerWidth <= 1280 && window.innerWidth > 920));

  themeBtn?.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    setTheme(cur === "dark" ? "light" : "dark");
  });

  sidebarToggleBtn?.addEventListener("click", () => {
    if (isMobileSidebarMode()) {
      closeMobileSidebar();
      return;
    }
    const collapsed = !(adminLayout?.classList.contains("sidebar-collapsed"));
    localStorage.setItem("jg-admin-sidebar-collapsed", collapsed ? "1" : "0");
    syncAdminSidebar(collapsed);
  });

  mobileMenuBtn?.addEventListener("click", () => {
    if (isMobileSidebarMode()) {
      if (adminLayout?.classList.contains("sidebar-open")) closeMobileSidebar();
      else openMobileSidebar();
      return;
    }
    const collapsed = !(adminLayout?.classList.contains("sidebar-collapsed"));
    localStorage.setItem("jg-admin-sidebar-collapsed", collapsed ? "1" : "0");
    syncAdminSidebar(collapsed);
  });
  mobileSideBackdrop?.addEventListener("click", closeMobileSidebar);
  window.addEventListener("resize", () => {
    closeMobileSidebar();
    if (localStorage.getItem("jg-admin-sidebar-collapsed") != null) return;
    syncAdminSidebar(window.innerWidth <= 1280 && !isMobileSidebarMode());
  });

  $("btnRefresh")?.addEventListener("click", refresh);
  $("btnRefreshTop")?.addEventListener("click", refresh);

  $("btnExportCsv")?.addEventListener("click", async () => {
    try {
      await exportCsv();
      showMsg("CSV berhasil didownload", "ok");
    } catch (e) {
      showMsg(e.message || "Export gagal", "err");
    }
  });

  $('btnCreate')?.addEventListener('click', createKey);
  $('btnSaveNoticeSettings')?.addEventListener('click', async () => {
    try {
      await saveAnnouncementSettings();
    } catch (e) {
      showSettingsMsg(e.message || 'Gagal menyimpan setting popup', 'err');
    }
  });
  $('btnCreateNotice')?.addEventListener('click', async () => {
    try {
      await createAnnouncement();
    } catch (e) {
      showSettingsMsg(e.message || 'Gagal membuat pengumuman', 'err');
    }
  });
  $('btnCreateChangelog')?.addEventListener('click', async () => {
    try {
      await createChangelogEntry();
    } catch (e) {
      showChangelogMsg(e.message || 'Gagal membuat changelog', 'err');
    }
  });
  $('btnCreateRedeemCode')?.addEventListener('click', async () => {
    try {
      await createRedeemCode();
    } catch (e) {
      showSettingsMsg(e.message || 'Gagal membuat kode redeem', 'err');
    }
  });

  $('btnSaveAccessSettings')?.addEventListener('click', async () => {
    try {
      await api('/admin/access-key/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          unitPrice: Number($('akUnitPrice')?.value || 0),
          manualWhatsappNumber: $('akManualWa')?.value || '',
          manualPaymentEnabled: String($('akManualEnabled')?.value || 'true') === 'true',
          description: $('akDescription')?.value || ''
        })
      });
      showMsg('Setting access key berhasil disimpan', 'ok');
      await loadAccessKeySettings();
    } catch (e) {
      showMsg(e.message || 'Gagal menyimpan setting access key', 'err');
    }
  });
  $("searchInput")?.addEventListener("input", applySearch);
  $("accessOrderSearch")?.addEventListener("input", applyAccessOrderSearch);
  $("featureSearch")?.addEventListener("input", applyFeatureSearch);
  $("btnRefreshFeatures")?.addEventListener("click", refreshFeatures);
  $("btnRefreshDiskCleanup")?.addEventListener("click", () => { loadDiskCleanupPreview(true); });
  $("btnCleanupDisk")?.addEventListener("click", runDiskCleanup);

  document.querySelectorAll(".admin-nav-btn[data-page]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      const page = btn.getAttribute("data-page") || "dashboard";
      setAdminPage(page);
      if (isMobileSidebarMode()) closeMobileSidebar();
    });
  });

  window.addEventListener("hashchange", syncPageFromHash);
  syncPageFromHash();

  $("logoutLink")?.addEventListener("click", (e) => {
    e.preventDefault();
    logoutAdmin();
  });
  $("sidebarLogoutBtn")?.addEventListener("click", logoutAdmin);

  refresh();
  refreshFeatures();
  loadAccessKeySettings();
  loadAccessOrders();
  loadAnnouncementSettings().catch(() => {});
  loadAdminAnnouncements().catch(() => {});
  loadAdminChangelog().catch(() => {});
  loadRedeemCodes().catch(() => {});
  loadDiskCleanupPreview();
});
