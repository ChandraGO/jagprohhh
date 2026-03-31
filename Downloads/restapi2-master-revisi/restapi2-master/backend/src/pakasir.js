const axios = require('axios');

function getBase() {
  return String(process.env.PAKASIR_BASE || 'https://app.pakasir.com').replace(/\/$/, '');
}

function buildPayUrl({ slug, amount, orderId, redirectUrl, qrisOnly }) {
  const url = new URL(`${getBase()}/pay/${encodeURIComponent(String(slug || ''))}/${encodeURIComponent(String(amount || 0))}`);
  if (orderId) url.searchParams.set('order_id', String(orderId));
  if (redirectUrl) url.searchParams.set('redirect', String(redirectUrl));
  if (Number(qrisOnly) === 1) url.searchParams.set('qris_only', '1');
  return url.toString();
}

async function getTransactionDetail({ project, amount, orderId, apiKey }) {
  const url = new URL(`${getBase()}/api/transactiondetail`);
  url.searchParams.set('project', String(project || ''));
  url.searchParams.set('amount', String(amount || 0));
  url.searchParams.set('order_id', String(orderId || ''));
  url.searchParams.set('api_key', String(apiKey || ''));

  const res = await axios.get(url.toString(), { timeout: 15000 });
  return res.data || {};
}

async function createTransaction({ method, project, amount, orderId, apiKey }) {
  const url = `${getBase()}/api/transactioncreate/${encodeURIComponent(String(method || 'qris'))}`;
  const res = await axios.post(url, {
    project,
    order_id: orderId,
    amount: Number(amount || 0),
    api_key: apiKey
  }, {
    timeout: 15000,
    headers: { 'Content-Type': 'application/json' }
  });
  return res.data || {};
}

module.exports = {
  buildPayUrl,
  getTransactionDetail,
  createTransaction
};
