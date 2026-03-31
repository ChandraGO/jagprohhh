const PLANS = [
  {
    key: 'free',
    name: 'Calon Jagoan',
    shortName: 'Starter',
    icon: 'fa-seedling',
    badge: 'Gratis',
    rank: 0,
    amount: 0,
    priceLabel: 'Rp.0,-',
    durationLabel: '/ Trial',
    quotaLimit: 50,
    durationDays: 0,
    features: [
      'Tanpa custom API key',
      'Tanpa masa aktif',
      'Cocok untuk coba docs & login'
    ]
  },
  {
    key: 'cheap',
    name: 'Jagoan Muda',
    shortName: 'Basic',
    icon: 'fa-user',
    badge: 'Pemula',
    rank: 1,
    amount: 3000,
    priceLabel: 'Rp.3.000,-',
    durationLabel: '/ 1 Month',
    quotaLimit: 3000,
    durationDays: 30,
    features: ['Custom API Key', 'Masa aktif 1 bulan', 'Support via WhatsApp']
  },
  {
    key: 'premium',
    name: 'Hero Jagoan',
    shortName: 'Plus',
    icon: 'fa-shield-halved',
    badge: 'Populer',
    rank: 2,
    amount: 5000,
    priceLabel: 'Rp.5.000,-',
    durationLabel: '/ 1 Month',
    quotaLimit: 5000,
    durationDays: 30,
    features: ['Custom API Key', 'Masa aktif 1 bulan', 'Akses semua endpoint']
  },
  {
    key: 'extra',
    name: 'Super Jagoan',
    shortName: 'Pro',
    icon: 'fa-bolt',
    badge: 'Kuat',
    rank: 3,
    amount: 10000,
    priceLabel: 'Rp.10.000,-',
    durationLabel: '/ 2 Months',
    quotaLimit: 10000,
    durationDays: 60,
    features: ['Custom API Key', 'Masa aktif 2 bulan', 'Prioritas proses lebih tinggi']
  },
  {
    key: 'middle',
    name: 'Mega Jagoan',
    shortName: 'Business',
    icon: 'fa-rocket',
    badge: 'Tangguh',
    rank: 4,
    amount: 20000,
    priceLabel: 'Rp.20.000,-',
    durationLabel: '/ 2 Months',
    quotaLimit: 25000,
    durationDays: 60,
    features: ['Custom API Key', 'Masa aktif 2 bulan', 'Priority support via WhatsApp']
  },
  {
    key: 'expert',
    name: 'Elite Jagoan',
    shortName: 'Advanced',
    icon: 'fa-star',
    badge: 'Elite',
    rank: 5,
    amount: 30000,
    priceLabel: 'Rp.30.000,-',
    durationLabel: '/ 3 Months',
    quotaLimit: 30000,
    durationDays: 90,
    features: ['Custom API Key', 'Masa aktif 3 bulan', 'Priority support']
  },
  {
    key: 'high',
    name: 'Master Jagoan',
    shortName: 'Scale',
    icon: 'fa-fire',
    badge: 'Master',
    rank: 6,
    amount: 40000,
    priceLabel: 'Rp.40.000,-',
    durationLabel: '/ 4 Months',
    quotaLimit: 45000,
    durationDays: 120,
    features: ['Custom API Key', 'Masa aktif 4 bulan', 'Prioritas layanan lebih tinggi']
  },
  {
    key: 'top',
    name: 'Legend Jagoan',
    shortName: 'Enterprise',
    icon: 'fa-crown',
    badge: 'Legend',
    rank: 7,
    amount: 50000,
    priceLabel: 'Rp.50.000,-',
    durationLabel: '/ 5 Months',
    quotaLimit: 55000,
    durationDays: 150,
    features: ['Custom API Key', 'Masa aktif 5 bulan', 'Priority support via WhatsApp']
  },
  {
    key: 'yearly',
    name: 'Sang Jagoan',
    shortName: 'Ultimate',
    icon: 'fa-medal',
    badge: 'Best Value',
    rank: 8,
    amount: 99000,
    priceLabel: 'Rp.99.000,-',
    durationLabel: '/ 1 Year',
    quotaLimit: 100000,
    durationDays: 365,
    features: ['Custom API Key', 'Masa aktif 1 tahun', 'Full support', 'Paket tahunan paling hemat']
  }
];

const PLAN_MAP = new Map(PLANS.map((p) => [p.key, p]));
const DEFAULT_PLAN_KEY = 'free';

function normalizePlanKey(planKey) {
  return String(planKey || DEFAULT_PLAN_KEY).trim().toLowerCase();
}

function getPlan(planKey) {
  return PLAN_MAP.get(normalizePlanKey(planKey)) || PLAN_MAP.get(DEFAULT_PLAN_KEY);
}

function getPlanRank(planKey) {
  return Number(getPlan(planKey)?.rank || 0);
}

function buildPlanMeta(planKey) {
  const plan = getPlan(planKey);
  return {
    planKey: plan.key,
    planName: plan.name,
    planShortName: plan.shortName,
    planIcon: plan.icon,
    planRank: plan.rank,
    planAmount: Number(plan.amount || 0),
    planPriceLabel: plan.priceLabel,
    planDurationLabel: plan.durationLabel,
    planQuotaLimit: plan.quotaLimit,
    planDurationDays: plan.durationDays,
    planFeatures: Array.isArray(plan.features) ? plan.features.slice() : []
  };
}

function addDaysFrom(baseDate, daysToAdd) {
  const days = Number(daysToAdd || 0);
  if (!Number.isFinite(days) || days <= 0) return null;

  const now = Date.now();
  const baseMs = baseDate ? new Date(baseDate).getTime() : 0;
  const safeBase = Number.isFinite(baseMs) && baseMs > now ? baseMs : now;

  return new Date(safeBase + days * 24 * 60 * 60 * 1000);
}

function getPlanReplacePayload(planKey) {
  const plan = getPlan(planKey);

  return {
    plan,
    nextPlanKey: plan.key,
    quotaLimit: Number(plan.quotaLimit || 0),
    quotaUsed: 0,
    expiresAt: plan.durationDays > 0 ? addDaysFrom(null, plan.durationDays) : null
  };
}

function getPlanUpgradePayload(currentPlanKey, currentQuotaLimit, currentExpiresAt, selectedPlanKey) {
  const currentPlan = getPlan(currentPlanKey);
  const selectedPlan = getPlan(selectedPlanKey);

  const curQuota = Number(currentQuotaLimit || 0);

  const nextPlanKey = selectedPlan.rank > currentPlan.rank ? selectedPlan.key : currentPlan.key;
  const expiresAt = selectedPlan.durationDays > 0 ? addDaysFrom(currentExpiresAt, selectedPlan.durationDays) : currentExpiresAt || null;

  return {
    currentPlan,
    selectedPlan,
    nextPlanKey,
    quotaLimit: curQuota + Number(selectedPlan.quotaLimit || 0),
    expiresAt
  };
}

module.exports = {
  PLANS,
  DEFAULT_PLAN_KEY,
  normalizePlanKey,
  getPlan,
  getPlanRank,
  buildPlanMeta,
  getPlanReplacePayload,
  getPlanUpgradePayload
};
