# Requirements

## What this is

A Day 1 hackathon project: a small web app where a buyer logs in, browses a
furniture catalogue, and places orders against a fixed budget. Scope is kept
intentionally minimal to get something working fast.

## Users

- Buyers only — no admin/seller role in this version.
- Each buyer has a fixed budget, set on the seeded user record (not editable
  through the UI in this version).
- Demo account: `buyer@example.com` / `password123`, budget $2000.

## Catalogue

- Products are fixed/pre-seeded data (name, description, price, image,
  stock).
- No admin UI to add/edit products — the catalogue is populated by
  `prisma/seed.js`.

## Orders

- A buyer places an order for a product (quantity + product = one order
  record).
- An order can only be placed if it does not exceed the buyer's remaining
  budget:
  ```
  order.total <= user.budget - sum(existing orders' totals)
  ```
  This check is enforced server-side, never trusting a client-sent value.
- Orders are a simple record of what was bought — no payment processing, no
  status workflow (pending/shipped/etc), no order editing or cancellation.
- The orders page shows the buyer's past orders and remaining budget as
  plain text (no dedicated widget/progress bar).

## Explicitly out of scope for Day 1

- Admin/seller tooling
- Recurring or admin-adjustable budgets
- Order status tracking, payments, shipping
- Product search/filtering
- Stock enforcement/decrementing (the field exists but isn't checked)
- Budget indicator UI beyond plain text

## Acceptance criteria

The following flow must work end-to-end:

1. Visiting `/` while logged out redirects to `/login`.
2. Logging in with the seeded demo account lands on `/catalogue`.
3. The catalogue lists all seeded products with prices.
4. Placing an order within the remaining budget succeeds and shows a
   confirmation.
5. Placing an order that would exceed the remaining budget is rejected with
   an inline error naming the order total and remaining budget.
6. `/orders` shows successful orders and the current budget/spent/remaining
   figures, and never shows a rejected attempt.
7. Logging out redirects to `/login`; visiting `/catalogue` or `/orders`
   directly while logged out redirects back to `/login`.

This flow has been verified manually (browser-driven) against the current
implementation.
