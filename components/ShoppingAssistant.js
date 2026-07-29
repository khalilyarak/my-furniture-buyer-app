"use client";

import { useState } from "react";

export default function ShoppingAssistant() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingProposal, setPendingProposal] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    const nextMessages = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);

    const res = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: nextMessages.map(({ role, content }) => ({ role, content })),
        pendingProposal,
      }),
    });
    const data = await res.json();

    setLoading(false);
    if (!res.ok) {
      setMessages([...nextMessages, { role: "assistant", content: `Error: ${data.error}` }]);
    } else {
      setMessages([...nextMessages, { role: "assistant", content: data.reply, actions: data.actions }]);
      setPendingProposal(data.pendingProposal ?? null);
    }
  }

  return (
    <div className="max-w-2xl flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "text-right" : "text-left"}>
            <p
              className={
                m.role === "user"
                  ? "inline-block bg-black text-white rounded px-3 py-2"
                  : "inline-block bg-gray-100 rounded px-3 py-2"
              }
            >
              {m.content}
            </p>
            {m.actions?.length > 0 && (
              <ul className="mt-1 text-xs text-gray-500">
                {m.actions.map((a, j) => (
                  <li key={j}>
                    {a.tool}({JSON.stringify(a.input)})
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {loading && <p className="text-sm text-gray-500">Thinking...</p>}
      </div>
      {pendingProposal && !loading && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
          Awaiting your confirmation: {pendingProposal.product_name} × {pendingProposal.quantity} — $
          {pendingProposal.total_price.toFixed(2)}
        </p>
      )}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. find me a cheap bar stool"
          className="flex-1 border rounded px-3 py-2"
        />
        <button
          type="submit"
          disabled={loading}
          className="bg-black text-white rounded px-4 py-2 disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}
