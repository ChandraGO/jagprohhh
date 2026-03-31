const axios = require('axios');
const { send } = require('../../src/security');

const PROVIDER_URL = 'https://www.kitsulabs.xyz/api/v1/facebook';

function normalizeText(v) {
  return String(v || '').trim();
}

function isValidFacebookUrl(url = '') {
  return /^https?:\/\/(?:www\.)?(?:facebook\.com|fb\.watch|m\.facebook\.com)\//i.test(normalizeText(url));
}

function inferLabel(item, index, total) {
  const raw = normalizeText(item && item.label);
  if (raw && raw.toLowerCase() !== 'download') return raw;

  const lowerUrl = normalizeText(item && item.url).toLowerCase();
  if (/mp3|audio/.test(lowerUrl)) return 'Mp3';
  if (total >= 3 && index === total - 1) return 'Mp3';
  if (index === 0) return '720p(HD)';
  if (index === 1) return '360p(SD)';
  return 'Download ' + (index + 1);
}

function normalizeDownloads(items) {
  const arr = Array.isArray(items) ? items : [];
  return arr
    .filter((item) => item && item.url)
    .map((item, index) => ({
      label: inferLabel(item, index, arr.length),
      url: item.url
    }));
}

module.exports = async function facebook(req, res) {
  try {
    const url = normalizeText(req.query.url);
    if (!url) {
      return send(res, 400, { status: false, message: 'Parameter url wajib diisi.' });
    }
    if (!isValidFacebookUrl(url)) {
      return send(res, 400, { status: false, message: 'URL Facebook tidak valid.' });
    }

    const response = await axios.get(PROVIDER_URL, {
      params: { url },
      timeout: 20000,
      validateStatus: () => true,
      headers: {
        'User-Agent': 'Mozilla/5.0'
      }
    });

    const body = response.data || {};
    if (response.status >= 400 || body.status !== true || !body.data) {
      return send(res, 500, {
        status: false,
        message: body.message || 'Gagal mengambil data Facebook downloader.'
      });
    }

    return send(res, 200, {
      status: true,
      data: {
        title: body.data.title || 'Facebook',
        thumb: body.data.thumb || '',
        downloads: normalizeDownloads(body.data.downloads)
      }
    });
  } catch (err) {
    return send(res, 500, {
      status: false,
      message: err && err.message ? err.message : 'Terjadi kesalahan saat memproses Facebook downloader.'
    });
  }
};
