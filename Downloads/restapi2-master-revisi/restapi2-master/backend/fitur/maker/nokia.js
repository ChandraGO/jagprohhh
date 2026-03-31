const fs = require("fs");
const path = require("path");
const axios = require("axios");
const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");
const cloudinary = require("cloudinary").v2;
const { makeProxyUrl } = require("../../src/mediaProxy");

const MAX_NAME = 17;
const MAX_LINES = 5;
const BODY_MAX_WIDTH = 700;
const BODY_LINE_HEIGHT = 75;

// =========================
// Cloudinary
// =========================
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// =========================
// Asset URLs
// =========================
const BG_URL =
  "https://raw.githubusercontent.com/ChandraGO/Data-Jagoan-Project/refs/heads/master/nokiamentahan.jpg";

const TEXTURE_URL =
  "https://raw.githubusercontent.com/ChandraGO/Data-Jagoan-Project/refs/heads/master/page-600x60065x65apix4t_20068.png";

// =========================
// Cache image
// =========================
let cachedBg = null;
let cachedTexture = null;

// =========================
// Register font
// =========================
function registerFontSafe() {
  const nokiaCandidates = [
    path.join(process.cwd(), "assets", "fonts", "NokjaOriginalSmallBold.ttf"),
    path.join(process.cwd(), "backend", "assets", "fonts", "NokjaOriginalSmallBold.ttf"),
    path.join(__dirname, "..", "..", "assets", "fonts", "NokjaOriginalSmallBold.ttf"),
    path.join(__dirname, "..", "..", "..", "assets", "fonts", "NokjaOriginalSmallBold.ttf"),
  ];

  const pixelCandidates = [
    path.join(process.cwd(), "assets", "fonts", "thin_pixel-7.ttf"),
    path.join(process.cwd(), "backend", "assets", "fonts", "thin_pixel-7.ttf"),
    path.join(__dirname, "..", "..", "assets", "fonts", "thin_pixel-7.ttf"),
    path.join(__dirname, "..", "..", "..", "assets", "fonts", "thin_pixel-7.ttf"),
  ];

  let nokiaPath = null;
  let pixelPath = null;

  for (const p of nokiaCandidates) {
    if (fs.existsSync(p)) {
      nokiaPath = p;
      break;
    }
  }

  for (const p of pixelCandidates) {
    if (fs.existsSync(p)) {
      pixelPath = p;
      break;
    }
  }

  if (!nokiaPath || !pixelPath) {
    return {
      ok: false,
      nokiaTried: nokiaCandidates,
      pixelTried: pixelCandidates,
    };
  }

  try {
    GlobalFonts.registerFromPath(nokiaPath, "Nokia");
    GlobalFonts.registerFromPath(pixelPath, "Pixel");
    return {
      ok: true,
      nokiaPath,
      pixelPath,
    };
  } catch (e) {
    return {
      ok: false,
      nokiaTried: nokiaCandidates,
      pixelTried: pixelCandidates,
      error: e.message,
    };
  }
}

const fontReg = registerFontSafe();

// =========================
// Helpers
// =========================
async function fetchImageBuffer(url) {
  const res = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 20000,
    headers: {
      "User-Agent": "JagoanProject-API/1.0",
    },
  });
  return Buffer.from(res.data);
}

async function getBg() {
  if (!cachedBg) {
    cachedBg = await loadImage(await fetchImageBuffer(BG_URL));
  }
  return cachedBg;
}

async function getTexture() {
  if (!cachedTexture) {
    cachedTexture = await loadImage(await fetchImageBuffer(TEXTURE_URL));
  }
  return cachedTexture;
}

function makeAlphaTexture(img) {
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);

  const imageData = ctx.getImageData(0, 0, c.width, c.height);
  const data = imageData.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = (r + g + b) / 3;

    let alpha = 0;
    if (lum > 18) alpha = Math.min(255, Math.round((lum - 18) * 3.2));

    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = alpha;
  }

  ctx.putImageData(imageData, 0, 0);
  return c;
}

