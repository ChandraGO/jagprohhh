const axios = require('axios')
const cheerio = require('cheerio')
const { XMLParser } = require('fast-xml-parser')

const CREATOR = 'Jagoan project'

function isValidUserApiKey(apikey) {
  return !!apikey
}

function isTruthyRaw(value) {
  return ['1', 'true', 'yes', 'raw'].includes(String(value || '').toLowerCase().trim())
}

function buildHeaders() {
  return {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
    'cache-control': 'max-age=0',
    'dpr': '2',
    'viewport-width': '980',
    'sec-ch-ua': '"Chromium";v="136", "Google Chrome";v="136", "Not.A/Brand";v="99"',
    'sec-ch-ua-mobile': '?1',
    'sec-ch-ua-platform': '"Android"',
    'sec-ch-ua-platform-version': '"15.0.0"',
    'sec-ch-ua-model': '"25028RN03A"',
    'sec-ch-ua-full-version-list': '"Chromium";v="136.0.7103.125", "Google Chrome";v="136.0.7103.125", "Not.A/Brand";v="99.0.0.0"',
    'sec-ch-prefers-color-scheme': 'light',
    'dnt': '1',
    'upgrade-insecure-requests': '1',
    'sec-fetch-site': 'same-origin',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-user': '?1',
    'sec-fetch-dest': 'document',
    'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    'priority': 'u=0, i'
  }
}

function isValidInstagramUrl(url = '') {
  return /^https?:\/\/(?:www\.)?instagram\.com\/(?:p|reel|reels|tv)\/[A-Za-z0-9_-]+(?:\/)?(?:\?.*)?$/i.test(String(url).trim())
}

function getMediaType(item = {}) {
  if (Array.isArray(item.carousel_media) && item.carousel_media.length > 0) return 'carousel'
  if (item.video_versions || item.video_dash_manifest || item.media_type === 2 || /reel|video/i.test(String(item?.product_type || ''))) return 'video'
  if (item.image_versions2) return 'image'
  return 'unknown'
}

function parseScriptJson(html = '') {
  const $ = cheerio.load(html)
  let scriptJson = null

  $('script[type="application/json"]').each((_, el) => {
    const content = $(el).html()
    if (!content || !content.includes('xdt_api__v1__media__shortcode__web_info')) return
    try {
      scriptJson = JSON.parse(content)
      return false
    } catch (e) {}
  })

  return scriptJson
}

function extractItem(scriptJson = {}) {
  return scriptJson?.require?.[0]?.[3]?.[0]?.__bbox?.require?.[0]?.[3]?.[1]?.__bbox?.result?.data?.xdt_api__v1__media__shortcode__web_info?.items?.[0] || null
}

function normalizeThumbs(item = {}) {
  return (item.image_versions2?.candidates || []).map((img) => ({
    url: img.url,
    resolution: `${img.width}x${img.height}`,
    width: Number(img.width || 0),
    height: Number(img.height || 0)
  }))
}

function parseDashManifest(dashXml = '') {
  if (!dashXml) return { videos: [], audios: [] }

  const parser = new XMLParser({ ignoreAttributes: false })
  const manifest = parser.parse(dashXml)
  const period = manifest?.MPD?.Period
  const adaptationSets = Array.isArray(period?.AdaptationSet) ? period.AdaptationSet : (period?.AdaptationSet ? [period.AdaptationSet] : [])

  const videos = []
  const audios = []

  for (const set of adaptationSets) {
    if (!set) continue

    const isVideo = set['@_contentType'] === 'video'
    const isAudio = set['@_contentType'] === 'audio'
    const representations = Array.isArray(set.Representation) ? set.Representation : (set.Representation ? [set.Representation] : [])

    for (const rep of representations) {
      if (!rep) continue
      const base = {
        url: rep.BaseURL,
        bandwidth: Number(rep['@_bandwidth'] || 0),
        codecs: rep['@_codecs'] || '',
        mimeType: rep['@_mimeType'] || ''
      }

      if (isVideo) {
        videos.push({
          ...base,
          resolution: `${rep['@_width'] || 0}x${rep['@_height'] || 0}`,
          width: Number(rep['@_width'] || 0),
          height: Number(rep['@_height'] || 0),
          qualityLabel: rep['@_FBQualityLabel'] || ''
        })
      } else if (isAudio) {
        audios.push(base)
      }
    }
  }

  videos.sort((a, b) => b.bandwidth - a.bandwidth)
  audios.sort((a, b) => b.bandwidth - a.bandwidth)

  return { videos, audios }
}

