"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ProductCard({ product }) {
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleOrder(e) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: product.id, quantity: Number(quantity) }),
    });
    const data = await res.json();

    setLoading(false);
    if (!res.ok) {
      setMessage({ type: "error", text: data.error });
    } else {
      setMessage({ type: "success", text: "Order placed." });
      router.refresh();
    }
  }

  return (
    <div className="border rounded p-4 flex flex-col gap-2">
      <h2 className="font-medium">{product.name}</h2>
      <p className="text-sm text-gray-600">{product.description}</p>
      <p className="font-semibold">${product.price.toFixed(2)}</p>
      <form onSubmit={handleOrder} className="flex gap-2 items-center">
        <input
          type="number"
          min="1"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          className="w-16 border rounded px-1"
        />
        <button
          type="submit"
          disabled={loading}
          className="bg-black text-white rounded px-3 py-1 disabled:opacity-50"
        >
          {loading ? "Placing..." : "Place order"}
        </button>
      </form>
      {message && (
        <p className={message.type === "error" ? "text-red-600 text-sm" : "text-green-600 text-sm"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
