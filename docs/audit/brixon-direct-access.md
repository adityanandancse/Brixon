# Brixon — Direct Supabase Access Audit

Scope: every **direct** Supabase table / storage / realtime access in the repo —
`.from('…')`, `.storage.from('…')`, `.channel(...)` / `postgres_changes`.
`supabase.rpc(...)` calls are **excluded** by request.

- **No `.storage.from(...)` usage exists anywhere** in `src/` or `workers/`.
- Realtime: two `.channel()` subscriptions, both buyer/admin enquiry-thread streams.
- 🚩 = table **not** in the approved allowlist (see bottom of file for the list).

Only **two** non-allowlisted tables appear, both admin-only: **`articles`** and **`parties`**.

---

## A. BUYER-reachable

Buyer pages, the shared `AuthProvider`, and the buyer shell.

| Table | Op | Columns | Filters | File:line |
|---|---|---|---|---|
| brixon_admins | select | `id, role` | `id = userId` | src/lib/auth.tsx:45 |
| brixon_buyers | select | `id, status` | `auth_user_id = userId` | src/lib/auth.tsx:55 |
| brixon_buyers | select | `party_name` | `id = buyerId` | src/components/BuyerShell.tsx:64 |
| brixon_buyer_saves | select | `article_no` | `article_no = article.article_no` · `.maybeSingle()` | src/routes/article.$id.tsx:214 |
| brixon_buyers | select | `party_name` | `auth_user_id = user.id` | src/routes/enquiry/index.tsx:39 |
| brixon_enquiries | select | `enquiry_ref` | `id = id` · `.single()` | src/routes/enquiry/sent.tsx:37 |
| brixon_buyers | select | `party_name` | `id = buyerId` | src/routes/enquiries/index.tsx:60 |
| brixon_enquiries | select | `id, enquiry_ref, status, created_at, note` | `buyer_id = buyerId` · order created_at desc | src/routes/enquiries/index.tsx:81 |
| brixon_enquiry_items | select | `enquiry_id, article_no, metres` | `enquiry_id IN (list)` | src/routes/enquiries/index.tsx:98 |
| brixon_enquiries | select | `enquiry_ref, status, note` | `id = id` · `.maybeSingle()` | src/routes/enquiries/$id.tsx:78 |
| brixon_enquiry_status_events | select | `status, note, created_at` | `enquiry_id = id` · order created_at asc | src/routes/enquiries/$id.tsx:95 |
| brixon_enquiry_items | select | `article_no, metres` | `enquiry_id = id` · order article_no asc | src/routes/enquiries/$id.tsx:100 |
| brixon_enquiry_messages | select | `id, sender, body, created_at` | `enquiry_id = id` · order created_at asc | src/routes/enquiries/$id.tsx:105 |
| brixon_pending_orders | select | `status, rejection_reason` | `enquiry_id = id` AND `buyer_id = buyerId` · `.maybeSingle()` (only when status = cancelled) | src/routes/enquiries/$id.tsx:184 |
| brixon_buyers | select | `party_name, fto_party_no, linked_rep_id` | `id = buyerId` · `.maybeSingle()` | src/routes/profile.tsx:49 |
| brixon_admins | select | `name` | `id = row.linked_rep_id` · `.maybeSingle()` | src/routes/profile.tsx:60 |
| brixon_buyer_settings | select | `units, push_enabled` | `buyer_id = buyerId` · `.maybeSingle()` | src/routes/profile.tsx:69 |
| brixon_buyer_settings | **upsert** | `buyer_id, units, push_enabled` | onConflict `buyer_id` | src/routes/profile.tsx:88 |
| brixon_buyer_saves | select | `article_no` | `buyer_id = buyerId` | src/routes/saved.tsx:58 |
| brixon_notify_subscriptions | select | `article_no` | `buyer_id = buyerId` | src/routes/saved.tsx:62 |

### Buyer realtime (src/routes/enquiries/$id.tsx)
| Channel | Event | Table | Filter | File:line |
|---|---|---|---|---|
| `enquiry:${id}` | INSERT | brixon_enquiry_messages | `enquiry_id=eq.${id}` | src/routes/enquiries/$id.tsx:133 |
| `enquiry:${id}` | INSERT | brixon_enquiry_status_events | `enquiry_id=eq.${id}` | src/routes/enquiries/$id.tsx:149 |

