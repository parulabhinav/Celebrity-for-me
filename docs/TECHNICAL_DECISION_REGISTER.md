# CelebrityForMe — Technical Decision Register (TDR)

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  
**Last Updated:** 2026-12-09  
**Maintainer:** Backend / Architecture Lead  

---

## 1. Decided & Confirmed Decisions

| ID | Topic | Decision | Rationale | Status |
|---|---|---|---|---|
| **TDR-001** | Backend Stack | Node.js + Express.js + TypeScript (`strict: true`) + PostgreSQL | Confirmed by project specification; local environment verified (`Node v24.15.0`, `psql 17.10`). | **Confirmed** |
| **TDR-002** | Architecture Pattern | Modular Monolith with domain ports | Enables ACID transactions across bookings, ledger, and disputes without distributed systems overhead. | **Confirmed** |
| **TDR-003** | API Style & Versioning | REST under `/api/v1` + OpenAPI 3.1 | Supports Web, Android, and iOS clients uniformly. | **Confirmed** |
| **TDR-004** | Money Representation | `BIGINT` minor units (paise) + `CHAR(3)` currency (`INR` default) | Avoids floating-point rounding drift; aligns with payment gateway integer minor-unit APIs. | **Confirmed** |
| **TDR-005** | Timestamp & Timezone Strategy | `TIMESTAMPTZ` UTC in DB + explicit IANA `event_timezone` on Live Events | Eliminates offset/DST ambiguity across mobile/web clients. | **Confirmed** |
| **TDR-006** | Talent Response SLA | 24 hours (`system_configurations` key `talent_response_ttl_hours = 24`) | Confirmed by owner; enforced both via background expiry job and synchronous accept-time guard. | **Confirmed** |
| **TDR-007** | Brand Endorsement Payout Rule | Payout only after completion + inspection clearance + zero open disputes | Owner-confirmed product rule; decoupled from `booking_status`. | **Confirmed** |
| **TDR-008** | Agencies at Launch | Agencies are `customer_profiles` (`profile_type = 'agency'`), not a talent category | Confirmed product rule. | **Confirmed** |
| **TDR-009** | Super-Admin Model | Privileged RBAC permission bundle (`super_admin`), no public registration, CLI bootstrap | Satisfies RBAC rule without breaking auditability or state invariants. | **Confirmed** |
| **TDR-010** | Database Access & Migrations | `pg` (`node-postgres`) + SQL-first `node-pg-migrate` | Full PostgreSQL feature control (partial indexes, immutability triggers, `FOR UPDATE SKIP LOCKED`), zero ORM auto-sync risk, full Local PG / Supabase compatibility. | **Confirmed (2026-12-09 — validated by Phase 2 migration round-trip)** |
| **TDR-011** | Password & Token Security | Argon2id for passwords; short-lived JWT access + SHA-256 hashed rotating opaque refresh tokens with family reuse detection | OWASP best practice; zero plaintext secrets/tokens stored. | **Confirmed as architectural direction (2026-12-09 — validation exercise due in Phase 4 auth)** |
| **TDR-012** | Background Jobs | PostgreSQL transactional outbox + `FOR UPDATE SKIP LOCKED` worker | Zero extra infrastructure (no Redis required initially); retry-safe and atomic with domain writes. | **Confirmed as architectural direction (2026-12-09 — validation exercise due in Phase 5 background jobs)** |
| **TDR-013** | Typed System Configuration Contract | `system_configurations.value_json` stores typed JSON (integers as JSON numbers, strings as JSON strings, booleans as JSON booleans, structured configs as JSON objects); `config_schema.ts` in Phase 3 provides `getConfigInt`, `getConfigString`, `getConfigBoolean`, and `getConfigJson` validating shapes at read time via Zod | Prevents silent string/number coercion bugs across runtime policy consumers and admin config updates. | **Confirmed** |
| **TDR-014** | Payout Bank Account Tokenization | **Option A**: Store `provider_beneficiary_id TEXT NOT NULL` + `account_number_last4 CHAR(4)` + `ifsc_code` + `account_holder_name`; raw bank account numbers never enter our database | Eliminates raw sensitive bank-account storage and self-managed encryption key rotation from our DB; aligns with Razorpay Route / RazorpayX beneficiary tokenization. | **Confirmed (Option A)** |
| **TDR-015** | Payment Provider Mode Toggle | Support `PAYMENT_PROVIDER_MODE` (`'mock'` default in dev/test, `'razorpay'` in live/verified mode) in `env.ts` | Client Razorpay Escrow onboarding is in progress (`OPEN-001`); enables Phase 5 mock provider development without altering booking/ledger architecture. | **Confirmed (2026-12-09)** |

---

## 2. Open / Unresolved Decisions (Require Owner / Legal / Provider Input)

| ID | Topic | Open Question | Impact | Blocking What? |
|---|---|---|---|---|
| **OPEN-001** | **Razorpay Product & Escrow Mechanics** | Which exact Razorpay product(s) does the client have approved access to (e.g., Razorpay Route, Hold Settlements, RazorpayX, Escrow/Nodal)? What are hold duration limits and RBI PA-PG requirements? | Determines `RazorpayProviderAdapter` implementation, capture vs transfer timing, and refund/payout API calls. | **Blocks Phase 5 live Razorpay adapter** (does NOT block Phase 2–4 or provider-independent ledger). |
| **OPEN-002** | **Platform Commission, GST & TDS Rates** | What are the platform commission %, GST treatment on platform fee vs talent fee, and Indian TDS (e.g., 194J / 194O) withholding rules? | Affects fee calculation breakdowns and `financial_ledger_entries` tax lines. | **Blocks live financial calculations**; modeled as configurable `system_configurations` in Phase 2–4. |
| **OPEN-003** | **Inspection Window Duration & Auto-Clearance** | How many hours/days does a customer have to inspect deliverables per service type, and does expiry auto-clear or escalate? | Configurable per service via `system_configurations`. | **Configurable default** (e.g., 72h proposed) pending owner sign-off. |
| **OPEN-004** | **Cancellation & Refund Policy Matrix** | What refund percentages apply if a customer cancels after talent acceptance (e.g., Shoutout vs Live Event 7 days prior vs 24h prior)? | Affects `RefundService` policy calculator. | **Configurable policy table**; rejection and 24h expiry default to 100% refund pending confirmation. |
| **OPEN-005** | **Media Storage & Malware Scanner Provider** | Which private object store (Supabase Storage private buckets vs S3-compatible) and malware scanner (ClamAV sidecar vs managed scanner) will be used in staging/prod? | Determines concrete `StorageProvider` and `MalwareScanner` adapter beyond local dev disk. | **Does not block Phase 2–4** (abstracted behind `StorageProvider` port). |
| **OPEN-006** | **Notification Providers (Email / SMS / Push)** | Which email (SMTP/Resend/Postmark), SMS/OTP (MSG91/Twilio/DLT templates in India), and mobile push providers will be used? | Required for live OTP delivery and user notifications. | **Does not block Phase 2–4** (abstracted behind `NotificationChannel` port; dev console/DB logger in local dev). |
| **OPEN-007** | **Production Hosting & Production Database** | Where will production Node.js and PostgreSQL be hosted? | Deployment & secrets management setup. | **Deferred per project instructions**. |
| **OPEN-008** | **Express Shoutout & Commercial License Pricing Rules** | Are express surcharge and commercial license price set per-talent or platform percentage multiplier? | Determines `service_pricing_tiers` validation rules. | **Configurable per-talent tier** by default; confirm with owner. |
