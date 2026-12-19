# CelebrityForMe — REST API Design Specification

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  
**Base Prefix:** `/api/v1`  
**Contract Format:** OpenAPI 3.1 (generated from Zod schemas)  

---

## 1. Global Conventions

### 1.1 Standard Success Envelope
```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "req_01J...",
    "timestamp": "2026-12-09T04:30:00.000Z"
  }
}
```

### 1.2 Standard Paginated Envelope
```json
{
  "success": true,
  "data": [],
  "meta": {
    "requestId": "req_01J...",
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 142,
      "totalPages": 8
    }
  }
}
```

### 1.3 Standard Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "BOOKING_INVALID_STATE_TRANSITION",
    "message": "Cannot accept booking after the 24-hour talent response deadline.",
    "details": [
      {
        "field": "bookingStatus",
        "issue": "Current status is expired"
      }
    ],
    "requestId": "req_01J..."
  }
}
```

### 1.4 Cross-Cutting Headers & Rules
- `Authorization: Bearer <jwt_access_token>` for protected endpoints.
- `Idempotency-Key: <uuid-v4>` **required** on financial mutations (`POST /payments`, `POST /refunds`, `POST /payouts/execute`) and strongly enforced on `POST /bookings`.
- `X-Request-Id`: echoed or generated per request for correlation across logs and audit trails.
- Money amounts in API payloads use explicit `{ "amountMinor": 250000, "currency": "INR" }` objects (never floats).
- All timestamps are ISO-8601 UTC (`...Z`), with explicit `eventTimezone` (IANA string) returned/accepted on Live Appearance events.

---

## 2. Endpoint Inventory by Module

### A. System & Health
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/health/live` | Public | Liveness probe (process up) |
| `GET` | `/api/v1/health/ready` | Public | Readiness probe (PostgreSQL connectivity check) |
| `GET` | `/api/v1/openapi.json` | Public (Dev/Staging) | OpenAPI 3.1 JSON specification |

### B. Authentication & Sessions (`/auth`)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | Register user account (email/phone + password) |
| `POST` | `/api/v1/auth/login` | Public | Password login -> returns access + refresh token |
| `POST` | `/api/v1/auth/otp/request` | Public | Request OTP (`login`, `verify_email`, `verify_phone`, `password_reset`) |
| `POST` | `/api/v1/auth/otp/verify` | Public | Verify OTP and complete challenge |
| `POST` | `/api/v1/auth/token/refresh` | Public (Refresh Token) | Rotate refresh token & issue new access token |
| `POST` | `/api/v1/auth/logout` | Authenticated | Revoke current session |
| `POST` | `/api/v1/auth/logout-all` | Authenticated | Revoke all user sessions |
| `GET` | `/api/v1/auth/sessions` | Authenticated | List active sessions/devices |
| `DELETE` | `/api/v1/auth/sessions/:sessionId` | Authenticated | Revoke specific device session |
| `POST` | `/api/v1/auth/password/reset` | Public | Complete password reset using verified challenge |

### C. Customer Profiles (`/customer-profiles`)
| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/customer-profiles` | Authenticated | Create customer profile (`individual`, `business`, `event_organizer`, `agency`) |
| `GET` | `/api/v1/customer-profiles` | Authenticated (Self) | List own customer profiles |
| `GET` | `/api/v1/customer-profiles/:profileId` | Owner | Get customer profile details |
| `PATCH` | `/api/v1/customer-profiles/:profileId` | Owner | Update customer profile |
| `DELETE` | `/api/v1/customer-profiles/:profileId` | Owner | Soft-delete profile (blocked if active bookings exist) |

### D. Talent Accounts, Profiles, Verification & Managers (`/talent`)
| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/talent/account` | Authenticated | Initialize talent account for current user |
| `GET` | `/api/v1/talent/account` | Talent Owner | View own talent account & verification status |
| `POST` | `/api/v1/talent/verifications` | Talent Owner | Submit KYC & identity verification package |
| `GET` | `/api/v1/talent/verifications/current` | Talent Owner | Check verification status |
| `POST` | `/api/v1/talent/profiles` | Verified Talent Owner | Create talent profile (requires verified account for public activation) |
| `GET` | `/api/v1/talent/profiles` | Talent / Manager | List managed talent profiles |
| `PATCH` | `/api/v1/talent/profiles/:talentProfileId` | Talent / Permitted Manager | Update permitted profile fields |
| `POST` | `/api/v1/talent/managers` | Talent Owner | Authorize a talent manager with explicit permission list |
| `GET` | `/api/v1/talent/managers` | Talent Owner | List authorized managers & permissions |
| `PATCH` | `/api/v1/talent/managers/:managerId/permissions` | Talent Owner | Update manager permissions (payout/ownership perms rejected) |
| `DELETE` | `/api/v1/talent/managers/:managerId` | Talent Owner | Revoke manager access |

