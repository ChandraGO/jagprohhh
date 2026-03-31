const axios = require('axios');

// ================================
// GROQ (TEXT)
// ================================
// Disarankan pakai ENV agar aman.
// Contoh: export GROQ_API_KEY="gsk_..."
const GROQ_API_KEY = String(process.env.GROQ_API_KEY || '').trim();

async function groqCompoundQuery(prompt) {
  if (!GROQ_API_KEY) throw new Error('GROQ_API_KEY belum diset di environment.');

  const res = await axios.post(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      model: 'groq/compound-mini',
      messages: [
        {
          role: 'system',
          content:
            'Kamu adalah AI pintar yang selalu menjawab dalam bahasa Indonesia, ramah, akurat, dan membantu secara real time. ' +
            'Buat jawaban rapi dan mudah dibaca. ' +
            'Gunakan format "> " untuk judul/kesimpulan saja. ' +
            'Jangan gunakan ### atau ##. ' +
            'Jangan gunakan teks tebal **, jika perlu penekanan gunakan *italic*.'
        },
        { role: 'user', content: prompt }
      ],
      temperature: 0.7,
      max_tokens: 1024,
      top_p: 0.9,
      stream: false
    },
    {
      headers: {
        Authorization: `Bearer ${GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      timeout: 45000
    }
  );

  return (res.data.choices?.[0]?.message?.content || '').trim();
}

function normalizeAsterisks(text = '') {
  let out = String(text || '').replace(/\*\*(.+?)\*\*/g, '*$1*');
  out = out.replace(/\*\*/g, '*');
  return out;
}

// ================================
// FLATAI (IMAGE)
// ================================
const STYLES = {
  flataipro: 'Flat AI Pro',
  flatai: 'Flat AI Base',
  runware_quality: 'Standard',
  runware_new_quality: 'Quality+',
  realistic: 'Realistic',
  photo_skin: 'Real Skin',
  cinema: 'Cinematic',
  retro_anime: 'Retro Anime',
  'ghibli-style': 'Ghibli Style',
  midjourney_art: 'Midjourney Art',
  fantasy_armor: 'Fantasy Armor',
  robot_cyborg: 'Robot & Cyborg',
  disney_princess: 'Princess',
  amateurp: 'Daily Life',
  scifi_enviroments: 'Sci-Fi Environments',
  mythic_fantasy: 'Mythic Fantasy',
  pixel_art: 'Pixel Art',
  watercolor_painting: 'Watercolor Painting',
  diesel_punk: 'Diesel Punk',
  architectural: 'Architectural',
  style_1930s: '1930s',
  flat_anime: 'Flat Anime',
  mystical_realms: 'Mystical Realms',
  ecommerce: 'E-Commerce',
  cinema_style: 'Cinema'
};

async function getNonce() {
  const { data } = await axios.get('https://flatai.org/ai-image-generator-free-no-signup/', {
    headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 10)' },
    timeout: 45000
  });

  const nonce =
    data.match(/ai_generate_image_nonce["']\s*:\s*["']([a-f0-9]{10})["']/i)?.[1] ||
    data.match(/"nonce"\s*:\s*"([a-f0-9]{10})"/i)?.[1];

  if (!nonce) throw new Error('nonce not found');
  return nonce;
}

async function flatai(prompt, style = Object.keys(STYLES)[0], { aspect_ratio = '1:1', seed = Math.floor(Math.random() * 4294967295) } = {}) {
  if (!STYLES[style]) throw new Error('Style tidak dikenal');
  const nonce = await getNonce();

  const headers = {
    'user-agent': 'Mozilla/5.0 (Linux; Android 10)',
    'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'x-requested-with': 'XMLHttpRequest',
    origin: 'https://flatai.org',
    referer: 'https://flatai.org/ai-image-generator-free-no-signup/'
  };

  const body = new URLSearchParams({
    action: 'ai_generate_image',
    nonce,
    prompt,
    aspect_ratio,
    seed,
    style_model: style
  }).toString();

  const res = await axios.post('https://flatai.org/wp-admin/admin-ajax.php', body, { headers, timeout: 45000 });

  if (!res.data?.success) {
    throw new Error(res.data?.data?.message || 'generate gagal');
  }

  return {
    style,
    prompt: res.data.data.prompt,
    seed: res.data.data.seed,
    images: res.data.data.images
  };
}

function parseImgArgs(raw = '') {
  let text = (raw || '').trim();
  const out = { prompt: text, style: 'flataipro', aspect_ratio: '1:1', seed: undefined };

  const styleMatch = text.match(/--style\s+([a-z0-9_-]+)/i);
  if (styleMatch?.[1]) out.style = styleMatch[1];

  const arMatch = text.match(/--ar\s+([0-9]+\s*:\s*[0-9]+)/i);
  if (arMatch?.[1]) out.aspect_ratio = arMatch[1].replace(/\s+/g, '');

  const seedMatch = text.match(/--seed\s+(\d+)/i);
  if (seedMatch?.[1]) out.seed = Number(seedMatch[1]);

  out.prompt = text
    .replace(/--style\s+[a-z0-9_-]+/gi, '')
    .replace(/--ar\s+[0-9]+\s*:\s*[0-9]+/gi, '')
    .replace(/--seed\s+\d+/gi, '')
    .trim();

  return out;
}

function isImageRequest(text = '') {
  const t = (text || '').toLowerCase().trim();

  const strongStarts = [
    /^gambar\b/,
    /^foto\b/,
    /^image\b/,
    /^ilustrasi\b/,
    /^lukis\b/,
    /^draw\b/,
    /^buatkan\s+(gambar|foto|image|ilustrasi)\b/,
    /^bikinin\s+(gambar|foto|image|ilustrasi)\b/,
    /^buat\s+(gambar|foto|image|ilustrasi)\b/,
    /^generate\s+(gambar|foto|image)\b/,
    /^create\s+(image|gambar)\b/
  ];

  if (strongStarts.some((re) => re.test(t))) return true;

  const containsStrongPhrases = [
    'buatkan gambar',
    'bikinin gambar',
    'buat gambar',
    'generate gambar',
    'buatkan foto',
    'bikinin foto',
    'buat foto',
    'generate foto',
    'generate image',
    'buatkan image',
    'bikinin image',
    'create image',
    'buat ilustrasi',
    'carikan gambar',
    'buatkan ilustrasi'
  ];

  return containsStrongPhrases.some((p) => t.includes(p));
}

function stripImagePrefix(text = '') {
  return (text || '')
    .trim()
    .replace(/^(tolong|coba|please)?\s*/i, '')
    .replace(/^(buatkan|bikinin|buat|generate|create)?\s*/i, '')
    .replace(/^(gambar|foto|image|ilustrasi|lukis|draw)\s*/i, '')
    .trim();
}

module.exports = async function handler(req, res) {
  const q = (req.query.q || '').toString().trim();
  if (!q) return res.status(400).json({ status: false, message: 'q required' });

  try {
    // MODE IMAGE (AUTO)
    if (isImageRequest(q)) {
      const args = parseImgArgs(q);
      const prompt = stripImagePrefix(args.prompt);
      if (!prompt) return res.status(400).json({ status: false, message: 'Prompt gambar kosong' });
      if (!STYLES[args.style]) return res.status(400).json({ status: false, message: `Style tidak dikenal: ${args.style}` });

      const result = await flatai(prompt, args.style, {
        aspect_ratio: args.aspect_ratio,
        seed: typeof args.seed === 'number' ? args.seed : undefined
      });

      const imgUrl = result.images?.[0];
      if (!imgUrl) throw new Error('Gambar tidak ditemukan dari server.');

      return res.json({
        status: true,
        type: 'image',
        engine: 'flatai',
        prompt: result.prompt,
        style: result.style,
        styleName: STYLES[result.style],
        aspect_ratio: args.aspect_ratio,
        seed: result.seed,
        image: imgUrl,
        images: Array.isArray(result.images) ? result.images : [imgUrl]
      });
    }

    // MODE TEXT
    const raw = await groqCompoundQuery(`Jawab pertanyaan berikut dalam bahasa Indonesia secara jelas dan ramah:\n\n${q}`);
    const result = normalizeAsterisks(raw);
    return res.json({ status: true, type: 'text', model: 'groq/compound-mini', result });
  } catch (e) {
    return res.status(500).json({ status: false, message: String(e?.message || e) });
  }
};
