# CelebrityForMe — Implementation Roadmap & Proposed Structure

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  
**Date:** 2026-12-09  

---

## 1. Proposed Repository Folder Structure

```text
celebrity-for-me/
├── docs/                                  # Architecture, ERD, API, RBAC, TDR & progress docs
│   ├── PROJECT_OVERVIEW.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_DESIGN.md
│   ├── DATABASE_ERD.md
│   ├── API_DESIGN.md
│   ├── RBAC_PERMISSION_MATRIX.md
│   ├── BOOKING_LIFECYCLE.md
│   ├── PAYMENT_AND_RAZORPAY_INTEGRATION.md
│   ├── TECHNICAL_DECISION_REGISTER.md
│   ├── IMPLEMENTATION_ROADMAP.md
│   └── DEVELOPMENT_PROGRESS.md
├── migrations/                            # SQL-first reversible migrations (node-pg-migrate)
│   ├── 0001_init_extensions_and_helpers.sql
│   ├── ...
│   └── 0008_notifications_jobs_audit_config.sql
├── seeds/                                 # Development-only seed scripts (never run in prod)
│   └── dev-seed.ts
├── src/
│   ├── app.ts                             # Express app assembly, security middleware, routes
│   ├── server.ts                          # HTTP server bootstrap, graceful shutdown, worker start
│   ├── cli/
│   │   └── bootstrap-admin.ts             # Protected CLI to create initial super_admin
│   ├── config/
│   │   ├── env.ts                         # Zod-validated environment configuration
│   │   └── database.ts                    # PostgreSQL pool & UTC session setup (Local / Supabase)
│   ├── shared/
│   │   ├── db/                            # Transaction runner, query helpers, locking helpers
│   │   ├── errors/                        # AppError hierarchy & centralized error handler
│   │   ├── http/                          # Response envelopes, pagination, idempotency middleware
│   │   ├── logger/                        # Pino logger with PII/secret redaction
│   │   ├── security/                      # Argon2id, JWT, HMAC/SHA256, rate limiters, helmet, CORS
│   │   └── types/                         # Branded MoneyMinor, RequestContext, common types
│   └── modules/
│       ├── auth/
│       ├── users/
│       ├── rbac/
│       ├── customer-profiles/
│       ├── talent-accounts/
│       ├── talent-profiles/
│       ├── talent-verification/
│       ├── talent-managers/
│       ├── categories-services/
│       ├── service-offerings/
│       ├── availability/
│       ├── discovery/
│       ├── quotes/
│       ├── bookings/
│       ├── inspections/
│       ├── disputes/
│       ├── reviews/
│       ├── payments/                      # Provider-independent PaymentService & ports
│       ├── razorpay/                      # Isolated Razorpay adapter (gated by verification)
│       ├── ledger/                        # Double-entry immutable ledger
│       ├── refunds/
│       ├── payouts/
│       ├── reconciliation/
│       ├── media/                         # Private storage abstraction + malware scan gate
│       ├── notifications/
│       ├── jobs/                          # Outbox & scheduled background workers
│       ├── admin/
│       ├── audit-logs/
│       └── platform-config/
├── tests/
│   ├── unit/                              # Pure domain logic, state machine, ledger math, RBAC
│   ├── integration/                       # Real PostgreSQL API + DB + migration + security tests
│   └── fixtures/                          # Test-only payment/webhook/user fixtures
├── .env.example                           # Placeholder environment variables only
├── .gitignore
├── package.json
├── tsconfig.json
└── vitest.config.ts                       # Test configuration (unit + integration)
```

---

## 2. Phased Implementation Plan

### Phase 1 — Repository & Architecture Assessment (Current — Complete upon review)
- Inspect empty repository and verify local Node (`v24.15.0`), npm (`11.12.1`), Git (`2.54.0`), and PostgreSQL (`17.10`).
- Produce all 10 architecture, database, API, RBAC, booking lifecycle, payment/Razorpay, TDR, and roadmap documents.
- **Exit Gate**: Client/owner approval of architecture & schema before writing migrations and application code.

