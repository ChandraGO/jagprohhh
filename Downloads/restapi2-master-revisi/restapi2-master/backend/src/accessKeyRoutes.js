const express = require('express');
const { sql, ensureSchema } = require('./db');
const { requireUser, requireAdmin, send } = require('./security');
const { validateRedeemCode, buildRedeemPricingPayload } = require('./redeemRoutes');

const router = express.Router();
const adminRouter = express.Router();

const ACCESS_KEY_MANUAL_CONFIRM_MINUTES = 10;
const ACCESS_KEY_MANUAL_DELAY_MINUTES = 20;
const ACCESS_KEY_MANUAL_WINDOW_HOURS = 6;
const ACCESS_KEY_MANUAL_MAX_REQUESTS = 3;

function makeOrderId() {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `AK${y}${m}${da}-${rand}`;
}

function randomSegment(len = 24) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function buildDefaultAccessKeyNameFromEmail(email) {
  const local = String(email || '').split('@')[0] || '';
  const clean = local
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-')
    .replace(/^[_.-]+|[_.-]+$/g, '');
  return clean || 'access-key';
}

function normalizeCustomKey(value) {
  return String(value || '').trim();
}

function isValidCustomKey(value) {
  return /^[A-Za-z0-9_.-]{6,80}$/.test(String(value || ''));
}

function toIsoOrNull(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function addMinutesIso(value, minutes) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + (Number(minutes || 0) * 60 * 1000)).toISOString();
}

function getAccessKeyOrderExpiryIso(row) {
  const meta = row && row.result_json ? row.result_json : {};
  const checkout = meta && meta.checkout ? meta.checkout : {};
  if (checkout && checkout.manualExpiresAt) return toIsoOrNull(checkout.manualExpiresAt);
  return addMinutesIso(row && row.created_at ? row.created_at : null, ACCESS_KEY_MANUAL_CONFIRM_MINUTES);
}

