# Architecture

See [requirements.md](requirements.md) for what the app needs to do.

## Tech stack

| Layer          | Choice                                  | Why |
|----------------|------------------------------------------|-----|
| Framework      | Next.js 16.2.12 (App Router, JavaScript) | One project for both pages and API routes — no separate backend service, no CORS, one `npm run dev` |
| UI runtime     | React 19.2.4 / React DOM 19.2.4          | Ships with Next.js 16 |
| Styling        | Tailwind CSS v4                          | Utility classes in markup, no separate CSS files |
| Database       | SQLite via Prisma `6.19.3` (`@prisma/client@6.19.3`) | File-based DB, zero external service; pinned to v6 rather than the newly-major v7, which made SQLite driver adapters mandatory and changed the default client output path — v6 keeps the classic `@prisma/client` import and bundled engine |
| Auth           | `next-auth@4.24.15` (Credentials provider) | v4's peer deps explicitly support Next `^16`/React `^19` and it's far more stable/documented than the still-beta v5 |
| Password hashing | `bcryptjs@3.0.3`                        | Pure JS, no native build step to fail during install |
| Product catalogue | External API (`day1.training.cognitivo.com.au`) | Real furniture product data instead of hand-seeded placeholders — see below |
| Budget            | Same external API's account/ledger endpoint | Real buyer balance instead of a locally-tracked field — see below |
| Orders            | Same external API's order-placement endpoint | Buying places a real order (and real debit) through the furniture shop, not just a local record — see below |
| Shopping assistant | Azure OpenAI, `gpt-5-mini` deployment (via the `openai` SDK's `AzureOpenAI` client) | Lets a buyer type a plain-English request instead of browsing/filtering by hand — see below |

The frontend and backend deliberately live in one Next.js project (server
components + `app/api/*` route handlers) rather than a separate Express/Node
service — for this scope, splitting them would add deployment/CORS overhead
with no corresponding benefit.

## Folder structure

```
my-furniture-buyer-app/
├── requirements.md
├── architecture.md
├── prisma/
│   ├── schema.prisma                    # User model (the only local table)
│   ├── seed.js                          # seeds demo user
│   └── migrations/
├── app/
│   ├── layout.js                        # SessionProvider + Navbar shell
│   ├── page.js                          # redirects to /catalogue
│   ├── login/page.js                    # email/password form
│   ├── catalogue/page.js                # server component, lists products
│   ├── orders/page.js                   # server component, real order history + balance
│   ├── assistant/page.js                # server component, renders the chat UI
│   └── api/
│       ├── auth/[...nextauth]/route.js  # NextAuth handler
│       ├── catalogue/[itemId]/image/route.js  # proxies external image bytes
│       ├── orders/route.js              # GET history / POST place a real order
│       └── assistant/route.js           # POST — runs the shopping-assistant agent loop
├── components/
│   ├── SessionProviderWrapper.js        # client wrapper around next-auth's SessionProvider
│   ├── Navbar.js                        # login state + logout
│   ├── ProductCard.js                   # product tile + place-order form
│   └── ShoppingAssistant.js             # client chat UI (text box + message history)
├── lib/
│   ├── db.js                            # Prisma client singleton (dev hot-reload safe)
│   ├── auth.js                          # authOptions (CredentialsProvider, JWT session)
│   ├── catalogue.js                     # external catalogue API client
│   └── agent.js                         # shopping-assistant tool definitions + tool-calling loop
├── .env                                 # DATABASE_URL (read by the Prisma CLI)
└── .env.local                           # DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL, CATALOGUE_API_*, AZURE_OPENAI_* (read by Next.js)
```

## External catalogue API

Product data comes live from a furniture shop's catalogue API rather than a
local table — there's nothing to seed or keep in sync.

- Base URL / auth: `CATALOGUE_API_BASE_URL` + `X-Api-Key: CATALOGUE_API_KEY`
  (env vars, server-only — the key is never sent to the browser).
- `GET /catalogue/search-index` — lightweight listing (no images), used for
  browsing. Supports `category`/`limit`/`skip` query params; `limit` maxes
  out at 1000, which comfortably covers the whole catalogue (762 products)
  in one request (~230KB, under 1s).
- `GET /catalogue` — the full listing with embedded base64 images. **Not**
  used for browsing: fetching even 50 items this way is already ~4.8MB,
  vs. ~230KB for all 762 items via `search-index` — confirmed by direct
  timing during implementation.
- `GET /catalogue/{item_id}` — single-product lookup, used server-side by
  `POST /api/orders` to fetch an authoritative price before creating an
  order (the same "never trust the client" principle as the old local-DB
  lookup).
- `GET /catalogue/{item_id}/image` — raw image bytes (JPEG) for one product,
  all 762 products have one. Browsers can't attach a custom `X-Api-Key`
  header to an `<img src>`, so `app/api/catalogue/[itemId]/image/route.js`
  proxies this server-side (key stays server-only) and streams the response
  body straight through with a day-long `Cache-Control` (item images don't
  change). `ProductCard` points its `<img>` at this proxy route with
  `loading="lazy"`, so only images actually scrolled into view are fetched
  — with 762 cards on one page, eagerly loading all of them would be a
  large, mostly-wasted burst of requests.
- `lib/catalogue.js` wraps these as `searchProducts({ category, limit, skip })`,
  `getProduct(itemId)`, and `getProductImage(itemId)` (returns the raw
  `fetch` Response for streaming, rather than buffering the image in memory).

## External balance API

The buyer's budget is their real balance in the furniture shop's own
account, not a value this app stores or sets.

- `GET /users/{user_id}` — returns `{ user_id, name, balance }`. Per the
  API's own docs, `balance` is derived live from that account's ledger, not
  a stored field, so it's fetched fresh (no caching) whenever needed.
- `user_id` here is the external API's account identifier, not our local
  `User.id` — our `User` model has an `externalUserId` column holding it
  (`"cognitivo019"` for the seeded demo buyer, matching the provided API
  key/account).
- `lib/catalogue.js#getUserBalance(externalUserId)` wraps this and returns
  just the `balance` number. `app/orders/page.js` uses it for display.
  The actual budget-check constraint lives entirely in the furniture shop's
  order-placement endpoint itself now (see "External order API" below) —
  this app doesn't duplicate that check locally.

## External order API

Clicking "Buy" places a real order — and a real debit — through the
furniture shop's own API, not a local record.

- `POST /orders` — body `{ user_id, items: [{ item_id, quantity }] }`.
  Per the API's own docs this "is also the payment — it debits the
  balance." On success (200) it returns `{ order_id, items, total_price,
  remaining_balance }` — `remaining_balance` is the buyer's balance *after*
  this order, so no follow-up balance call is needed to show it. On
  insufficient balance it returns **402** with a `detail` message (e.g.
  `"Balance 5000.0 is less than total price 5444.0"`) — this is the
  authoritative check; confirmed directly (during implementation) that an
  over-budget attempt is rejected with no debit, and that balance is
  unaffected. An `Idempotency-Key` header makes a retried request return the
  original result instead of charging twice — `placeOrder()` generates a
  fresh one (`crypto.randomUUID()`) per purchase attempt.
- `GET /orders/{user_id}` — this buyer's real order history: an array of
  `{ order_id, items: [{ product_id, quantity, unit_price, product_name }],
  total_amount, timestamp }`.
- `lib/catalogue.js` wraps these as `placeOrder({ externalUserId, itemId,
  quantity, idempotencyKey })` and `getOrderHistory(externalUserId)`.
  `placeOrder` throws a `CatalogueApiError` (carries the upstream `status`
  and `detail`) on failure, so `POST /api/orders` can forward the shop's
  own status/message (e.g. the 402 insufficient-balance case) instead of a
  generic error.
- `POST /api/orders` (our route) is now a thin authenticated proxy: look up
  the session's local user for their `externalUserId`, call `placeOrder`,
  return its result (or forwarded error) to the client. `ProductCard` shows
  the returned `total_price` and `remaining_balance` directly as the
  purchase confirmation.
- `app/orders/page.js` renders `getOrderHistory()` + `getUserBalance()`
  directly — since the shop's balance already reflects every real debit,
  there's no separate "remaining" to compute locally (balance *is* what's
  left).

## Shopping assistant (LLM agent)

A logged-in buyer can type a plain-English request (`/assistant`) instead of
browsing/filtering the catalogue by hand — an LLM agent turns that into calls
against the same four external-API actions the rest of the app already uses.

**Model backend: Azure OpenAI, `gpt-5-mini` deployment**, via the official
`openai` npm SDK's `AzureOpenAI` client (`AZURE_OPENAI_ENDPOINT` /
`AZURE_OPENAI_API_KEY` / `AZURE_OPENAI_API_VERSION` /
`AZURE_OPENAI_DEPLOYMENT`, server-only env vars). Chosen over the Anthropic
API because that's the credential/deployment available for this hackathon.

Two behaviors were confirmed empirically (against the live deployment)
before writing any app code, since they're easy to get subtly wrong:
- **`max_tokens` is rejected outright** — `gpt-5-mini` is a reasoning model
  and requires `max_completion_tokens` instead.
- **It silently spends part of that budget on internal reasoning before any
  visible output.** A low budget can come back with empty `content` and
  `finish_reason: "length"` — nothing wrong happened, the budget was just
  fully consumed by reasoning. `reasoning_effort: "low"` bounds that spend,
  and `max_completion_tokens: 2000` leaves enough headroom for reasoning +
  a tool call + a final reply.

**Tool design.** Four tools, each a thin wrapper around an existing
`lib/catalogue.js` function — the agent doesn't get any capability the rest
of the app doesn't already have:

| Tool | Wraps | Honesty note baked into its description |
|---|---|---|
| `search_catalogue` | `searchProducts` | Category match is **exact-string only** (one of the fixed ~17 categories) — no price/colour/free-text filtering server-side. For a request like "a cheap red chair," the model must pick the closest category itself, fetch the list, then apply price/colour reasoning itself over the plain results — that's the point of this feature, not a limitation to work around. |
| `get_product` | `getProduct` | Needs an **exact item ID** — no lookup by name/description; only usable with an ID already obtained from a `search_catalogue` result. |
| `check_balance` | `getUserBalance` | Always the current logged-in buyer's own account — there's no "whose account" parameter to expose, since (as confirmed while building the balance/order features) the external API key is scoped to exactly one account. |
| `propose_order` | `getProduct` (read-only) | Not a purchase — shows the buyer the exact product/quantity/price so they can confirm. Always required before `place_order`. |
| `place_order` | `placeOrder` | **Real, irreversible purchase** — immediately debits the buyer's real balance, no preview/cart/cancel/refund. Only valid immediately after a matching confirmed `propose_order` (see below) — not just "once the buyer has clearly asked," which turned out not to be a strong enough guarantee on its own. |

`check_balance`/`propose_order`/`place_order` never take a user-ID argument
from the model at all — `lib/agent.js` injects the session's own
`externalUserId` when it executes the tool call, so there's no parameter
through which the model could even attempt to act on a different account.

**Buy is a two-step, two-turn flow — enforced in code, not just prompted.**
Asking the model nicely to "confirm before buying" isn't a strong enough
guarantee on its own — a model can still decide to call `place_order`
immediately in the same turn. Instead, buying is split into two tools:
- `propose_order(item_id, quantity)` — safe, read-only; looks up the product
  and returns `{ item_id, product_name, category, unit_price, quantity,
  total_price }` without charging anything.
- `place_order(item_id, quantity)` — only executes the real purchase if it
  matches a **`pendingProposal`** that was already shown to the buyer in an
  *earlier* turn. `pendingProposal` is threaded through statelessly: the
  server returns whatever `propose_order` last produced, the client
  (`components/ShoppingAssistant.js`) holds it in state and echoes it back
  on its next request, and `executeTool`'s `place_order` case checks the
  call's `item_id`/`quantity` against that **incoming** value — never
  against anything proposed within the current turn's own loop. So even if
  the model calls `propose_order` then `place_order` back-to-back in one
  turn (ignoring its instructions), the check fails, because the
  confirmation can only exist from a request that already completed and
  round-tripped through the buyer. A successful `place_order` clears
  `pendingProposal` to `null`; a fresh `propose_order` overwrites it,
  automatically invalidating a stale proposal if the buyer changes the item
  or quantity before confirming.
- The system prompt also tells the model to translate any tool error
  (insufficient balance, product not found, an unconfirmed `place_order`
  rejection) into a plain-language explanation with a concrete suggestion
  (a cheaper alternative, re-checking the item) — never to relay the raw
  error string.

**Loop: hand-rolled, not the SDK's agent/assistant helpers.** With real
financial actions involved, a manual `while`-style loop over
`chat.completions.create` gives full, explicit control: a hard step cap
(`MAX_ITERATIONS = 6`) so a confused model can't loop indefinitely, and a
single obvious place to catch `CatalogueApiError` (e.g. the shop's 402
insufficient-balance response) and hand it back to the model as a tool
result rather than crashing the request.

- `lib/agent.js` — `SYSTEM_PROMPT` (states the honesty caveats and the
  propose-then-confirm-then-place sequence up front), the tool JSON
  schemas, `executeTool()` (dispatches to `lib/catalogue.js`, injecting
  `externalUserId` and enforcing the `pendingProposal` gate), and
  `runAgent(conversation, { externalUserId, pendingProposal })`: loops
  `chat.completions.create` → on `finish_reason: "tool_calls"` executes each
  call and pushes `role: "tool"` results back → on anything else, returns
  the model's final text. Returns `{ reply, actions, pendingProposal }` —
  `actions` is a transparency log of every tool call made (shown in the UI
  under the reply), `pendingProposal` is the value for the client to echo
  back next time.
- `app/api/assistant/route.js` — requires a session; looks up the local
  user's `externalUserId`; takes the full client-side conversation plus the
  echoed `pendingProposal` (`{ messages: [{role, content}, ...],
  pendingProposal }`) and passes both to `runAgent`.
- `components/ShoppingAssistant.js` — a small client-side chat UI (text box
  + message list), holds `pendingProposal` in React state and shows it as a
  small "Awaiting your confirmation: ..." banner in addition to whatever
  the model itself said. Conversation memory is otherwise plain text only:
  the client re-sends prior user/assistant turns as strings on each
  request, but a turn's internal tool calls/results aren't persisted across
  turns — kept deliberately simple for Day-1 scope.

## Data model (`prisma/schema.prisma`)

```prisma
model User {
  id             Int    @id @default(autoincrement())
  email          String @unique
  passwordHash   String
  externalUserId String
}
```

`User` is the only local table. There's no local `Product`, `Order`, or
`budget` field — products, balance, and orders all live in the furniture
shop's own API (see the three "External ... API" sections above); this app
only needs to remember which local login maps to which external account
(`externalUserId`). SQLite file lives at `prisma/dev.db` (gitignored via
`*.db`).

## Auth flow

- `lib/auth.js` defines `authOptions`: a `CredentialsProvider` whose
  `authorize()` looks up the user by email via Prisma, compares the password
  with `bcrypt.compare`, and returns `{ id: String(user.id), email }`.
- Session strategy is JWT. The `jwt`/`session` callbacks thread `user.id` →
  `token.id` → `session.user.id`, which stays a **string** throughout
  (NextAuth's convention) — consumers that look up the local `User` row by
  it (`app/api/orders/route.js`, `app/orders/page.js`) explicitly do
  `Number(session.user.id)` since `User.id` is an `Int`. `app/catalogue/page.js`
  only checks that a session exists (product data isn't user-scoped), so it
  never needs the id itself.
- `app/api/auth/[...nextauth]/route.js` exposes the standard NextAuth
  catch-all handler for both `GET`/`POST`.
- `components/SessionProviderWrapper.js` is a small `"use client"` wrapper
  around `next-auth/react`'s `SessionProvider`, used in `app/layout.js` so
  the root layout itself can stay a server component (needed for
  `next/font/google`). `Navbar`, `ProductCard`, and the login page use
  `useSession`/`signIn`/`signOut` from `next-auth/react`.
- Pages that require a session (`/catalogue`, `/orders`) are server
  components that call `getServerSession(authOptions)` and `redirect("/login")`
  if there's no session.

## API routes

- `GET /api/orders` — requires a session (401 otherwise); looks up the
  local user for their `externalUserId` and returns their real order
  history straight from the furniture shop's API (`getOrderHistory`).
- `POST /api/orders` — requires a session; validates `itemId`/`quantity`
  from the JSON body; looks up the local user for their `externalUserId`;
  calls `placeOrder` to actually purchase the item through the furniture
  shop's API (a fresh `Idempotency-Key` per request). On success, returns
  the shop's own `{ order_id, items, total_price, remaining_balance }`
  (201). On failure — most commonly a 402 if the order would exceed the
  buyer's balance — forwards the shop's status code and message rather
  than a generic error.

- `POST /api/assistant` — requires a session; runs the shopping-assistant
  agent loop (see "Shopping assistant" above) over the client-sent
  conversation and returns `{ reply, actions }`.

Deliberately not implemented: stock enforcement/decrementing (this app
never checks it, and the furniture shop's order API doesn't reject on it
either).

## Environment variables

| Variable          | Used by      | Value (dev) |
|-------------------|--------------|--------------|
| `DATABASE_URL`    | Prisma CLI + `lib/db.js` | `file:./dev.db` |
| `NEXTAUTH_SECRET` | NextAuth (JWT signing)   | random 32-byte base64 string |
| `NEXTAUTH_URL`    | NextAuth                 | `http://localhost:3000` |
| `CATALOGUE_API_BASE_URL` | `lib/catalogue.js` | `https://day1.training.cognitivo.com.au` |
| `CATALOGUE_API_KEY`      | `lib/catalogue.js` | provided per-participant API key |
| `AZURE_OPENAI_ENDPOINT`  | `lib/agent.js` | Azure Cognitive Services endpoint URL |
| `AZURE_OPENAI_API_KEY`   | `lib/agent.js` | Azure OpenAI resource key |
| `AZURE_OPENAI_API_VERSION` | `lib/agent.js` | e.g. `2024-12-01-preview` |
| `AZURE_OPENAI_DEPLOYMENT`  | `lib/agent.js` | Azure deployment name, e.g. `gpt-5-mini` |

`DATABASE_URL` is duplicated into both `.env` (Prisma CLI only reads this
file, not `.env.local`) and `.env.local` (Next.js's convention); both are
gitignored.

## Running locally

```bash
npm install
npx prisma migrate dev   # first time only
npx prisma db seed
npm run dev
```
