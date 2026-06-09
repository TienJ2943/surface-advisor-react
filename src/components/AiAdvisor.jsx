import React, { forwardRef, useImperativeHandle, useRef, useState, useEffect } from "react";
import { products } from "../data/products";
import { money } from "../utils/format";

function MiniProductCard({ product, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(product.id)}
      className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 text-left transition hover:border-[#0078D4]"
    >
      <img
        src={product.imageUrl}
        alt={product.name}
        className="h-11 w-11 flex-shrink-0 rounded bg-slate-100 object-contain p-1"
      />
      <div className="min-w-0">
        <p className="line-clamp-2 text-[10px] font-medium leading-snug text-slate-900">
          {product.name}
        </p>
        <p className="mt-0.5 text-[10px] font-semibold text-[#0078D4]">
          {money(product.price)}
        </p>
      </div>
      <span className="ml-auto flex-shrink-0 text-[10px] text-slate-400">→</span>
    </button>
  );
}

function TypingDots() {
  return (
    <div className="flex justify-start">
      <div className="rounded-xl rounded-bl-sm bg-slate-100 px-3 py-2.5">
        <span className="flex gap-1">
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.3s]" />
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.15s]" />
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
        </span>
      </div>
    </div>
  );
}

const AiAdvisor = forwardRef(function AiAdvisor({ onSelectProduct }, ref) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [history, setHistory] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useImperativeHandle(ref, () => ({
    sendPrompt(text) {
      setOpen(true);
      submitMessage(text);
    },
  }));

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function submitMessage(text) {
    const userText = (text ?? input).trim();
    if (!userText || loading) return;
    setInput("");
    setLoading(true);

    setMessages((prev) => [...prev, { role: "user", text: userText }]);

    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: userText, history }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      const recommended = (data.recommendedIds ?? [])
        .map((id) => products.find((p) => p.id === id))
        .filter(Boolean);

      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: data.reply, products: recommended },
      ]);
      setHistory(data.history ?? []);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Sorry, something went wrong. Please try again.",
          products: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-[#0078D4] text-white shadow-lg transition hover:bg-[#006CBE]"
          title="Open AI Advisor"
        >
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </button>
      )}

      {open && (
        <aside className="fixed bottom-0 right-0 z-50 flex h-[560px] w-80 flex-col overflow-hidden rounded-tl-xl border border-slate-200 bg-white shadow-2xl">
          {/* Header */}
          <div className="flex flex-shrink-0 items-center justify-between bg-[#0078D4] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-green-400" />
              <span className="text-sm font-semibold text-white">AI Surface Advisor</span>
            </div>
            <div className="flex items-center gap-2">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => { setMessages([]); setHistory([]); }}
                  className="text-[10px] text-blue-200 hover:text-white transition"
                  title="Clear chat"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-xl leading-none text-blue-200 hover:text-white transition"
              >
                ×
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            {messages.length === 0 && (
              <div className="mt-8 text-center text-[11px] text-slate-400">
                <p className="mb-2 text-3xl">💬</p>
                <p className="font-medium text-slate-500">Ask me about Surface devices</p>
                <p className="mt-2 text-[10px]">Try:</p>
                <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                  {[
                    "Best laptop for a student under $2k",
                    "Portable 2-in-1 for business travel",
                    "Most powerful Surface available",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => submitMessage(prompt)}
                      className="rounded-full border border-slate-200 px-2.5 py-1 text-[10px] text-slate-600 hover:border-[#0078D4] hover:text-[#0078D4] transition"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className="flex max-w-[90%] flex-col gap-2">
                  <div
                    className={`rounded-xl px-3 py-2 text-[11px] leading-relaxed ${
                      msg.role === "user"
                        ? "rounded-br-sm bg-[#0078D4] text-white"
                        : "rounded-bl-sm bg-slate-100 text-slate-800"
                    }`}
                  >
                    {msg.text}
                  </div>

                  {msg.products?.length > 0 && (
                    <div className="space-y-1.5">
                      {msg.products.map((p) => (
                        <MiniProductCard
                          key={p.id}
                          product={p}
                          onSelect={(id) => {
                            onSelectProduct(id);
                            setOpen(false);
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && <TypingDots />}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => { e.preventDefault(); submitMessage(); }}
            className="flex flex-shrink-0 gap-2 border-t border-slate-100 p-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about Surface devices…"
              disabled={loading}
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-[11px] focus:border-[#0078D4] focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="rounded-lg bg-[#0078D4] px-3 py-2 text-[11px] text-white transition hover:bg-[#006CBE] disabled:opacity-40"
            >
              →
            </button>
          </form>
        </aside>
      )}
    </>
  );
});

export default AiAdvisor;