function formatDurationFromMs(ms) {
  const totalSeconds = Math.max(1, Math.ceil(Number(ms || 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes <= 0) return `${seconds} detik`;
  if (seconds <= 0) return `${minutes} menit`;
  return `${minutes} menit ${seconds} detik`;
}

async function isAccessKeyValueTaken(value, excludeUserId) {
  const clean = normalizeCustomKey(value);
  if (!clean) return false;
  const out = excludeUserId
    ? await sql`SELECT id FROM users WHERE access_key_value=${clean} AND id<>${Number(excludeUserId)} LIMIT 1`
    : await sql`SELECT id FROM users WHERE access_key_value=${clean} LIMIT 1`;
  return !!out.rows[0];
}

async function generateUniqueAccessKey(userId) {
  await ensureSchema();
  for (let i = 0; i < 25; i++) {
    const candidate = `jgp_access_${randomSegment(24)}`;
    if (!(await isAccessKeyValueTaken(candidate, userId))) return candidate;
  }
  throw new Error('Gagal membuat random access key unik');
}

async function getAccessKeySettings() {
  await ensureSchema();
  const out = await sql`SELECT value_json FROM app_settings WHERE key='access_key' LIMIT 1`;
  const raw = out.rows[0] && out.rows[0].value_json ? out.rows[0].value_json : {};
  return {
    unitPrice: Number(raw.unitPrice || 1000),
    defaultName: String(raw.defaultName || 'Access Key'),
    description: String(raw.description || 'Access key dipakai untuk fitur tertentu seperti react channel. Saldo access key bersifat lifetime dan akan berkurang sesuai pemakaian. Setiap user akan mendapat random access key unik setelah order berhasil dikonfirmasi.'),
    manualPaymentEnabled: raw.manualPaymentEnabled !== false,
    autoPaymentEnabled: !!raw.autoPaymentEnabled,
    manualWhatsappNumber: String(raw.manualWhatsappNumber || process.env.ORDER_OWNER_WHATSAPP || process.env.ADMIN_WHATSAPP || '6282252509320').replace(/\D/g, '')
  };
}

function buildManualWhatsAppUrl(order, settings) {
  const pricing = order && order.result_json && order.result_json.pricing ? order.result_json.pricing : null;
  const lines = [
    'Halo admin, saya mau beli access key manual.',
    '',
    `Order ID: ${order.order_id}`,
    `Email: ${order.email}`,
    `Jumlah akses: ${Number(order.qty || 0)}`,
    `Harga per akses: Rp ${Number(order.unit_price || 0).toLocaleString('id-ID')}`,
    `Total akhir: Rp ${Number(order.amount || 0).toLocaleString('id-ID')}`,
    `Nama key: ${order.access_key_name || buildDefaultAccessKeyNameFromEmail(order.email)}`
  ];
  if (pricing && Number(pricing.discountAmount || 0) > 0) {
    lines.push(`Harga normal: Rp ${Number(pricing.originalAmount || order.amount || 0).toLocaleString('id-ID')}`);
    lines.push(`Diskon redeem: ${Number(pricing.percentOff || 0)}% (Rp ${Number(pricing.discountAmount || 0).toLocaleString('id-ID')})`);
    lines.push(`Kode redeem: ${pricing.redeemCode || '-'}`);
  }
  lines.push('', 'Segera transfer maksimal 10 menit dari sekarang.', 'Jika belum ada konfirmasi dalam 10 menit, request akan auto ditolak dan pembayaran dianggap tidak sah. Wajib request ulang.', 'Setelah pembayaran disetujui, sistem akan membuat random access key unik untuk user ini.');
  return `https://wa.me/${settings.manualWhatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function mapOrder(row) {
  const expiresAt = getAccessKeyOrderExpiryIso(row);
  return {
    orderId: row.order_id,
    userId: row.user_id ? String(row.user_id) : null,
    email: row.email,
    accessKeyName: row.access_key_name || buildDefaultAccessKeyNameFromEmail(row.email),
    accessKeyValue: row.access_key_value || null,
    qty: Number(row.qty || row.quantity || 0),
    unitPrice: Number(row.unit_price || 0),
    amount: Number(row.amount || 0),
    orderMode: row.order_mode,
    paymentMethod: row.payment_method,
    paymentProvider: row.payment_provider || null,
    status: row.status,
    manualWhatsappUrl: row.manual_whatsapp_url || null,
    notes: row.notes || null,
    pricing: row.result_json && row.result_json.pricing ? row.result_json.pricing : null,
    expiresAt,
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    appliedAt: row.applied_at ? new Date(row.applied_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    result: row.result_json || {}
  };
}

async function getOrderById(orderId) {
  await ensureSchema();
  const out = await sql`SELECT * FROM access_key_orders WHERE order_id=${String(orderId)} LIMIT 1`;
  return out.rows[0] || null;
}

async function expireAccessKeyOrderIfNeeded(orderOrId) {
  const row = typeof orderOrId === 'string' ? await getOrderById(orderOrId) : orderOrId;
  if (!row) return null;
  if (!['AWAITING_MANUAL', 'PENDING'].includes(String(row.status || ''))) return row;

  const expiresAt = getAccessKeyOrderExpiryIso(row);
  if (!expiresAt) return row;
  if (Date.now() < new Date(expiresAt).getTime()) return row;

  await sql`
    UPDATE access_key_orders
    SET status='REJECTED',
        updated_at=now(),
        notes=${row.notes || 'Auto ditolak karena tidak ada konfirmasi pembayaran dalam 10 menit'},
        result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
          checkout: {
            cancelledReason: 'manual_payment_timeout',
            cancelledAt: new Date().toISOString(),
            message: 'Tidak ada konfirmasi pembayaran dalam 10 menit. Order auto ditolak dan pembayaran dianggap tidak sah.'
          }
        })}::jsonb
    WHERE order_id=${row.order_id}
      AND status IN ('AWAITING_MANUAL', 'PENDING')
  `;
  return getOrderById(row.order_id);
}

async function expireAccessKeyOrdersForUser(userId) {
  await ensureSchema();
  const out = await sql`
    SELECT order_id
    FROM access_key_orders
    WHERE user_id=${Number(userId)}
      AND status IN ('AWAITING_MANUAL', 'PENDING')
    ORDER BY created_at DESC
    LIMIT 20
  `;
  for (const item of out.rows) {
    await expireAccessKeyOrderIfNeeded(item.order_id);
  }
}

async function expireAllActiveAccessKeyOrders() {
  await ensureSchema();
  const out = await sql`
    SELECT order_id
    FROM access_key_orders
    WHERE status IN ('AWAITING_MANUAL', 'PENDING')
    ORDER BY created_at DESC
    LIMIT 100
  `;
  for (const item of out.rows) {
    await expireAccessKeyOrderIfNeeded(item.order_id);
  }
}

async function applyAccessKeyOrder(row, adminName, note) {
  const current = await sql`SELECT id, email, access_key_balance, access_key_name, access_key_value FROM users WHERE id=${Number(row.user_id)} LIMIT 1`;
  const user = current.rows[0];
  if (!user) throw new Error('User tidak ditemukan');

  const nextBalance = Number(user.access_key_balance || 0) + Number(row.qty || 0);
  const nextName = row.access_key_name || user.access_key_name || buildDefaultAccessKeyNameFromEmail(row.email || user.email);
  const nextValue = user.access_key_value || await generateUniqueAccessKey(user.id);

  await sql`
    UPDATE users
    SET access_key_balance=${nextBalance},
        access_key_name=${nextName},
        access_key_value=${nextValue}
    WHERE id=${Number(row.user_id)}
  `;

  await sql`
    UPDATE access_key_orders
    SET status='DONE',
        access_key_value=${nextValue},
        paid_at=COALESCE(paid_at, now()),
        applied_at=COALESCE(applied_at, now()),
        updated_at=now(),
        notes=${note || row.notes || null},
        result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
          applied: {
            balanceAdded: Number(row.qty || 0),
            nextBalance,
            confirmedBy: adminName || 'admin',
            confirmedAt: new Date().toISOString(),
            accessKeyValue: nextValue
          }
        })}::jsonb
    WHERE order_id=${row.order_id}
  `;

  return getOrderById(row.order_id);
}

router.get('/config', requireUser, async (req, res) => {
  try {
    const settings = await getAccessKeySettings();
    return res.json({ status: true, settings });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_CONFIG_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

router.get('/orders', requireUser, async (req, res) => {
  try {
    await expireAccessKeyOrdersForUser(req.user.sub);
    const out = await sql`SELECT * FROM access_key_orders WHERE user_id=${Number(req.user.sub)} ORDER BY created_at DESC LIMIT 50`;
    return res.json({ status: true, total: out.rows.length, orders: out.rows.map(mapOrder) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_ORDER_LIST_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

router.post('/orders', requireUser, async (req, res) => {
  try {
    const settings = await getAccessKeySettings();
    if (!settings.manualPaymentEnabled && !settings.autoPaymentEnabled) {
      return send(res, 400, { status: false, code: 'ACCESS_KEY_ORDER_DISABLED', tag: 'bad_request', message: 'Pembelian access key sedang dimatikan admin' });
    }

    const qty = Number(req.body && req.body.qty);
    const note = String(req.body && req.body.note ? req.body.note : '').trim();
    const orderMode = settings.manualPaymentEnabled ? 'manual' : 'auto';

    if (!Number.isInteger(qty) || qty <= 0) {
      return send(res, 400, { status: false, code: 'INVALID_QTY', tag: 'bad_request', message: 'Jumlah access key harus angka bulat minimal 1' });
    }

    const userId = Number(req.user.sub);
    await expireAccessKeyOrdersForUser(userId);

    const recentCountOut = await sql`
      SELECT COUNT(*)::int AS total
      FROM access_key_orders
      WHERE user_id=${userId}
        AND created_at >= now() - interval '6 hours'
    `;
    const recentCount = Number((recentCountOut.rows[0] && recentCountOut.rows[0].total) || 0);
    if (recentCount >= ACCESS_KEY_MANUAL_MAX_REQUESTS) {
      return send(res, 429, {
        status: false,
        code: 'ACCESS_KEY_REQUEST_LIMIT',
        tag: 'rate_limit',
        message: `Request access key maksimal ${ACCESS_KEY_MANUAL_MAX_REQUESTS} kali dalam ${ACCESS_KEY_MANUAL_WINDOW_HOURS} jam per akun. Silakan tunggu sampai window request kamu lewat lalu coba lagi.`
      });
    }

    const lastOrderOut = await sql`
      SELECT order_id, created_at
      FROM access_key_orders
      WHERE user_id=${userId}
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const lastOrder = lastOrderOut.rows[0];
    if (lastOrder && lastOrder.created_at) {
      const nextAllowedAtMs = new Date(lastOrder.created_at).getTime() + (ACCESS_KEY_MANUAL_DELAY_MINUTES * 60 * 1000);
      if (Date.now() < nextAllowedAtMs) {
        return send(res, 429, {
          status: false,
          code: 'ACCESS_KEY_REQUEST_DELAY',
          tag: 'rate_limit',
          message: `Antar request access key wajib jeda ${ACCESS_KEY_MANUAL_DELAY_MINUTES} menit. Coba lagi dalam ${formatDurationFromMs(nextAllowedAtMs - Date.now())}.`
        });
      }
    }

    const userOut = await sql`SELECT id, email, access_key_name FROM users WHERE id=${userId} LIMIT 1`;
    const user = userOut.rows[0];
    if (!user) return send(res, 404, { status: false, code: 'USER_NOT_FOUND', tag: 'not_found', message: 'User tidak ditemukan' });

    const orderId = makeOrderId();
    const baseAmount = qty * Number(settings.unitPrice || 0);
    const redeemCodeRaw = req.body && req.body.redeemCode ? String(req.body.redeemCode).trim() : '';
    let pricingMeta = {
      originalAmount: baseAmount,
      discountAmount: 0,
      finalAmount: baseAmount,
      percentOff: 0,
      redeemCode: null,
      appliesTo: null,
      expiresAt: null,
      note: ''
    };
    if (redeemCodeRaw) {
      const redeemData = await validateRedeemCode(redeemCodeRaw, { target: 'access_key', amount: baseAmount });
      pricingMeta = buildRedeemPricingPayload(redeemData, redeemData.pricing);
    }
    const amount = Number(pricingMeta.finalAmount || 0);
    await sql`
      INSERT INTO access_key_orders (
        order_id, user_id, email, access_key_name, access_key_value, qty, quantity, unit_price, amount, order_mode, payment_method, status, notes
      ) VALUES (
        ${orderId}, ${userId}, ${user.email}, ${user.access_key_name || buildDefaultAccessKeyNameFromEmail(user.email)}, ${null}, ${qty}, ${qty}, ${Number(settings.unitPrice || 0)}, ${amount}, ${orderMode}, 'manual_chat', 'AWAITING_MANUAL', ${note || null}
      )
    `;
    let row = await getOrderById(orderId);
    const expiresAt = getAccessKeyOrderExpiryIso(row);
    await sql`
      UPDATE access_key_orders
      SET updated_at=now(),
          result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
            checkout: {
              mode: 'manual',
              ownerWhatsapp: settings.manualWhatsappNumber || null,
              manualExpiresAt: expiresAt,
              requestRules: {
                confirmWithinMinutes: ACCESS_KEY_MANUAL_CONFIRM_MINUTES,
                maxRequestsPerWindow: ACCESS_KEY_MANUAL_MAX_REQUESTS,
                windowHours: ACCESS_KEY_MANUAL_WINDOW_HOURS,
                delayBetweenRequestsMinutes: ACCESS_KEY_MANUAL_DELAY_MINUTES
              },
              message: 'Segera transfer dalam 10 menit. Jika tidak ada konfirmasi, order akan auto ditolak dan pembayaran tidak sah. Wajib request ulang.'
            },
            pricing: pricingMeta
          })}::jsonb
      WHERE order_id=${orderId}
    `;
    row = await getOrderById(orderId);
    const wa = buildManualWhatsAppUrl(row, settings);
    await sql`UPDATE access_key_orders SET manual_whatsapp_url=${wa}, updated_at=now() WHERE order_id=${orderId}`;
    row = await getOrderById(orderId);
    return res.json({
      status: true,
      message: 'Request pembayaran manual berhasil dibuat. Segera transfer dalam 10 menit. Jika tidak ada konfirmasi, request akan auto ditolak dan pembayaran tidak sah. Untuk request berikutnya ada jeda 20 menit dan maksimal 3 kali dalam 6 jam.',
      order: mapOrder(row),
      settings
    });
  } catch (e) {
    return send(res, Number(e && e.statusCode ? e.statusCode : 500), { status: false, code: 'ACCESS_KEY_ORDER_CREATE_FAILED', tag: (e && e.statusCode ? 'bad_request' : 'server_error'), message: String(e.message || e), meta: e && e.meta ? e.meta : null });
  }
});

