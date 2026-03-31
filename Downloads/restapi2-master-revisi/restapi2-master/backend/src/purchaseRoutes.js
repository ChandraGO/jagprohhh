const express = require('express');

const { sql, ensureSchema } = require('./db');
const { PLANS, getPlan } = require('./planConfig');
const { requireUser, requireAdmin, send } = require('./security');
const { getTransactionDetail, createTransaction, buildPayUrl } = require('./pakasir');
const { applyPlanToUserAccount, getUserBillingRow, resolvePurchaseMode } = require('./planBilling');
const { validateRedeemCode, buildRedeemPricingPayload } = require('./redeemRoutes');

const router = express.Router();
const adminRouter = express.Router();

function makeOrderId() {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `PAY${y}${m}${da}-${rand}`;
}

function toPublicPlan(plan) {
  return {
    key: plan.key,
    name: plan.name,
    shortName: plan.shortName,
    icon: plan.icon,
    badge: plan.badge || null,
    amount: Number(plan.amount || 0),
    priceLabel: plan.priceLabel || null,
    durationLabel: plan.durationLabel || null,
    quotaLimit: Number(plan.quotaLimit || 0),
    durationDays: Number(plan.durationDays || 0),
    features: Array.isArray(plan.features) ? plan.features : [],
    isFree: plan.key === 'free',
    paymentOptions: plan.key === 'free'
      ? ['docs']
      : [
          { mode: 'manual', paymentMethod: 'manual_chat', label: 'Manual · Chat owner' },
          { mode: 'auto', paymentMethod: 'qris', label: 'Auto Order · Pakasir QRIS' }
        ]
  };
}

function getOwnerWhatsappNumber() {
  return String(process.env.ORDER_OWNER_WHATSAPP || process.env.ADMIN_WHATSAPP || '6282252509320').replace(/\D/g, '');
}

