(function () {
  function getPlanUrl(plan) {
    if (plan.ctaType === 'docs') return window.PRICING_DOCS_URL || '/docs';
    var from = /(?:^|\/)home\.html$/i.test(window.location.pathname || '') || window.location.pathname === '/' || /(?:^|\/)index\.html$/i.test(window.location.pathname || '') ? 'home' : 'pricelist';
    return '/checkout?plan=' + encodeURIComponent(plan.key || '') + '&from=' + encodeURIComponent(from);
  }

  function getPlanTarget(plan) {
    return '_self';
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function planFeaturesHtml(plan) {
    return [plan.limit].concat(plan.features || []).map(function (item) {
      return "<li>" + escapeHtml(item) + "</li>";
    }).join("");
  }

  function renderHomePricing() {
    var container = document.getElementById("miniPricingList");
    if (!container || !Array.isArray(window.PRICING_PLANS)) return;

    container.innerHTML = window.PRICING_PLANS.map(function (plan) {
      return `
        <div class="mini-plan${plan.popular ? ' popular' : ''}${plan.ctaType === 'docs' ? ' is-free' : ''}">
          <div class="badge-row"><i class="fa ${escapeHtml(plan.icon)}"></i> ${escapeHtml(plan.badge || plan.shortName || plan.name)}</div>
          <div class="name">${escapeHtml(plan.name)}</div>
          <p class="price">${escapeHtml(plan.price)} <span class="per">${escapeHtml(plan.duration)}</span></p>
          <ul>
            ${planFeaturesHtml(plan)}
          </ul>
          <div class="cta">
            <a class="btn primary" href="${getPlanUrl(plan)}" target="${getPlanTarget(plan)}" rel="noopener">
              <i class="fa ${plan.ctaType === 'docs' ? 'fa-right-to-bracket' : 'fa-shopping-cart'}"></i> ${escapeHtml(plan.ctaType === 'docs' ? (plan.ctaLabel || 'Mulai Gratis') : 'Pilih Pembayaran')}
            </a>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderPricelistPage() {
    var container = document.getElementById("pricingPlanList");
    if (!container || !Array.isArray(window.PRICING_PLANS)) return;

    container.innerHTML = window.PRICING_PLANS.map(function (plan) {
      return `
        <div class="plan${plan.popular ? ' popular' : ''}${plan.ctaType === 'docs' ? ' is-free' : ''}">
          <div class="badge"><i class="fa ${escapeHtml(plan.icon)}"></i> ${escapeHtml(plan.badge || plan.shortName || plan.name)}</div>
          <div class="name">${escapeHtml(plan.name)}</div>
          <p class="price">${escapeHtml(plan.price)} <span class="per">${escapeHtml(plan.duration)}</span></p>
          <ul>
            ${planFeaturesHtml(plan)}
          </ul>
          <div class="cta">
            <a class="btn-exec" target="${getPlanTarget(plan)}" rel="noopener" href="${getPlanUrl(plan)}">
              <i class="fa ${plan.ctaType === 'docs' ? 'fa-right-to-bracket' : 'fa-cart-shopping'}"></i> ${escapeHtml(plan.ctaType === 'docs' ? (plan.ctaLabel || 'Mulai Gratis') : 'Pilih Pembayaran')}
            </a>
          </div>
        </div>
      `;
    }).join("");
  }

  document.addEventListener("DOMContentLoaded", function () {
    renderHomePricing();
    renderPricelistPage();
  });
})();