router.get('/orders/:orderId', requireUser, async (req, res) => {
  try {
    let row = await getOrderById(req.params.orderId);
    if (!row) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order tidak ditemukan' });
    if (String(row.user_id || '') !== String(req.user.sub || '')) return send(res, 403, { status: false, code: 'FORBIDDEN', tag: 'forbidden', message: 'Order ini bukan milik akun kamu' });
    row = await expireAccessKeyOrderIfNeeded(row);
    return res.json({ status: true, order: mapOrder(row) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_ORDER_READ_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

router.post('/orders/:orderId/cancel', requireUser, async (req, res) => {
  try {
    let row = await getOrderById(req.params.orderId);
    if (!row) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order tidak ditemukan' });
    if (String(row.user_id || '') !== String(req.user.sub || '')) return send(res, 403, { status: false, code: 'FORBIDDEN', tag: 'forbidden', message: 'Order ini bukan milik akun kamu' });
    row = await expireAccessKeyOrderIfNeeded(row);
    if (!['AWAITING_MANUAL', 'PENDING'].includes(String(row.status || ''))) return send(res, 400, { status: false, code: 'BAD_STATE', tag: 'bad_request', message: `Order dengan status ${row.status} tidak bisa dibatalkan` });
    await sql`UPDATE access_key_orders SET status='CANCELLED', updated_at=now() WHERE order_id=${String(req.params.orderId)}`;
    return res.json({ status: true, message: 'Order dibatalkan', order: mapOrder(await getOrderById(req.params.orderId)) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_ORDER_CANCEL_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

router.post('/rename', requireUser, async (req, res) => {
  try {
    const customKey = normalizeCustomKey(req.body && req.body.customKey ? req.body.customKey : '');
    if (!customKey) return send(res, 400, { status: false, code: 'BAD_REQUEST', tag: 'bad_request', message: 'Custom key wajib diisi' });
    if (customKey && !isValidCustomKey(customKey)) {
      return send(res, 400, { status: false, code: 'INVALID_CUSTOM_KEY', tag: 'bad_request', message: 'Custom key hanya boleh huruf, angka, underscore, dash, titik (6-80 karakter)' });
    }

    const out = await sql`SELECT id, access_key_balance FROM users WHERE id=${Number(req.user.sub)} LIMIT 1`;
    const row = out.rows[0];
    if (!row) return send(res, 404, { status: false, code: 'USER_NOT_FOUND', tag: 'not_found', message: 'User tidak ditemukan' });
    if (Number(row.access_key_balance || 0) <= 0) return send(res, 400, { status: false, code: 'NO_ACCESS_KEY', tag: 'bad_request', message: 'Fitur custom key hanya tersedia jika user punya minimal 1 access key' });
    if (customKey && (await isAccessKeyValueTaken(customKey, row.id))) {
      return send(res, 409, { status: false, code: 'ACCESS_KEY_CONFLICT', tag: 'conflict', message: 'Custom access key sudah dipakai user lain' });
    }

    await sql`UPDATE users SET access_key_value=${customKey} WHERE id=${Number(req.user.sub)}`;
    return res.json({ status: true, message: 'Access key berhasil diperbarui' });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_RENAME_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.get('/settings', requireAdmin, async (req, res) => {
  try {
    const settings = await getAccessKeySettings();
    return res.json({ status: true, settings });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_ADMIN_SETTINGS_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.patch('/settings', requireAdmin, async (req, res) => {
  try {
    const current = await getAccessKeySettings();
    const next = {
      unitPrice: Number(req.body && req.body.unitPrice !== undefined ? req.body.unitPrice : current.unitPrice),
      defaultName: String(req.body && req.body.defaultName !== undefined ? req.body.defaultName : current.defaultName),
      description: String(req.body && req.body.description !== undefined ? req.body.description : current.description),
      manualPaymentEnabled: req.body && req.body.manualPaymentEnabled !== undefined ? !!req.body.manualPaymentEnabled : current.manualPaymentEnabled,
      autoPaymentEnabled: req.body && req.body.autoPaymentEnabled !== undefined ? !!req.body.autoPaymentEnabled : current.autoPaymentEnabled,
      manualWhatsappNumber: String(req.body && req.body.manualWhatsappNumber !== undefined ? req.body.manualWhatsappNumber : current.manualWhatsappNumber).replace(/\D/g, '')
    };
    if (!Number.isFinite(next.unitPrice) || next.unitPrice < 0) return send(res, 400, { status: false, code: 'BAD_REQUEST', tag: 'bad_request', message: 'unitPrice harus angka >= 0' });

    await sql`UPDATE app_settings SET value_json=${JSON.stringify(next)}::jsonb, updated_at=now() WHERE key='access_key'`;
    return res.json({ status: true, message: 'Setting access key berhasil disimpan', settings: next });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_ADMIN_SETTINGS_SAVE_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.get('/orders', requireAdmin, async (req, res) => {
  try {
    await expireAllActiveAccessKeyOrders();
    const out = await sql`SELECT * FROM access_key_orders ORDER BY created_at DESC LIMIT 100`;
    return res.json({ status: true, total: out.rows.length, orders: out.rows.map(mapOrder) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_ADMIN_ORDER_LIST_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.post('/orders/:orderId/confirm', requireAdmin, async (req, res) => {
  try {
    let row = await getOrderById(req.params.orderId);
    if (!row) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order tidak ditemukan' });
    row = await expireAccessKeyOrderIfNeeded(row);
    if (!['AWAITING_MANUAL', 'PENDING'].includes(String(row.status || ''))) return send(res, 400, { status: false, code: 'BAD_STATE', tag: 'bad_request', message: `Order dengan status ${row.status} tidak bisa dikonfirmasi` });
    const applied = await applyAccessKeyOrder(row, req.admin && req.admin.sub, String(req.body && req.body.note ? req.body.note : '').trim());
    return res.json({ status: true, message: 'Order access key berhasil dikonfirmasi', order: mapOrder(applied) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_ADMIN_CONFIRM_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.post('/orders/:orderId/reject', requireAdmin, async (req, res) => {
  try {
    let row = await getOrderById(req.params.orderId);
    if (!row) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order tidak ditemukan' });
    row = await expireAccessKeyOrderIfNeeded(row);
    if (['DONE', 'CANCELLED', 'REJECTED'].includes(String(row.status || ''))) return send(res, 400, { status: false, code: 'BAD_STATE', tag: 'bad_request', message: `Order dengan status ${row.status} tidak bisa ditolak` });
    const note = String(req.body && req.body.note ? req.body.note : '').trim();
    await sql`UPDATE access_key_orders SET status='REJECTED', notes=${note || row.notes || null}, updated_at=now() WHERE order_id=${String(req.params.orderId)}`;
    return res.json({ status: true, message: 'Order access key ditolak', order: mapOrder(await getOrderById(req.params.orderId)) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ACCESS_KEY_ADMIN_REJECT_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

async function consumeAccessKeyByValue(accessKeyValue, meta = {}) {
  await ensureSchema();
  const value = normalizeCustomKey(accessKeyValue);
  if (!value) {
    const err = new Error('access_key wajib diisi');
    err.statusCode = 401;
    throw err;
  }
  const out = await sql`SELECT id, email, access_key_balance, access_key_name, access_key_value FROM users WHERE access_key_value=${value} LIMIT 1`;
  const row = out.rows[0];
  if (!row) {
    const err = new Error('Access key tidak valid');
    err.statusCode = 401;
    throw err;
  }
  if (Number(row.access_key_balance || 0) <= 0) {
    const err = new Error('Saldo access key habis');
    err.statusCode = 429;
    throw err;
  }
  const upd = await sql`UPDATE users SET access_key_balance=access_key_balance-1 WHERE id=${Number(row.id)} AND access_key_balance > 0 RETURNING access_key_balance`;
  if (!upd.rows[0]) {
    const err = new Error('Saldo access key habis');
    err.statusCode = 429;
    throw err;
  }
  return {
    userId: Number(row.id),
    email: row.email,
    accessKeyName: row.access_key_name || buildDefaultAccessKeyNameFromEmail(row.email),
    accessKeyValue: row.access_key_value,
    remainingBalance: Number(upd.rows[0].access_key_balance || 0),
    meta
  };
}

module.exports = {
  accessKeyRoutes: router,
  accessKeyAdminRoutes: adminRouter,
  getAccessKeySettings,
  consumeAccessKeyByValue,
  generateUniqueAccessKey,
  isValidCustomKey,
  isAccessKeyValueTaken
};
