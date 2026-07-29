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
│   ├── schema.prisma                    # User, Product, Order models
│   ├── seed.js                          # seeds demo user + 6 products
│   └── migrations/
├── app/
│   ├── layout.js                        # SessionProvider + Navbar shell
│   ├── page.js                          # redirects to /catalogue
│   ├── login/page.js                    # email/password form
│   ├── catalogue/page.js                # server component, lists products
│   ├── orders/page.js                   # server component, order history + budget
│   └── api/
│       ├── auth/[...nextauth]/route.js  # NextAuth handler
│       ├── products/route.js            # GET products (unused by UI, kept for parity)
│       └── orders/route.js              # GET history / POST place order
├── components/
│   ├── SessionProviderWrapper.js        # client wrapper around next-auth's SessionProvider
│   ├── Navbar.js                        # login state + logout
│   └── ProductCard.js                   # product tile + place-order form
├── lib/
│   ├── db.js                            # Prisma client singleton (dev hot-reload safe)
│   └── auth.js                          # authOptions (CredentialsProvider, JWT session)
├── .env                                 # DATABASE_URL (read by the Prisma CLI)
└── .env.local                           # DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL (read by Next.js)
```

## Data model (`prisma/schema.prisma`)

```prisma
model User {
  id           Int     @id @default(autoincrement())
  email        String  @unique
  passwordHash String
  budget       Float
  orders       Order[]
}

model Product {
  id          Int     @id @default(autoincrement())
  name        String
  description String
  price       Float
  image       String
  stock       Int
  orders      Order[]
}

model Order {
  id        Int      @id @default(autoincrement())
  userId    Int
  productId Int
  quantity  Int
  total     Float
  createdAt DateTime @default(now())
  user      User     @relation(fields: [userId], references: [id])
  product   Product  @relation(fields: [productId], references: [id])
}
```

`price`/`budget`/`total` are `Float` — an accepted simplification for Day-1
(no cent-exact rounding requirement). SQLite file lives at `prisma/dev.db`
(gitignored via `*.db`).

## Auth flow

- `lib/auth.js` defines `authOptions`: a `CredentialsProvider` whose
  `authorize()` looks up the user by email via Prisma, compares the password
  with `bcrypt.compare`, and returns `{ id: String(user.id), email }`.
- Session strategy is JWT. The `jwt`/`session` callbacks thread `user.id` →
  `token.id` → `session.user.id`, which stays a **string** throughout
  (NextAuth's convention) — every consumer that queries Prisma with it
  (`app/api/orders/route.js`, `app/catalogue/page.js`, `app/orders/page.js`)
  explicitly does `Number(session.user.id)` since `User.id` is an `Int`.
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

- `GET /api/products` — lists all products. Not actually called by any page
  (the catalogue page queries Prisma directly as a server component, one
  fewer network hop); kept for folder-structure parity.
- `GET /api/orders` — requires a session (401 otherwise); returns the
  current user's orders with their product included, newest first.
- `POST /api/orders` — requires a session; validates `productId`/`quantity`
  from the JSON body; looks up the product and user; **recomputes remaining
  budget from a live `prisma.order.aggregate` sum at request time** (never
  trusts a client-sent "remaining budget"); rejects with 400 if the new
  order's total would exceed it; otherwise creates the order (201).

Deliberately not implemented: stock enforcement/decrementing, and
transaction-wrapping the read-then-write in the POST handler — both
reasonable for a single-buyer hackathon demo, and one-line additions later
if needed.

## Environment variables

| Variable          | Used by      | Value (dev) |
|-------------------|--------------|--------------|
| `DATABASE_URL`    | Prisma CLI + `lib/db.js` | `file:./dev.db` |
| `NEXTAUTH_SECRET` | NextAuth (JWT signing)   | random 32-byte base64 string |
| `NEXTAUTH_URL`    | NextAuth                 | `http://localhost:3000` |

`DATABASE_URL` is duplicated into both `.env` (Prisma CLI only reads this
file, not `.env.local`) and `.env.local` (Next.js's convention); both are
gitignored.

## Running locally

```bash
npm install
npx prisma migrate dev --name init   # first time only
npx prisma db seed
npm run dev
```
