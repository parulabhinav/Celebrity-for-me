# CelebrityForMe — API Idempotency Specification

**Document Status:** Phase 1 Patch Deliverable (v1.1)  
**Scope:** Financial Mutations (`POST /payments`, `POST /refunds`, `POST /payouts/execute`) and Booking Creation (`POST /bookings`)  

---

## 1. Purpose

Mobile and web clients routinely experience network drops, retries, and double-taps. Every state-changing financial and booking-creation endpoint requires an explicit `Idempotency-Key` header (UUID v4 recommended, max 128 ASCII chars) scoped to `(user_id, endpoint_key, idempotency_key)`.

---

## 2. Database Storage Contract (`idempotency_keys`)

| Column | Type | Purpose |
|---|---|---|
| `id` | `UUID PRIMARY KEY` | Row identifier |
| `user_id` | `UUID NOT NULL REFERENCES users(id)` | Caller scope (prevents cross-user key collisions) |
| `endpoint_key` | `TEXT NOT NULL` | Normalized route key (e.g. `POST:/api/v1/bookings`) |
| `idempotency_key` | `TEXT NOT NULL` | Client-supplied `Idempotency-Key` header |
| `request_hash` | `TEXT NOT NULL` | SHA-256 hash of canonicalized request payload + path params |
| `status` | `TEXT NOT NULL CHECK (status IN ('in_progress','completed','failed'))` | Execution state |
| `response_status_code` | `INT NULL` | Cached HTTP status code |
| `response_body` | `JSONB NULL` | Exact cached JSON response envelope |
| `response_cached_at` | `TIMESTAMPTZ NULL` | Timestamp when the response was persisted (`response_cached_at`) |
| `expires_at` | `TIMESTAMPTZ NOT NULL` | Expiry timestamp for cleanup |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | Initial claim timestamp |

**Unique Constraint**: `UNIQUE (user_id, endpoint_key, idempotency_key)`

---

## 3. Caching Policy (Which Responses Are Cached)

| Response Category | Cached? | Behavior on Replay |
|---|---|---|
| **`2xx` (`200`, `201`, `202`)** | **Yes** | Return exact `response_status_code` and `response_body` with `Idempotency-Replayed: true` header. |
| **Deterministic `4xx` (`400`, `404`, `409`, `422`)** | **Yes** | Business/validation failure for that exact payload is deterministic; return cached `4xx` response without re-running mutation. |
| **Transient `4xx` (`401`, `403`, `423`, `429`)** | **No** | Do not lock out a key because of an expired JWT or rate limit; delete/release `in_progress` row so client can retry after re-auth/backoff. |
| **`5xx` (`500`, `502`, `503`, `504`)** | **No** | Never cache transient server or upstream gateway errors. Release key (or mark `failed` with retry allowance) so client can safely retry. |

---

## 4. Payload Mismatch & Concurrent Request Behavior

1. **Payload Mismatch**: If an existing key is reused with a different `request_hash`, immediately reject with **`409 Conflict` (`IDEMPOTENCY_CONFLICT`)** without reading or executing the mutation.
2. **Concurrent Same-Key Requests (Explicit Choice: Fast-Fail `409`)**:
   - When the first request starts, it inserts `(user_id, endpoint_key, idempotency_key, status='in_progress')`.
   - If a second concurrent request arrives with the same `(user_id, endpoint_key, idempotency_key)` while `status = 'in_progress'`, the server **immediately returns `409 Conflict` (`IDEMPOTENCY_IN_PROGRESS`)** rather than blocking HTTP worker threads waiting on database locks.
   - Stale `in_progress` locks older than a safety lease (e.g., `120 seconds` from a crashed process) may be reclaimed or marked `failed` by cleanup/recovery logic.

---

## 5. Key Retention TTLs

| Endpoint Class | Key TTL (`expires_at`) | Rationale |
|---|---|---|
| **Payment, Refund & Payout Mutations** | **24 hours** | Covers mobile retries and payment-session recovery windows without unbounded table growth. |
| **Booking Creation (`POST /bookings`)** | **7 days** | Protects against long-lived offline mobile outbox retries on booking submission. |

Expired rows are purged asynchronously by a scheduled `idempotency_cleanup` background job (`DELETE FROM idempotency_keys WHERE expires_at < now()`).
