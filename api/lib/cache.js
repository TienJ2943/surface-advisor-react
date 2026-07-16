import { kv } from "@vercel/kv";

function isConfigured() {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

export async function getCached(key) {
  if (!isConfigured()) return null;
  try {
    return await kv.get(key);
  } catch (err) {
    console.error("Cache read failed:", err.message);
    return null;
  }
}

export async function setCached(key, value, ttlSeconds) {
  if (!isConfigured()) return;
  try {
    await kv.set(key, value, { ex: ttlSeconds });
  } catch (err) {
    console.error("Cache write failed:", err.message);
  }
}
