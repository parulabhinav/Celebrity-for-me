# CelebrityForMe — Database Design Specification

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  
**Target RDBMS:** PostgreSQL 17+ (Local Development) & Supabase PostgreSQL (Staging)  

---

## 1. Global Database Standards

1. **Primary Keys**: `UUID` generated via `gen_random_uuid()` (built-in PostgreSQL 13+, no extension privilege friction on managed PostgreSQL/Supabase).
2. **Timestamps**: All timestamps use `TIMESTAMPTZ` in UTC (`DEFAULT now()`). Pool connections run `SET TIME ZONE 'UTC'`. User-facing time zones (e.g., `Live Appearances & Events`) store an explicit `IANA` time zone string (`event_timezone VARCHAR(64)`).
3. **Money & Currency**:
   - Stored as `BIGINT` in **minor currency units** (e.g., paise for INR: ₹100.00 = `10000`) paired with `currency CHAR(3) NOT NULL DEFAULT 'INR'`.
   - Zero floating-point (`REAL`, `DOUBLE PRECISION`, `FLOAT`) columns anywhere in the schema.
   - Check constraints enforce non-negative amounts where applicable (`>= 0`, or `> 0` for positive ledger postings).
4. **Soft Deletion Policy**:
   - Allowed **only** on non-financial user-managed entities where historical references must survive (`customer_profiles`, `talent_profiles`, `talent_service_offerings`, `media_assets`).
   - **Strictly forbidden** on financial records (`payments`, `refunds`, `payouts`, `financial_ledger_entries`), `provider_webhook_events`, `booking_status_history`, and `audit_logs`.
5. **Migration Discipline**:
   - SQL-first versioned migrations via `node-pg-migrate` (forward `up` and rollback `down`).
   - Direct DDL connection (`MIGRATION_DATABASE_URL`) separated from pooled runtime connection (`DATABASE_URL`).
   - No `synchronize` / auto-push in any environment.

---

## 2. Complete Table Inventory (43 Tables)

### A. Identity, Auth & RBAC
| Table | Purpose | Key Constraints |
|---|---|---|
| `users` | Core user account | `id PK`, `primary_email UNIQUE`, `primary_phone UNIQUE`, `name`, `totp_secret_ciphertext`/`iv`/`auth_tag` (`BYTEA`), `totp_enabled_at`, `account_status CHECK`, `failed_login_attempts`, `locked_until` |
| `user_identities` | Login methods (email/password, phone/OTP, future OAuth) | `UNIQUE (provider, provider_subject)` |
| `otp_challenges` | Hashed one-time codes for email/phone verification, login, password reset | `user_id UUID NULL REFERENCES users(id)` (null for pre-registration verification), `purpose TEXT NOT NULL CHECK (purpose IN ('login','verify_email','verify_phone','password_reset'))`, `target_identity TEXT NOT NULL`, `code_hash` (never plaintext), `reset_token_hash` (SHA-256), `reset_token_used_at`, `expires_at`, `attempts`, `max_attempts`, `consumed_at`, `UNIQUE (target_identity, purpose) WHERE consumed_at IS NULL` |

> **Security Note (`otp_challenges`)**: Scoping every OTP challenge to an explicit `purpose` and `target_identity` with `uq_otp_challenges_one_active` prevents replay across flows (`password_reset` -> `login`) and guarantees at most one active unconsumed OTP per `(target_identity, purpose)`. Issuance must mark prior unconsumed OTPs consumed in the same transaction before `INSERT`; verification must filter on `(target_identity, purpose, consumed_at IS NULL, expires_at > now())` with `SELECT ... FOR UPDATE`.
| `sessions` | Refresh-token sessions & device metadata | `refresh_token_hash UNIQUE`, `token_family_id`, `revoked_at`, `reuse_detected_at` |
| `roles` | Named RBAC roles (`customer`, `talent`, `talent_manager`, `super_admin`, `ops_admin`, `finance_admin`, `trust_admin`, `support_admin`) | `code UNIQUE` |
| `permissions` | Fine-grained permission catalog (`booking:read`, `payout:bank_update`, etc.) | `code UNIQUE` |
| `role_permissions` | Role-to-permission mapping | `PK (role_id, permission_id)` |
| `user_roles` | Role assignments to users | `UNIQUE (user_id, role_id)` |
| `admin_accounts` | Explicit admin metadata & creator audit (no public registration) | `user_id UNIQUE FK`, `created_by_admin_id FK`, `is_active` |

