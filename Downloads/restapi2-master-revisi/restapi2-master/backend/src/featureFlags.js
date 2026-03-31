const fs = require('fs');
const path = require('path');
const { sql, ensureSchema } = require('./db');

const DEFAULT_MAINTENANCE_MESSAGE = 'Fitur sedang dimatikan, kemungkinan sedang maintenance.';

let _configCache = null;

function getConfig() {
  if (_configCache) return _configCache;
  const configPath = path.join(__dirname, 'config.json');
  _configCache = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  return _configCache;
}

function getConfiguredFeatures() {
  const config = getConfig();
  const tags = config?.tags || {};
  const list = [];

  Object.keys(tags).forEach((category) => {
    const items = Array.isArray(tags[category]) ? tags[category] : [];
    items.forEach((item, index) => {
      const endpoint = String(item?.endpoint || '').trim();
      if (!endpoint) return;
      list.push({
        endpoint,
        category,
        orderIndex: index,
        name: String(item?.name || endpoint).trim(),
        method: String(item?.method || 'GET').trim().toUpperCase(),
        description: String(item?.description || '').trim(),
        params: Array.isArray(item?.params) ? item.params : [],
        exclusive: item?.exclusive === true
      });
    });
  });

  return list;
}

async function ensureFeatureFlagsSeed() {
  await ensureSchema();
  const configured = getConfiguredFeatures();

  for (const feature of configured) {
    await sql`
      INSERT INTO feature_flags (endpoint, category, feature_name, is_enabled, is_exclusive, maintenance_message)
      VALUES (${feature.endpoint}, ${feature.category}, ${feature.name}, true, ${feature.exclusive === true}, ${DEFAULT_MAINTENANCE_MESSAGE})
      ON CONFLICT (endpoint) DO NOTHING
    `;
  }
}

async function getFeatureRowsMap() {
  await ensureFeatureFlagsSeed();
  const out = await sql`
    SELECT endpoint, category, feature_name, is_enabled, is_exclusive, maintenance_message, updated_at
    FROM feature_flags
  `;
  const map = new Map();
  for (const row of out.rows || []) {
    map.set(String(row.endpoint || '').trim(), row);
  }
  return map;
}

async function listFeatureFlags() {
  const configured = getConfiguredFeatures();
  const rowMap = await getFeatureRowsMap();

  return configured.map((feature) => {
    const row = rowMap.get(feature.endpoint);
    const enabled = row ? row.is_enabled !== false : true;
    const exclusive = row ? row.is_exclusive === true : feature.exclusive === true;
    return {
      endpoint: feature.endpoint,
      category: feature.category,
      name: row?.feature_name || feature.name,
      method: feature.method,
      description: feature.description,
      params: feature.params,
      enabled,
      exclusive,
      authMode: exclusive ? 'access_key' : 'api_key',
      status: enabled ? 'active' : 'disabled',
      maintenanceMessage: row?.maintenance_message || DEFAULT_MAINTENANCE_MESSAGE,
      updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : null,
      orderIndex: feature.orderIndex
    };
  });
}

async function getFeatureFlag(endpoint) {
  const key = String(endpoint || '').trim();
  if (!key) {
    return { endpoint: key, enabled: true, exclusive: false, authMode: 'api_key', status: 'active', maintenanceMessage: DEFAULT_MAINTENANCE_MESSAGE };
  }

  const rows = await listFeatureFlags();
  const found = rows.find((item) => item.endpoint === key);
  return found || {
    endpoint: key,
    enabled: true,
    exclusive: false,
    authMode: 'api_key',
    status: 'active',
    maintenanceMessage: DEFAULT_MAINTENANCE_MESSAGE
  };
}

async function updateFeatureFlag({ endpoint, enabled, exclusive, maintenanceMessage }) {
  const key = String(endpoint || '').trim();
  if (!key) throw new Error('endpoint wajib diisi');

  const configured = getConfiguredFeatures();
  const source = configured.find((item) => item.endpoint === key);
  if (!source) throw new Error('Fitur tidak ditemukan');

  await ensureFeatureFlagsSeed();

  const current = await getFeatureFlag(key);
  const nextEnabled = typeof enabled === 'boolean' ? enabled : current.enabled !== false;
  const nextExclusive = typeof exclusive === 'boolean' ? exclusive : current.exclusive === true;
  const nextMessage = String(maintenanceMessage || '').trim() || current.maintenanceMessage || DEFAULT_MAINTENANCE_MESSAGE;

  await sql`
    INSERT INTO feature_flags (endpoint, category, feature_name, is_enabled, is_exclusive, maintenance_message, updated_at)
    VALUES (${key}, ${source.category}, ${source.name}, ${nextEnabled}, ${nextExclusive}, ${nextMessage}, now())
    ON CONFLICT (endpoint)
    DO UPDATE SET
      category = EXCLUDED.category,
      feature_name = EXCLUDED.feature_name,
      is_enabled = EXCLUDED.is_enabled,
      is_exclusive = EXCLUDED.is_exclusive,
      maintenance_message = EXCLUDED.maintenance_message,
      updated_at = now()
  `;

  return getFeatureFlag(key);
}

async function buildTagsWithFeatureFlags(inputTags) {
  const tags = inputTags || getConfig().tags || {};
  const rows = await listFeatureFlags();
  const rowMap = new Map(rows.map((item) => [item.endpoint, item]));
  const out = {};

  Object.keys(tags).forEach((category) => {
    const items = Array.isArray(tags[category]) ? tags[category] : [];
    out[category] = items.map((item) => {
      const endpoint = String(item?.endpoint || '').trim();
      const flag = rowMap.get(endpoint);
      const enabled = flag ? flag.enabled !== false : true;
      const exclusive = flag ? flag.exclusive === true : item?.exclusive === true;
      return Object.assign({}, item, {
        featureEnabled: enabled,
        featureExclusive: exclusive,
        authMode: exclusive ? 'access_key' : 'api_key',
        featureStatus: enabled ? 'active' : 'disabled',
        maintenanceMessage: flag?.maintenanceMessage || DEFAULT_MAINTENANCE_MESSAGE
      });
    });
  });

  return out;
}

module.exports = {
  DEFAULT_MAINTENANCE_MESSAGE,
  getConfiguredFeatures,
  ensureFeatureFlagsSeed,
  listFeatureFlags,
  getFeatureFlag,
  updateFeatureFlag,
  buildTagsWithFeatureFlags
};