function tintMask(maskCanvas, color) {
  const out = createCanvas(maskCanvas.width, maskCanvas.height);
  const ctx = out.getContext("2d");

  ctx.drawImage(maskCanvas, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.globalCompositeOperation = "source-over";

  return out;
}

function makeDotLayer(maskCanvas, textureAlphaCanvas, color) {
  const out = createCanvas(maskCanvas.width, maskCanvas.height);
  const ctx = out.getContext("2d");

  ctx.drawImage(textureAlphaCanvas, 0, 0, out.width, out.height);

  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(maskCanvas, 0, 0);

  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, out.width, out.height);

  ctx.globalCompositeOperation = "source-over";
  return out;
}

function makeOffsetLayer(maskCanvas, color, offsetX = 0, offsetY = 1) {
  const out = createCanvas(maskCanvas.width, maskCanvas.height);
  const ctx = out.getContext("2d");

  ctx.drawImage(maskCanvas, offsetX, offsetY);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.globalCompositeOperation = "source-over";

  return out;
}

function getHeaderFontSize(text) {
  const temp = createCanvas(10, 10);
  const tctx = temp.getContext("2d");

  let fontSize = 80;
  const maxWidth = 400;

  tctx.font = `${fontSize}px Nokia`;
  const width = tctx.measureText(text).width;

  if (width > maxWidth) {
    fontSize = Math.max(34, Math.floor((maxWidth / width) * fontSize));
  }

  return fontSize;
}

function wrapTextLines(ctx, text, maxWidth) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";

  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    const testWidth = ctx.measureText(testLine).width;

    if (testWidth > maxWidth) {
      if (!line) {
        // 1 kata terlalu panjang -> anggap melebihi limit template, jangan dipotong
        return { ok: false, reason: "Ada kata yang terlalu panjang untuk template Nokia." };
      }

      lines.push(line);
      line = word;
    } else {
      line = testLine;
    }
  }

  if (line) lines.push(line);

  if (lines.length > MAX_LINES) {
    return {
      ok: false,
      reason: `Text melebihi kapasitas template Nokia (${MAX_LINES} baris).`,
    };
  }

  return { ok: true, lines };
}

function drawHeaderMask(ctx, canvasWidth, text, blurPx = 0) {
  const fontSize = getHeaderFontSize(text);

  ctx.save();
  ctx.translate(canvasWidth / 2, 286);
  ctx.rotate(-0.02);
  ctx.font = `${fontSize}px Nokia`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.filter = blurPx > 0 ? `blur(${blurPx}px)` : "none";
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawBodyMask(ctx, text, blurPx = 0) {
  ctx.save();
  ctx.translate(100, 420);
  ctx.rotate(-0.015);
  ctx.font = "95px Pixel";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.filter = blurPx > 0 ? `blur(${blurPx}px)` : "none";

  const wrapped = wrapTextLines(ctx, text, BODY_MAX_WIDTH);
  if (!wrapped.ok) {
    ctx.restore();
    return wrapped;
  }

  let y = 0;
  for (const line of wrapped.lines) {
    ctx.fillText(line, 0, y);
    y += BODY_LINE_HEIGHT;
  }

  ctx.restore();
  return wrapped;
}

async function uploadPngToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "jagoanproject/maker/nokia",
        resource_type: "image",
        format: "png",
      },
      (err, result) => {
        if (err) return reject(err);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
}