function buildManualWhatsAppUrl(order, plan) {
  const phone = getOwnerWhatsappNumber();
  const pricing = order && order.result_json && order.result_json.pricing ? order.result_json.pricing : null;
  const lines = [
    'Halo owner, saya mau bayar manual untuk upgrade REST API.',
    '',
    `Order ID: ${order.order_id}`,
    `Email: ${order.email}`,
    `Plan: ${plan.name}`,
    `Harga akhir: Rp ${Number(order.amount || 0).toLocaleString('id-ID')}`,
    `Metode: Manual Chat Owner`
  ];
  if (pricing && Number(pricing.discountAmount || 0) > 0) {
    lines.push(`Harga normal: Rp ${Number(pricing.originalAmount || order.amount || 0).toLocaleString('id-ID')}`);
    lines.push(`Diskon redeem: ${Number(pricing.percentOff || 0)}% (Rp ${Number(pricing.discountAmount || 0).toLocaleString('id-ID')})`);
    lines.push(`Kode redeem: ${pricing.redeemCode || '-'}`);
  }
  lines.push('', 'Mohon kirim instruksi pembayaran manual ya.');
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function mapOrderRow(row) {
  const plan = getPlan(row.plan_key);
  const meta = row.result_json || {};
  return {
    orderId: row.order_id,
    planKey: row.plan_key,
    plan: toPublicPlan(plan),
    userId: row.user_id ? String(row.user_id) : null,
    email: row.email,
    amount: Number(row.amount || 0),
    status: row.status,
    orderMode: row.order_mode,
    purchaseMode: row.purchase_mode,
    paymentMethod: row.payment_method,
    paymentProvider: row.payment_provider || null,
    manualWhatsappUrl: row.manual_whatsapp_url || null,
    paymentUrl: row.payment_url || null,
    payment: meta.payment || null,
    pricing: meta.pricing || null,
    localExpiredAt: meta.payment && meta.payment.localExpiredAt ? meta.payment.localExpiredAt : null,
    applyResult: meta.apply_result || null,
    providerStatus: meta.provider_status || null,
    notes: row.notes || null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    appliedAt: row.applied_at ? new Date(row.applied_at).toISOString() : null,
    result: meta
  };
}

async function getOrderById(orderId) {
  await ensureSchema();
  const out = await sql`SELECT * FROM plan_orders WHERE order_id=${String(orderId)} LIMIT 1`;
  return out.rows[0] || null;
}

async function touchOrder(orderId, patch) {
  const payload = JSON.stringify(patch || {});
  await sql`
    UPDATE plan_orders
    SET result_json = coalesce(result_json, '{}'::jsonb) || ${payload}::jsonb,
        updated_at=now()
    WHERE order_id=${String(orderId)}
  `;
}

function isAutoPaidStatus(raw) {
  const status = String(raw || '').trim().toLowerCase();
  return ['completed', 'paid', 'success', 'settlement'].includes(status);
}

function getOrderExpiryIso(row) {
  const meta = row && row.result_json ? row.result_json : {};
  const payment = meta && meta.payment ? meta.payment : {};
  if (payment && payment.localExpiredAt) return payment.localExpiredAt;
  const createdAt = row && row.created_at ? new Date(row.created_at) : null;
  if (!createdAt || Number.isNaN(createdAt.getTime())) return null;
  return new Date(createdAt.getTime() + 5 * 60 * 1000).toISOString();
}

async function expireOrderIfNeeded(orderOrId) {
  const row = typeof orderOrId === 'string' ? await getOrderById(orderOrId) : orderOrId;
  if (!row) return null;
  if (!['PENDING', 'AWAITING_MANUAL', 'FAILED', 'PROCESSING'].includes(String(row.status || ''))) return row;
  const expiresAt = getOrderExpiryIso(row);
  if (!expiresAt) return row;
  if (Date.now() < new Date(expiresAt).getTime()) return row;
  await sql`
    UPDATE plan_orders
    SET status='CANCELLED', updated_at=now(),
        result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
          checkout: {
            cancelledReason: 'expired',
            cancelledAt: new Date().toISOString(),
            message: 'Waktu pembayaran habis. Order dibatalkan otomatis.'
          }
        })}::jsonb
    WHERE order_id=${row.order_id}
      AND status IN ('PENDING', 'AWAITING_MANUAL', 'FAILED', 'PROCESSING')
  `
  return getOrderById(row.order_id);
}

async function syncAutoOrderIfPaid(orderId) {
  let order = await getOrderById(orderId);
  if (!order) throw new Error('Order tidak ditemukan');

  order = await expireOrderIfNeeded(order);
  if (!order) throw new Error('Order tidak ditemukan');

  if (order.order_mode !== 'auto' || order.payment_provider !== 'pakasir') {
    return order;
  }

  if (order.status === 'DONE' || order.status === 'CANCELLED') {
    return order;
  }

  const project = String(process.env.PAKASIR_PROJECT_SLUG || '').trim();
  const apiKey = String(process.env.PAKASIR_API_KEY || '').trim();
  if (!project || !apiKey) throw new Error('PAKASIR env belum lengkap');

  let detail;
  try {
    detail = await getTransactionDetail({
      project,
      amount: Number(order.amount || 0),
      orderId: order.order_id,
      apiKey
    });
  } catch (e) {
    await touchOrder(order.order_id, {
      provider_status: {
        lastCheckError: String(e && e.message ? e.message : e),
        checkedAt: new Date().toISOString()
      }
    });
    throw e;
  }

  const tx = detail && detail.transaction ? detail.transaction : {};
  const rawStatus = tx.status != null ? tx.status : detail.status;
  const providerStatus = String(rawStatus || '').trim().toLowerCase();

  await touchOrder(order.order_id, {
    provider_status: {
      status: providerStatus,
      rawStatus: rawStatus || null,
      completedAt: tx.completed_at || null,
      paymentMethod: tx.payment_method || order.payment_method || null,
      checkedAt: new Date().toISOString()
    }
  });

  if (!isAutoPaidStatus(providerStatus)) {
    return getOrderById(orderId);
  }

  const locked = await sql`
    UPDATE plan_orders
    SET status='PROCESSING', paid_at=COALESCE(paid_at, now()), updated_at=now()
    WHERE order_id=${order.order_id}
      AND status IN ('PENDING', 'FAILED')
    RETURNING *
  `;
  if (!locked.rows[0]) {
    return getOrderById(orderId);
  }
  const lockedRow = locked.rows[0];

  const applyResult = await applyPlanToUserAccount(lockedRow.user_id, lockedRow.plan_key, lockedRow.purchase_mode);

  await sql`
    UPDATE plan_orders
    SET status='DONE',
        paid_at=COALESCE(paid_at, now()),
        applied_at=COALESCE(applied_at, now()),
        updated_at=now(),
        result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
          provider_status: {
            status: providerStatus,
            rawStatus: rawStatus || null,
            completedAt: tx.completed_at || null,
            paymentMethod: tx.payment_method || order.payment_method || null,
            checkedAt: new Date().toISOString()
          },
          apply_result: applyResult,
          payment: Object.assign({}, (order.result_json || {}).payment || {}, {
            providerStatus,
            completedAt: tx.completed_at || null,
            paymentMethod: tx.payment_method || order.payment_method || null
          })
        })}::jsonb
    WHERE order_id=${order.order_id}
  `;

  return getOrderById(orderId);
}

router.get('/plans', async (req, res) => {
  return res.json({
    status: true,
    plans: PLANS.map(toPublicPlan)
  });
});

router.get('/orders', requireUser, async (req, res) => {
  await ensureSchema();
  const userId = Number(req.user.sub);
  const out = await sql`
    SELECT * FROM plan_orders
    WHERE user_id=${userId}
    ORDER BY created_at DESC
    LIMIT 30
  `;
  return res.json({ status: true, total: out.rows.length, orders: out.rows.map(mapOrderRow) });
});

router.post('/orders', requireUser, async (req, res) => {
  try {
    await ensureSchema();
    const userId = Number(req.user.sub);
    const billingRow = await getUserBillingRow(userId);
    if (!billingRow) {
      return send(res, 404, { status: false, code: 'USER_NOT_FOUND', tag: 'not_found', message: 'User tidak ditemukan' });
    }

    const planKey = String(req.body && req.body.planKey ? req.body.planKey : '').trim().toLowerCase();
    const orderMode = String(req.body && req.body.orderMode ? req.body.orderMode : '').trim().toLowerCase();
    const paymentMethod = String(req.body && req.body.paymentMethod ? req.body.paymentMethod : '').trim().toLowerCase();
    const note = String(req.body && req.body.note ? req.body.note : '').trim();

    const plan = getPlan(planKey);
    if (!plan || plan.key === 'free') {
      return send(res, 400, { status: false, code: 'INVALID_PLAN', tag: 'bad_request', message: 'Plan pembelian tidak valid' });
    }

    if (!['manual', 'auto'].includes(orderMode)) {
      return send(res, 400, { status: false, code: 'INVALID_MODE', tag: 'bad_request', message: 'orderMode harus manual atau auto' });
    }

    const resolvedPurchaseMode = resolvePurchaseMode(billingRow.plan_key || 'free', req.body && req.body.purchaseMode);
    const orderId = makeOrderId();
    const baseAmount = Number(plan.amount || 0);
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
      const redeemData = await validateRedeemCode(redeemCodeRaw, { target: 'plan', amount: baseAmount });
      pricingMeta = buildRedeemPricingPayload(redeemData, redeemData.pricing);
    }

    const amount = Number(pricingMeta.finalAmount || 0);

    if (orderMode === 'manual') {
      const payment = 'manual_chat';
      await sql`
        INSERT INTO plan_orders (order_id, user_id, email, plan_key, order_mode, purchase_mode, payment_method, payment_provider, amount, status, notes)
        VALUES (${orderId}, ${userId}, ${billingRow.email}, ${plan.key}, 'manual', ${resolvedPurchaseMode}, ${payment}, null, ${amount}, 'AWAITING_MANUAL', ${note || null})
      `;

      await sql`
        UPDATE plan_orders
        SET updated_at=now(),
            result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
              checkout: {
                mode: 'manual',
                message: 'Lanjutkan pembayaran dengan chat owner.',
                ownerWhatsapp: getOwnerWhatsappNumber()
              },
              pricing: pricingMeta
            })}::jsonb
        WHERE order_id=${orderId}
      `;

      let row = await getOrderById(orderId);
      const manualUrl = buildManualWhatsAppUrl(row, plan);
      await sql`UPDATE plan_orders SET manual_whatsapp_url=${manualUrl}, updated_at=now() WHERE order_id=${orderId}`;
      row = await getOrderById(orderId);
      return res.json({
        status: true,
        message: 'Order manual dibuat. Lanjutkan chat owner untuk pembayaran.',
        order: mapOrderRow(row)
      });
    }

    const normalizedPaymentMethod = paymentMethod || 'qris';
    if (normalizedPaymentMethod !== 'qris') {
      return send(res, 400, { status: false, code: 'INVALID_PAYMENT_METHOD', tag: 'bad_request', message: 'Saat ini auto order hanya mendukung QRIS Pakasir' });
    }

    const project = String(process.env.PAKASIR_PROJECT_SLUG || '').trim();
    const apiKey = String(process.env.PAKASIR_API_KEY || '').trim();
    if (!project || !apiKey) {
      return send(res, 500, { status: false, code: 'PAKASIR_ENV_MISSING', tag: 'server_error', message: 'PAKASIR_PROJECT_SLUG / PAKASIR_API_KEY belum diset' });
    }

    await sql`
      INSERT INTO plan_orders (order_id, user_id, email, plan_key, order_mode, purchase_mode, payment_method, payment_provider, amount, status, notes)
      VALUES (${orderId}, ${userId}, ${billingRow.email}, ${plan.key}, 'auto', ${resolvedPurchaseMode}, ${normalizedPaymentMethod}, 'pakasir', ${amount}, 'PENDING', ${note || null})
    `;

    try {
      const created = await createTransaction({
        method: normalizedPaymentMethod,
        project,
        amount,
        orderId,
        apiKey
      });
      const payment = created && created.payment ? created.payment : {};
      const paymentUrl = buildPayUrl({ slug: project, amount, orderId, qrisOnly: 1 });
      await sql`
        UPDATE plan_orders
        SET payment_url=${paymentUrl}, provider_reference=${payment.payment_number || null}, updated_at=now(),
            result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
              payment: {
                paymentMethod: payment.payment_method || normalizedPaymentMethod,
                amount: payment.amount || amount,
                fee: payment.fee || null,
                totalPayment: payment.total_payment || amount,
                paymentNumber: payment.payment_number || '',
                expiredAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
                localExpiredAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
                checkoutUrl: paymentUrl
              },
              pricing: pricingMeta
            })}::jsonb
        WHERE order_id=${orderId}
      `;
    } catch (e) {
      await sql`UPDATE plan_orders SET status='FAILED', updated_at=now(), notes=${String(e && e.message ? e.message : e)} WHERE order_id=${orderId}`;
      throw e;
    }

    const row = await getOrderById(orderId);
    return res.json({
      status: true,
      message: 'Order auto berhasil dibuat. Lanjutkan ke pembayaran QRIS.',
      order: mapOrderRow(row)
    });
  } catch (e) {
    return send(res, Number(e && e.statusCode ? e.statusCode : 500), { status: false, code: 'CREATE_ORDER_FAILED', tag: (e && e.statusCode ? 'bad_request' : 'server_error'), message: String(e && e.message ? e.message : e), meta: e && e.meta ? e.meta : null });
  }
});

