<div align="center">

<!-- TODO: add banner image at ./docs/banner.png (1280x640) -->
<img src="./docs/banner.png" alt="Brixon Italy" width="100%" />

<h1>Brixon Italy</h1>

**A B2B textile trade platform — buyers browse a fabric catalogue and place/track enquiries & orders, while staff run everything from a permissioned admin console. One codebase, shipped as a web app and a native Android app.**

[Live Demo](#) · [Features](#-features) · [Getting Started](#-getting-started) · [Tech Stack](#-tech-stack)

<!-- TODO: confirm/replace the Live Demo link — hosted at https://app.brixonitaly.com -->

<br/>

![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![TanStack](https://img.shields.io/badge/TanStack_Start-FF4154?style=for-the-badge&logo=react-query&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-E36002?style=for-the-badge&logo=hono&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-119EFF?style=for-the-badge&logo=capacitor&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-000000?style=for-the-badge&logo=bun&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)

</div>

---

## About

Brixon Italy is a B2B fabric trade tool. Invited buyers browse a live stock catalogue, build enquiry carts, and either send an enquiry to the sales desk or place a direct order for priced articles; the desk works the other side through a granular, permission-gated admin console (buyers, admins, orders, pricing, discounts, enquiries, catalogue and reports). The same TanStack Start codebase is served as a Cloudflare Workers SSR web app **and** wrapped as a native Android app with Capacitor, so product changes ship by deploying the Worker rather than rebuilding the APK. It's built for textile traders who need a locked-down, invite-only ordering channel where identity and access are enforced on the server, not just hidden in the UI.

## Preview

<!-- TODO: capture these screens and drop them in ./docs as PNG/GIF.
     Suggested captures:
       screenshot-1 → /catalogue (buyer stock catalogue with search + scan)
       screenshot-2 → /article/$id (article detail: add to enquiry / place order)
       screenshot-3 → /enquiries/$id (buyer enquiry thread + status timeline)
       screenshot-4 → /admin (staff console home / nav)
       screenshot-5 → /admin/orders (orders console with hold/reject)
       screenshot-6 → /admin/pricing (price bands) -->

| Buyer catalogue | Enquiry thread |
| :-------------: | :------------: |
| ![Catalogue](./docs/screenshot-1.png) | ![Enquiry](./docs/screenshot-3.png) |

| Admin console | Orders management |
| :-----------: | :---------------: |
| ![Admin](./docs/screenshot-4.png) | ![Orders](./docs/screenshot-5.png) |

## ✨ Features

- **Invite-only buyer access:** Buyers can't self-join freely — the sales desk invites them by email (via a Worker that mints a real Supabase set-password link and sends a branded Resend email), and every buyer carries an `active` / `view_only` / `invited` / `suspended` status that governs whether they can order.
- **Identity-based authorization firewall:** A Supabase session only says *who* you are; the app then resolves an `Identity` (`admin` wins over `buyer`, inactive buyers become `blocked`) that decides *what you're allowed to be* and where you land after login.
- **Fabric catalogue with search & scan:** Buyers search articles by number/name and scan barcodes or QR tags (`@capacitor-mlkit/barcode-scanning` natively, `html5-qrcode` on web) to jump straight to an article — surfaced sizes and stock status only, never the desk's prices or lot labels.
- **Enquiry cart & two-way threads:** Buyers assemble an enquiry cart (deduped by article, metres only) and send it to the desk, then track each enquiry through a shared `new → review → quoted → ordered` lifecycle with a messaging thread and read receipts.
- **Direct ordering for priced articles:** When an article is priced and the buyer is `active`, they can place a direct order; proforma documents are generated client-side with jsPDF.
- **Nine-flag admin permission model:** Staff admins get granular flags (`manage_orders`, `manage_pricing`, `manage_buyers`, `manage_catalogue`, `view_reports`, …) from a Postgres RPC; owners get everything, flags read *false while loading* so gated UI never flashes, and a missing permission renders a real "no access" panel even on a direct URL.
- **Full admin console:** Manage buyers (invite/suspend/reactivate/force-reset, billing, per-party discounts and per-buyer article hiding), staff admins, orders (hold/reject, optional ERP hand-off), pricing bands, enquiries, catalogue visibility, and reports.
- **Privileged backend in Cloudflare Workers:** The browser only ever holds the Supabase anon key; anything needing the service-role key or secrets runs in a Hono Worker behind an admin-JWT check or HMAC signature.
- **Back-in-stock notifications:** An HMAC-authenticated Worker emails active subscribers when an article returns to stock and marks them notified, with timestamp-bound replay protection.
- **Web + Android from one codebase:** TanStack Start SSR on Cloudflare for the web; Capacitor loads the hosted site as the Android shell, so behaviour changes deploy with the Worker.

## 🧰 Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TanStack Start & Router (file-based, SSR), TypeScript |
| Styling | Tailwind CSS v4, custom theme tokens, Fraunces / Schibsted Grotesk / JetBrains Mono (Fontsource), `lucide-react` icons |
| Backend | Cloudflare Workers (Hono) + Supabase Postgres RPCs / PostgREST |
| Database | Supabase (PostgreSQL) — `brixon_*` tables, `brixon_*` RPCs, SQL migrations |
| Auth | Supabase Auth (email/password, invite & recovery links), identity + permission resolution |
| Mobile | Capacitor (Android) loading the hosted SSR site |
| Email | Resend (invites, admin invites, back-in-stock) |
| Charts / PDF | Recharts (reports), jsPDF (client-side proforma) |
| Deployment | Cloudflare Workers via Wrangler (web SSR + backend Workers) |
| Tooling | Bun, Vite 8, Vitest, ESLint (TanStack config), Prettier |

## 🏗️ Architecture / How it works

Brixon runs **two targets from one codebase**. The web app is TanStack Start (React 19) rendered server-side inside a Cloudflare Worker; the Android app is a Capacitor shell that simply loads the hosted site (`server.url`), so it inherits every deploy. The browser talks to Supabase directly with the **anon** key (reads/RPCs are protected by Postgres RLS), while anything privileged — inviting buyers/admins, flipping buyer status, sending email — runs in dedicated **Hono Workers** that hold the service-role key and verify an admin JWT or an HMAC signature.

Access control is layered: a session establishes the user, an `Identity` resolution classifies them (admin / buyer / blocked / none), route gates (`RequireAdmin`, `RequireBuyer`, `RequirePermission`) redirect or render a "no access" panel, and the server enforces the same rules through RLS and RPCs regardless of the UI.

```mermaid
flowchart TD
    subgraph Clients
        W["Web (browser)"]
        A["Android (Capacitor shell)"]
    end

    A -->|loads hosted site| SSR
    W -->|HTTP| SSR["TanStack Start SSR<br/>(Cloudflare Worker)"]

    W -->|anon key + JWT| SB[("Supabase<br/>Postgres + Auth + RPCs")]
    SSR --> W

    W -->|admin JWT| ADM["brixonitaly-admin<br/>(Hono Worker)"]
    STOCK["Stock trigger"] -->|HMAC signed| NOT["brixonitaly-notify<br/>(Hono Worker)"]

    ADM -->|service-role key| SB
    NOT -->|service-role key| SB
    ADM -->|invite emails| RS["Resend"]
    NOT -->|back-in-stock emails| RS
```

## 📁 Project Structure

```text
brixon-app/
├── src/
│   ├── routes/              # File-based TanStack routes (web + admin screens + API)
│   │   ├── __root.tsx       # App shell: theme init, AuthProvider
│   │   ├── catalogue.tsx    # Buyer fabric catalogue (search + scan)
│   │   ├── article.$id.tsx  # Article detail: add to enquiry / place order
│   │   ├── enquiry/         # Enquiry cart → send
│   │   ├── enquiries/       # Buyer enquiry list + thread ($id)
│   │   ├── order/           # Order confirmation screens
│   │   └── admin/           # Staff console: buyers, admins, orders,
│   │                        #   pricing, enquiries, reports, articles, create-order
│   ├── components/          # Shells, nav, article rows, status pills, inputs, etc.
│   ├── lib/                 # Domain/data layer: auth, permissions, buyer-access,
│   │                        #   enquiry-cart, admin-api, supabase client, pdf, scan
│   ├── assets/              # Static assets imported by the app
│   ├── router.tsx           # Router creation (defaultPreload: 'intent')
│   └── styles.css           # Tailwind v4 entry + theme tokens
├── workers/                 # Privileged Cloudflare Workers (each its own package)
│   ├── brixonitaly-admin/   # Admin-only mutations (invite/suspend/.../invite-admin)
│   ├── brixonitaly-notify/  # HMAC-authed back-in-stock emails
│   ├── brixonitaly-pdf-quote/ # Stub (server-side quote PDF — Phase 13)
│   └── shared/              # verifyAdmin, adminFetch, cors, hmac helpers
├── migrations/              # Supabase SQL migrations (brixon_* schema)
├── android/                 # Capacitor Android project
├── public/                  # Icons, manifest, robots.txt
├── capacitor.config.ts      # Native shell config (loads server.url)
├── wrangler.jsonc           # Web SSR Worker config
├── vite.config.ts           # Vite + Cloudflare + Tailwind + TanStack plugins
└── CLAUDE.md                # In-repo architecture notes
```

## 🚀 Getting Started

### Prerequisites

- [Bun](https://bun.sh) (the app uses `bun.lock`) — or Node 18+ if you adapt the scripts
- A [Supabase](https://supabase.com) project (URL + anon key; service-role key for the Workers)
- [Wrangler](https://developers.cloudflare.com/workers/wrangler/) for local Workers / deploys
- A [Resend](https://resend.com) API key (only needed to actually send invite / notification emails)

### Installation

```bash
# 1. Clone
git clone https://github.com/adityanandancse/brixon-app.git
cd brixon-app

# 2. Install dependencies
bun install

# 3. Create your env file
cp .env.example .env
# then fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
```

### Environment Variables

Client variables must be `VITE_`-prefixed (see `.env.example`). Worker secrets are set with `wrangler secret put` from inside each worker directory and are **never** committed.

| Variable | Description | Required |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL used by the browser client | ✅ |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key (RLS-protected, safe for the client) | ✅ |
| `VITE_FTO_ERP_URL` | Base URL of the FTO ERP; when set, the admin Orders "Accept" action links to the ERP | ⬜ Optional |
| `SUPABASE_URL` | Public Supabase URL for the Workers (lives in each `wrangler.toml` `[vars]`) | ✅ (Workers) |
| `SUPABASE_ANON_KEY` | Supabase anon key for the admin Worker | ✅ (admin Worker) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service-role key — bypasses RLS; Workers only, via `wrangler secret put` | ✅ (Workers) |
| `RESEND_API_KEY` | Resend API key for invite / back-in-stock emails | ✅ (Workers) |
| `NOTIFY_HMAC_SECRET` | Shared secret verifying the notify Worker's `X-Signature` | ✅ (notify Worker) |
| `APP_URL` | App base URL used to build invite links (defaults to `https://app.brixonitaly.com`) | ⬜ Optional |

### Run

```bash
bun run dev              # Vite dev server on http://localhost:3000
bun run build            # Build the SSR + client bundles
bun run preview          # Preview the production build
bun run test             # Run the Vitest suite once
bun run generate-routes  # Regenerate src/routeTree.gen.ts (never edit by hand)
bun run deploy           # Build, then wrangler deploy the web Worker
bunx eslint .            # Lint
bunx tsc --noEmit        # Type-check (no typecheck script in the app package)
```

Each Worker under `workers/` is its own package — from inside a worker directory run `bun run dev`, `bun run deploy`, or `bun run typecheck`.

## 🔌 API Reference

Privileged endpoints live in the Cloudflare Workers under `workers/`. The admin Worker requires a valid **admin Supabase JWT** on every route; the notify Worker is authenticated by **HMAC**.

### `brixonitaly-admin` (admin JWT required)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/buyers` | List all buyers, newest first |
| `GET` | `/buyers/:id` | Full detail for one buyer |
| `POST` | `/invite` | Invite a buyer by email (creates auth user, sends set-password email, links buyer row) |
| `POST` | `/invite-admin` | Invite a staff admin with granular permissions (owner / `manage_admins` only) |
| `POST` | `/suspend` | Set a buyer's status to `suspended` |
| `POST` | `/reactivate` | Set a buyer's status back to `active` |
| `POST` | `/force-reset` | Trigger a Supabase password recovery for a buyer |

### `brixonitaly-notify` (HMAC signed)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness check (no auth) |
| `POST` | `/back-in-stock` | Email active subscribers that an article is back in stock, then mark them notified |

### `brixonitaly-pdf-quote` (stub)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness check |
| `POST` | `/generate` | Returns `501` — server-side quote PDFs are planned (Phase 13) |

Buyer-facing reads and mutations go straight to Supabase via RPCs (e.g. `submit_brixon_enquiry`, `place_direct_order`, `send_enquiry_message`, `brixon_my_permissions`, `brixon_buyer_status_now`) subject to row-level security.

## 🧩 Challenges & Learnings

- **Separating session from identity.** A valid Supabase session isn't enough to decide what a user can do, so the app resolves an explicit `Identity` (admin beats buyer, inactive buyers become `blocked`) and treats that — not the session — as the authorization boundary, backed by route gates that still render a real "no access" panel on direct URLs.
- **Invite links that email scanners can't burn.** `detectSessionInUrl` is deliberately **off** because corporate email link-scanners would otherwise consume single-use invite/reset tokens; the admin Worker also mints links via `generate_link` (which returns a populated `hashed_token`) instead of the auto-send invite, whose template rendered an empty token.
- **A privileged backend that never leaks keys.** Keeping the browser on the anon key and pushing every service-role operation into Hono Workers — gated by `verifyAdmin` or HMAC with timestamp-bound replay protection — keeps RLS meaningful while still allowing admin-only mutations.
- **One build, two runtimes.** Shipping the same TanStack Start app as Cloudflare SSR and as a Capacitor Android shell that loads the hosted site means feature changes deploy with the Worker, avoiding an APK release cycle for everyday product work.

## 🗺️ Roadmap

- [ ] Server-side quote PDF generation (`brixonitaly-pdf-quote` currently returns `501` — Phase 13)
- [ ] Add a type-check script to the app `package.json` (currently `bunx tsc --noEmit`)
- [ ] Expand automated test coverage across the domain layer and route gates
- [ ] Richer reporting / analytics in the admin reports console
- [ ] iOS build target via Capacitor alongside Android

## 🤝 Contributing

Contributions are welcome. Fork the repository, create a feature branch (`git checkout -b feature/your-feature`), commit your changes, and open a pull request against `main`. Please run `bunx eslint .` and `bunx tsc --noEmit` before submitting.

## 📄 License

Released under the **MIT License** — © 2026 Aditya Nandan. See [LICENSE](./LICENSE) for details.

---

<div align="center">

**Built by Aditya Nandan**

[GitHub](https://github.com/adityanandancse) · [Portfolio](https://adityanandan-gamma.vercel.app/) · [LinkedIn](#)

<!-- TODO: replace the LinkedIn link above with your profile URL -->

⭐ Star this repo if you found it useful

</div>
