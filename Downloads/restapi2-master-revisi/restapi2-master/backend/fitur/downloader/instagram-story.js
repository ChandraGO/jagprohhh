const axios = require("axios")

const CREATOR = "Jagoan project"
const VREDEN_DL_API = "https://api.vreden.my.id/api/v1/download/instagram"

function isValidUserApiKey(apikey) {
  return !!apikey
}

function isTruthyRaw(value) {
  return ["1", "true", "yes", "raw"].includes(String(value || "").toLowerCase().trim())
}

function isValidInstagramStoryUrl(url = "") {
  return /^https?:\/\/(www\.)?instagram\.com\/stories\/[A-Za-z0-9._]+(?:\/\d+)?(?:\?.*)?$/i.test(
    String(url).trim()
  )
}

function extractStoryInfo(url = "") {
  const clean = String(url).trim()
  const match = clean.match(
    /^https?:\/\/(?:www\.)?instagram\.com\/stories\/([A-Za-z0-9._]+)(?:\/(\d+))?(?:\?.*)?$/i
  )

  if (!match) return null

  return {
    url: clean,
    username: match[1],
    storyPk: match[2] || null
  }
}

function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&amp;/g, "&")
    .replace(/&#x2F;/g, "/")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\\u002F/gi, "/")
    .replace(/\\u0026/gi, "&")
    .replace(/\\u003D/gi, "=")
    .replace(/\\u003F/gi, "?")
    .replace(/\\u0025/gi, "%")
    .replace(/\\x2f/gi, "/")
    .replace(/\\x26/gi, "&")
    .replace(/\\x3d/gi, "=")
    .replace(/\\x3f/gi, "?")
    .replace(/\\x25/gi, "%")
    .replace(/\\\//g, "/")
    .trim()
}

function isMediaUrl(url = "") {
  const clean = decodeHtmlEntities(url)
  const lower = clean.toLowerCase()

  if (!/^https?:\/\//.test(lower)) return false
  if (/profile_pic|avatar|thumb|thumbnail|cover|icon|preview/.test(lower)) return false

  if (/\.(mp4|m4v|mov|jpg|jpeg|png|webp)(\?|$)/i.test(clean)) return true
  if (lower.includes("cdninstagram.com")) return true
  if (lower.includes("fbcdn.net")) return true

  return false
}

function detectMediaType(url = "", key = "") {
  const s = `${url} ${key}`.toLowerCase()
  if (/\.(mp4|m4v|mov)(\?|$)/.test(s)) return "video"
  if (/\b(video|mp4|dash|play|reel)\b/.test(s)) return "video"
  return "image"
}

function uniqMedia(items = []) {
  const seen = new Set()
  const out = []

  for (const item of items) {
    const url = decodeHtmlEntities(item?.url || "")
    const type = item?.type || detectMediaType(url)
    if (!isMediaUrl(url)) continue

    const key = `${type}|${url}`
    if (seen.has(key)) continue
    seen.add(key)

    out.push({ type, url })
  }

  return out
}

function pushMedia(acc, value, key = "") {
  if (typeof value !== "string") return
  const url = decodeHtmlEntities(value)
  if (!isMediaUrl(url)) return
  acc.push({ type: detectMediaType(url, key), url })
}

function collectFromArray(arr = [], acc = [], baseKey = "") {
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i]
    const key = `${baseKey}[${i}]`

    if (typeof item === "string") {
      pushMedia(acc, item, key)
      continue
    }

    if (!item || typeof item !== "object") continue

    const fields = [
      "url",
      "uri",
      "src",
      "link",
      "download",
      "download_url",
      "downloadUrl",
      "url_download",
      "url_downloadable",
      "url_wrapped",
      "play",
      "mp4",
      "video",
      "video_url",
      "videoUrl",
      "image",
      "image_url",
      "imageUrl",
      "display_url",
      "displayUrl",
      "media_url",
      "mediaUrl"
    ]

    for (const field of fields) {
      if (typeof item[field] === "string") {
        pushMedia(acc, item[field], `${key}.${field}`)
      }
    }
  }

  return acc
}

