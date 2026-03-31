const { neon, neonConfig } = require("@neondatabase/serverless");

// Provide a resilient fetch (retry + timeout) because Vercel cold starts / transient
// networking can occasionally throw "fetch failed".
neonConfig.fetchFunction = async (url, options = {}) => {
  const maxRetries = 2; // total attempts = 1 + maxRetries
  const timeoutMs = 12000;

  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(t);
      return res;
    } catch (e) {
      clearTimeout(t);
      lastErr = e;
      const msg = String(e && e.message ? e.message : e);
      const isNetwork = /fetch failed|network|ECONNRESET|ETIMEDOUT|aborted|AbortError/i.test(msg);
      if (!isNetwork || attempt === maxRetries) break;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  throw lastErr;
};

// Prefer Neon HTTP endpoint (non-pooler). If user provides a *pooler* URL,
// transform it to the non-pooler host so @neondatabase/serverless can connect.
function normalizeNeonUrl(url) {
  if (!url) return url;
  // Most reliable: simply remove "-pooler" from the host.
  // Example:
  // ep-xxx-pooler.c-2.us-east-1.aws.neon.tech -> ep-xxx.c-2.us-east-1.aws.neon.tech
  return url.replace("-pooler", "");
}

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.NEON_URL ||
    process.env.STORAGE_URL ||
    null
  );
}

let _sql;
function getSql() {
  if (_sql) return _sql;

  const url = getDatabaseUrl();
  if (!url) throw new Error("DATABASE_URL env is required");

  const normalized = normalizeNeonUrl(url);
  _sql = neon(normalized);
  return _sql;
}

// Tagged template wrapper that returns { rows } like node-postgres
async function sql(strings, ...values) {
  const query = strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ""), "");
  const rows = await getSql()(query, values);
  return { rows };
}

