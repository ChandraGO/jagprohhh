// backend/fitur/maker/fakedev.js

const axios = require("axios");
const fs = require("fs");
const path = require("path");
const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");
const cloudinary = require("cloudinary").v2;
const { makeProxyUrl } = require("../../src/mediaProxy");

// ===== Cloudinary Config =====
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ===== Assets (boleh ganti) =====
const BG_URL =
  "https://raw.githubusercontent.com/typographuniverse/uploader-Jagpro/main/Uploads/file-1767704148981.jpeg";
const BADGE_URL =
  "https://raw.githubusercontent.com/ChandraGO/Data-Jagoan-Project/refs/heads/master/6hkvux.png";

// ===== Font register (robust) =====
function registerFontOrThrow() {
  const candidates = [
    // kalau Vercel root = backend/
    path.join(process.cwd(), "assets", "fonts", "DejaVuSans-Bold.ttf"),

    // kalau Vercel root = project root
    path.join(process.cwd(), "backend", "assets", "fonts", "DejaVuSans-Bold.ttf"),

    // fallback relatif dari file ini
    path.join(__dirname, "..", "..", "assets", "fonts", "DejaVuSans-Bold.ttf"),
    path.join(__dirname, "..", "..", "..", "assets", "fonts", "DejaVuSans-Bold.ttf"),
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      GlobalFonts.registerFromPath(p, "JagoanFont");
      return { ok: true, path: p };
    }
  }

  return { ok: false, tried: candidates };
}

const fontReg = registerFontOrThrow(); // dievaluasi sekali saat cold start

// ===== cache =====
let cachedBg = null;
let cachedBadge = null;

async function fetchImageBuffer(url) {
  const r = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 20000,
    headers: { "User-Agent": "JagoanProject-API/1.0" },
    maxRedirects: 5,
  });
  return Buffer.from(r.data);
}

async function getBg() {
  if (cachedBg) return cachedBg;
  cachedBg = await loadImage(await fetchImageBuffer(BG_URL));
  return cachedBg;
}

async function getBadge() {
  if (cachedBadge) return cachedBadge;
  cachedBadge = await loadImage(await fetchImageBuffer(BADGE_URL));
  return cachedBadge;
}

async function uploadPngToCloudinary(buffer) {
  return await new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: "tmp-fakedev",
          resource_type: "image",
          format: "png",
        },
        (err, result) => (err ? reject(err) : resolve(result))
      )
      .end(buffer);
  });
}

module.exports = async function fakedev(req, res) {
  try {
    // ===== Validasi Cloudinary =====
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

    // ===== Validasi font (jangan silent) =====
    if (!fontReg.ok) {
      return res.status(500).json({
        status: false,
        message:
          "Font tidak ditemukan. Pastikan file DejaVuSans-Bold.ttf ada di assets/fonts atau backend/assets/fonts.",
        tried: fontReg.tried,
        cwd: process.cwd(),
      });
    }

    const name = String(req.query.name || "").trim();
    const verified = String(req.query.verified || "false").toLowerCase() === "true";
    const imageUrl = String(req.query.image || "").trim();

    if (!name) return res.status(400).json({ status: false, message: "Parameter 'name' wajib diisi" });
    if (!imageUrl)
      return res.status(400).json({ status: false, message: "Parameter 'image' wajib diisi (URL gambar)" });

    const userImg = await loadImage(await fetchImageBuffer(imageUrl));
    const bg = await getBg();
    const badge = verified ? await getBadge() : null;

    const canvas = createCanvas(1080, 1080);
    const ctx = canvas.getContext("2d");

    // background
    ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);

    // foto profil lingkaran
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const radius = 263;

    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(userImg, centerX - radius, centerY - radius, radius * 2, radius * 2);
    ctx.restore();

    // teks melingkar + badge
    drawCircularTextTop(ctx, name.toUpperCase(), centerX, centerY, radius, badge);

    // debug cepat: gambar teks besar supaya pasti kelihatan
    // gunakan: &debug_draw=1
    if (String(req.query.debug_draw || "") === "1") {
      ctx.save();
      ctx.font = 'bold 90px "JagoanFont"';
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 6;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeText("DEBUG TEXT OK", centerX, 980);
      ctx.fillText("DEBUG TEXT OK", centerX, 980);
      ctx.restore();
    }

    const out = canvas.toBuffer("image/png");

    // debug base64 untuk cek dari /docs: &debug=1
    if (String(req.query.debug || "") === "1") {
      return res.json({
        creator: "Jagoan project",
        status: true,
        debug: {
          fontPath: fontReg.path,
          cwd: process.cwd(),
        },
        result: {
          mime: "image/png",
          base64: out.toString("base64"),
        },
      });
    }

    // upload
    const uploaded = await uploadPngToCloudinary(out);

    // signed URL 30 menit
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
      creator: "Jagoan project",
      status: true,
      result: {
        url: proxied,
        expiresInMinutes: 30,
      },
    });
  } catch (e) {
    return res.status(500).json({
      status: false,
      message: e?.message || "Gagal membuat fakedev",
    });
  }
};

function drawCircularTextTop(ctx, text, centerX, centerY, radius, badgeImage) {
  const fontSize = 72;
  const strokeWidth = 3;
  const strokeColor = "#000";
  const arcSpan = Math.PI * 0.7;
  const textRadius = radius + 75;

  ctx.font = `bold ${fontSize}px "JagoanFont"`;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = strokeWidth;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const chars = String(text || "").split("");
  const n = chars.length;
  const angleIncrement = n > 1 ? arcSpan / (n - 1) : 0;
  const start = Math.PI / 2 + arcSpan / 2;

  for (let i = 0; i < n; i++) {
    const char = chars[i];
    const angle = start - i * angleIncrement;
    const x = centerX + Math.cos(angle) * textRadius;
    const y = centerY + Math.sin(angle) * textRadius;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle - Math.PI / 2);
    ctx.strokeText(char, 0, 0);
    ctx.fillText(char, 0, 0);
    ctx.restore();
  }

  if (badgeImage && n > 0) {
    const endAngle = start - (n - 1) * angleIncrement;
    const badgeAngle = endAngle - angleIncrement;
    const badgeSize = Math.round(fontSize * 0.9);
    const bx = centerX + Math.cos(badgeAngle) * textRadius;
    const by = centerY + Math.sin(badgeAngle) * textRadius;
    ctx.drawImage(badgeImage, bx - badgeSize / 2, by - badgeSize / 2, badgeSize, badgeSize);
  }
}