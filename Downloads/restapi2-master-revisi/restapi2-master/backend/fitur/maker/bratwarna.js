const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas')
const axios = require('axios')
const fs = require('fs')
const path = require('path')
const os = require('os')

let cloudinary = null
try { cloudinary = require('../../lib/cloudinary') } catch (e) { cloudinary = null }

/* =========================
   🔤 FONT CONFIG
========================= */
const FONT_PATH =
  process.env.BRAT_FONT_PATH ||
  path.join(__dirname, '../../assets/fonts/NotoSerif-SemiBold.ttf')

let fontName = 'BratFont'

try {
  if (fs.existsSync(FONT_PATH)) {
    GlobalFonts.registerFromPath(FONT_PATH, fontName)
  } else {
    console.error('Font file not found:', FONT_PATH)
  }
} catch (e) {
  console.error('Font load error:', e)
}

/* =========================
   😀 iPhone Emoji (GitHub)
========================= */
const GITHUB_BASE_URL =
  'https://raw.githubusercontent.com/ChandraGO/png-emoji-iphone/main/emoji/'

const EMOJI_CACHE_DIR =
  process.env.EMOJI_CACHE_DIR || path.join(os.tmpdir(), 'jagoanproject', 'emoji_iphone')

try { fs.mkdirSync(EMOJI_CACHE_DIR, { recursive: true }) } catch {}

function isEmojiChar(ch) {
  const cp = ch.codePointAt(0)
  return cp > 0x2000
}

function toIphoneEmojiFilename(ch) {
  const code = Array.from(ch)
    .map(c => c.codePointAt(0).toString(16))
    .join('_')
    .toLowerCase()
  return `emoji_u${code}.png`
}

async function getIphoneEmojiBuffer(ch) {
  const fileName = toIphoneEmojiFilename(ch)
  const localPath = path.join(EMOJI_CACHE_DIR, fileName)

  if (fs.existsSync(localPath)) return fs.readFileSync(localPath)

  const r = await axios.get(GITHUB_BASE_URL + fileName, {
    responseType: 'arraybuffer',
    timeout: 20000,
    headers: { 'User-Agent': 'BratWarna-API/1.0' },
    validateStatus: s => s >= 200 && s < 400
  })

  const buf = Buffer.from(r.data)
  try { fs.writeFileSync(localPath, buf) } catch {}
  return buf
}

/* =========================
   🎯 COLOR NORMALIZER
========================= */
function normalizeHexColor(input) {
  let c = String(input || '').trim()

  if (!c) return '#000000'
  if (/^[0-9a-fA-F]{6}$/.test(c)) c = '#' + c
  if (/^[0-9a-fA-F]{3}$/.test(c)) c = '#' + c
  if (!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c)) return '#000000'

  return c
}

/* =========================
   📏 TEXT MEASURE
========================= */
function measureMixedText(ctx, str, fontSize) {
  let w = 0
  for (const ch of Array.from(str)) {
    w += isEmojiChar(ch) ? fontSize : ctx.measureText(ch).width
  }
  return w
}

/* =========================
   🎨 DRAW WORD
========================= */
async function drawMixedWord(ctx, word, x, y, fontSize, color) {
  for (const ch of Array.from(word)) {
    if (isEmojiChar(ch)) {
      try {
        const buf = await getIphoneEmojiBuffer(ch)
        const img = await loadImage(buf)
        ctx.drawImage(
          img,
          x,
          y + (fontSize * 0.12),
          fontSize * 0.85,
          fontSize * 0.85
        )
        x += fontSize
        continue
      } catch {}
    }

    ctx.fillStyle = color
    ctx.fillText(ch, x, y)
    x += ctx.measureText(ch).width
  }
  return x
}