### E. Catalog, Offerings, Availability & Discovery
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/categories` | Public | List active talent categories |
| `GET` | `/api/v1/services` | Public | List the 4 canonical platform services |
| `GET` | `/api/v1/discovery/talents` | Public | Search & filter verified, discoverable talent profiles (pagination, sort) |
| `GET` | `/api/v1/discovery/talents/:slug` | Public | Public talent profile, offerings, pricing ranges, public portfolio, verified reviews |
| `PUT` | `/api/v1/talent/profiles/:talentProfileId/offerings/:serviceCode` | Talent / Permitted Manager | Configure service offering, pricing tiers, delivery SLA, commercial workflow |
| `PUT` | `/api/v1/talent/profiles/:talentProfileId/availability/rules` | Talent / Permitted Manager | Set recurring availability rules |
| `POST` | `/api/v1/talent/profiles/:talentProfileId/availability/blocks` | Talent / Permitted Manager | Block specific dates/times |
| `GET` | `/api/v1/discovery/talents/:talentProfileId/availability` | Public | View open/blocked availability slots (no private booking details) |

### F. Quotes & Negotiations (`/quotes`)
| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/quotes` | Customer | Request quote for Promotion, Brand Endorsement, or Live Event |
| `GET` | `/api/v1/quotes` | Customer / Talent / Permitted Manager | List scoped quotes |
| `GET` | `/api/v1/quotes/:quoteId` | Scoped Participant | View quote and revision history |
| `POST` | `/api/v1/quotes/:quoteId/revisions` | Customer / Talent / Permitted Manager | Submit quote amount/terms or counter-offer |
| `POST` | `/api/v1/quotes/:quoteId/accept` | Customer / Talent (depending on last proposer) | Accept active quote revision -> enables booking creation |
| `POST` | `/api/v1/quotes/:quoteId/decline` | Scoped Participant | Decline quote |

### G. Bookings, Deliverables & Change Orders (`/bookings`)
| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/bookings` | Customer (`Idempotency-Key`) | Create booking (from fixed Shoutout offering or accepted Quote) |
| `GET` | `/api/v1/bookings` | Scoped Actor | Filterable, paginated booking list |
| `GET` | `/api/v1/bookings/:bookingId` | Scoped Actor | Booking details (strictly excludes internal ledger/admin notes) |
| `POST` | `/api/v1/bookings/:bookingId/accept` | Talent / Permitted Manager | Accept paid booking within 24h deadline |
| `POST` | `/api/v1/bookings/:bookingId/reject` | Talent / Permitted Manager | Reject paid booking -> triggers policy refund flow |
| `POST` | `/api/v1/bookings/:bookingId/cancel` | Customer / Talent | Request cancellation per service policy |
| `POST` | `/api/v1/bookings/:bookingId/deliverables` | Talent / Permitted Manager | Submit private deliverable / evidence |
| `POST` | `/api/v1/bookings/:bookingId/change-orders` | Customer / Talent / Permitted Manager | Propose written change order (mandatory for post-accept Live Event changes) |
| `POST` | `/api/v1/bookings/:bookingId/change-orders/:changeOrderId/respond` | Counterparty | Approve or reject written change order |

### H. Inspections, Disputes & Reviews
| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/bookings/:bookingId/inspections/approve` | Customer / Ops Admin | Clear inspection |
| `POST` | `/api/v1/bookings/:bookingId/inspections/request-revision` | Customer | Request deliverable revision within policy |
| `POST` | `/api/v1/bookings/:bookingId/disputes` | Customer / Talent | Open dispute (immediately freezes payout eligibility) |
| `POST` | `/api/v1/disputes/:disputeId/evidence` | Dispute Participant | Attach private evidence asset |
| `POST` | `/api/v1/bookings/:bookingId/reviews` | Customer | Submit verified review after booking completion |