**Non-allowlisted tables in Section A:** none. ✅

> Note: `src/lib/auth.tsx` (AuthProvider) and `src/routes/profile.tsx` are shared
> surfaces also reachable by admins, but both are part of the buyer journey, so
> they are listed here.

---

## B. DESK / ADMIN-reachable

Routes under `src/routes/admin/**` and the admin data layer `src/lib/admin-enquiries.ts`.

| Table | Op | Columns | Filters | File:line |
|---|---|---|---|---|
| brixon_enquiries | select | `id, enquiry_ref, status, created_at, buyer_id` | order created_at desc (all buyers via admin RLS) | src/lib/admin-enquiries.ts:44 |
| brixon_buyers | select | `id, party_name` | `id IN (buyerIds)` | src/lib/admin-enquiries.ts:56 |
| brixon_enquiry_items | select | `enquiry_id, metres` | `enquiry_id IN (enquiryIds)` | src/lib/admin-enquiries.ts:58 |
| brixon_article_visibility | select (count, head) | `*` count only | `in_catalogue = true` | src/routes/admin/articles/index.tsx:151 |
| 🚩 **articles** | select (count, head) | `*` count only | `brand ILIKE 'BRIXON%'` | src/routes/admin/articles/index.tsx:155 |
| 🚩 **articles** | select | `article_no, item, image_url, brixon_wholesale_price, price_manually_set` | `brand ILIKE 'BRIXON%'` AND or(`article_no ILIKE %q%`, `item ILIKE %q%`) · limit | src/routes/admin/articles/index.tsx:195 |
| brixon_article_visibility | select | `article_no, in_catalogue` | `article_no IN (page)` | src/routes/admin/articles/index.tsx:217 |
| brixon_article_visibility | **upsert** | `article_no, in_catalogue, updated_by` | onConflict `article_no` | src/routes/admin/articles/index.tsx:266 |
| brixon_field_visibility | select | `field_key, visible_to_buyers` | (none) | src/routes/admin/articles/index.tsx:794 |
| brixon_field_visibility | **update** | `visible_to_buyers, updated_at` | `field_key = key` | src/routes/admin/articles/index.tsx:826 |
| brixon_enquiries | select | `buyer_id` | (none — counts per buyer) | src/routes/admin/buyers/index.tsx:100 |
| 🚩 **parties** | select | `party_name, contact_person, phone, whatsapp_no, email, address, city, state, location, gstin, gst_no` | `party_id = partyId` · `.maybeSingle()` | src/routes/admin/buyers/index.tsx:590 |
| brixon_price_bands | select | `*` | order range_start | src/routes/admin/pricing/index.tsx:87 |
| brixon_enquiries | select | `enquiry_ref, status, note, created_at, buyer_id` | `id = id` · `.maybeSingle()` | src/routes/admin/enquiries/$id.tsx:144 |
| brixon_buyers | select | `party_name, fto_party_no` | `id = enquiryHead.buyer_id` · `.maybeSingle()` | src/routes/admin/enquiries/$id.tsx:164 |
| brixon_enquiry_items | select | `article_no, metres` | `enquiry_id = id` | src/routes/admin/enquiries/$id.tsx:169 |
| brixon_enquiry_messages | select | `id, sender, body, created_at` | `enquiry_id = id` · order created_at asc | src/routes/admin/enquiries/$id.tsx:173 |
| brixon_enquiry_status_events | select | `status, note, created_at` | `enquiry_id = id` · order created_at asc | src/routes/admin/enquiries/$id.tsx:178 |
| brixon_pending_orders | select | `id` | `enquiry_id = id` · `.maybeSingle()` (dup-conversion guard) | src/routes/admin/enquiries/$id.tsx:184 |
| brixon_pending_orders | select | `id` | `enquiry_id = id` · `.maybeSingle()` (pre-insert guard) | src/routes/admin/enquiries/$id.tsx:335 |
| brixon_pending_orders | **insert** | `enquiry_id, buyer_id, fto_party_no, party_name, status, note, created_by` → returns `id` | — | src/routes/admin/enquiries/$id.tsx:353 |
| brixon_pending_order_items | **insert** | `pending_order_id, article_no, item_name, metres, wholesale_price, line_total` (array) | — | src/routes/admin/enquiries/$id.tsx:384 |