### Phase 2 — Database Foundation
- Initialize `package.json`, `tsconfig.json`, `.env.example`, and `node-pg-migrate`.
- Write and run migrations `0001` through `0008` against local PostgreSQL (`celebrityforme_dev` and `celebrityforme_test`).
- Implement `seeds/dev-seed.ts` (development only: sample categories, languages, test users).
- Write automated migration round-trip test (`up -> down -> up`) and DB constraint tests (immutability triggers, single primary profile index, manager permission exclusion).
- Document Supabase staging connection configuration (`DATABASE_URL` + `MIGRATION_DATABASE_URL` + SSL).

### Phase 3 — Backend Foundation
- Initialize Express + TypeScript (`strict: true`), Zod env validation, PostgreSQL pool + transaction helper (`withTransaction`).
- Implement `config_schema.ts` (`getConfigInt`, `getConfigString`, `getConfigBoolean`, `getConfigJson`) validating `system_configurations.value_json` shapes at read time per `TDR-013`.
- **Admin Config Audit Integration Rule**: Admin `PATCH /admin/config/:key` handler must execute `UPDATE system_configurations SET value_json = $1, updated_by_user_id = $actor_id WHERE key = $2` in one statement. The auto-log trigger (`trg_system_configurations_log_change`) reads `NEW.updated_by_user_id`; if the handler omits `updated_by_user_id`, the `config_change_history` row will record `changed_by_user_id = NULL` even for real admin changes. (Option (a) confirmed for pilot: keep the auto-log trigger and accept generic/non-custom `reason` values in `config_change_history`.)
- Add Helmet, CORS, body size limits, rate limiters, `X-Request-Id`, Pino redacted logging, centralized error handler, `/api/v1/health/live` & `/api/v1/health/ready`, and OpenAPI setup.
- Verify foundation with automated health, error-handling, config-schema, and pool integration tests.

### Phase 4 — Core Business Modules (Strict Order)
1. **Authentication & Users** (`users`, `user_identities`, `otp_challenges`, `sessions`, Argon2id, JWT + rotating refresh tokens, lockout).
2. **Roles & Permissions + Admin Bootstrap CLI** (`rbac`, `admin_accounts`, `npm run cli:bootstrap-admin`).
3. **Customer Profiles** (`individual`, `business`, `event_organizer`, `agency`).
4. **Talent Accounts & Profiles** (single primary profile invariant, public/private fields).
5. **Talent Verification** (KYC submission, admin approval/rejection, unverified restrictions).
6. **Talent Managers** (delegated permissions + strict payout/ownership lockout).
7. **Categories & Services** (4 canonical services).
8. **Service Offerings & Pricing** (Shoutout fixed/express/commercial vs quote services).
9. **Availability & Discovery** (rules, blackouts, public filtered search).
10. **Quotes & Bookings** (negotiations, booking state machine, 24h response SLA + expiry job, service-specific details, Live Event written change orders).

### Phase 5 — Financial & Operational Modules
1. **Payment Abstraction & Idempotency** (`PaymentProvider` port, `idempotency_keys`, webhook deduplication pipeline).
2. **Razorpay Integration** (only after completing the 8-point provider verification gate in `PAYMENT_AND_RAZORPAY_INTEGRATION.md`).
3. **Financial Ledger** (double-entry immutable postings).
4. **Refunds** (rejection, 24h expiry, policy cancellation, dispute outcomes).
5. **Payout Eligibility & Execution** (7-point clearance gate, owner-only bank details).
6. **Inspections & Disputes** (inspection window, active dispute payout freeze, trust admin resolution).
7. **Reviews, Notifications, Media Management, Admin Ops & Audit Logs**.

### Phase 6 — API & Integration Readiness
- Complete OpenAPI 3.1 spec export & documentation checks.
- Run full integration test suite covering all mandatory security, authorization, booking, payment, webhook idempotency, and payout-block scenarios.
- Validate staging Supabase migrations & prepare staging deployment runbook.
