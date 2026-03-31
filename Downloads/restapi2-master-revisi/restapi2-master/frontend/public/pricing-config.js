window.PRICING_WHATSAPP = "6282252509320";
window.PRICING_DOCS_URL = "/docs";

window.PRICING_PLANS = [
  {
    key: "free",
    name: "Calon Jagoan",
    shortName: "Starter",
    icon: "fa-seedling",
    badge: "Gratis",
    price: "Rp.0,-",
    duration: "/ Trial",
    limit: "Quota 50",
    features: [
      "× Custom API Key",
      "Tanpa masa aktif",
      "Cocok untuk coba docs & login"
    ],
    ctaLabel: "Mulai Gratis",
    ctaType: "docs",
    homeHighlight: true,
    rank: 0,
    quotaLimit: 50,
    durationDays: 0
  },
  {
    key: "cheap",
    name: "Jagoan Muda",
    shortName: "Basic",
    icon: "fa-user",
    badge: "Pemula",
    price: "Rp.3.000,-",
    duration: "/ 1 Month",
    limit: "Quota 3.000",
    features: [
      "Custom API Key",
      "Masa aktif 1 bulan",
      "Support via WhatsApp"
    ],
    ctaLabel: "Order",
    ctaType: "whatsapp",
    rank: 1,
    quotaLimit: 3000,
    durationDays: 30
  },
  {
    key: "premium",
    name: "Hero Jagoan",
    shortName: "Plus",
    icon: "fa-shield-halved",
    badge: "Populer",
    price: "Rp.5.000,-",
    duration: "/ 1 Month",
    limit: "Quota 5.000",
    features: [
      "Custom API Key",
      "Masa aktif 1 bulan",
      "Akses semua endpoint"
    ],
    ctaLabel: "Order",
    ctaType: "whatsapp",
    popular: true,
    rank: 2,
    quotaLimit: 5000,
    durationDays: 30
  },
  {
    key: "extra",
    name: "Super Jagoan",
    shortName: "Pro",
    icon: "fa-bolt",
    badge: "Kuat",
    price: "Rp.10.000,-",
    duration: "/ 2 Months",
    limit: "Quota 10.000",
    features: [
      "Custom API Key",
      "Masa aktif 2 bulan",
      "Prioritas proses lebih tinggi"
    ],
    ctaLabel: "Order",
    ctaType: "whatsapp",
    rank: 3,
    quotaLimit: 10000,
    durationDays: 60
  },
  {
    key: "middle",
    name: "Mega Jagoan",
    shortName: "Business",
    icon: "fa-rocket",
    badge: "Tangguh",
    price: "Rp.20.000,-",
    duration: "/ 2 Months",
    limit: "Quota 25.000",
    features: [
      "Custom API Key",
      "Masa aktif 2 bulan",
      "Priority support via WhatsApp"
    ],
    ctaLabel: "Order",
    ctaType: "whatsapp",
    rank: 4,
    quotaLimit: 25000,
    durationDays: 60
  },
  {
    key: "expert",
    name: "Elite Jagoan",
    shortName: "Advanced",
    icon: "fa-star",
    badge: "Elite",
    price: "Rp.30.000,-",
    duration: "/ 3 Months",
    limit: "Quota 30.000",
    features: [
      "Custom API Key",
      "Masa aktif 3 bulan",
      "Priority support"
    ],
    ctaLabel: "Order",
    ctaType: "whatsapp",
    rank: 5,
    quotaLimit: 30000,
    durationDays: 90
  },
  {
    key: "high",
    name: "Master Jagoan",
    shortName: "Scale",
    icon: "fa-fire",
    badge: "Master",
    price: "Rp.40.000,-",
    duration: "/ 4 Months",
    limit: "Quota 45.000",
    features: [
      "Custom API Key",
      "Masa aktif 4 bulan",
      "Prioritas layanan lebih tinggi"
    ],
    ctaLabel: "Order",
    ctaType: "whatsapp",
    rank: 6,
    quotaLimit: 45000,
    durationDays: 120
  },
  {
    key: "top",
    name: "Legend Jagoan",
    shortName: "Enterprise",
    icon: "fa-crown",
    badge: "Legend",
    price: "Rp.50.000,-",
    duration: "/ 5 Months",
    limit: "Quota 55.000",
    features: [
      "Custom API Key",
      "Masa aktif 5 bulan",
      "Priority support via WhatsApp"
    ],
    ctaLabel: "Order",
    ctaType: "whatsapp",
    rank: 7,
    quotaLimit: 55000,
    durationDays: 150
  },
  {
    key: "yearly",
    name: "Sang Jagoan",
    shortName: "Ultimate",
    icon: "fa-medal",
    badge: "Best Value",
    price: "Rp.99.000,-",
    duration: "/ 1 Year",
    limit: "Quota 100.000",
    features: [
      "Custom API Key",
      "Masa aktif 1 tahun",
      "Full support",
      "Paket tahunan paling hemat"
    ],
    ctaLabel: "Order",
    ctaType: "whatsapp",
    rank: 8,
    quotaLimit: 100000,
    durationDays: 365
  }
];

window.getPricingPlans = function () {
  return Array.isArray(window.PRICING_PLANS) ? window.PRICING_PLANS : [];
};

window.getPricingPlanByKey = function (planKey) {
  var key = String(planKey || 'free').trim().toLowerCase();
  var plans = window.getPricingPlans();
  for (var i = 0; i < plans.length; i += 1) {
    var plan = plans[i] || {};
    if (String(plan.key || '').trim().toLowerCase() === key) return plan;
  }
  for (var j = 0; j < plans.length; j += 1) {
    var fallback = plans[j] || {};
    if (String(fallback.key || '').trim().toLowerCase() === 'free') return fallback;
  }
  return plans[0] || null;
};

window.getPricingPlanKeyLabel = function (planKey) {
  var plan = window.getPricingPlanByKey(planKey);
  var rawKey = plan && plan.key ? String(plan.key).trim().toLowerCase() : String(planKey || 'free').trim().toLowerCase();
  if (!rawKey) return 'Free Plan';
  var words = rawKey.split(/[-_\s]+/).filter(Boolean).map(function (part) {
    return part.charAt(0).toUpperCase() + part.slice(1);
  });
  return words.join(' ') + ' Plan';
};