### B. Customer, Talent & Manager Profiles
| Table | Purpose | Key Constraints |
|---|---|---|
| `customer_profiles` | Multiple typed profiles per customer user (`individual`, `business`, `event_organizer`, `agency`) | `user_id FK`, `profile_type CHECK`, `deleted_at` |
| `talent_accounts` | Verified talent ownership root & payout legal entity | `user_id UNIQUE FK`, `verification_status CHECK`, `payout_account_status CHECK` |
| `talent_profiles` | Public/private talent personas under a verified `talent_account` | Partial unique index: `UNIQUE (talent_account_id) WHERE is_primary = true AND deleted_at IS NULL`; `slug UNIQUE` |
| `talent_verifications` | KYC/public-figure verification submissions & admin review | `talent_account_id FK`, `status CHECK`, `reviewed_by_admin_id FK` |
| `talent_managers` | Delegation link between `talent_account` (and optional `talent_profile`) and a manager `user_id` | `UNIQUE (talent_account_id, manager_user_id)` |
| `manager_permissions` | Granular granted permissions per `talent_managers` row | `PK (talent_manager_id, permission_id)`; **DB trigger/check blocks payout bank & ownership permissions** |

### C. Categories, Services, Offerings & Availability
| Table | Purpose | Key Constraints |
|---|---|---|
| `categories` | Talent discovery categories | `slug UNIQUE`, `is_active` |
| `languages` | Supported languages (ISO 639-1/3) | `code UNIQUE` |
| `talent_profile_categories` | M:N talent profile to categories | `PK (talent_profile_id, category_id)` |
| `talent_profile_languages` | M:N talent profile to languages | `PK (talent_profile_id, language_id)` |
| `talent_portfolio_items` | Ordered portfolio references backed by `media_assets` | `talent_profile_id FK`, `media_asset_id FK` |
| `services` | Canonical 4 platform services (`personal_video_shoutout`, `social_media_promotion`, `brand_endorsement`, `live_appearance_event`) | `code UNIQUE`, `pricing_mode CHECK ('fixed', 'quote')` |
| `talent_service_offerings` | Talent-specific service configuration & status | `UNIQUE (talent_profile_id, service_id) WHERE deleted_at IS NULL` |
| `service_pricing_tiers` | Fixed base price, express surcharge, commercial license pricing, or starting quote guide | `offering_id FK`, `tier_type CHECK`, `amount_minor >= 0` |
| `talent_availability_rules` | Weekly recurring availability windows + timezone | `talent_profile_id FK`, `day_of_week BETWEEN 0 AND 6` |
| `talent_availability_blocks` | Specific unavailable date/time ranges (bookings or manual blackouts) | `start_at < end_at` CHECK |

