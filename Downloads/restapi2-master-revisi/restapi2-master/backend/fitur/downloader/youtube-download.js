const axios = require('axios')

const CREATOR = 'Jagoan project'
const PROVIDER_URL = 'https://app.ytdown.to/proxy.php'
const PROVIDER_ORIGIN = 'https://app.ytdown.to'
const PROVIDER_REFERER = 'https://app.ytdown.to/id23/'

function isValidUserApiKey(apikey) {
  return !!String(apikey || '').trim()
}

function isTruthyRaw(value) {
  return ['1', 'true', 'yes', 'raw'].includes(String(value || '').toLowerCase().trim())
}

function isYouTubeUrl(url = '') {
  return /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i.test(String(url).trim())
}

function buildHeaders() {
  return {
    'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36',
    'Accept-Encoding': 'gzip, deflate, br, zstd',
    'sec-ch-ua-platform': '"Android"',
    'sec-ch-ua': '"Chromium";v="146", "Not-A.Brand";v="24", "Google Chrome";v="146"',
    'sec-ch-ua-mobile': '?1',
    'x-requested-with': 'XMLHttpRequest',
    dnt: '1',
    'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
    origin: PROVIDER_ORIGIN,
    'sec-fetch-site': 'same-origin',
    'sec-fetch-mode': 'cors',
    'sec-fetch-dest': 'empty',
    referer: PROVIDER_REFERER,
    'accept-language': 'id,en-US;q=0.9,en;q=0.8,ja;q=0.7,zh-CN;q=0.6,zh;q=0.5,ms;q=0.4',
    priority: 'u=1, i'
  }
}

function normalizeProviderResponse(data, sourceUrl) {
  if (data == null) {
    return {
      source: sourceUrl,
      raw: data,
      items: []
    }
  }

  if (typeof data === 'string') {
    return {
      source: sourceUrl,
      raw: data,
      items: [],
      text: data
    }
  }

  const obj = Array.isArray(data) ? { items: data } : data
  const candidateLists = [
    obj.items,
    obj.data,
    obj.downloads,
    obj.links,
    obj.formats,
    obj.result,
    obj.results
  ]

  const firstArray = candidateLists.find(Array.isArray) || []
  const items = firstArray.map((item, index) => ({
    index: index + 1,
    title: item.title || item.quality || item.label || null,
    type: item.type || item.ext || item.format || null,
    quality: item.quality || item.label || item.format || null,
    size: item.size || item.filesize || null,
    url: item.url || item.link || item.download || item.downloadUrl || null,
    raw: item
  }))

  return {
    source: sourceUrl,
    title: obj.title || obj.filename || null,
    thumbnail: obj.thumbnail || obj.thumb || obj.image || null,
    duration: obj.duration || null,
    author: obj.author || obj.uploader || obj.channel || null,
    items,
    raw: data
  }
}

async function requestProvider(url) {
  const body = new URLSearchParams({ url: String(url).trim() }).toString()

  const response = await axios({
    method: 'POST',
    url: PROVIDER_URL,
    headers: buildHeaders(),
    data: body,
    timeout: 30000,
    maxRedirects: 5,
    validateStatus: (status) => status >= 200 && status < 500
  })

  if (response.status >= 400) {
    throw new Error(`Provider error ${response.status}`)
  }

  return response.data
}

module.exports = async function handler(req, res) {
  const url = String(req.query.url || req.query.link || '').trim()
  const apikey = String(req.query.apikey || '').trim()
  const raw = isTruthyRaw(req.query.raw)

  if (!apikey) {
    return res.status(403).json({
      creator: CREATOR,
      status: false,
      message: 'Parameter apikey wajib diisi'
    })
  }

  if (!isValidUserApiKey(apikey)) {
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

  if (!isYouTubeUrl(url)) {
    return res.status(400).json({
      creator: CREATOR,
      status: false,
      message: 'URL harus berupa link YouTube yang valid'
    })
  }

  try {
    const providerData = await requestProvider(url)
    const normalized = normalizeProviderResponse(providerData, url)

    return res.status(200).json({
      creator: CREATOR,
      status: true,
      message: 'Berhasil mengambil data YouTube downloader',
      ...(raw ? { data: providerData } : { data: normalized })
    })
  } catch (error) {
    return res.status(500).json({
      creator: CREATOR,
      status: false,
      message: error.message || 'Fitur downloader/youtube-download error di server.'
    })
  }
}
