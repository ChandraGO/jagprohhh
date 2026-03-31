const $ = (id) => document.getElementById(id);

function getToken() {
  return localStorage.getItem("admin_token");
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

function showMsg(text, kind) {
  const el = $("msg");
  if (!el) return;
  el.style.display = "block";
  el.textContent = text;
  el.style.borderColor = kind === "err" ? "rgba(239,68,68,.25)" : "rgba(34,197,94,.25)";
  el.style.background = kind === "err" ? "rgba(239,68,68,.08)" : "rgba(34,197,94,.08)";
}

function toLocalDatetimeValue(d) {
  const pad = (n) => String(n).padStart(2, "0");
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function qs(name) {
  const u = new URL(location.href);
  return u.searchParams.get(name);
}

let cur = null;

function getKeyId(item) {
  return item?.id ?? item?._id ?? item?.keyId ?? "";
}

function getPlanList() {
  return Array.isArray(window.PRICING_PLANS) ? window.PRICING_PLANS : [];
}

function getPlanByKey(planKey) {
  if (typeof window.getPricingPlanByKey === "function") return window.getPricingPlanByKey(planKey);
  const key = String(planKey || "free").toLowerCase();
  return getPlanList().find((x) => String(x.key || "").toLowerCase() === key) || null;
}

function renderPlanSelect() {
  const sel = $("edPlan");
  if (!sel) return;
  const list = getPlanList();
  sel.innerHTML = list.map((plan) => {
    return `<option value="${plan.key}">${plan.name}</option>`;
  }).join("");
}

function updatePlanPreview() {
  const sel = $("edPlan");
  const info = $("planPreview");
  if (!sel || !info) return;
  const plan = getPlanByKey(sel.value);
  if (!plan) {
    info.textContent = "-";
    return;
  }
  const duration = Number(plan.durationDays || 0) > 0 ? `${plan.durationDays} hari` : "tanpa expired";
  info.innerHTML = `<i class="fa ${plan.icon || "fa-leaf"}"></i> ${plan.name} • limit ${Number(plan.quotaLimit || 0).toLocaleString("id-ID")} • ${duration}`;
}

function renderCurrentMeta() {
  const userInfo = $("userInfo");
  const planInfo = $("currentPlanInfo");
  if (userInfo) {
    if (cur?.userEmail) {
      const nm = cur.userName || cur.userEmail.split("@")[0];
      userInfo.textContent = `${nm} (${cur.userEmail})`;
    } else {
      userInfo.textContent = "API key umum / tidak terhubung user";
    }
  }
  if (planInfo) {
    const plan = getPlanByKey(cur?.currentPlanKey || "free");
    planInfo.innerHTML = plan ? `<i class="fa ${plan.icon || "fa-leaf"}"></i> ${plan.name}` : "-";
  }
}

async function loadKey() {
  const id = qs("id");
  if (!id) throw new Error("ID tidak ditemukan");

  const j = await api("/admin/apikeys");
  const list = j.keys || [];
  cur = list.find((x) => String(getKeyId(x)) === String(id));
  if (!cur) throw new Error("Key tidak ditemukan");

  $("keyCode").textContent = cur.key || "-";
  $("keyMeta").textContent = `(${cur.enabled ? "enabled" : "disabled"})`;

  $("edName").value = cur.name || "";
  $("edEnabled").checked = !!cur.enabled;
  if ($("edKey")) $("edKey").value = "";
  $("edLimit").value = "";
  $("edMinute").value = "";
  $("edAddDays").value = "";
  if ($("edAccessBalance")) $("edAccessBalance").value = String(Number(cur.accessKeyBalance || 0));
  if ($("edAccessName")) $("edAccessName").value = cur.accessKeyName || "";
  if ($("edAccessValue")) $("edAccessValue").value = cur.accessKeyValue || "";

  const exp = cur.expiresAt ? new Date(cur.expiresAt) : null;
  $("edExpiresAt").value = exp ? toLocalDatetimeValue(exp) : "";

  renderCurrentMeta();
  if ($("edPlan")) {
    $("edPlan").value = cur.currentPlanKey || "free";
    updatePlanPreview();
  }
}

async function applyPlanReplace() {
  if (!cur) return;
  if (!cur.userId) throw new Error("Plan replace hanya tersedia untuk akun user.");
  const sel = $("edPlan");
  const planKey = String(sel?.value || "").trim();
  if (!planKey) throw new Error("Pilih plan dulu");
  const plan = getPlanByKey(planKey);
  if (!plan) throw new Error("Plan tidak ditemukan");
  if (!confirm(`Ganti role user menjadi ${plan.name}? Quota dan expired akan ditimpa.`)) return;
  const btn = $("btnApplyPlan");
  const old = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = "Applying..."; }
  try {
    const keyId = getKeyId(cur);
    await api(`/admin/apikeys/${keyId}`, {
      method: "PATCH",
      body: JSON.stringify({ planKey, planMode: "replace" })
    });
    showMsg(`Plan ${plan.name} berhasil diterapkan.`, "ok");
    await loadKey();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = old || "Apply Plan"; }
  }
}