### D. Quotes, Bookings, Deliverables & Change Orders
| Table | Purpose | Key Constraints |
|---|---|---|
| `quotes` | Quote & negotiation header for quote-based services | `customer_profile_id FK`, `talent_profile_id FK`, `status CHECK`, `expires_at` |
| `quote_revisions` | Immutable revision history of counter-offers & terms | `UNIQUE (quote_id, revision_number)`, `proposed_amount_minor > 0` |
| `bookings` | Core booking aggregate (separate `booking_status` & `payout_eligibility_status`) | `booking_reference UNIQUE`, `talent_response_deadline_at`, `total_amount_minor >= 0` |
| `booking_shoutout_details` | Recipient, occasion, instructions, license (`personal`/`commercial`), express flag, delivery SLA | `booking_id PK/FK` |
| `booking_promotion_details` | Social platform, deliverable format, campaign brief, no-guarantee acknowledgment | `booking_id PK/FK` |
| `booking_endorsement_details` | Campaign scope, usage rights (territory/duration/channels/exclusivity), agreement media ref | `booking_id PK/FK` |
| `booking_event_details` | Venue, address, `event_start_at`, `event_end_at`, `event_timezone`, `duration_minutes`, agreed deliverables | `booking_id PK/FK`, `event_end_at > event_start_at` (`event_timezone` validated at application layer via `Intl.DateTimeFormat` / tz library, NOT via DB `CHECK` against `pg_timezone_names`) |
| `booking_status_history` | Append-only audit of every booking state transition | `booking_id FK`, `from_status`, `to_status`, `actor_user_id FK` |
| `booking_milestones` | Optional milestone tracking (primarily Brand Endorsements) | `booking_id FK`, `sequence_no` |
| `booking_deliverables` | Submitted deliverable items + evidence metadata + private `media_asset_id` | `booking_id FK`, `milestone_id UUID NULL REFERENCES booking_milestones(id)` (null for services without milestones), `media_asset_id FK` |
| `change_orders` | Formal written scope/date/price changes (required for Live Appearances post-acceptance) | `booking_id FK`, `status CHECK`, `price_delta_minor` |

### E. Inspections, Disputes & Reviews
| Table | Purpose | Key Constraints |
|---|---|---|
| `inspections` | Post-delivery inspection window, decision (`approved`, `revision_requested`, `escalated`, `auto_cleared`) | `booking_id FK`, `milestone_id UUID NULL REFERENCES booking_milestones(id)`, `inspection_deadline_at`, `status CHECK` |
| `disputes` | Customer/talent dispute record; active dispute blocks payout | `booking_id FK`, Partial unique: `UNIQUE (booking_id) WHERE status IN ('open', 'under_review')` |
| `dispute_evidence` | Evidence submissions (text + private `media_asset_id`) | `dispute_id FK`, `submitted_by_user_id FK` |
| `reviews` | Verified customer review after completion | `booking_id UNIQUE FK`, `rating BETWEEN 1 AND 5` |

### F. Financial Core (Payments, Refunds, Payouts, Ledger, Webhooks)
| Table | Purpose | Key Constraints |
|---|---|---|
| `payments` | Provider-independent payment record per booking/change-order | `idempotency_key UNIQUE`, `provider_name`, `provider_order_id`, `status CHECK`, `amount_minor > 0` |
| `payment_attempts` | Individual gateway charge/authorization attempts | `payment_id FK`, `provider_payment_id` |
| `refunds` | Policy-driven refund records linked to payment & booking | `payment_id FK`, `amount_minor > 0`, `status CHECK` |
| `payout_bank_accounts` | Talent account beneficiary reference (Option A tokenization: raw account numbers never enter our DB; provider holds bank account) | `talent_account_id FK`, `account_holder_name`, `ifsc_code`, `account_number_last4 CHAR(4)`, `provider_beneficiary_id TEXT NOT NULL`, `verification_status` |
| `payouts` | Payout execution records linked to eligibility clearance & settlement refs | `booking_id FK`, `talent_account_id FK`, `amount_minor > 0`, `status CHECK` |
| `ledger_accounts` | Chart of accounts (`customer_clearing`, `escrow_holding`, `platform_fee_revenue`, `talent_payable`, `refund_liability`, etc.) | `code UNIQUE` |
| `financial_ledger_entries` | Immutable double-entry postings (`journal_id`, `debit_minor` / `credit_minor`) | `debit_minor >= 0`, `credit_minor >= 0`, `(debit_minor > 0) <> (credit_minor > 0)`, **DB trigger prevents UPDATE/DELETE** |
| `provider_webhook_events` | Raw verified webhook store for idempotency & replay-safe processing | `UNIQUE (provider_name, provider_event_id)`, `raw_body BYTEA NOT NULL`, `parsed_body JSONB`, `signature_header TEXT NOT NULL`, `signature_valid BOOLEAN NOT NULL`, `processing_status TEXT NOT NULL CHECK (processing_status IN ('received','processing','processed','failed'))`, `attempts INT NOT NULL DEFAULT 0`, `last_error TEXT NULL`, `processed_at TIMESTAMPTZ NULL`, `received_at TIMESTAMPTZ NOT NULL DEFAULT now()`, **DB trigger blocks DELETE, raw/sig edits, and post-`processed` updates** |

