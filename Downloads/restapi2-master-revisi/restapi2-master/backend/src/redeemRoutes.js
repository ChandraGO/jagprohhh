const express = require('express');
const { sql, ensureSchema } = require('./db');
const { requireAdmin, send } = require('./security');

const adminRouter = express.Router();
const publicRouter = express.Router();

const REDEEM_TARGETS = ['all', 'plan', 'access_key'];

function normalizeRedeemTarget(target) {
  const value = String(target || 'all').trim().toLowerCase();
  return REDEEM_TARGETS.includes(value) ? value : 'all';
}

function normalizeRedeemCode(code) {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, '');
}

function formatDateTime(value) {
  if (!value) return null;
  try {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).replace(/\./g, ':');
  } catch (e) {
    return null;
  }
}

function mapRedeemCode(row) {
  const code = normalizeRedeemCode(row && row.code);
  const expiresAt = row && row.expires_at ? new Date(row.expires_at).toISOString() : null;
  const isExpired = !!(expiresAt && new Date(expiresAt).getTime() <= Date.now());
  return {
    id: row && row.id != null ? String(row.id) : null,
    code,
    appliesTo: normalizeRedeemTarget(row && row.applies_to),
    percentOff: Number(row && row.percent_off || 0),
    note: row && row.note ? String(row.note) : '',
    isActive: row ? row.is_active !== false : false,
    isExpired,
    expiresAt,
    expiresLabel: expiresAt ? formatDateTime(expiresAt) : 'Tanpa batas waktu',
    createdAt: row && row.created_at ? new Date(row.created_at).toISOString() : null,
    updatedAt: row && row.updated_at ? new Date(row.updated_at).toISOString() : null
  };
}

function calcRedeemPricing(amount, percentOff) {
  const base = Math.max(0, Number(amount || 0));
  const percent = Math.max(0, Math.min(100, Number(percentOff || 0)));
  const discountAmount = Math.round((base * percent) / 100);
  const finalAmount = Math.max(0, base - discountAmount);
  return {
    originalAmount: base,
    discountPercent: percent,
    discountAmount,
    finalAmount
  };
}

async function getRedeemCodeRowByCode(code) {
  await ensureSchema();
  const clean = normalizeRedeemCode(code);
  if (!clean) return null;
  const out = await sql`SELECT * FROM redeem_codes WHERE upper(code)=${clean} LIMIT 1`;
  return out.rows[0] || null;
}

function buildRedeemError(statusCode, message, meta) {
  const err = new Error(message);
  err.statusCode = Number(statusCode || 400);
  err.meta = meta || null;
  return err;
}

function targetMatches(codeTarget, wantedTarget) {
  const target = normalizeRedeemTarget(codeTarget);
  const wanted = normalizeRedeemTarget(wantedTarget);
  return target === 'all' || target === wanted;
}

async function validateRedeemCode(code, options = {}) {
  const cleanCode = normalizeRedeemCode(code);
  if (!cleanCode) {
    throw buildRedeemError(400, 'Kode redeem wajib diisi');
  }

  const wantedTarget = normalizeRedeemTarget(options.target || 'all');
  const row = await getRedeemCodeRowByCode(cleanCode);
  if (!row) {
    throw buildRedeemError(404, 'Kode redeem salah atau tidak tersedia');
  }

  const mapped = mapRedeemCode(row);

  if (!mapped.isActive) {
    throw buildRedeemError(400, 'Kode redeem sedang nonaktif');
  }

  if (mapped.isExpired) {
    throw buildRedeemError(400, 'Kode redeem sudah expired sampai ' + mapped.expiresLabel, { expiresAt: mapped.expiresAt });
  }

  if (!targetMatches(mapped.appliesTo, wantedTarget)) {
    const targetLabel = mapped.appliesTo === 'plan' ? 'pembelian limit / plan' : (mapped.appliesTo === 'access_key' ? 'pembelian access key' : 'semua pembelian');
    throw buildRedeemError(400, 'Kode redeem ini hanya berlaku untuk ' + targetLabel, { appliesTo: mapped.appliesTo });
  }

  const hasAmount = options.amount !== undefined && options.amount !== null && options.amount !== '';
  const pricing = hasAmount ? calcRedeemPricing(options.amount, mapped.percentOff) : null;

  return {
    redeem: mapped,
    pricing
  };
}

function buildRedeemPricingPayload(codeData, pricing) {
  return {
    redeemCode: codeData && codeData.redeem ? codeData.redeem.code : null,
    appliesTo: codeData && codeData.redeem ? codeData.redeem.appliesTo : null,
    percentOff: codeData && codeData.redeem ? Number(codeData.redeem.percentOff || 0) : 0,
    expiresAt: codeData && codeData.redeem ? codeData.redeem.expiresAt : null,
    originalAmount: pricing ? Number(pricing.originalAmount || 0) : 0,
    discountAmount: pricing ? Number(pricing.discountAmount || 0) : 0,
    finalAmount: pricing ? Number(pricing.finalAmount || 0) : 0,
    note: codeData && codeData.redeem ? codeData.redeem.note : ''
  };
}