async function save() {
  if (!cur) return;

  const body = {};
  const name = ($("edName")?.value || "").trim();
  if (name && name !== (cur.name || "")) body.name = name;

  const keyVal = ($("edKey")?.value || "").trim();
  if (keyVal) body.key = keyVal;

  const limRaw = ($("edLimit")?.value || "").trim();
  if (limRaw) body.quotaLimit = Number(limRaw);

  const minRaw = ($("edMinute")?.value || "").trim();
  if (minRaw) body.limitPerMinute = Number(minRaw);

  const accessBalRaw = ($("edAccessBalance")?.value || "").trim();
  if (accessBalRaw !== "") body.accessKeyBalance = Number(accessBalRaw);

  const accessNameRaw = ($("edAccessName")?.value || "").trim();
  if (accessNameRaw && accessNameRaw !== (cur.accessKeyName || "")) body.accessKeyName = accessNameRaw;

  const accessValueRaw = ($("edAccessValue")?.value || "").trim();
  if (accessValueRaw && accessValueRaw !== (cur.accessKeyValue || "")) body.accessKeyValue = accessValueRaw;

  body.enabled = !!$("edEnabled")?.checked;

  const expRaw = ($("edExpiresAt")?.value || "").trim();
  const addDaysRaw = ($("edAddDays")?.value || "").trim();

  if (expRaw) {
    const d = new Date(expRaw);
    body.expiresAt = d.toISOString();
  } else if (addDaysRaw) {
    const n = Number(addDaysRaw);
    if (!Number.isFinite(n) || n <= 0) throw new Error("Tambah hari harus angka > 0");
    const base = cur.expiresAt ? new Date(cur.expiresAt).getTime() : Date.now();
    body.expiresAt = new Date(base + n * 24 * 60 * 60 * 1000).toISOString();
  }

  if (Object.keys(body).length === 0) {
    showMsg("Tidak ada perubahan.", "ok");
    return;
  }

  if (!confirm("Simpan perubahan manual?")) return;

  const btn = $("btnSave");
  const old = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = "Saving..."; }
  try {
    const keyId = getKeyId(cur);
    if (!keyId) throw new Error("ID key tidak ditemukan");
    await api(`/admin/apikeys/${keyId}`, { method: "PATCH", body: JSON.stringify(body) });
    showMsg("Berhasil disimpan.", "ok");
    await loadKey();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = old || "Save"; }
  }
}

function goBack() {
  window.location.href = "/dashboard";
}

function openUpgradePage() {
  const id = qs("id");
  if (!id) return;
  window.location.href = `/dashboard/upgrade?id=${encodeURIComponent(id)}`;
}

window.addEventListener("DOMContentLoaded", async () => {
  renderPlanSelect();
  updatePlanPreview();
  $("edPlan")?.addEventListener("change", updatePlanPreview);
  $("btnBack")?.addEventListener("click", goBack);
  $("btnOpenUpgrade")?.addEventListener("click", openUpgradePage);
  $("btnApplyPlan")?.addEventListener("click", async () => {
    try { await applyPlanReplace(); } catch (e) { showMsg(e.message || "Gagal", "err"); }
  });
  $("btnSave")?.addEventListener("click", async () => {
    try { await save(); } catch (e) { showMsg(e.message || "Gagal", "err"); }
  });

  try {
    await loadKey();
  } catch (e) {
    showMsg(e.message || "Gagal load", "err");
    if ((e.message || "").toLowerCase().includes("unauthorized")) {
      localStorage.removeItem("admin_token");
      window.location.href = "/admin-login";
    }
  }
});
