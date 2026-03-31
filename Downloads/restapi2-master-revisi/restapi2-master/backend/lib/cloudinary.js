/**
 * Cloudinary shim
 * Beberapa fitur lama require('../../lib/cloudinary').
 * Di Vercel, file ini memastikan path itu selalu ada.
 *
 * Konfigurasi ambil dari ENV:
 * - CLOUDINARY_URL (recommended), atau
 * - CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
 */
const cloudinary = require('cloudinary').v2

// Config if available (safe even if env missing)
if (process.env.CLOUDINARY_URL) {
  cloudinary.config({ secure: true })
} else if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true
  })
}

module.exports = cloudinary
