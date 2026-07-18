import { getCatalog } from "./lib/catalog.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  try {
    const products = await getCatalog();
    res.json({ products, error: false });
  } catch (err) {
    console.error("search-products error:", err);
    res.status(200).json({ products: [], error: true });
  }
}
