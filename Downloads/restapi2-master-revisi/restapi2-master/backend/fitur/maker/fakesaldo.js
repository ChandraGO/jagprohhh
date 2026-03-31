const axios = require("axios");
const fs = require("fs");
const path = require("path");
const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");
const cloudinary = require("cloudinary").v2;
const { makeProxyUrl } = require("../../src/mediaProxy");

// =========================
// Cloudinary Config
// =========================
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// =========================
// Font Register
// Samakan seperti plugin maker fakesaldo
// =========================
function registerFonts() {
  const fontCandidates = [
    path.join(process.cwd(), "backend", "assets", "fonts"),
    path.join(process.cwd(), "assets", "fonts"),
    path.join(__dirname, "..", "..", "assets", "fonts"),
    path.join(__dirname, "..", "..", "..", "assets", "fonts"),
  ];

  let montserratOk = false;
  let faOk = false;
  const tried = [];

  for (const base of fontCandidates) {
    const montserrat = path.join(base, "Montserrat-SemiBold.ttf");
    const faSolid = path.join(base, "fa-solid-900.ttf");

    tried.push({ base, montserrat, faSolid });

    if (!montserratOk && fs.existsSync(montserrat)) {
      GlobalFonts.registerFromPath(montserrat, "Montserrat SemiBold");
      montserratOk = true;
    }

    if (!faOk && fs.existsSync(faSolid)) {
      GlobalFonts.registerFromPath(faSolid, "FA6");
      faOk = true;
    }

    if (montserratOk && faOk) break;
  }

  return {
    ok: montserratOk && faOk,
    montserratOk,
    faOk,
    tried,
  };
}

const fontReg = registerFonts();

// =========================
// Config
// 100% menyesuaikan plugin
// =========================
const CONFIG = {
  templateUrl:
    process.env.FAKESALDO_TEMPLATE_URL ||
    "https://raw.githubusercontent.com/typographuniverse/uploader-Jagpro/main/Uploads/file-1774175305343.jpeg",

  uploadFolder: "tmp-fakesaldo",
  signedUrlMinutes: 30,

  layout: {
    gapNominalMata: 14,
    autoFollowMata: true,
    autoFormatNominal: true,
  },

  jam: {
    x: 80,
    y: 35,
    font: '20px "Montserrat SemiBold"',
    color: "#91cff4",
    opacity: 1,
    strokeWidth: 0,
    strokeColor: "#000000",
  },

  nominal: {
    x: 126,
    y: 103,
    font: '34px "Montserrat SemiBold"',
    color: "#FAFAFA",
    opacity: 1,
    strokeWidth: 0,
    strokeColor: "#000000",
  },

  mata: {
    type: "icon",
    text: "\uf070",
    fallbackText: "◉",
    x: 288.2,
    y: 115.08,
    font: 'bold 15px "FA6"',
    fallbackFont: "normal 18px sans-serif",
    color: "#ebeaea",
    opacity: 1,
    strokeWidth: 0,
    strokeColor: "#000000",
  },
};

// =========================
// Cache
// =========================
let cachedBg = null;

// =========================
// Helpers
// =========================
async function fetchImageBuffer(url) {
  const res = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 20000,
    maxRedirects: 5,
    headers: {
      "User-Agent": "JagoanProject-API/1.0",
    },
  });
  return Buffer.from(res.data);
}

async function getBg() {
  if (cachedBg) return cachedBg;
  cachedBg = await loadImage(await fetchImageBuffer(CONFIG.templateUrl));
  return cachedBg;
}

function normalizeSaldoInput(input) {
  return String(input || "").replace(/[^\d]/g, "");
}

function formatRibuan(input) {
  const digits = normalizeSaldoInput(input);
  if (!digits) return "0";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function isValidJam(jam) {
  return /^([01]\d|2[0-3])[\.:]([0-5]\d)$/.test(jam);
}

function normalizeJam(jam) {
  return String(jam).replace(":", ".");
}

function drawText(ctx, text, cfg) {
  ctx.save();
  ctx.font = cfg.font;
  ctx.fillStyle = cfg.color;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.globalAlpha = cfg.opacity ?? 1;

  if ((cfg.strokeWidth ?? 0) > 0) {
    ctx.lineWidth = cfg.strokeWidth;
    ctx.strokeStyle = cfg.strokeColor || "#000000";
    ctx.strokeText(text, cfg.x, cfg.y);
  }

  ctx.fillText(text, cfg.x, cfg.y);
  ctx.restore();
}

function measureTextWidth(ctx, text, cfg) {
  ctx.save();
  ctx.font = cfg.font;
  const width = ctx.measureText(text).width;
  ctx.restore();
  return width;
}

function drawIconWithFallback(ctx, cfg) {
  try {
    ctx.save();
    ctx.font = cfg.font;
    const width = ctx.measureText(cfg.text).width;
    ctx.restore();

    if (!width || width < 1) {
      drawText(ctx, cfg.fallbackText, {
        ...cfg,
        font: cfg.fallbackFont,
      });
      return;
    }

    drawText(ctx, cfg.text, cfg);
  } catch {
    drawText(ctx, cfg.fallbackText, {
      ...cfg,
      font: cfg.fallbackFont,
    });
  }
}

async function uploadPngToCloudinary(buffer) {
  return await new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: CONFIG.uploadFolder,
          resource_type: "image",
          format: "png",
        },
        (err, result) => (err ? reject(err) : resolve(result))
      )
      .end(buffer);
  });
}

