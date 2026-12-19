# CelebrityForMe — System Architecture

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  
**Date:** 2026-12-09  

---

## 1. Architectural Style: Modular Monolith

CelebrityForMe is structured as a **single deployable Node.js/Express/TypeScript modular monolith** backed by a single normalized PostgreSQL database.

### Why Modular Monolith
1. **Transactional integrity**: Bookings, payments, financial ledger entries, inspections, disputes, and state transitions execute inside ACID PostgreSQL transactions without distributed-saga failure modes.
2. **Strict domain boundaries**: Each business capability owns its controllers, validators, services, repositories, domain errors, and internal interfaces. Cross-module calls occur through explicit service interfaces or domain events—never by reaching into another module's database tables directly.
3. **Future-ready**: If a module (e.g., media processing or notifications) ever requires independent scaling later, its boundary is already isolated.

---

## 2. Layered Module Architecture

Inside every domain module (`src/modules/<module-name>/`):

```
HTTP Request
    │
    ▼
[ Route + Rate Limit + Auth / RBAC Middleware ]
    │
    ▼
[ Request Validator (Zod schemas) ]
    │
    ▼
[ Controller ]  ──(No business rules, no direct DB queries)──┐
    │                                                         │
    ▼                                                         │
[ Application / Domain Service ] ◄────────────────────────────┘
    │  ├── Validates invariants & state machine rules
    │  ├── Enforces resource-ownership & permission policies
    │  ├── Coordinates transactions via UnitOfWork / DbTransaction
    │  ├── Emits domain/notification/audit events
    │  └── Calls external providers ONLY via Port interfaces
    ▼
[ Repository ]  ──(Parameterized SQL / PostgreSQL)──► [ PostgreSQL ]
```

### Dependency Rules
1. **Routes** bind middleware, validation, and controller handlers.
2. **Controllers** parse validated DTOs, extract `RequestContext` (`actor`, `requestId`, `ip`, `userAgent`), invoke services, and format standardized API responses.
3. **Services** hold all business rules, state transitions, and transaction orchestration.
4. **Repositories** execute parameterized PostgreSQL queries using either the pool or an active transaction client (`PoolClient`).
5. **Infrastructure Adapters** (`RazorpayPaymentProvider`, `LocalPrivateStorageProvider`, `SupabaseStorageProvider`, `InProcessJobQueue`, etc.) implement domain port interfaces defined in `src/shared/` or the owning module.
6. **Booking module never imports Razorpay SDK or Razorpay DTOs**—it depends solely on `PaymentOrchestrationPort` / `PaymentService`.

---

## 3. Business Modules Inventory

| Domain Group | Module | Primary Responsibilities |
|---|---|---|
| **Identity & Access** | `auth` | Registration, login, OTP issuance/verification, JWT access tokens, opaque refresh token rotation + reuse detection, password reset, login throttling, sessions/devices |
| | `users` | Core user accounts, account status (`active`, `suspended`, `locked`, `deactivated`), identity records (`email`, `phone`) |
| | `rbac` | Roles, permissions, role-permission mappings, permission evaluator, admin account management & CLI bootstrap |
| **Profiles & Delegation** | `customer-profiles` | Multi-profile management per user (`individual`, `business`, `event_organizer`, `agency`) |
| | `talent-accounts` | Verified talent account root, payout ownership boundary, account-level verification status |
| | `talent-profiles` | Multiple talent profiles per verified account, single primary profile invariant, public/private fields, social links, portfolio refs |
| | `talent-verification` | KYC/identity/public-figure verification submissions, review workflow, document links, rejection reasons |
| | `talent-managers` | Delegated manager invitations, granular permission grants, explicit lockout from payout bank details & ownership transfer |
| **Catalog & Marketplace** | `categories-services` | Platform service types (the 4 fixed core services), talent categories, languages |
| | `service-offerings` | Talent-configured offerings, fixed pricing, express options, commercial license flags, quote-service configurations |
| | `availability` | Recurring schedules, blackout dates, booking conflict checks (UTC-stored, timezone-aware) |
| | `discovery` | Public talent search, filtering (category, service type, language, price range, verification), sorting, pagination |
| **Core Booking & Quotes** | `quotes` | Quote requests, talent quote proposals, customer/talent quote revisions, acceptance, expiry (Social Media Promotions, Brand Endorsements, Live Appearances) |
| | `bookings` | Explicit state machine, 24h response deadline tracking, service-specific details, formal change orders (Live Appearances), deliverable refs |
| **Fulfillment & Trust** | `inspections` | Inspection windows, customer/ops approval, revision requests, auto-clearance rules (configurable) |
| | `disputes` | Dispute filing, evidence collection, payout freeze enforcement, resolution outcomes (release, partial refund, full refund) |
| | `reviews` | Post-completion verified reviews and ratings |
| **Financial Core** | `payments` | Provider-independent payment orchestration, idempotency keys, authorization/capture state tracking |
| | `razorpay` | Isolated Razorpay adapter & webhook signature verifier (gated behind provider verification checklist) |
| | `ledger` | Immutable double-entry financial ledger (customer charge, platform fee, taxes/TDS placeholders, talent payable, refunds, adjustments) |
| | `refunds` | Policy-driven refund calculation & execution (rejection, 24h expiry, cancellation, dispute resolution) |
| | `payouts` | Strict payout eligibility engine, settlement scheduling, bank/beneficiary management (talent-account owner only) |
| | `reconciliation` | Webhook-to-ledger & provider settlement reconciliation jobs and discrepancy alerts |
| **Platform Services** | `media` | Storage abstraction, private vs public bucket routing, upload metadata, malware-scan status gate, signed URLs, access audit log |
| | `notifications` | Domain event subscribers, notification outbox, email/SMS/push channel adapters |
| | `jobs` | Retry-safe, idempotent background job runner (booking 24h expiry, quote expiry, inspection window expiry, webhook retry, reconciliation) |
| | `admin` | Admin operations, verification approvals, dispute arbitration, manual compliance holds, user/talent moderation |
| | `audit-logs` | Append-only security, administrative, and sensitive-data-access audit trail |
| | `platform-config` | Configurable policy values (24h response TTL, commission rates, inspection windows, currency settings) |