router.get('/orders/:orderId', requireUser, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    let row = await getOrderById(orderId);
    if (!row) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order tidak ditemukan' });
    if (String(row.user_id || '') !== String(req.user.sub || '')) {
      return send(res, 403, { status: false, code: 'FORBIDDEN', tag: 'forbidden', message: 'Order ini bukan milik akun kamu' });
    }

    if (row.result_json && row.result_json.closed) {
      return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order ID tidak ditemukan' });
    }

    row = await expireOrderIfNeeded(row);
    if (row.result_json && row.result_json.closed) {
      return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order ID tidak ditemukan' });
    }

    const shouldSync = String(req.query.sync || '1') !== '0';
    if (shouldSync && row.order_mode === 'auto' && ['PENDING', 'FAILED', 'PROCESSING'].includes(String(row.status || ''))) {
      row = await syncAutoOrderIfPaid(orderId);
    }

    row = await expireOrderIfNeeded(row);
    return res.json({ status: true, order: mapOrderRow(row) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ORDER_READ_FAILED', tag: 'server_error', message: String(e && e.message ? e.message : e) });
  }
});

router.post('/orders/:orderId/check', requireUser, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const existing = await getOrderById(orderId);
    if (!existing) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order tidak ditemukan' });
    if (String(existing.user_id || '') !== String(req.user.sub || '')) {
      return send(res, 403, { status: false, code: 'FORBIDDEN', tag: 'forbidden', message: 'Order ini bukan milik akun kamu' });
    }
    let row = await expireOrderIfNeeded(existing);
    if (row.result_json && row.result_json.closed) {
      return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order ID tidak ditemukan' });
    }
    if (row.order_mode === 'auto' && ['PENDING', 'FAILED', 'PROCESSING'].includes(String(row.status || ''))) {
      row = await syncAutoOrderIfPaid(orderId);
    }
    row = await expireOrderIfNeeded(row);
    return res.json({ status: true, order: mapOrderRow(row) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ORDER_CHECK_FAILED', tag: 'server_error', message: String(e && e.message ? e.message : e) });
  }
});