// =========================
// Endpoint
// GET /api/maker/fakesaldo?jam=16.29&saldo=273.477
// GET /api/maker/fakesaldo?jam=16:29&saldo=Rp273.477&raw=1
// =========================
module.exports = async function fakesaldo(req, res) {
  try {
    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      return res.status(500).json({
        status: false,
        message:
          "Cloudinary env belum diset (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).",
      });
    }

    if (!fontReg.ok) {
      return res.status(500).json({
        status: false,
        message:
          "Font Montserrat-SemiBold.ttf atau fa-solid-900.ttf tidak ditemukan di backend/assets/fonts/",
        detail: fontReg,
        cwd: process.cwd(),
      });
    }

    const jamRaw = String(req.query.jam || "").trim();
    const saldoRaw = String(req.query.saldo || "").trim();
    const rawMode = String(req.query.raw || "").trim() === "1";

    if (!jamRaw) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'jam' wajib diisi. Contoh: 16.29",
      });
    }

    if (!saldoRaw) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'saldo' wajib diisi. Contoh: 273477 atau 273.477",
      });
    }

    if (!isValidJam(jamRaw)) {
      return res.status(400).json({
        status: false,
        message: "Format jam tidak valid. Gunakan format 16.29 atau 16:29",
      });
    }

    const saldoDigits = normalizeSaldoInput(saldoRaw);

    if (!/^\d{1,12}$/.test(saldoDigits)) {
      return res.status(400).json({
        status: false,
        message: "Parameter 'saldo' harus berupa angka dan maksimal 12 digit.",
      });
    }

    const jam = normalizeJam(jamRaw);
    const nominalText = CONFIG.layout.autoFormatNominal
      ? formatRibuan(saldoDigits)
      : String(saldoDigits);

    const bgImage = await getBg();
    const canvas = createCanvas(bgImage.width, bgImage.height);
    const ctx = canvas.getContext("2d");

    ctx.drawImage(bgImage, 0, 0, canvas.width, canvas.height);

    const jamCfg = { ...CONFIG.jam };
    const nominalCfg = { ...CONFIG.nominal };
    const mataCfg = { ...CONFIG.mata };

    if (CONFIG.layout.autoFollowMata) {
      const nominalWidth = measureTextWidth(ctx, nominalText, nominalCfg);
      mataCfg.x = nominalCfg.x + nominalWidth + CONFIG.layout.gapNominalMata;
    }

    drawText(ctx, jam, jamCfg);
    drawText(ctx, nominalText, nominalCfg);
    drawIconWithFallback(ctx, mataCfg);

    const out = canvas.toBuffer("image/png");

    // Mode raw seperti nokia raw
    if (rawMode) {
      res.setHeader("Content-Type", "image/png");
      res.setHeader(
        "Content-Disposition",
        'inline; filename="fakesaldo.png"'
      );
      return res.end(out);
    }

    const uploaded = await uploadPngToCloudinary(out);

    const expiresAt =
      Math.floor(Date.now() / 1000) + CONFIG.signedUrlMinutes * 60;

    const signedUrl = cloudinary.url(uploaded.public_id, {
      secure: true,
      sign_url: true,
      expires_at: expiresAt,
      resource_type: "image",
      format: "png",
    });

    const proxied = makeProxyUrl(req, signedUrl);

    return res.json({
      creator: "Jagoan project",
      status: true,
      result: {
        url: proxied,
        expiresInMinutes: CONFIG.signedUrlMinutes,
        meta: {
          jam,
          saldo: nominalText,
        },
      },
    });
  } catch (e) {
    return res.status(500).json({
      status: false,
      message: e?.message || "Gagal membuat fakesaldo",
    });
  }
};