---

## 4. Environment & Database Portability Strategy

The application uses a single PostgreSQL adapter (`pg` connection pool) configured entirely via validated environment variables (`src/config/env.ts`):

- **Local Development (`NODE_ENV=development`)**: Connects to local PostgreSQL (`DATABASE_URL` with `DATABASE_SSL=false`).
- **Automated Tests (`NODE_ENV=test`)**: Connects to an isolated local test database (`celebrityforme_test`), running full migrations before suite execution.
- **Staging (`NODE_ENV=staging`)**: Connects to **Supabase PostgreSQL** via standard PostgreSQL connection string (`DATABASE_URL` with `DATABASE_SSL=true`, respecting pooler vs direct migration URLs—`MIGRATION_DATABASE_URL` for direct DDL migrations when runtime uses Supavisor transaction pooling).
- **Production**: Deferred; zero provider-specific database SDKs (e.g., `@supabase/supabase-js` is **not** used for core DB access) so PostgreSQL hosting remains portable.

---

## 5. Cross-Cutting Security & Reliability Architecture

1. **Authentication**: Argon2id password hashing; short-lived JWT access tokens + hashed opaque refresh tokens with family rotation & reuse revocation; hashed OTPs with attempt limits.
2. **Authorization**: Dual-layer check: (a) RBAC permission check on route/service, (b) Resource-level ownership/delegation policy check (e.g., customer owns `customer_profile_id`, manager holds specific permission for `talent_profile_id`).
3. **Transport & API Hardening**: `helmet` security headers, strict environment-driven `cors`, JSON/URL-encoded body size limits (e.g. `100kb` default, multipart handled strictly via media upload limits), tiered `express-rate-limit` (stricter on auth/OTP/payment endpoints), request correlation ID (`X-Request-Id`).
4. **Input Validation**: All params, query strings, headers (including `Idempotency-Key`), and bodies validated with Zod schemas before reaching controllers.
5. **Centralized Error Handling**: Domain errors extend `AppError` with stable machine-readable error codes (`AUTH_INVALID_CREDENTIALS`, `BOOKING_INVALID_TRANSITION`, `PAYOUT_BLOCKED_BY_DISPUTE`, etc.). Unexpected errors are logged with stack traces internally and return sanitized `500` responses without leaking SQL or stack details.
6. **Structured Logging**: Pino JSON logger with automatic redaction of `authorization`, `cookie`, `password`, `otp`, `token`, `refreshToken`, `razorpay_signature`, and bank account fields.
7. **Idempotency**: Dedicated `idempotency_keys` table storing request hash, status, and cached response for financial mutations and booking creation.

---

## 6. Background Job & Outbox Reliability

To ensure financial operations, 24-hour booking expirations, and notifications never depend on an open HTTP connection:
- Critical state changes write an **outbox/job record inside the same PostgreSQL transaction** as the domain mutation (transactional outbox pattern).
- Background workers poll/claim pending jobs using PostgreSQL `FOR UPDATE SKIP LOCKED`, execute idempotently, and record attempts/dead-letter failures.
- This requires **no extra message broker infrastructure** (no Redis/RabbitMQ required at launch), keeping operations minimal and reliable on both local PG and Supabase PG, while allowing an adapter swap later if throughput demands it.

---

## 7. Technical Risks Identified in Phase 1

| Risk | Severity | Mitigation |
|---|---|---|
| **Razorpay Escrow product & RBI PA-PG compliance uncertainty** | **Critical** | Gate live Razorpay integration behind the 8-point verification checklist; build provider-independent payment/ledger core first. |
| **Supabase PgBouncer / Supavisor pooling incompatibilities** | High | Separate `DATABASE_URL` (runtime pooled) from `MIGRATION_DATABASE_URL` (direct session connection for DDL migrations and advisory locks). |
| **Concurrency races on 24h expiry vs talent acceptance, or duplicate webhooks** | High | Use `SELECT ... FOR UPDATE` row locking + optimistic/state-guarded updates + unique webhook event ID constraints. |
| **Manager privilege escalation** | High | Enforce explicit permission whitelist and hard-coded exclusion of payout/ownership permissions at both RBAC catalog and service layers. |
| **Private deliverable leakage** | High | Never serve private media via static directory; require authenticated signed URL / proxy authorization + malware-scan status check. |