function buildBasePayload(item = {}) {
  return {
    metadata: {
      id: item.id || null,
      code: item.code || null,
      type: getMediaType(item),
      productType: item.product_type || '',
      caption: item.caption?.text || '',
      takenAt: item.taken_at || null,
      createTime: item.taken_at ? new Date(item.taken_at * 1000).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }) : null,
      likeCount: Number(item.like_count || 0),
      commentCount: Number(item.comment_count || 0),
      playCount: Number(item.play_count || 0)
    },
    author: {
      id: item.user?.pk || null,
      username: item.user?.username || 'N/A',
      fullName: item.user?.full_name || '',
      profilePic: item.user?.hd_profile_pic_url_info?.url || '',
      verified: Boolean(item.user?.is_verified)
    }
  }
}

function buildImageResult(item = {}) {
  return {
    ...buildBasePayload(item),
    media: {
      total_slides: 1,
      thumbnails: normalizeThumbs(item),
      slides: [
        {
          slide_id: item.id || null,
          index: 1,
          images: normalizeThumbs(item),
          videos: []
        }
      ]
    }
  }
}

function buildVideoResult(item = {}) {
  const dash = parseDashManifest(item.video_dash_manifest || '')
  const directVideos = (item.video_versions || []).map((v) => ({
    url: v.url,
    resolution: `${v.width || 0}x${v.height || 0}`,
    width: Number(v.width || 0),
    height: Number(v.height || 0),
    type: v.type || 'video/mp4'
  }))

  return {
    ...buildBasePayload(item),
    media: {
      thumbnails: normalizeThumbs(item),
      videos: dash.videos.length ? dash.videos : directVideos,
      audios: dash.audios,
      directVideos
    }
  }
}

function buildCarouselResult(item = {}) {
  const slides = (item.carousel_media || []).map((slideItem, index) => ({
    slide_id: slideItem.id || null,
    index: index + 1,
    type: getMediaType(slideItem),
    images: normalizeThumbs(slideItem),
    videos: (slideItem.video_versions || []).map((v) => ({
      url: v.url,
      resolution: `${v.width || 0}x${v.height || 0}`,
      width: Number(v.width || 0),
      height: Number(v.height || 0),
      type: v.type || 'video/mp4'
    }))
  }))

  return {
    ...buildBasePayload(item),
    media: {
      total_slides: slides.length,
      thumbnails: normalizeThumbs(item),
      slides
    }
  }
}

async function scrapeInstagram(url) {
  const response = await axios.get(url, {
    headers: buildHeaders(),
    timeout: 15000,
    validateStatus: (status) => status >= 200 && status < 500
  })

  if (response.status >= 400) {
    throw new Error(`Instagram mengembalikan status ${response.status}`)
  }

  const scriptJson = parseScriptJson(response.data)
  if (!scriptJson) {
    throw new Error('Data script tidak ditemukan. Kemungkinan URL salah, konten private, login wall, atau IP terkena block.')
  }

  const item = extractItem(scriptJson)
  if (!item) {
    throw new Error('Struct item tidak ditemukan dalam JSON Instagram.')
  }

  const mediaType = getMediaType(item)

  if (mediaType === 'carousel') return buildCarouselResult(item)
  if (mediaType === 'video') return buildVideoResult(item)
  if (mediaType === 'image') return buildImageResult(item)

  return {
    ...buildBasePayload(item),
    media: {
      thumbnails: normalizeThumbs(item)
    }
  }
}

module.exports = async function handler(req, res) {
  const url = String(req.query.url || req.query.link || '').trim()
  const userApiKey = String(req.query.apikey || '').trim()
  const rawMode = isTruthyRaw(req.query.raw)

  if (!userApiKey) {
    return res.status(403).json({
      creator: CREATOR,
      status: false,
      message: 'Parameter apikey wajib diisi'
    })
  }

  if (!isValidUserApiKey(userApiKey)) {
    return res.status(403).json({
      creator: CREATOR,
      status: false,
      message: 'Apikey tidak valid'
    })
  }

  if (!url) {
    return res.status(400).json({
      creator: CREATOR,
      status: false,
      message: 'Parameter url wajib diisi'
    })
  }

  if (!isValidInstagramUrl(url)) {
    return res.status(400).json({
      creator: CREATOR,
      status: false,
      message: 'URL Instagram tidak valid. Gunakan link post/reel/tv Instagram.'
    })
  }

  try {
    const result = await scrapeInstagram(url)

    if (rawMode) {
      return res.status(200).json({
        creator: CREATOR,
        status: true,
        result
      })
    }

    return res.status(200).json({
      creator: CREATOR,
      status: true,
      endpoint: '/api/downloader/instagram',
      source: 'instagram-web-scrape',
      result
    })
  } catch (e) {
    console.error('[IG DOWNLOADER ERROR]', e?.message || e)
    return res.status(500).json({
      creator: CREATOR,
      status: false,
      message: e?.message || 'Fitur downloader/instagram error di server.'
    })
  }
}