router.post('/orders/:orderId/cancel', requireUser, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const existing = await getOrderById(orderId);
    if (!existing) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order tidak ditemukan' });
    if (String(existing.user_id || '') !== String(req.user.sub || '')) {
      return send(res, 403, { status: false, code: 'FORBIDDEN', tag: 'forbidden', message: 'Order ini bukan milik akun kamu' });
    }
    if (!['PENDING', 'AWAITING_MANUAL', 'FAILED'].includes(String(existing.status || ''))) {
      return send(res, 400, { status: false, code: 'BAD_STATE', tag: 'bad_request', message: `Order dengan status ${existing.status} tidak bisa dibatalkan` });
    }
    await sql`UPDATE plan_orders SET status='CANCELLED', updated_at=now() WHERE order_id=${orderId}`;
    const row = await getOrderById(orderId);
    return res.json({ status: true, message: 'Order dibatalkan', order: mapOrderRow(row) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ORDER_CANCEL_FAILED', tag: 'server_error', message: String(e && e.message ? e.message : e) });
  }
});

router.post('/orders/:orderId/close', requireUser, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const existing = await getOrderById(orderId);
    if (!existing) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order tidak ditemukan' });
    if (String(existing.user_id || '') !== String(req.user.sub || '')) {
      return send(res, 403, { status: false, code: 'FORBIDDEN', tag: 'forbidden', message: 'Order ini bukan milik akun kamu' });
    }
    await sql`
      UPDATE plan_orders
      SET updated_at=now(),
          result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
            closed: true,
            closedAt: new Date().toISOString()
          })}::jsonb
      WHERE order_id=${orderId}
    `;
    return res.json({ status: true, message: 'Order ditutup' });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ORDER_CLOSE_FAILED', tag: 'server_error', message: String(e && e.message ? e.message : e) });
  }
});