### I. Payments, Webhooks, Refunds & Payouts
| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/bookings/:bookingId/payments/initiate` | Customer (`Idempotency-Key`) | Create payment intent/order via active `PaymentProvider` |
| `POST` | `/api/v1/webhooks/payments/:provider` | Provider Signature Verified | Receive payment/refund/payout webhooks idempotently |
| `GET` | `/api/v1/bookings/:bookingId/payment-summary` | Scoped Customer / Talent | View sanitized payment & refund status (no provider secrets or internal fee splits unless permitted) |
| `PUT` | `/api/v1/talent/payout-bank-account` | **Talent Owner ONLY** | Set/update payout bank details (managers strictly denied) |
| `GET` | `/api/v1/talent/payouts` | **Talent Owner ONLY** | View payout eligibility and settlement history |

#### 2I.1 Webhook Middleware Stack (`POST /api/v1/webhooks/payments/:provider`)
- **No JWT Auth Middleware**: Webhooks are authenticated exclusively by cryptographic provider signature, never by bearer JWT.
- **Rate Limiting**: Excluded from the standard user/IP rate limiter (or protected by a separate, high-ceiling webhook-only rate limit) so gateway bursts/retries are never dropped with `429`.
- **Middleware Mount Order (Mandatory)**:
  1. `app.use('/api/v1/webhooks', express.raw({ type: 'application/json', limit: '1mb' }))` **MUST be mounted BEFORE** the global `app.use(express.json(...))` parser so `req.body` preserves the exact untouched raw bytes.
  2. Verify `X-Razorpay-Signature` against the raw `Buffer` using `HMAC-SHA256` with the dedicated **webhook secret** (`RAZORPAY_WEBHOOK_SECRET`, **NOT** the API key secret) via `crypto.timingSafeEqual`.
- **Signature Failure Response**: Return HTTP `401` with an **empty body** (no JSON error envelope; some payment gateways treat unexpected bodies or redirects poorly—an empty `401` is unambiguous).
- **Duplicate Event Response**: If `(provider_name, provider_event_id)` already exists in `provider_webhook_events`, return HTTP `200` with an **empty body** without re-processing or altering ledger state.

See [IDEMPOTENCY.md](file:///c:/Users/kalyan5256/Desktop/celebrity%20for%20me/docs/IDEMPOTENCY.md) for the full `Idempotency-Key` protocol on financial and booking endpoints.

### J. Media (`/media`)
| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/media/upload-init` | Authenticated | Validate MIME/size & create `media_assets` metadata + signed upload target |
| `POST` | `/api/v1/media/:mediaId/complete` | Uploader | Mark upload complete & enqueue malware scan |
| `GET` | `/api/v1/media/:mediaId/download` | Authorized Actor | Authorize access, verify `scan_status = 'clean'`, log `file_access_audit_logs`, return short-lived signed URL / stream |

### K. Admin Operations (`/admin`)
| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/admin/admins` | `admin:create` | Create named admin account (no public registration) |
| `GET` | `/api/v1/admin/verifications` | `talent:verify` | Review talent verification queue |
| `POST` | `/api/v1/admin/verifications/:id/decision` | `talent:verify` | Approve or reject talent verification |
| `POST` | `/api/v1/admin/disputes/:disputeId/resolve` | `dispute:resolve` | Resolve dispute & trigger ledger/refund/payout outcome |
| `POST` | `/api/v1/admin/payouts/:bookingId/release` | `payout:authorize` | Authorize eligible payout execution (blocked if checks fail) |
| `GET` | `/api/v1/admin/audit-logs` | `audit:read` | Query immutable audit trail |
| `PATCH` | `/api/v1/admin/config/:key` | `config:write` | Update configurable platform policy (logged) |

---

## 3. Common Error Codes (Initial Registry)

| HTTP | Code | Meaning |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Zod schema validation failure |
| `401` | `AUTH_UNAUTHORIZED` / `AUTH_TOKEN_EXPIRED` | Missing/invalid/expired JWT |
| `403` | `AUTH_FORBIDDEN` / `MANAGER_PERMISSION_DENIED` / `TALENT_UNVERIFIED` | RBAC or resource-ownership check failed |
| `404` | `RESOURCE_NOT_FOUND` | Entity does not exist or is outside caller scope |
| `409` | `IDEMPOTENCY_CONFLICT` / `IDEMPOTENCY_IN_PROGRESS` / `BOOKING_INVALID_TRANSITION` / `AVAILABILITY_CONFLICT` | State conflict, concurrent idempotency execution, or key/payload mismatch |
| `422` | `PAYMENT_REQUIRED` / `PAYOUT_BLOCKED_BY_DISPUTE` / `PAYOUT_NOT_ELIGIBLE` | Business invariant violation |
| `423` | `AUTH_ACCOUNT_LOCKED` | Account temporarily locked after failed login attempts |
| `429` | `RATE_LIMIT_EXCEEDED` | Rate limit threshold hit |
| `501` | `PAYMENT_PROVIDER_UNCONFIGURED` | Razorpay live integration pending provider verification |
