# Requirements

## What this is

A Day 1 hackathon project: a small web app where a buyer logs in, browses a
furniture catalogue, and places orders against a fixed budget. Scope is kept
intentionally minimal to get something working fast.

## Users

- Buyers only — no admin/seller role in this version.
- A buyer's budget is their real balance from the furniture shop's own
  account/ledger API (not a value we store or set ourselves) — see
  [architecture.md](architecture.md) for the endpoint.
- Demo account: `buyer@example.com` / `password123`.

## Catalogue

- Products come from the furniture shop's external catalogue API (not
  seeded/placeholder data) — see [architecture.md](architecture.md) for the
  endpoint and auth details.
- Each product tile shows **category, name, and price**.
- No admin UI to add/edit products — the catalogue is whatever the external
  API currently returns.

## Orders

- Clicking "Buy" on a product places a **real order through the furniture
  shop's own API**, for that logged-in buyer and that item — it isn't just
  a record in our own database. This is also the payment: the furniture
  shop debits the buyer's real balance immediately.
- The furniture shop's own API is what enforces sufficient balance (it
  rejects an order whose total exceeds the buyer's balance) — we don't
  duplicate that check locally, since duplicating it would risk our copy
  drifting from the real one.
- After a successful purchase, the buyer sees a confirmation (what was
  bought, the amount charged) and their updated balance, both taken
  directly from the order API's response — no follow-up call needed.
- Orders are a simple purchase — no separate status workflow
  (pending/shipped/etc), no order editing or cancellation from this app.
- The orders page shows the buyer's real order history and current balance
  as plain text (no dedicated widget/progress bar), both read live from the
  furniture shop's API — there's no local order/balance tracking to fall
  out of sync.

## Shopping assistant

- A logged-in buyer can type a plain-English request in a text box
  (`/assistant`) — e.g. "find me a cheap bar stool" or "buy the cheapest
  bookcase" — and an LLM agent fulfills it using the same catalogue/balance/
  order actions described above (see [architecture.md](architecture.md) for
  the tool design).
- The catalogue API only supports exact-category matching — no price,
  colour, or free-text filtering server-side. For criteria like "cheap" or
  a colour, the agent is expected to apply that judgement itself by reading
  through the plain results it gets back, not to expect the API to
  understand it.
- Before placing a real order, the assistant must show the buyer what it's
  about to buy and for how much, and wait for their explicit confirmation
  in a following message — it never places an order silently in the same
  turn it decides to buy something. This is enforced server-side (not just
  requested in the prompt), since there's no undo once a real order is
  placed.
- If placing an order fails (insufficient balance, product not found, or an
  attempt that wasn't confirmed first), the assistant explains this in
  plain language and suggests what to try instead — it never shows the
  buyer a raw API error message.

## Explicitly out of scope for Day 1

- Admin/seller tooling
- Recurring or admin-adjustable budgets
- Order status tracking, payments, shipping
- Structured product search/filter UI (the assistant's natural-language
  filtering above is the Day-1 answer to this instead)
- Stock enforcement/decrementing (the field exists but isn't checked)
- Budget indicator UI beyond plain text
- Persisted assistant conversation history across page loads (in-memory for
  the current browser session only)

## Acceptance criteria

The following flow must work end-to-end:

1. Visiting `/` while logged out redirects to `/login`.
2. Logging in with the seeded demo account lands on `/catalogue`.
3. The catalogue lists products from the external catalogue API, each
   showing category, name, and price.
4. Clicking "Buy" within the buyer's balance places a real order through
   the furniture shop's API and shows a confirmation plus the updated
   balance.
5. Clicking "Buy" for an order that would exceed the balance is rejected
   (by the furniture shop's own API) with an inline error, and no charge
   occurs.
6. `/orders` shows the buyer's real order history and current balance, both
   read live from the furniture shop's API, and never shows a rejected
   attempt (since it was never actually placed).
7. Logging out redirects to `/login`; visiting `/catalogue` or `/orders`
   directly while logged out redirects back to `/login`.
8. On `/assistant`, asking for something like "a cheap [category item]"
   returns a specific product recommendation (not a refusal that the API
   can't filter by price).
9. Asking the assistant to buy something makes it show the item and price
   and wait — no order is placed until a following message confirms it;
   confirming then places the same real order the "Buy" button does.
10. Asking the assistant to buy something it can't (a nonexistent item, or
    one that would exceed the balance) gets a plain-language explanation
    and a suggestion, not a raw error string.

This flow has been verified manually (browser-driven) against the current
implementation.