adminRouter.get('/orders', requireAdmin, async (req, res) => {
  try {
    await ensureSchema();
    const out = await sql`
      SELECT * FROM plan_orders
      ORDER BY created_at DESC
      LIMIT 100
    `;
    return res.json({ status: true, total: out.rows.length, orders: out.rows.map(mapOrderRow) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ADMIN_ORDER_LIST_FAILED', tag: 'server_error', message: String(e && e.message ? e.message : e) });
  }
});

adminRouter.post('/orders/:orderId/confirm', requireAdmin, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const existing = await getOrderById(orderId);
    if (!existing) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Order tidak ditemukan' });
    if (!['AWAITING_MANUAL', 'PENDING', 'FAILED', 'PROCESSING'].includes(String(existing.status || ''))) {
      return send(res, 400, { status: false, code: 'BAD_STATE', tag: 'bad_request', message: `Order dengan status ${existing.status} tidak bisa dikonfirmasi` });
    }

    const applyResult = await applyPlanToUserAccount(existing.user_id, existing.plan_key, req.body && req.body.purchaseMode ? req.body.purchaseMode : existing.purchase_mode);
    const note = String(req.body && req.body.note ? req.body.note : '').trim();

    await sql`
      UPDATE plan_orders
      SET status='DONE',
          paid_at=COALESCE(paid_at, now()),
          applied_at=COALESCE(applied_at, now()),
          updated_at=now(),
          notes=${note || existing.notes || null},
          result_json = coalesce(result_json, '{}'::jsonb) || ${JSON.stringify({
            apply_result: applyResult,
            manual_confirmation: {
              confirmedBy: String(req.admin && req.admin.sub ? req.admin.sub : 'admin'),
              confirmedAt: new Date().toISOString(),
              note: note || null
            }
          })}::jsonb
      WHERE order_id=${orderId}
    `;

    const row = await getOrderById(orderId);
    return res.json({ status: true, message: 'Order manual berhasil dikonfirmasi dan plan diterapkan', order: mapOrderRow(row) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'ADMIN_CONFIRM_FAILED', tag: 'server_error', message: String(e && e.message ? e.message : e) });
  }
});

module.exports = {
  purchaseRoutes: router,
  purchaseAdminRoutes: adminRouter
};
