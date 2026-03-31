const { sql, ensureSchema } = require('./db');
const { generateApiKey } = require('./security');
const { getPlan, buildPlanMeta, getPlanReplacePayload, getPlanUpgradePayload } = require('./planConfig');

async function getUserBillingRow(userId) {
  await ensureSchema();
  const out = await sql`
    SELECT
      u.id, u.email, u.username, u.name, u.plan_key, u.quota_limit, u.quota_used, u.expires_at, u.api_key_id,
      k.id AS api_key_row_id, k.key AS api_key, k.enabled AS api_key_enabled, k.quota_limit AS api_key_quota_limit,
      k.quota_used AS api_key_quota_used, k.expires_at AS api_key_expires_at
    FROM users u
    LEFT JOIN api_keys k ON k.id = u.api_key_id
    WHERE u.id=${Number(userId)}
    LIMIT 1
  `;
  return out.rows[0] || null;
}

async function ensureUserApiKey(userId) {
  const row = await getUserBillingRow(userId);
  if (!row) throw new Error('User tidak ditemukan');
  if (row.api_key_id) return row;

  const planMeta = buildPlanMeta(row.plan_key || 'free');
  const key = generateApiKey('jg_');
  const created = await sql`
    INSERT INTO api_keys (label, key, enabled, expires_at, quota_limit, quota_used)
    VALUES (${`${planMeta.planName} ${row.email}`}, ${key}, true, ${row.expires_at || null}, ${row.quota_limit || planMeta.planQuotaLimit || 0}, ${row.quota_used || 0})
    RETURNING id
  `;
  const apiKeyId = created.rows[0]?.id;
  await sql`UPDATE users SET api_key_id=${apiKeyId} WHERE id=${Number(userId)}`;
  return getUserBillingRow(userId);
}

function resolvePurchaseMode(currentPlanKey, requestedMode) {
  const raw = String(requestedMode || '').trim().toLowerCase();
  if (raw === 'replace' || raw === 'upgrade') return raw;
  const current = getPlan(currentPlanKey || 'free');
  return current && current.key !== 'free' ? 'upgrade' : 'replace';
}

async function applyPlanToUserAccount(userId, planKey, requestedMode) {
  await ensureSchema();
  const currentRow = await ensureUserApiKey(userId);
  if (!currentRow) throw new Error('User tidak ditemukan');
  if (!currentRow.api_key_id) throw new Error('API key user tidak tersedia');

  const desiredPlan = getPlan(planKey);
  if (!desiredPlan || desiredPlan.key === 'free') {
    throw new Error('Plan pembelian tidak valid');
  }

  const mode = resolvePurchaseMode(currentRow.plan_key || 'free', requestedMode);

  if (mode === 'upgrade') {
    const upgrade = getPlanUpgradePayload(
      currentRow.plan_key || 'free',
      currentRow.api_key_quota_limit != null ? currentRow.api_key_quota_limit : currentRow.quota_limit,
      currentRow.api_key_expires_at || currentRow.expires_at,
      desiredPlan.key
    );

    await sql`
      UPDATE api_keys
      SET quota_limit=${upgrade.quotaLimit}, expires_at=${upgrade.expiresAt}
      WHERE id=${Number(currentRow.api_key_id)}
    `;
    await sql`
      UPDATE users
      SET plan_key=${upgrade.nextPlanKey}, quota_limit=${upgrade.quotaLimit}, quota_used=${Number(currentRow.quota_used || 0)}, expires_at=${upgrade.expiresAt}
      WHERE id=${Number(userId)}
    `;

    return {
      mode: 'upgrade',
      appliedPlanKey: desiredPlan.key,
      nextPlanKey: upgrade.nextPlanKey,
      quotaLimit: upgrade.quotaLimit,
      quotaUsed: Number(currentRow.quota_used || 0),
      expiresAt: upgrade.expiresAt,
      apiKeyId: String(currentRow.api_key_id)
    };
  }

  const replace = getPlanReplacePayload(desiredPlan.key);
  await sql`
    UPDATE api_keys
    SET quota_limit=${replace.quotaLimit}, quota_used=${replace.quotaUsed}, expires_at=${replace.expiresAt}
    WHERE id=${Number(currentRow.api_key_id)}
  `;
  await sql`
    UPDATE users
    SET plan_key=${replace.nextPlanKey}, quota_limit=${replace.quotaLimit}, quota_used=${replace.quotaUsed}, expires_at=${replace.expiresAt}
    WHERE id=${Number(userId)}
  `;

  return {
    mode: 'replace',
    appliedPlanKey: desiredPlan.key,
    nextPlanKey: replace.nextPlanKey,
    quotaLimit: replace.quotaLimit,
    quotaUsed: replace.quotaUsed,
    expiresAt: replace.expiresAt,
    apiKeyId: String(currentRow.api_key_id)
  };
}

module.exports = {
  getUserBillingRow,
  ensureUserApiKey,
  resolvePurchaseMode,
  applyPlanToUserAccount
};