/* =========================
   🚀 ENDPOINT
========================= */
module.exports = async function bratwarna(req, res) {
  try {
    /* ===== 900 CHAR LIMIT ===== */
    const textRaw = String(req.query.text || 'brat')
      .trim()
      .slice(0, 900)

    if (!textRaw) {
      return res.json({ status: false, message: 'Parameter text wajib.' })
    }

    const color = normalizeHexColor(req.query.kodewarna)
    const rawMode = req.query.raw === '1'

    const size = 512
    const padding = 35
    const maxW = size - padding * 2
    const availH = size - padding * 2

    const canvas = createCanvas(size, size)
    const ctx = canvas.getContext('2d')

    /* ===== AUTO SCALE BASED ON LENGTH ===== */
    let fontSize = Math.max(25, 130 - Math.floor(textRaw.length / 2))
    let lines = []
    let lineHeight = 0

    /* ===== WRAP ENGINE ===== */
    while (fontSize > 8) {
      ctx.font = `bold ${fontSize}px ${fontName}`
      lineHeight = Math.ceil(fontSize * 1.1)
      lines = []

      const words = textRaw.split(/\s+/)
      let currentLine = []
      let currentLineWidth = 0

      for (let word of words) {
        let tempWordW = measureMixedText(ctx, word, fontSize)

        if (currentLineWidth + tempWordW <= maxW) {
          currentLine.push(word)
          currentLineWidth += tempWordW + ctx.measureText(' ').width
        } else {
          if (tempWordW > maxW) {
            if (currentLine.length > 0) lines.push(currentLine)

            let brokenLine = []
            let brokenW = 0

            for (let ch of Array.from(word)) {
              let charW = isEmojiChar(ch) ? fontSize : ctx.measureText(ch).width

              if (brokenW + charW > maxW) {
                lines.push(brokenLine)
                brokenLine = [ch]
                brokenW = charW
              } else {
                brokenLine.push(ch)
                brokenW += charW
              }
            }

            currentLine = [brokenLine.join('')]
            currentLineWidth = brokenW + ctx.measureText(' ').width
          } else {
            if (currentLine.length > 0) lines.push(currentLine)
            currentLine = [word]
            currentLineWidth = tempWordW + ctx.measureText(' ').width
          }
        }
      }

      if (currentLine.length > 0) lines.push(currentLine)
      if ((lines.length * lineHeight) <= availH) break
      fontSize -= 4
    }

    /* ===== RENDER ===== */
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size, size)

    ctx.font = `bold ${fontSize}px ${fontName}`
    ctx.textBaseline = 'top'

    let y = (size - (lines.length * lineHeight)) / 2

    for (let i = 0; i < lines.length; i++) {
      let lineWords = lines[i]
      let x = padding

      let totalCharsW = 0
      for (const word of lineWords) {
        totalCharsW += measureMixedText(ctx, word, fontSize)
      }

      let spacing = ctx.measureText(' ').width
      if (lineWords.length > 1 && i !== lines.length - 1) {
        spacing = (maxW - totalCharsW) / (lineWords.length - 1)
      }

      for (let j = 0; j < lineWords.length; j++) {
        x = await drawMixedWord(ctx, lineWords[j], x, y, fontSize, color)
        if (j < lineWords.length - 1) x += spacing
      }

      y += lineHeight
    }

    const out = canvas.toBuffer('image/png')

    if (rawMode) {
      res.set('Content-Type', 'image/png')
      return res.send(out)
    }

    if (!cloudinary || !cloudinary.uploader) {
      return res.json({
        status: false,
        message: 'Cloudinary belum dikonfigurasi. Gunakan ?raw=1'
      })
    }

    const upload = await cloudinary.uploader.upload(
      `data:image/png;base64,${out.toString('base64')}`,
      { folder: 'bratwarna' }
    )

    return res.json({
      status: true,
      result: { url: upload.secure_url }
    })

  } catch (err) {
    console.error(err)
    return res.json({
      status: false,
      message: 'Gagal membuat bratwarna.'
    })
  }
}
