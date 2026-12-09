# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Brixon Italy — a B2B textile trade app. Buyers browse a fabric catalogue and place/track enquiries & orders; staff admins run a management console (buyers, admins, orders, pricing, enquiries, reports). The same codebase is shipped as a web app (Cloudflare Workers SSR) and as a native Android app via Capacitor.

## Commands

The app package uses **bun** (`bun.lock`). Package manager is bun; the README's `bun --bun run <script>` form is fine.

```bash
bun install
bun run dev              # vite dev on :3000
bun run build            # vite build (SSR + client)
bun run test             # vitest run (single run)
bun run deploy           # build then `wrangler deploy` (the app Worker)
bun run generate-routes  # tsr generate — regenerate src/routeTree.gen.ts
```

- Run a single test: `bun run vitest run path/to/file.test.ts` (or `-t "<name>"` to filter by test name). `bun run test` is already a single run; use `bun run vitest` for watch mode.
- Lint: `bunx eslint .` (TanStack config via `eslint.config.js`). There is **no typecheck script in the app** — use `bunx tsc --noEmit` (tsconfig has `noEmit`, `strict`, `noUnusedLocals/Parameters`).
- `src/routeTree.gen.ts` is generated — never edit it by hand; it regenerates on dev/build and via `generate-routes`.

### Workers (separate packages under `workers/`)

Each Worker is its own bun/npm package with its own `wrangler.toml` and scripts. From inside a worker dir:

```bash
bun run dev        # wrangler dev (brixonitaly-admin: :8788)
bun run deploy     # wrangler deploy
bun run typecheck  # tsc --noEmit  (workers DO have this script)
```

## Architecture

### Two runtime targets, one codebase
- **Web / SSR**: TanStack Start (React 19) served from a Cloudflare Worker. Entry is `@tanstack/react-start/server-entry` (see `wrangler.jsonc`); Vite config wires the Cloudflare plugin with the `ssr` environment plus Tailwind v4 and the TanStack Start/Router plugins.
- **Android**: Capacitor (`capacitor.config.ts`). The native shell does **not** run the bundled client — it loads the hosted site via `server.url` (`https://app.brixonitaly.com/login`). `webDir: dist/client` only needs to be a valid folder. Changes to app behavior ship by deploying the Worker, not by rebuilding the APK.

### Routing
File-based TanStack Router under `src/routes`. `__root.tsx` is the shell (injects a no-flash theme init script and wraps everything in `AuthProvider`). Router is created in `src/router.tsx` with `defaultPreload: 'intent'`. API routes and server functions are available (`createFileRoute(...).server.handlers`, `createServerFn`) per TanStack Start conventions. Admin screens live under `src/routes/admin/**`.

### Auth & authorization — the core model
Supabase is the backend (auth + Postgres/PostgREST + RPCs). The single client is `src/lib/supabase.ts`.

- **Session ≠ identity.** `src/lib/auth.tsx` (`AuthProvider` / `useAuth`) first gets the Supabase session, then *resolves an `Identity`*: `admin` (wins over buyer), `buyer`, `blocked` (`invited`/`suspended`), or `none`. Identity, not the session, decides what a user may be. `homePathFor()` routes admins to `/admin`, everyone else to `/catalogue`.
- **Route gates** (client-side, redirect in an effect post-hydration): `require-admin.tsx`, `require-buyer.tsx`, `require-permission.tsx`. `RequirePermission` renders a calm "no access" panel for a missing permission even on a direct URL — it is a real defense layer, not just nav hiding.
- **Admin permissions**: nine granular flags (`view_reports`, `manage_orders`, `manage_pricing`, `manage_discounts`, `manage_buyers`, `edit_billing`, `manage_catalogue`, `manage_rm`, `manage_admins`) from the `brixon_my_permissions` RPC. Owners get all flags. `admin-permissions.ts` caches the set once per session (keyed by user id); flags read **false while loading** so gated UI never flashes. `NO_PERMISSIONS` is the safe default on any failure.
- **Buyer access** (`buyer-access.ts`): buyer status `active` / `view_only` / `invited` / `suspended` drives whether ordering is allowed; the client stays optimistic while unknown because the **server enforces access regardless**.
- **`detectSessionInUrl` is OFF on purpose** (see the comment in `supabase.ts`): email link-scanners would otherwise burn single-use invite/reset tokens. `accept-invite.tsx` and `reset-password.tsx` read `token_hash` from the URL and only call `verifyOtp` on form submit.