// =========================
// Handler
// =========================
module.exports = async function nokiaHandler(req, res) {
  try {
    const nama = String(req.query.nama || "").trim();
    const text = String(req.query.text || "").trim();
    const raw = String(req.query.raw || "").trim() === "1";

    if (!nama || !text) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'nama' dan 'text' wajib diisi",
      });
    }

    if (nama.length > MAX_NAME) {
      return res.status(400).json({
        status: false,
        message: `Nama maksimal ${MAX_NAME} karakter`,
      });
    }

    if (!fontReg.ok) {
      return res.status(500).json({
        status: false,
        message: "Font Nokia belum tersedia. Pastikan file font sudah ada.",
        detail: {
          nokiaTried: fontReg.nokiaTried,
          pixelTried: fontReg.pixelTried,
          error: fontReg.error || null,
        },
      });
    }

    const tempCanvas = createCanvas(1000, 1000);
    const tempCtx = tempCanvas.getContext("2d");
    tempCtx.font = "95px Pixel";

    const wrappedCheck = wrapTextLines(tempCtx, text, BODY_MAX_WIDTH);
    if (!wrappedCheck.ok) {
      return res.status(400).json({
        status: false,
        message: wrappedCheck.reason,
      });
    }

    const bgImage = await getBg();
    const textureImage = await getTexture();
    const textureAlpha = makeAlphaTexture(textureImage);

    const canvas = createCanvas(bgImage.width, bgImage.height);
    const ctx = canvas.getContext("2d");

    ctx.drawImage(bgImage, 0, 0, canvas.width, canvas.height);

    // HEADER
    const headerSharpMask = createCanvas(canvas.width, canvas.height);
    const headerSoftMask = createCanvas(canvas.width, canvas.height);

    drawHeaderMask(headerSharpMask.getContext("2d"), canvas.width, nama, 0);
    drawHeaderMask(headerSoftMask.getContext("2d"), canvas.width, nama, 0.9);

    const headerBase = tintMask(headerSoftMask, "rgba(219,228,247,0.50)");
    const headerDots = makeDotLayer(headerSharpMask, textureAlpha, "rgba(240,245,255,0.90)");
    const headerShadow = makeOffsetLayer(headerSharpMask, "rgba(120,140,190,0.14)", 0, 1);

    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.drawImage(headerShadow, 0, 0);

    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.88;
    ctx.drawImage(headerBase, 0, 0);

    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.95;
    ctx.drawImage(headerDots, 0, 0);
    ctx.restore();

    // BODY
    const bodySharpMask = createCanvas(canvas.width, canvas.height);
    const bodySoftMask = createCanvas(canvas.width, canvas.height);

    const sharpDraw = drawBodyMask(bodySharpMask.getContext("2d"), text, 0);
    if (!sharpDraw.ok) {
      return res.status(400).json({
        status: false,
        message: sharpDraw.reason,
      });
    }

    const softDraw = drawBodyMask(bodySoftMask.getContext("2d"), text, 0.15);
    if (!softDraw.ok) {
      return res.status(400).json({
        status: false,
        message: softDraw.reason,
      });
    }

    const bodyBase = tintMask(bodySoftMask, "rgba(30,30,30,0.40)");
    const bodyDots = makeDotLayer(bodySharpMask, textureAlpha, "rgba(35,40,60,0.100)");
    const bodyHighlight = makeOffsetLayer(bodySharpMask, "rgba(255,255,255,0.05)", 1, 1);

    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.86;
    ctx.drawImage(bodyBase, 0, 0);

    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 1;
    ctx.drawImage(bodyDots, 0, 0);

    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.18;
    ctx.drawImage(bodyHighlight, 0, 0);
    ctx.restore();

    const resultBuffer = canvas.toBuffer("image/png");

    if (raw) {
      res.setHeader("Content-Type", "image/png");
      return res.send(resultBuffer);
    }

    const cloudReady =
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET;

    if (!cloudReady) {
      return res.json({
        status: true,
        result: {
          mime: "image/png",
          base64: resultBuffer.toString("base64"),
        },
      });
    }

    const uploaded = await uploadPngToCloudinary(resultBuffer);

    const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60;
    const signedUrl = cloudinary.url(uploaded.public_id, {
      secure: true,
      sign_url: true,
      expires_at: expiresAt,
      resource_type: "image",
      format: "png",
    });

    const proxied = makeProxyUrl(req, signedUrl);

    return res.json({
      status: true,
      result: {
        url: proxied,
        expiresInMinutes: 30,
      },
    });
  } catch (e) {
    return res.status(500).json({
      status: false,
      message: e.message || "Gagal membuat maker Nokia",
    });
  }
};