> **Webhook Immutability Note (`provider_webhook_events.signature_valid`)**: `signature_valid` is immutable after `INSERT`. Code paths must never `UPDATE` this field. Rows with `signature_valid = false` are inserted but never processed. If a verification bug is discovered after the fact, remediation is via the reconciler (Phase 5), not `UPDATE`.

### G. Media, Notifications, Jobs, Audit & Config
| Table | Purpose | Key Constraints |
|---|---|---|
| `media_assets` | Storage metadata, visibility (`public` vs `private`), `scan_status` (`pending`, `clean`, `quarantined`) | `storage_key UNIQUE`, `size_bytes > 0` |
| `file_access_audit_logs` | Audit log for private deliverable & KYC document access | `media_asset_id FK`, `actor_user_id FK` |
| `notifications` | Notification log & delivery status across channels | `user_id FK`, `event_type`, `status` |
| `background_jobs` | Transactional outbox / scheduled retry-safe job queue | `idempotency_key UNIQUE`, `status CHECK`, `run_at`, `attempts` |
| `audit_logs` | Append-only security & admin audit log | `actor_user_id`, `action`, `resource_type`, `resource_id`, **DB trigger prevents UPDATE/DELETE** |
| `system_configurations` | Runtime configurable policies (`talent_response_ttl_hours=24`, `platform_fee_bps`, inspection windows); typed JSON values validated by `config_schema.ts` | `key UNIQUE`, `value_json JSONB`, `updated_by_user_id UUID NULL REFERENCES users(id)`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`, **AFTER INSERT/UPDATE trigger auto-logs to `config_change_history`** |
| `config_change_history` | Immutable audit log of configuration value changes (auto-populated by trigger; initial seed rows record `changed_by_user_id = NULL`) | `config_key`, `old_value_json`, `new_value_json`, `changed_by_user_id FK`, `changed_at`, **DB trigger prevents UPDATE/DELETE** |
| `idempotency_keys` | API idempotency cache for financial & booking mutations | `UNIQUE (user_id, endpoint_key, idempotency_key)`, `request_hash`, `status CHECK ('in_progress','completed','failed')`, `response_status_code`, `response_body JSONB`, `response_cached_at TIMESTAMPTZ NULL`, `expires_at TIMESTAMPTZ NOT NULL` |

---

## 3. Critical Relationships & Invariants

1. **Multi-profile Customers vs Single Talent Account**:
   - A `user` can own multiple `customer_profiles` (`individual`, `business`, `event_organizer`, `agency`). Bookings store `customer_profile_id` (not just `user_id`) so invoices, B2B context, and authorization distinguish which profile placed the booking.
   - A `user` owns at most one `talent_accounts` row (`user_id UNIQUE`), which holds KYC verification and `payout_bank_accounts`. That account can have multiple `talent_profiles`, with **exactly one primary profile** enforced by a PostgreSQL partial unique index.
2. **Manager Privilege Boundary**:
   - `manager_permissions` references `permissions.id`. A PostgreSQL `CHECK` or trigger on `manager_permissions` (plus application RBAC validation) rejects any permission code in the restricted set (`payout:bank_manage`, `talent_account:transfer_ownership`, `admin:*`).
3. **Service-Specific Booking Integrity**:
   - `bookings.service_code` matches the single populated `booking_*_details` table; enforced transactionally in the booking service and verifiable via `service_id`.
   - `bookings.booking_status` is completely decoupled from `payments.status` and `bookings.payout_eligibility_status` / `payouts.status`.
4. **Immutable Ledger & Double-Entry Balance**:
   - Every financial movement inserts balanced rows sharing a `journal_id` inside a database transaction (`SUM(debit_minor) = SUM(credit_minor)`). A PostgreSQL `BEFORE UPDATE OR DELETE` trigger raises an exception on `financial_ledger_entries`, `booking_status_history`, and `audit_logs`.

---

## 4. Index Strategy

| Index Target | Type / Columns | Purpose |
|---|---|---|
| `talent_profiles` | Partial unique `(talent_account_id) WHERE is_primary = true AND deleted_at IS NULL` | Enforce single primary profile |
| `talent_profiles` | GIN trigram (`pg_trgm` optional) or B-Tree `(verification_status, is_discoverable, created_at DESC)` | Fast discovery filtering |
| `bookings` | `(customer_profile_id, booking_status, created_at DESC)` | Customer booking list |
| `bookings` | `(talent_profile_id, booking_status, created_at DESC)` | Talent/manager booking queue |
| `bookings` | Partial B-Tree `(talent_response_deadline_at) WHERE booking_status = 'awaiting_talent_response'` | 24h expiry background scanner |
| `inspections` | Partial B-Tree `(inspection_deadline_at) WHERE status = 'pending'` | Inspection timeout scanner |
| `disputes` | Partial unique `(booking_id) WHERE status IN ('open', 'under_review')` | At most 1 active dispute per booking |
| `provider_webhook_events` | Unique `(provider_name, provider_event_id)` | Webhook deduplication |
| `background_jobs` | Partial B-Tree `(run_at) WHERE status IN ('pending', 'retry_scheduled')` | Fast `SKIP LOCKED` job claiming |
| `financial_ledger_entries` | `(booking_id, created_at)`, `(ledger_account_id, created_at)` | Fast financial history & balance queries |

---

## 5. Migration Plan

Migrations live in `migrations/` as numbered SQL files managed by `node-pg-migrate`:
1. `0001_init_extensions_and_helpers.sql` — `update_updated_at_column()` trigger & immutability trigger function (`prevent_mutation()`).
2. `0002_identity_auth_rbac.sql` — `users`, `user_identities`, `otp_challenges`, `sessions`, `roles`, `permissions`, `role_permissions`, `user_roles`, `admin_accounts`, plus baseline RBAC seed.
3. `0003_profiles_and_managers.sql` — `customer_profiles`, `talent_accounts`, `talent_profiles`, `talent_verifications`, `talent_managers`, `manager_permissions`.
4. `0004_catalog_offerings_availability.sql` — `categories`, `languages`, `talent_profile_categories`, `talent_profile_languages`, `talent_portfolio_items`, `services` (seeded with the 4 services), `talent_service_offerings`, `service_pricing_tiers`, `talent_availability_rules`, `talent_availability_blocks`, `media_assets`, `file_access_audit_logs`.
5. `0005_quotes_and_bookings.sql` — `quotes`, `quote_revisions`, `bookings`, 4 service detail tables, `booking_status_history`, `booking_milestones`, `booking_deliverables`, `change_orders`.
6. `0006_inspections_disputes_reviews.sql` — `inspections`, `disputes`, `dispute_evidence`, `reviews`.
7. `0007_financial_core_and_ledger.sql` — `payments`, `payment_attempts`, `refunds`, `payout_bank_accounts`, `payouts`, `ledger_accounts` (seeded), `financial_ledger_entries`, `provider_webhook_events`, `idempotency_keys`.
8. `0008_notifications_jobs_audit_config.sql` — `notifications`, `background_jobs`, `audit_logs`, `system_configurations` (seeded defaults), `config_change_history`.
9. `0009_phase4_auth_totp_user_name_admin_read.sql` — `users.name`, encrypted TOTP secret columns (`totp_secret_ciphertext`/`iv`/`auth_tag`, `totp_enabled_at`), `otp_challenges.reset_token_hash`/`reset_token_used_at`, and `admin:read` permission seeded for `super_admin`, `ops_admin`, and `support_admin`.

Every migration includes a verified `down` section tested in CI/local test runs (`migrate up` -> `migrate down` -> `migrate up`).
