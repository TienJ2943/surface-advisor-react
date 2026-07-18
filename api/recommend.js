import Anthropic from "@anthropic-ai/sdk";
import { getCatalog } from "./lib/catalog.js";

const client = new Anthropic();

const SYSTEM = `You are a friendly laptop sales advisor helping retail staff recommend devices to customers, using JB Hi-Fi's live catalog.

When a customer describes their needs, use the search_products tool to find matching devices from the catalog.
Then recommend 2-3 specific products with clear, concise reasoning tailored to their situation.
Always mention the price (in AUD) and key specs that matter for their use case.

After mentioning each product by name, append [product:ID] immediately (e.g. "Lenovo Yoga 7 EVO [product:lenovo-yoga-7-evo-14-wuxga-2-in-1-oled-laptop-intel-core-ultra-5512gb]").
This marker is stripped before display — it is used to show a product card. Include it for every product you recommend.

Keep responses concise and helpful. Focus on why each device fits the customer's specific needs.`;

async function searchProducts({ use_case, budget_max, category, prefer_compact }) {
  const catalog = await getCatalog();
  let results = [...catalog];

  if (use_case) {
    results = results.filter((p) => p.uses.includes(use_case.toLowerCase()));
  }
  if (budget_max) {
    results = results.filter((p) => p.price <= budget_max);
  }
  if (category) {
    results = results.filter((p) => p.cat === category);
  }
  if (prefer_compact) {
    results.sort((a, b) => {
      const aInch = parseFloat(a.disp ?? "99");
      const bInch = parseFloat(b.disp ?? "99");
      return aInch - bInch;
    });
  }

  return results.map((p) => ({
    id: p.id,
    name: p.name,
    price: p.price,
    cat: p.cat,
    proc: p.proc,
    ram: p.ram,
    stor: p.stor,
    disp: p.disp,
    uses: p.uses,
  }));
}

const tools = [
  {
    name: "search_products",
    description:
      "Search the JB Hi-Fi laptop catalog by customer criteria. Call this when the customer describes their needs to find matching devices. Always call this before making recommendations.",
    input_schema: {
      type: "object",
      properties: {
        use_case: {
          type: "string",
          enum: ["personal", "school", "business"],
          description: "Primary use case for the device",
        },
        budget_max: {
          type: "number",
          description: "Maximum budget in AUD",
        },
        category: {
          type: "string",
          enum: ["Laptop", "2-in-1"],
          description: "Device form factor preference — Laptop (clamshell) or 2-in-1 (tablet/laptop hybrid)",
        },
        prefer_compact: {
          type: "boolean",
          description: "Whether the customer prefers a smaller, lighter device",
        },
      },
    },
  },
];

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { message, history = [] } = req.body ?? {};
  if (!message?.trim()) return res.status(400).json({ error: "message is required" });

  const messages = [...history, { role: "user", content: message }];

  try {
    let response = await client.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 1024,
      thinking: { type: "adaptive" },
      system: SYSTEM,
      tools,
      messages,
    });

    // Agentic tool loop
    while (response.stop_reason === "tool_use") {
      const toolBlock = response.content.find((b) => b.type === "tool_use");
      let toolResult = "[]";

      if (toolBlock.name === "search_products") {
        toolResult = JSON.stringify(await searchProducts(toolBlock.input));
      }

      messages.push({ role: "assistant", content: response.content });
      messages.push({
        role: "user",
        content: [{ type: "tool_result", tool_use_id: toolBlock.id, content: toolResult }],
      });

      response = await client.messages.create({
        model: "claude-opus-4-8",
        max_tokens: 1024,
        thinking: { type: "adaptive" },
        system: SYSTEM,
        tools,
        messages,
      });
    }

    const textBlock = response.content.find((b) => b.type === "text");
    const rawReply = textBlock?.text ?? "Sorry, I could not generate a recommendation. Please try again.";

    const recommendedIds = [...rawReply.matchAll(/\[product:([\w-]+)\]/g)].map((m) => m[1]);
    const reply = rawReply.replace(/\[product:[\w-]+\]/g, "").trim();

    messages.push({ role: "assistant", content: response.content });

    res.json({ reply, recommendedIds, history: messages });
  } catch (err) {
    console.error("API error:", err);
    res.status(500).json({ error: err.message ?? "Internal server error" });
  }
}