### Admin realtime (src/routes/admin/enquiries/$id.tsx)
| Channel | Event | Table | Filter | File:line |
|---|---|---|---|---|
| `admin-enquiry:${id}` | INSERT | brixon_enquiry_messages | `enquiry_id=eq.${id}` | src/routes/admin/enquiries/$id.tsx:235 |

**🚩 Non-allowlisted tables in Section B:**
- **`articles`** — read only, admin catalogue console (count + filtered search). src/routes/admin/articles/index.tsx:155, :195 (table name from const `ARTICLES_TABLE = 'articles'`, line 25).
- **`parties`** — read only, admin buyer billing pre-fill. src/routes/admin/buyers/index.tsx:590.

---

## C. Edge functions / Workers using the service_role key

All privileged backend REST goes through `adminFetch` (service-role key set in
`workers/shared/supabase.ts:17-18`). The service-role key bypasses RLS.

### workers/shared/auth.ts — `verifyAdmin` (used by brixonitaly-admin)
| Table | Op | Columns | Filters | File:line |
|---|---|---|---|---|
| brixon_admins | GET | `id, role` | `id = user.id` | workers/shared/auth.ts:47 |

### workers/brixonitaly-admin (admin JWT-gated mutations)
| Table | Op (HTTP) | Columns | Filters | File:line |
|---|---|---|---|---|
| brixon_buyers | PATCH | `status` | `id = buyerId` (suspend/reactivate) | workers/brixonitaly-admin/src/index.ts:77 |
| brixon_buyers | POST (upsert) | `auth_user_id, contact_email, …` | on_conflict `auth_user_id`, merge-duplicates (invite buyer) | workers/brixonitaly-admin/src/index.ts:326 |
| brixon_admins | GET | `role, perm_manage_admins` | `id = adminUserId` (manage_admins gate) | workers/brixonitaly-admin/src/index.ts:387 |
| brixon_admins | POST (upsert) | `id, …` (role etc.) | on_conflict `id`, merge-duplicates (invite staff admin) | workers/brixonitaly-admin/src/index.ts:485 |
| brixon_buyers | GET | `id, auth_user_id, contact_email` | `id = buyerId` (force password reset lookup) | workers/brixonitaly-admin/src/index.ts:559 |
| brixon_buyers | GET | `id, party_name, fto_party_no, status, contact_email, created_at` | order created_at desc (list buyers) | workers/brixonitaly-admin/src/index.ts:591 |
| brixon_buyers | GET | `*` | `id = id` (buyer detail) | workers/brixonitaly-admin/src/index.ts:606 |

Also calls Supabase Auth Admin endpoints (not tables): `/auth/v1/admin/generate_link`,
`/auth/v1/admin/users` (lookups at :292, :451), `/auth/v1/recover` (:574).

### workers/brixonitaly-notify (HMAC-gated, back-in-stock emails)
| Table | Op (HTTP) | Columns | Filters | File:line |
|---|---|---|---|---|
| brixon_notify_subscriptions | GET | `article_no, buyer_id, brixon_buyers(contact_email, party_name, status)` | `article_no = articleNo` AND `notified_at is null` (embedded FK read of **brixon_buyers**) | workers/brixonitaly-notify/src/index.ts:76 |
| brixon_notify_subscriptions | PATCH | `notified_at` | `article_no = articleNo` AND `buyer_id IN (notifiedBuyerIds)` | workers/brixonitaly-notify/src/index.ts:118 |

**Non-allowlisted tables touched by any Worker:** none. ✅
All worker tables are `brixon_admins`, `brixon_buyers`, `brixon_notify_subscriptions`.

### workers/brixonitaly-pdf-quote
Stub — returns 501 ("Phase 13"). No Supabase access.

---

## Appendix — approved allowlist

A table is **not flagged** only if it is one of:
`brixon_admins`, `brixon_admin_activity`, `brixon_article_specs`,
`brixon_article_visibility`, `brixon_buyer_saves`, `brixon_buyer_settings`,
`brixon_buyers`, `brixon_enquiries`, `brixon_enquiry_items`,
`brixon_enquiry_messages`, `brixon_enquiry_status_events`,
`brixon_field_visibility`, `brixon_invite_tokens`, `brixon_notify_subscriptions`,
`brixon_pending_orders`, `brixon_pending_order_items`, `brixon_price_bands`,
`brixon_settings`.

**Flagged (outside allowlist):** `articles`, `parties` — both admin-only, read-only.