let _schemaReady;
function ensureSchema() {
  if (_schemaReady) return _schemaReady;
  _schemaReady = (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS admins (
        id BIGSERIAL PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS api_keys (
        id BIGSERIAL PRIMARY KEY,
        label TEXT NOT NULL,
        key TEXT UNIQUE NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT true,
        expires_at TIMESTAMPTZ NULL,
        quota_limit INT NULL,
        quota_used INT NOT NULL DEFAULT 0,
        limit_per_minute INT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_used_at TIMESTAMPTZ NULL
      )
    `;

    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS quota_limit INT NULL`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS quota_used INT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS limit_per_minute INT NULL`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now()`;

    await sql`
      CREATE TABLE IF NOT EXISTS api_key_usage_daily (
        api_key_id BIGINT NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
        day DATE NOT NULL,
        count INT NOT NULL DEFAULT 0,
        PRIMARY KEY (api_key_id, day)
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS users (
        id BIGSERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        username TEXT NULL,
        name TEXT NULL,
        avatar_url TEXT NULL,
        google_sub TEXT UNIQUE NULL,
        password_hash TEXT NULL,
        email_verified BOOLEAN NOT NULL DEFAULT false,
        otp_code TEXT NULL,
        otp_expires_at TIMESTAMPTZ NULL,
        reset_token TEXT NULL,
        reset_expires_at TIMESTAMPTZ NULL,
        api_key_id BIGINT NULL,
        plan_key TEXT NOT NULL DEFAULT 'free',
        quota_limit INT NOT NULL DEFAULT 50,
        quota_used INT NOT NULL DEFAULT 0,
        access_key_value TEXT NULL,
        access_key_name TEXT NULL,
        access_key_balance INT NOT NULL DEFAULT 0,
        expires_at TIMESTAMPTZ NULL,
        last_apikey_rotated_at TIMESTAMPTZ NULL,
        apikey_change_day DATE NULL,
        apikey_change_count INT NOT NULL DEFAULT 0,
        last_token TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_login_at TIMESTAMPTZ NULL
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS user_activity_daily (
        day DATE NOT NULL,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        hits INT NOT NULL DEFAULT 0,
        PRIMARY KEY (day, user_id)
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS feature_flags (
        endpoint TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        feature_name TEXT NOT NULL,
        is_enabled BOOLEAN NOT NULL DEFAULT true,
        is_exclusive BOOLEAN NOT NULL DEFAULT false,
        maintenance_message TEXT NOT NULL DEFAULT 'Fitur sedang dimatikan, kemungkinan sedang maintenance.',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE feature_flags ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'misc'`;
    await sql`ALTER TABLE feature_flags ADD COLUMN IF NOT EXISTS feature_name TEXT NOT NULL DEFAULT 'Unnamed Feature'`;
    await sql`ALTER TABLE feature_flags ADD COLUMN IF NOT EXISTS is_enabled BOOLEAN NOT NULL DEFAULT true`;
    await sql`ALTER TABLE feature_flags ADD COLUMN IF NOT EXISTS is_exclusive BOOLEAN NOT NULL DEFAULT false`;
    await sql`ALTER TABLE feature_flags ADD COLUMN IF NOT EXISTS maintenance_message TEXT NOT NULL DEFAULT 'Fitur sedang dimatikan, kemungkinan sedang maintenance.'`;
    await sql`ALTER TABLE feature_flags ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;

    // Backward-compatible alters (safe on existing DB)
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_code TEXT NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_expires_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token TEXT NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_expires_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_apikey_rotated_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS apikey_change_day DATE NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS apikey_change_count INT NOT NULL DEFAULT 0`;

    // User account quota + per-user API key linkage (for free trial)
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS api_key_id BIGINT NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_key TEXT NOT NULL DEFAULT 'free'`
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS quota_limit INT NOT NULL DEFAULT 50`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS quota_used INT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS access_key_value TEXT NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS access_key_name TEXT NULL`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS access_key_balance INT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_token TEXT NULL`;

    await sql`UPDATE users SET plan_key='free' WHERE plan_key IS NULL OR trim(plan_key)=''`;

    // Case-insensitive unique username (allow NULL for legacy + pending Google users)
    try {
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uniq ON users ((lower(username))) WHERE username IS NOT NULL`;
    } catch (e) {
      // ignore
    }

    await sql`
      CREATE TABLE IF NOT EXISTS plan_orders (
        id BIGSERIAL PRIMARY KEY,
        order_id TEXT UNIQUE NOT NULL,
        user_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
        email TEXT NOT NULL,
        plan_key TEXT NOT NULL,
        order_mode TEXT NOT NULL DEFAULT 'auto',
        purchase_mode TEXT NOT NULL DEFAULT 'replace',
        payment_method TEXT NOT NULL,
        payment_provider TEXT NULL,
        amount INT NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'PENDING',
        manual_whatsapp_url TEXT NULL,
        payment_url TEXT NULL,
        provider_reference TEXT NULL,
        paid_at TIMESTAMPTZ NULL,
        applied_at TIMESTAMPTZ NULL,
        notes TEXT NULL,
        result_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS purchase_mode TEXT NOT NULL DEFAULT 'replace'`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS payment_provider TEXT NULL`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS manual_whatsapp_url TEXT NULL`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS payment_url TEXT NULL`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS provider_reference TEXT NULL`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS applied_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS notes TEXT NULL`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS result_json JSONB NOT NULL DEFAULT '{}'::jsonb`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    await sql`ALTER TABLE plan_orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;

    try {
      await sql`CREATE INDEX IF NOT EXISTS plan_orders_user_created_idx ON plan_orders (user_id, created_at DESC)`;
    } catch (e) {
      // ignore
    }



    await sql`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS access_key_orders (
        id BIGSERIAL PRIMARY KEY,
        order_id TEXT UNIQUE NOT NULL,
        user_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
        email TEXT NOT NULL,
        access_key_name TEXT NULL,
        access_key_value TEXT NULL,
        qty INT NOT NULL DEFAULT 0,
        unit_price INT NOT NULL DEFAULT 0,
        amount INT NOT NULL DEFAULT 0,
        order_mode TEXT NOT NULL DEFAULT 'manual',
        payment_method TEXT NOT NULL DEFAULT 'manual_chat',
        payment_provider TEXT NULL,
        status TEXT NOT NULL DEFAULT 'AWAITING_MANUAL',
        manual_whatsapp_url TEXT NULL,
        payment_url TEXT NULL,
        provider_reference TEXT NULL,
        paid_at TIMESTAMPTZ NULL,
        applied_at TIMESTAMPTZ NULL,
        notes TEXT NULL,
        result_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS access_key_name TEXT NULL`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS access_key_value TEXT NULL`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS qty INT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS quantity INT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS unit_price INT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS amount INT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS order_mode TEXT NOT NULL DEFAULT 'manual'`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'manual_chat'`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS payment_provider TEXT NULL`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'AWAITING_MANUAL'`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS manual_whatsapp_url TEXT NULL`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS payment_url TEXT NULL`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS provider_reference TEXT NULL`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS applied_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS notes TEXT NULL`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS result_json JSONB NOT NULL DEFAULT '{}'::jsonb`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    await sql`ALTER TABLE access_key_orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    try {
      await sql`UPDATE access_key_orders SET quantity=COALESCE(NULLIF(quantity, 0), qty, 0) WHERE quantity IS NULL OR quantity=0`;
    } catch (_) {}

    try {
      await sql`CREATE INDEX IF NOT EXISTS access_key_orders_user_created_idx ON access_key_orders (user_id, created_at DESC)`;
    } catch (e) {
      // ignore
    }

    await sql`
      INSERT INTO app_settings (key, value_json)
      VALUES ('access_key', '{"unitPrice":1000,"defaultName":"Access Key","description":"Access key dipakai untuk fitur tertentu seperti react channel. Saldo access key bersifat lifetime dan akan berkurang sesuai pemakaian. Setiap user akan mendapat random access key unik setelah order berhasil dikonfirmasi.","manualPaymentEnabled":true,"autoPaymentEnabled":false}'::jsonb)
      ON CONFLICT (key) DO NOTHING
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS monitor_totals (
        metric TEXT PRIMARY KEY,
        value BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE monitor_totals ADD COLUMN IF NOT EXISTS value BIGINT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE monitor_totals ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;

    await sql`
      CREATE TABLE IF NOT EXISTS monitor_daily_counters (
        day DATE PRIMARY KEY,
        ok_requests BIGINT NOT NULL DEFAULT 0,
        err_requests BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE monitor_daily_counters ADD COLUMN IF NOT EXISTS ok_requests BIGINT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE monitor_daily_counters ADD COLUMN IF NOT EXISTS err_requests BIGINT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE monitor_daily_counters ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;

    await sql`
      CREATE TABLE IF NOT EXISTS monitor_endpoint_hits (
        endpoint TEXT PRIMARY KEY,
        hits BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE monitor_endpoint_hits ADD COLUMN IF NOT EXISTS hits BIGINT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE monitor_endpoint_hits ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;

    await sql`
      CREATE TABLE IF NOT EXISTS monitor_live_feed (
        id BIGSERIAL PRIMARY KEY,
        ts TIMESTAMPTZ NOT NULL DEFAULT now(),
        method TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        status INT NOT NULL,
        time_ms INT NOT NULL DEFAULT 0
      )
    `;
    await sql`ALTER TABLE monitor_live_feed ADD COLUMN IF NOT EXISTS ts TIMESTAMPTZ NOT NULL DEFAULT now()`;
    await sql`ALTER TABLE monitor_live_feed ADD COLUMN IF NOT EXISTS method TEXT NOT NULL DEFAULT 'GET'`;
    await sql`ALTER TABLE monitor_live_feed ADD COLUMN IF NOT EXISTS endpoint TEXT NOT NULL DEFAULT '/'`;
    await sql`ALTER TABLE monitor_live_feed ADD COLUMN IF NOT EXISTS status INT NOT NULL DEFAULT 200`;
    await sql`ALTER TABLE monitor_live_feed ADD COLUMN IF NOT EXISTS time_ms INT NOT NULL DEFAULT 0`;
    try {
      await sql`CREATE INDEX IF NOT EXISTS monitor_live_feed_ts_idx ON monitor_live_feed (ts DESC)`;
    } catch (e) {
      // ignore
    }
    try {
      await sql`CREATE INDEX IF NOT EXISTS monitor_endpoint_hits_updated_idx ON monitor_endpoint_hits (updated_at DESC)`;
    } catch (e) {
      // ignore
    }

    await sql`
      CREATE TABLE IF NOT EXISTS announcements (
        id BIGSERIAL PRIMARY KEY,
        label TEXT NOT NULL DEFAULT 'Pengumuman',
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        is_enabled BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE announcements ADD COLUMN IF NOT EXISTS label TEXT NOT NULL DEFAULT 'Pengumuman'`;
    await sql`ALTER TABLE announcements ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT 'Pengumuman'`;
    await sql`ALTER TABLE announcements ADD COLUMN IF NOT EXISTS content TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE announcements ADD COLUMN IF NOT EXISTS is_enabled BOOLEAN NOT NULL DEFAULT true`;
    await sql`ALTER TABLE announcements ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    await sql`ALTER TABLE announcements ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    try {
      await sql`CREATE INDEX IF NOT EXISTS announcements_created_idx ON announcements (created_at DESC)`;
    } catch (e) {
      // ignore
    }

    await sql`
      CREATE TABLE IF NOT EXISTS changelog_entries (
        id BIGSERIAL PRIMARY KEY,
        label TEXT NOT NULL DEFAULT 'Update',
        title TEXT NULL,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE changelog_entries ADD COLUMN IF NOT EXISTS label TEXT NOT NULL DEFAULT 'Update'`;
    await sql`ALTER TABLE changelog_entries ADD COLUMN IF NOT EXISTS title TEXT NULL`;
    await sql`ALTER TABLE changelog_entries ADD COLUMN IF NOT EXISTS content TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE changelog_entries ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    await sql`ALTER TABLE changelog_entries ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    try {
      await sql`CREATE INDEX IF NOT EXISTS changelog_entries_created_idx ON changelog_entries (created_at DESC)`;
    } catch (e) {
      // ignore
    }

    await sql`
      INSERT INTO app_settings (key, value_json)
      VALUES ('announcement_popup', '{"enabled":true,"maxItems":5,"labels":["Pengumuman","Update","Maintenance","Disable"]}'::jsonb)
      ON CONFLICT (key) DO NOTHING
    `;


    await sql`
      CREATE TABLE IF NOT EXISTS redeem_codes (
        id BIGSERIAL PRIMARY KEY,
        code TEXT NOT NULL,
        applies_to TEXT NOT NULL DEFAULT 'all',
        percent_off INT NOT NULL DEFAULT 0,
        expires_at TIMESTAMPTZ NULL,
        is_active BOOLEAN NOT NULL DEFAULT true,
        note TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE redeem_codes ADD COLUMN IF NOT EXISTS code TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE redeem_codes ADD COLUMN IF NOT EXISTS applies_to TEXT NOT NULL DEFAULT 'all'`;
    await sql`ALTER TABLE redeem_codes ADD COLUMN IF NOT EXISTS percent_off INT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE redeem_codes ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE redeem_codes ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true`;
    await sql`ALTER TABLE redeem_codes ADD COLUMN IF NOT EXISTS note TEXT NULL`;
    await sql`ALTER TABLE redeem_codes ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    await sql`ALTER TABLE redeem_codes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    try {
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS redeem_codes_code_lower_uniq ON redeem_codes ((upper(code)))`;
    } catch (e) {
      // ignore
    }
    try {
      await sql`CREATE INDEX IF NOT EXISTS redeem_codes_created_idx ON redeem_codes (created_at DESC)`;
    } catch (e) {
      // ignore
    }

    try {
      const exclusiveSeed = await sql`SELECT key FROM app_settings WHERE key='feature_flags_exclusive_seed_v1' LIMIT 1`;
      if (!exclusiveSeed.rows[0]) {
        await sql`UPDATE feature_flags SET is_exclusive=true, updated_at=now() WHERE endpoint='/api/tools/reactchannel'`;
        await sql`
          INSERT INTO app_settings (key, value_json)
          VALUES ('feature_flags_exclusive_seed_v1', '{"done":true}'::jsonb)
          ON CONFLICT (key) DO NOTHING
        `;
      }
    } catch (_) {}

    // Best-effort FK (ignore errors if already exists)
    try {
      await sql`ALTER TABLE users ADD CONSTRAINT users_api_key_id_fk FOREIGN KEY (api_key_id) REFERENCES api_keys(id) ON DELETE SET NULL`;
    } catch (e) {
      // ignore
    }


    await sql`
      CREATE TABLE IF NOT EXISTS job_locks (
        name TEXT PRIMARY KEY,
        owner TEXT NULL,
        locked_until TIMESTAMPTZ NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE job_locks ADD COLUMN IF NOT EXISTS owner TEXT NULL`;
    await sql`ALTER TABLE job_locks ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE job_locks ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;

    await sql`
      CREATE TABLE IF NOT EXISTS support_reports (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
        username TEXT NULL,
        role_key TEXT NULL,
        role_name TEXT NULL,
        email TEXT NULL,
        endpoint_name TEXT NULL,
        endpoint_path TEXT NULL,
        issue_text TEXT NOT NULL,
        ip_address TEXT NULL,
        attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'pending',
        attempts INT NOT NULL DEFAULT 0,
        telegram_message_id BIGINT NULL,
        started_at TIMESTAMPTZ NULL,
        sent_at TIMESTAMPTZ NULL,
        error_message TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS user_id BIGINT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS username TEXT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS role_key TEXT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS role_name TEXT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS email TEXT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS endpoint_name TEXT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS endpoint_path TEXT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS issue_text TEXT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS ip_address TEXT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending'`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS attempts INT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS telegram_message_id BIGINT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS error_message TEXT NULL`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
    await sql`ALTER TABLE support_reports ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;

    try {
      await sql`CREATE INDEX IF NOT EXISTS support_reports_status_created_idx ON support_reports (status, created_at ASC)`;
    } catch (e) {
      // ignore
    }

  })();
  return _schemaReady;
}

module.exports = { sql, ensureSchema };
