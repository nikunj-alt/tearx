<div align="center">

<img src="public/logo.png" alt="TeaRX logo" width="140" height="140" />

# ♻️ TeaRX

### Turning Chai Waste Into Worth

**Don't Waste It. Transform It.**

Used tea leaves walk in as waste. They walk out as coasters, planters, pots,
pen & diya stands, and paperweights. ☕ → 🌱 → 🛍️

[![Live site](https://img.shields.io/badge/🌿_Live_tearx.vercel.app-14532d?style=for-the-badge)](https://tearx.vercel.app)
[![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com)
[![Vercel](https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com)

**[🌿 Visit the live store → tearx.vercel.app](https://tearx.vercel.app)**

</div>

---

## 🍵 What is TeaRX?

TeaRX is a circular-economy brand by **Team ECONEXIS** that upcycles used tea
leaves (*chai patti*) — the stuff usually scraped into a bin after every cup —
into useful, everyday products. The leaves are combined with **rice flour,
neem, and gond** (natural gum), shaped, and finished into goods designed to be
affordable, with planned prices in the **₹25–₹199** range.

This repository is the TeaRX storefront: a Next.js e-commerce app where
customers browse the catalog, check out, sign in with Google, and track their
orders — backed by Supabase, deployed on Vercel.

## 🔄 The chai-waste journey

```mermaid
flowchart LR
    A["☕ Chai is brewed"] --> B["🍂 Used leaves<br/>(chai patti)"]
    B --> C["🧪 + Rice flour<br/>+ Neem + Gond"]
    C --> D["🛠️ Shaped & finished"]
    D --> E["🛍️ Coasters · Planters · Pots<br/>Pen & diya stands · Paperweights"]
    E --> F["♻️ Waste diverted,<br/>worth created"]
```

> Every cup of chai leaves something behind. TeaRX just refuses to call it trash.

## 🛍️ Products

| Product | Second life of… |
| --- | --- |
| 🥤 Coasters | Yesterday's chai |
| 🪴 Planters | Yesterday's chai |
| 🏺 Pots | Yesterday's chai |
| 🖊️ Pen & diya stands | Yesterday's chai |
| ⚖️ Paperweights | Yesterday's chai |

Planned price range: **₹25–₹199** — sustainability that doesn't need a loan.

## 🎯 Why it matters

| SDG | Goal | How TeaRX connects |
| --- | --- | --- |
| **12** | Responsible Consumption & Production | Turns a waste stream into products |
| **11** | Sustainable Cities & Communities | Less organic waste to landfill |
| **8** | Decent Work & Economic Growth | Local, affordable, handmade-scale goods |

## ✨ Storefront features

- **Catalog** — hand-shaped products across categories, each with
  environmental impact notes.
- **Cart & checkout** — client-side cart with a drawer, multi-step checkout
  (shipping → payment → review), and order confirmation.
- **Accounts** — "Continue with Google" via Supabase Auth (PKCE) with a
  secure, signed, httpOnly session cookie. Orders are tied to your account.
- **My orders** — track order status (pending → approved → in transit →
  delivered) and delivery dates.
- **Admin panel** — DB-backed catalog management (add / edit / delete
  products), order management, and a customer contact inbox.
- **Realtime** — product and order changes push live via Supabase Realtime.
- **SEO & content** — generated sitemap (includes live product pages),
  robots.txt, per-page metadata, and a cookie-consent banner with a full
  cookie policy.
- **Design** — an organic, biophilic design system (deep leaf greens, moss,
  kraft, oat) with Fraunces + Public Sans typography.

## 🧱 Tech stack

| Layer | Choice |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router) |
| UI | React 19 + Tailwind CSS v4 + Framer Motion |
| Language | TypeScript |
| Icons | lucide-react |
| Database / Auth | Supabase (Postgres + Auth + Storage + Realtime) |
| Deployment | Vercel (GitHub auto-deploy from `master`) |

## 🗂️ Project structure

```text
tearx/
├── public/          # Static assets (incl. logo.png)
├── src/
│   ├── app/         # Next.js App Router pages & API routes
│   ├── components/  # UI components
│   ├── context/     # React context providers
│   ├── hooks/       # Custom hooks
│   └── lib/         # Services, auth, server helpers
├── supabase/        # schema.sql + migrations/
├── tests/           # Node test-runner tests (security.test.ts)
└── design-system/   # Design references
```

## 🚀 Getting started

Prerequisites: **Node.js 20+**, npm, and a [Supabase project](https://supabase.com).

```bash
git clone https://github.com/nikunj-alt/tearx.git
cd tearx
npm install
cp .env.example .env.local   # then fill in the values below
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

<details>
<summary><b>🔐 Environment variables</b> (names only — never commit real values)</summary>

| Variable | Public? | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Public anon/publishable key |
| `NEXT_PUBLIC_SITE_URL` | yes | Deployed origin (OAuth redirect + sitemap) |
| `TEARX_SESSION_SECRET` | no | Signs all httpOnly session cookies |
| `SUPABASE_SERVICE_ROLE_KEY` | no | Server-only writes (bypasses RLS) |
| `RESEND_API_KEY` | no | Order confirmation email via Resend (optional) |
| `EMAIL_FROM` | no | Verified sender for order emails |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | no | SMTP fallback for order emails (optional) |

Legacy fallback `ECOBREW_SESSION_SECRET` is still honored, and
`TEARX_ALLOW_MOCK_DB=1` enables an in-memory mock DB for local development
only — never in production.

Before first use:

1. Put real values in `.env.local` (copy `.env.example`).
2. For a fresh project run `supabase/schema.sql`; for an existing project run
   the migrations in `supabase/migrations/` in filename order in the Supabase
   SQL editor.
3. Grant admin by setting `role = 'admin'` on your `ecobrew_users` row.
   Google and local username/password accounts can both be admins; after
   that, existing admins promote people from the admin panel's Users tab.

</details>

<details>
<summary><b>🔑 Google Sign-In setup</b></summary>

"Continue with Google" uses Supabase Auth with PKCE (redirect to a Google
login page, then back to `/auth/callback`). To make it work:

1. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the
   deployed environment.
2. Set `NEXT_PUBLIC_SITE_URL` to your deployed origin (e.g.
   `https://tearx.vercel.app`).
3. In **Supabase → Auth → URL Configuration → Redirect URLs**, add
   `${NEXT_PUBLIC_SITE_URL}/auth/callback`.
4. In **Supabase → Auth → Providers**, enable **Google**; in Google Cloud,
   add `https://<project-ref>.supabase.co/auth/v1/callback` as an authorized
   redirect URI.
5. Set `TEARX_SESSION_SECRET` (>= 16 chars) — it signs the httpOnly session
   cookie; without it the callback fails and Google login won't complete.

</details>

> **Note for ARM / Android (e.g. Termux):** Turbopack has no native bindings
> for `arm64` Android, so build with webpack instead:
> `npm run build -- --webpack`.

## 🛠 Scripts

| Script | Action |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the built app |
| `npm run lint` | ESLint |
| `npm test` | Node test-runner unit tests |
| `npm run typecheck` | TypeScript check |

## 🔒 Security model

All database **writes** (order placement, admin product/order/contact actions,
image uploads, account signup/login) go through server-side API routes under
`src/app/api/` that authenticate the caller (HMAC-signed httpOnly account /
Google cookies, plus the DB admin role). Row Level Security is locked down so
the **anon** key can only read products and submit contact messages — it
cannot read or write users, orders, or the contact inbox.

Hardening in place includes shared, Supabase-backed **rate limiting** and
**idempotent checkout** (one order per user + idempotency key, so a
double-click or retry can't create duplicate orders).

## 📦 Deployment

Deployed on Vercel; auto-deploys from the `master` branch. The production
environment must define all variables above. Because `NEXT_PUBLIC_*` values
are inlined at build time, changing them requires a redeploy.

## 🤝 Contributing

Issues and pull requests are welcome. Please run `npm test`,
`npm run typecheck`, and `npm run lint` before opening a PR, and never commit
real environment values.

---

<div align="center">

**TeaRX · Team ECONEXIS**

*From chai waste to lasting worth — giving every leaf a second life.* 🍃

<sub>© 2026 TeaRX · All rights reserved</sub>

</div>
