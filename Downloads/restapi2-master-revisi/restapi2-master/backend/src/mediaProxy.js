const { URL } = require('url');

// Default allowed hosts for media proxy (can be overridden via env)
// Comma-separated list, e.g.: "res.cloudinary.com,im.runware.ai"
function getAllowedHosts() {
  const raw = process.env.MEDIA_PROXY_ALLOW_HOSTS;
  if (raw && String(raw).trim()) {
    return new Set(String(raw).split(',').map(s => s.trim()).filter(Boolean));
  }
  // sensible defaults for this project
  return new Set([
    'res.cloudinary.com',
    'im.runware.ai'
  ]);
}

function isSafeExternalUrl(u) {
  try {
    const url = new URL(u);

    // Only allow https
    if (url.protocol !== 'https:') {
      return { ok: false, reason: 'protocol_not_allowed' };
    }

    const allowed = getAllowedHosts();
    if (!allowed.has(url.host)) {
      return { ok: false, reason: 'host_not_allowed', host: url.host };
    }

    // Basic SSRF hardening: disallow credentials in URL
    if (url.username || url.password) {
      return { ok: false, reason: 'credentials_not_allowed' };
    }

    return { ok: true };
  } catch (e) {
    return { ok: false, reason: 'invalid_url' };
  }
}

// Build an internal URL that proxies the external media through this API.
// This prevents leaking the upstream provider URL to the client.
//
// Media proxy endpoint:
//   GET /api/media?u=<external_url>&apikey=<same_apikey>
function makeProxyUrl(req, externalUrl) {
  const proto = (req && req.protocol) || 'https';
  const host = req && req.get ? req.get('host') : null;
  const base = host ? `${proto}://${host}` : '';

  const apikey = req?.query?.apikey ? String(req.query.apikey) : '';
  const u = encodeURIComponent(String(externalUrl || ''));
  const keyPart = apikey ? `&apikey=${encodeURIComponent(apikey)}` : '';

  return `${base}/api/media?u=${u}${keyPart}`;
}

module.exports = { isSafeExternalUrl, makeProxyUrl };
