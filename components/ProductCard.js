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
      body: JSON.stringify({ itemId: product.item_id, quantity: Number(quantity) }),
    });
    const data = await res.json();

    setLoading(false);
    if (!res.ok) {
      setMessage({ type: "error", text: data.error });
    } else {
      setMessage({
        type: "success",
        text: `Order placed: $${data.total_price.toFixed(2)} charged. New balance: $${data.remaining_balance.toFixed(2)}.`,
      });
      router.refresh();
    }
  }

  return (
    <div className="border rounded p-4 flex flex-col gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/catalogue/${product.item_id}/image`}
        alt={product.product_name}
        loading="lazy"
        className="w-full h-40 object-cover rounded bg-gray-100"
        onError={(e) => {
          e.currentTarget.style.display = "none";
        }}
      />
      <p className="text-xs uppercase tracking-wide text-gray-500">
        {product.category ?? "Uncategorised"}
      </p>
      <h2 className="font-medium">{product.product_name}</h2>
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
          {loading ? "Buying..." : "Buy"}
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