function extractVredenMedia(payload = {}) {
  const out = []

  const result = payload?.result

  if (typeof result === "string") {
    pushMedia(out, result, "result")
  }

  if (Array.isArray(result)) {
    collectFromArray(result, out, "result")
  }

  if (result && typeof result === "object") {
    const directFields = [
      "url",
      "uri",
      "src",
      "link",
      "download",
      "download_url",
      "downloadUrl",
      "url_download",
      "url_downloadable",
      "url_wrapped",
      "play",
      "mp4",
      "video",
      "video_url",
      "videoUrl",
      "image",
      "image_url",
      "imageUrl",
      "display_url",
      "displayUrl",
      "media_url",
      "mediaUrl"
    ]

    for (const field of directFields) {
      if (typeof result[field] === "string") {
        pushMedia(out, result[field], `result.${field}`)
      }
    }

    const arrayBuckets = ["media", "medias", "data", "items", "list"]
    for (const bucket of arrayBuckets) {
      if (Array.isArray(result[bucket])) {
        collectFromArray(result[bucket], out, `result.${bucket}`)
      }
    }
  }

  const topLevelBuckets = ["media", "medias", "data", "items", "list"]
  for (const bucket of topLevelBuckets) {
    if (Array.isArray(payload?.[bucket])) {
      collectFromArray(payload[bucket], out, bucket)
    }
  }

  if (typeof payload?.url === "string") {
    pushMedia(out, payload.url, "url")
  }

  return uniqMedia(out)
}

async function requestVredenStory(url) {
  const res = await axios.get(VREDEN_DL_API, {
    timeout: 15000,
    params: { url },
    validateStatus: s => s >= 200 && s < 500,
    headers: {
      accept: "application/json, text/plain, */*",
      "user-agent":
        "Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36"
    }
  })

  const payload = res?.data || {}
  const medias = extractVredenMedia(payload)

  return {
    statusCode: res.status,
    payload,
    medias
  }
}

module.exports = async function handler(req, res) {
  const url = String(req.query.url || req.query.link || "").trim()
  const userApiKey = String(req.query.apikey || "").trim()
  const rawMode = isTruthyRaw(req.query.raw)

  if (!userApiKey) {
    return res.status(403).json({
      creator: CREATOR,
      status: false,
      message: "Parameter apikey wajib diisi"
    })
  }

  if (!isValidUserApiKey(userApiKey)) {
    return res.status(403).json({
      creator: CREATOR,
      status: false,
      message: "Apikey tidak valid"
    })
  }

  if (!url) {
    return res.status(400).json({
      creator: CREATOR,
      status: false,
      message: "Parameter url wajib diisi"
    })
  }

  if (!isValidInstagramStoryUrl(url)) {
    return res.status(400).json({
      creator: CREATOR,
      status: false,
      message: "URL story Instagram tidak valid"
    })
  }

  const info = extractStoryInfo(url)
  if (!info) {
    return res.status(400).json({
      creator: CREATOR,
      status: false,
      message: "Gagal membaca URL story Instagram"
    })
  }

  try {
    const noQueryUrl = url.split("?")[0].replace(/\/+$/, "")
    const candidates = noQueryUrl !== url ? [url, noQueryUrl] : [url]

    let finalPayload = null
    let finalMedias = []

    for (const candidate of candidates) {
      const result = await requestVredenStory(candidate)
      finalPayload = result.payload

      if (result.medias.length) {
        finalMedias = result.medias
        break
      }
    }

    if (!finalMedias.length) {
      const response = {
        creator: CREATOR,
        status: false,
        code: "EMPTY_MEDIA",
        message: "Vreden story downloader mengembalikan data kosong."
      }

      if (rawMode) {
        response.raw = finalPayload
      }

      return res.status(200).json(response)
    }

    const response = {
      creator: CREATOR,
      status: true,
      username: info.username,
      total_media: finalMedias.length,
      result: finalMedias
    }

    if (rawMode) {
      response.raw = finalPayload
    }

    return res.status(200).json(response)
  } catch (e) {
    console.log("[IG STORY API ERROR]", e?.message || e)

    return res.status(500).json({
      creator: CREATOR,
      status: false,
      message: e?.message || "Fitur downloader/instagram-story error di server."
    })
  }
}
