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
    throw new Error(j.message || `Request failed (${r.status})`);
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

function qs(name) {
  const u = new URL(location.href);
  return u.searchParams.get(name);
}

function getPlanList() {
  return Array.isArray(window.PRICING_PLANS) ? window.PRICING_PLANS : [];
}

function getPlanByKey(planKey) {
  if (typeof window.getPricingPlanByKey === "function") return window.getPricingPlanByKey(planKey);
  const key = String(planKey || "free").toLowerCase();
  return getPlanList().find((x) => String(x.key || "").toLowerCase() === key) || null;
}

let cur = null;

function getKeyId(item) {
  return item?.id ?? item?._id ?? item?.keyId ?? "";
}

function renderPlanSelect() {
  const sel = $("upPlan");
  if (!sel) return;
  sel.innerHTML = getPlanList().map((plan) => `<option value="${plan.key}">${plan.name}</option>`).join("");
}

function renderMeta() {
  if (!cur) return;
  const plan = getPlanByKey(cur.currentPlanKey || "free");
  $("keyCode").textContent = cur.key || "-";
  $("userInfo").textContent = cur.userEmail ? `${cur.userName || cur.userEmail.split("@")[0]} (${cur.userEmail})` : "API key umum / tidak terhubung user";
  $("currentPlanInfo").innerHTML = plan ? `<i class="fa ${plan.icon || "fa-leaf"}"></i> ${plan.name}` : "-";
}

function updatePreview() {
  const next = getPlanByKey($("upPlan")?.value || "free");
  const current = getPlanByKey(cur?.currentPlanKey || "free");
  const info = $("upgradePreview");
  if (!next || !info) return;
  const nextRole = current && Number(next.rank || 0) > Number(current.rank || 0) ? next.name : (current ? current.name : next.name);
  const duration = Number(next.durationDays || 0) > 0 ? `+${next.durationDays} hari` : "+0 hari";
  info.innerHTML = `<i class="fa ${next.icon || "fa-leaf"}"></i> Tambah limit ${Number(next.quotaLimit || 0).toLocaleString("id-ID")} • expired ${duration} • role akhir ${nextRole}`;
}

async function loadKey() {
  const id = qs("id");
  if (!id) throw new Error("ID tidak ditemukan");
  const j = await api("/admin/apikeys");
  cur = (j.keys || []).find((x) => String(getKeyId(x)) === String(id));
  if (!cur) throw new Error("Key tidak ditemukan");
  if (!cur.userId) throw new Error("Upgrade plan hanya untuk akun user.");
  renderMeta();
  $("upPlan").value = cur.currentPlanKey || "free";
  updatePreview();
}

async function doUpgrade() {
  if (!cur) return;
  const plan = getPlanByKey($("upPlan")?.value || "");
  if (!plan) throw new Error("Pilih plan dulu");
  if (!confirm(`Upgrade akun ini dengan ${plan.name}? Limit dan expired akan ditambah.`)) return;
  const btn = $("btnUpgrade");
  const old = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = "Upgrading..."; }
  try {
    await api(`/admin/apikeys/${getKeyId(cur)}`, {
      method: "PATCH",
      body: JSON.stringify({ planKey: plan.key, planMode: "upgrade" })
    });
    showMsg(`Upgrade ${plan.name} berhasil diterapkan.`, "ok");
    await loadKey();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = old || "Upgrade Sekarang"; }
  }
}

window.addEventListener("DOMContentLoaded", async () => {
  renderPlanSelect();
  $("upPlan")?.addEventListener("change", updatePreview);
  $("btnBack")?.addEventListener("click", function(){ window.location.href = "/dashboard/edit?id=" + encodeURIComponent(qs("id") || ""); });
  $("btnUpgrade")?.addEventListener("click", async function(){
    try { await doUpgrade(); } catch (e) { showMsg(e.message || "Gagal", "err"); }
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
