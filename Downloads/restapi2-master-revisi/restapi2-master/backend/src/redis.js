// src/redis.js
const { Redis } = require("@upstash/redis");

function createRedis() {
  const url = process.env.REDIS_URL;
  const token = process.env.REDIS_TOKEN;

  // Upstash REST format: https://xxxx.upstash.io  + token
  if (!url || !token) return null;

  try {
    return new Redis({ url, token });
  } catch (e) {
    return null;
  }
}

const redis = createRedis();

module.exports = { redis };