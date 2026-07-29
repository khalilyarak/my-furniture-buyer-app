const BASE_URL = process.env.CATALOGUE_API_BASE_URL;
const API_KEY = process.env.CATALOGUE_API_KEY;

function headers() {
  return { "X-Api-Key": API_KEY };
}

// Thrown by placeOrder() so callers can forward the furniture shop's own
// status code and message (e.g. 402 "Balance X is less than total price Y")
// instead of a generic 500.
export class CatalogueApiError extends Error {
  constructor(status, detail) {
    super(detail);
    this.status = status;
  }
}

// Lightweight, no-images listing — use this for browsing/search.
// The plain /catalogue endpoint returns full records with embedded images
// and is much slower for listing many products.
export async function searchProducts({ category, limit = 1000, skip = 0 } = {}) {
  const params = new URLSearchParams({ limit: String(limit), skip: String(skip) });
  if (category) params.set("category", category);

  const res = await fetch(`${BASE_URL}/catalogue/search-index?${params}`, {
    headers: headers(),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Catalogue search failed: ${res.status}`);
  }
  return res.json();
}

export async function getProduct(itemId) {
  const res = await fetch(`${BASE_URL}/catalogue/${encodeURIComponent(itemId)}`, {
    headers: headers(),
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Catalogue lookup failed: ${res.status}`);
  }
  return res.json();
}

// Raw image bytes for one product — returns the fetch Response so the
// caller can stream the body straight through without buffering it in
// memory or round-tripping through base64/JSON.
export async function getProductImage(itemId) {
  return fetch(`${BASE_URL}/catalogue/${encodeURIComponent(itemId)}/image`, {
    headers: headers(),
  });
}

// The buyer's real balance, per the furniture shop's own ledger — not a
// value we store or compute ourselves.
export async function getUserBalance(externalUserId) {
  const res = await fetch(`${BASE_URL}/users/${encodeURIComponent(externalUserId)}`, {
    headers: headers(),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Balance lookup failed: ${res.status}`);
  }
  const data = await res.json();
  return data.balance;
}

// Places a real order — this is also the payment: the furniture shop debits
// the buyer's real balance immediately. The API itself rejects orders that
// exceed the buyer's balance (402), so this is the authoritative check, not
// just our own. idempotencyKey lets a retried request (e.g. a flaky network)
// return the original result instead of charging twice.
export async function placeOrder({ externalUserId, itemId, quantity, idempotencyKey }) {
  const res = await fetch(`${BASE_URL}/orders`, {
    method: "POST",
    headers: {
      ...headers(),
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({
      user_id: externalUserId,
      items: [{ item_id: itemId, quantity }],
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new CatalogueApiError(res.status, data.detail ?? "Order failed");
  }
  return data;
}

// This buyer's real order history, as recorded by the furniture shop.
export async function getOrderHistory(externalUserId) {
  const res = await fetch(`${BASE_URL}/orders/${encodeURIComponent(externalUserId)}`, {
    headers: headers(),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Order history lookup failed: ${res.status}`);
  }
  return res.json();
}
