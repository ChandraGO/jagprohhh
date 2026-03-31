const axios = require('axios');
const sharp = require('sharp');
const cloudinary = require('cloudinary').v2;
const { makeProxyUrl } = require('../../src/mediaProxy');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

function firstFilled(...values) {
  for (const value of values) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return '';
}

function isValidHttpUrl(input) {
  try {
    const url = new URL(String(input || ''));
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function parseTextParts(query) {
  const atasDirect = firstFilled(
    query.atas,
    query.top,
    query.textatas,
    query.teksatas,
    query.text_atas,
    query.text1
  );

  const bawahDirect = firstFilled(
    query.bawah,
    query.bottom,
    query.textbawah,
    query.teksbawah,
    query.text_bawah,
    query.text2
  );

  if (atasDirect || bawahDirect) {
    return {
      atas: atasDirect,
      bawah: bawahDirect,
    };
  }

  const combined = firstFilled(query.text, query.q, query.caption);
  if (!combined) return { atas: '', bawah: '' };

  const parts = String(combined).split('|');
  const atas = (parts[0] || '').trim();
  const bawah = parts.length > 1 ? parts.slice(1).join('|').trim() : '';

  return { atas, bawah };
}

function escapeMemegenText(text) {
  const value = String(text || '')
    .replace(/\r?\n/g, '~n')
    .replace(/_/g, '__')
    .replace(/-/g, '--')
    .replace(/\?/g, '~q')
    .replace(/&/g, '~a')
    .replace(/%/g, '~p')
    .replace(/#/g, '~h')
    .replace(/\//g, '~s')
    .replace(/\\/g, '~b')
    .replace(/</g, '~l')
    .replace(/>/g, '~g')
    .replace(/"/g, "''")
    .trim()
    .slice(0, 120);

  return value || '_';
}

async function fetchBuffer(url, options = {}) {
  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 45000,
    maxRedirects: 5,
    headers: {
      'User-Agent': 'JagoanProject-API/1.0',
      ...(options.headers || {}),
    },
    validateStatus: (s) => s >= 200 && s < 400,
  });

  return Buffer.from(response.data);
}

async function detectAnimated(url) {
  let contentType = '';
  let pathname = '';

  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {}

  try {
    const head = await axios.head(url, {
      timeout: 15000,
      maxRedirects: 5,
      headers: { 'User-Agent': 'JagoanProject-API/1.0' },
      validateStatus: (s) => s >= 200 && s < 500,
    });

    contentType = String(head.headers?.['content-type'] || '').toLowerCase();
  } catch {}

  if (/\.gif($|\?)/i.test(pathname) || contentType.includes('gif')) {
    return true;
  }

  const looksLikeWebp = /\.webp($|\?)/i.test(pathname) || contentType.includes('webp');
  if (!looksLikeWebp) return false;

  try {
    const probe = await fetchBuffer(url, { headers: { Range: 'bytes=0-4095' } });
    const ascii = probe.toString('ascii');
    if (ascii.includes('ANIM') || ascii.includes('ANMF')) return true;
    return false;
  } catch {
    return true;
  }
}

async function cropBottomWatermark(buffer, animated = false) {
  const image = sharp(buffer, { animated, pages: -1 });
  const meta = await image.metadata();

  const width = meta.width || 0;
  const pageHeight = meta.pageHeight || meta.height || 0;

  if (!width || !pageHeight) return buffer;

  const cropBottom = Math.max(18, Math.min(34, Math.round(pageHeight * 0.06)));
  const croppedHeight = pageHeight - cropBottom;

  if (croppedHeight < 10) return buffer;

  if (animated) {
    return await sharp(buffer, { animated: true, pages: -1 })
      .extract({
        left: 0,
        top: 0,
        width,
        height: croppedHeight,
      })
      .gif()
      .toBuffer();
  }

  return await sharp(buffer)
    .extract({
      left: 0,
      top: 0,
      width,
      height: croppedHeight,
    })
    .png()
    .toBuffer();
}

async function uploadBuffer(buffer, format) {
  return await new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: 'tmp-smeme',
          resource_type: 'image',
          format,
        },
        (err, result) => (err ? reject(err) : resolve(result))
      )
      .end(buffer);
  });
}

function buildSignedUrl(publicId, format, animated = false) {
  const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60;
  const options = {
    secure: true,
    sign_url: true,
    expires_at: expiresAt,
    resource_type: 'image',
    format,
  };

  if (animated && format === 'webp') {
    options.flags = 'awebp';
  }

  return cloudinary.url(publicId, options);
}

module.exports = async function smeme(req, res) {
  try {
    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      return res.status(500).json({
        creator: 'Jagoan project',
        status: false,
        message:
          'Cloudinary env belum diset (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).',
      });
    }

    const imageUrl = String(req.query.url || req.query.image || req.query.img || '').trim();
    if (!imageUrl) {
      return res.status(400).json({
        creator: 'Jagoan project',
        status: false,
        message: "Parameter 'url' wajib diisi.",
      });
    }

    if (!isValidHttpUrl(imageUrl)) {
      return res.status(400).json({
        creator: 'Jagoan project',
        status: false,
        message: "Parameter 'url' harus berupa link http/https yang valid.",
      });
    }

    const parsed = parseTextParts(req.query);
    const originalAtas = String(parsed.atas || '').trim();
    const originalBawah = String(parsed.bawah || '').trim();

    if (!originalAtas && !originalBawah) {
      return res.status(400).json({
        creator: 'Jagoan project',
        status: false,
        message:
          "Minimal isi salah satu teks. Bisa pakai 'text=atas|bawah', 'text=atas', 'text=|bawah', atau parameter terpisah 'atas' dan 'bawah'.",
      });
    }

    const animated = await detectAnimated(imageUrl);
    const atasForApi = originalAtas ? escapeMemegenText(originalAtas) : '_';
    const bawahForApi = originalBawah ? escapeMemegenText(originalBawah) : '_';
    const memeExt = animated ? 'gif' : 'png';

    const memeSourceUrl =
      `https://api.memegen.link/images/custom/${atasForApi}/${bawahForApi}.${memeExt}` +
      `?background=${encodeURIComponent(imageUrl)}`;

    const memeBuffer = await fetchBuffer(memeSourceUrl);
    const croppedBuffer = await cropBottomWatermark(memeBuffer, animated);
    const uploaded = await uploadBuffer(croppedBuffer, animated ? 'gif' : 'png');
    const stickerSignedUrl = buildSignedUrl(uploaded.public_id, 'webp', animated);
    const stickerUrl = makeProxyUrl(req, stickerSignedUrl);

    if (String(req.query.raw || '') === '1') {
      const rawResponse = await axios.get(stickerSignedUrl, {
        responseType: 'stream',
        timeout: 45000,
        maxRedirects: 5,
        headers: { 'User-Agent': 'JagoanProject-API/1.0' },
      });

      res.setHeader('Content-Type', rawResponse.headers['content-type'] || 'image/webp');
      rawResponse.data.pipe(res);
      return;
    }

    return res.json({
      creator: 'Jagoan project',
      status: true,
      result: {
        url: stickerUrl,
        expiresInMinutes: 30,
        animated,
        teks: {
          atas: originalAtas || null,
          bawah: originalBawah || null,
        },
      },
    });
  } catch (e) {
    return res.status(500).json({
      creator: 'Jagoan project',
      status: false,
      message: e?.response?.data?.message || e?.message || 'Gagal membuat sticker meme',
    });
  }
};