### Cloudflare Workers (`workers/`) — the privileged backend
The browser uses the Supabase **anon** key only. Anything needing the **service-role** key (bypasses RLS) or secrets runs in a Worker. Shared helpers in `workers/shared/`: `auth.ts` (`verifyAdmin` — resolves JWT → user → confirms `brixon_admins` row), `supabase.ts` (`adminFetch` — service-role REST calls), `cors.ts`, `hmac.ts`. Workers use **Hono**.

- **brixonitaly-admin** — admin-only mutations the browser must never do directly: invite/suspend/reactivate/force-reset buyers, invite staff admins. Every route requires a valid admin JWT (`verifyAdmin`). Called from the client via `src/lib/admin-api.ts` (hardcoded public `WORKER_BASE` URL, admin JWT in `Authorization`).
- **brixonitaly-notify** — back-in-stock emails. Authenticated by **HMAC** (`X-Signature` over the raw body + `X-Timestamp` with 5-min replay window), not a JWT. Sends via Resend.
- **brixonitaly-pdf-quote** — stub (returns 501, "Phase 13"); server-side quote PDF generation is not yet implemented. Current PDFs are client-side via `src/lib/proforma-pdf.ts` (jsPDF).

### Data access patterns
- Reads from the client go directly through Supabase (`supabase.from(...)`, `supabase.rpc(...)`) subject to RLS. Admin reads/writes that need elevation go through the admin Worker.
- `src/lib/` holds the data/domain layer (`admin-api.ts`, `admin-enquiries.ts`, `enquiry-cart.ts`, `enquiry-status.ts`, `recently-viewed.ts`, `storage.ts`, etc.). Prefer adding/using functions here over inlining Supabase calls in components.
- DB schema migrations live in `migrations/*.sql` (applied against Supabase). Table names are `brixon_*` (`brixon_admins`, `brixon_buyers`, …); auth-facing logic lives in Postgres RPCs prefixed `brixon_` (e.g. `brixon_my_permissions`, `brixon_buyer_status_now`).

### UI conventions
- Tailwind v4 (`@tailwindcss/vite`, imported in `src/styles.css`). Custom theme tokens are used as color names (e.g. `text-ink`, `text-thread`, `bg-paper`, `bg-indigo-wash`, `font-fraunces`, `font-grotesk`, `font-mono`). Match existing token usage rather than raw hex.
- Theme (light/dark/auto) is applied pre-hydration by the inline script in `__root.tsx` and persisted in `localStorage['theme']`; `suppressHydrationWarning` is set because of it.
- Shells/chrome differ by audience: `AdminShell`/`AdminTabBar`/`AdminNav` vs `BuyerShell`/`BrixonTabBar`/`BuyerTopBar`; public marketing pages use `PublicLayout`. Barcode/QR scanning (`scan.tsx`, `scan-value.ts`) uses `@capacitor-mlkit/barcode-scanning` natively and `html5-qrcode` on web.

## Config & environment
- Path aliases: `#/*` and `@/*` → `./src/*`.
- Client env vars must be `VITE_`-prefixed (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; optional `VITE_FTO_ERP_URL`). See `.env.example`. Supabase config missing → `supabase.ts` throws at startup by design.
- Worker secrets are set with `wrangler secret put` (never committed): `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `NOTIFY_HMAC_SECRET`. Public `SUPABASE_URL` lives in each Worker's `wrangler.toml [vars]`.
- Files prefixed `demo` and `src/routes/dev/**` are scaffolding/dev-only and safe to ignore for product work.