publicRouter.post('/preview', async (req, res) => {
  try {
    const code = req.body && req.body.code;
    const target = req.body && req.body.target;
    const amount = req.body && req.body.amount !== undefined ? Number(req.body.amount) : undefined;
    const out = await validateRedeemCode(code, {
      target,
      amount: Number.isFinite(amount) ? amount : undefined
    });
    return res.json({
      status: true,
      message: 'Kode redeem berhasil dipakai',
      redeem: out.redeem,
      pricing: out.pricing
    });
  } catch (e) {
    return send(res, Number(e.statusCode || 400), {
      status: false,
      code: 'REDEEM_PREVIEW_FAILED',
      tag: 'bad_request',
      message: String(e.message || e),
      meta: e.meta || null
    });
  }
});

adminRouter.use(requireAdmin);

adminRouter.get('/', async (req, res) => {
  try {
    await ensureSchema();
    const out = await sql`SELECT * FROM redeem_codes ORDER BY created_at DESC LIMIT 100`;
    return res.json({ status: true, total: out.rows.length, codes: out.rows.map(mapRedeemCode) });
  } catch (e) {
    return send(res, 500, { status: false, code: 'REDEEM_LIST_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

adminRouter.post('/', async (req, res) => {
  try {
    await ensureSchema();
    const code = normalizeRedeemCode(req.body && req.body.code);
    const appliesTo = normalizeRedeemTarget(req.body && req.body.appliesTo);
    const percentOff = Number(req.body && req.body.percentOff);
    const note = String(req.body && req.body.note ? req.body.note : '').trim().slice(0, 300);
    const expiresRaw = req.body && req.body.expiresAt ? String(req.body.expiresAt).trim() : '';
    const isActive = req.body && req.body.isActive !== undefined ? !!req.body.isActive : true;

    if (!/^[A-Z0-9_-]{4,40}$/.test(code)) {
      return send(res, 400, { status: false, code: 'BAD_REQUEST', tag: 'bad_request', message: 'Kode redeem hanya boleh huruf kapital, angka, underscore, atau dash (4-40 karakter)' });
    }
    if (!Number.isFinite(percentOff) || percentOff <= 0 || percentOff > 100) {
      return send(res, 400, { status: false, code: 'BAD_REQUEST', tag: 'bad_request', message: 'Potongan harga harus 1-100 persen' });
    }

    let expiresAt = null;
    if (expiresRaw) {
      const parsed = new Date(expiresRaw);
      if (Number.isNaN(parsed.getTime())) {
        return send(res, 400, { status: false, code: 'BAD_REQUEST', tag: 'bad_request', message: 'Tanggal expired tidak valid' });
      }
      expiresAt = parsed.toISOString();
    }

    const inserted = await sql`
      INSERT INTO redeem_codes (code, applies_to, percent_off, expires_at, is_active, note, created_at, updated_at)
      VALUES (${code}, ${appliesTo}, ${Math.round(percentOff)}, ${expiresAt}::timestamptz, ${isActive}, ${note || null}, now(), now())
      RETURNING *
    `;
    return res.status(201).json({ status: true, message: 'Kode redeem berhasil dibuat', code: mapRedeemCode(inserted.rows[0]) });
  } catch (e) {
    const msg = /redeem_codes_code_lower_uniq|duplicate key/i.test(String(e && e.message ? e.message : e))
      ? 'Kode redeem sudah dipakai. Gunakan kode lain.'
      : String(e.message || e);
    return send(res, 500, { status: false, code: 'REDEEM_CREATE_FAILED', tag: 'server_error', message: msg });
  }
});

adminRouter.delete('/:id', async (req, res) => {
  try {
    await ensureSchema();
    const out = await sql`DELETE FROM redeem_codes WHERE id=${Number(req.params.id)} RETURNING id`;
    if (!out.rows[0]) return send(res, 404, { status: false, code: 'NOT_FOUND', tag: 'not_found', message: 'Kode redeem tidak ditemukan' });
    return res.json({ status: true, message: 'Kode redeem berhasil dihapus' });
  } catch (e) {
    return send(res, 500, { status: false, code: 'REDEEM_DELETE_FAILED', tag: 'server_error', message: String(e.message || e) });
  }
});

module.exports = {
  redeemAdminRoutes: adminRouter,
  redeemUserRoutes: publicRouter,
  normalizeRedeemCode,
  normalizeRedeemTarget,
  mapRedeemCode,
  calcRedeemPricing,
  validateRedeemCode,
  buildRedeemPricingPayload
};
