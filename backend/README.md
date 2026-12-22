# CelebrityForMe Backend

CelebrityForMe is a modular monolith REST API built with Node.js, Express, TypeScript, and PostgreSQL connecting customers, agencies, and event organizers with verified celebrities and creators. It manages the end-to-end marketplace lifecycle across Personal Video Shoutouts, Social Media Promotions, Brand Endorsements, and Live Appearances & Events.

---

## Prerequisites

- **Node.js** 20+ (`npm` included)
- **PostgreSQL** 15+ (tested locally with PostgreSQL 17; staging targets Supabase PostgreSQL)

---

## Quick Setup (Local Development)

Run all backend commands from the `backend/` directory:

1. **Navigate to `backend/` and install dependencies:**
   ```bash
   cd backend
   npm install
   ```

2. **Create and populate your environment file (`backend/.env`):**
   ```bash
   cp .env.example .env
   ```
   Update `.env` with your local PostgreSQL credentials (`DATABASE_URL`, `TEST_DATABASE_URL`, `MIGRATION_DATABASE_URL`) and generate cryptographically random secrets for:
   - `JWT_ACCESS_SECRET`
   - `OTP_HMAC_SECRET`
   - `ADMIN_BOOTSTRAP_SECRET`
   - `ENCRYPTION_KEY_32_BYTES` (exact 64-character hex string for AES-256-GCM TOTP encryption)

   > **Never commit `.env` or real secrets.** `.env` is ignored via `.gitignore`.

3. **Create local databases & run migrations:**
   Database SQL migrations and development seed scripts live in `../database/migrations` and `../database/seeds`. Ensure PostgreSQL databases `celebrityforme_dev` and `celebrityforme_test` exist, then apply all migrations from `backend/`:
   ```bash
   npm run migrate:up
   ```
   Optional development seed script (`../database/seeds/dev-verify-talent.ts`, creates a verified talent profile for local discovery testing):
   ```bash
   npm run seed:dev-talent
   ```

4. **Start the API server:**
   ```bash
   npm run dev
   ```
   - API base URL: `http://localhost:3000/api/v1`
   - Health probes: `GET /api/v1/health/live`, `GET /api/v1/health/ready`
   - OpenAPI 3.1 contract: `GET /api/v1/openapi.json`

5. **Start the Background Worker (separate terminal):**
   ```bash
   npm run worker
   ```

6. **Run the test suite:**
   ```bash
   npm test
   ```

---

## Running Tests & Typechecking

- **Run all unit & integration tests (Vitest + Supertest):**
  ```bash
  npm test
  ```
- **Run PostgreSQL schema & trigger constraint verification tests:**
  ```bash
  npm run db:verify-constraints
  ```
- **Typecheck & production build:**
  ```bash
  npm run typecheck
  npm run build
  ```

---

## Running the Background Worker

The background worker polls PostgreSQL (`background_jobs` using `FOR UPDATE SKIP LOCKED`) every 60 seconds to process asynchronous timers such as `booking_expiry` (24-hour talent acceptance SLA + automatic refund) and `quote_expiry`:

```bash
npm run worker
```

---

## Bootstrapping the Initial Super Admin

Public administrator registration is disabled. Bootstrap the first `super_admin` account via CLI (requires `ADMIN_BOOTSTRAP_SECRET` in `.env`):

```bash
npm run cli:bootstrap-admin -- --email=admin@celebrityforme.local --password=<STRONG_PASSWORD>
```

Log in via `POST /api/v1/auth/login` with `{ email, password }`. (Optional TOTP enrollment via `npm run cli:setup-totp -- --email=admin@celebrityforme.local` is available if needed in the future, but is not required for login.)

---

## Payment Provider Mode (`PAYMENT_PROVIDER_MODE`)

The payments and booking subsystems are decoupled behind the `PaymentProvider` port interface (`src/modules/payments/paymentProvider.port.ts`).

| Variable | Default | Description |
|---|---|---|
| `PAYMENT_PROVIDER_MODE` | `mock` | Set to `mock` for local dev/testing or `razorpay` when live Razorpay onboarding is verified. |
| `MOCK_WEBHOOK_SECRET` | `mock_webhook_secret_dev_only` | HMAC-SHA256 secret used by `MockPaymentProvider` webhook verification in dev/test. |
| `RAZORPAY_KEY_ID` | _(empty)_ | **Required** when `PAYMENT_PROVIDER_MODE=razorpay`. |
| `RAZORPAY_KEY_SECRET` | _(empty)_ | **Required** when `PAYMENT_PROVIDER_MODE=razorpay`. |
| `RAZORPAY_WEBHOOK_SECRET` | _(empty)_ | **Required** dedicated Razorpay webhook HMAC secret when `PAYMENT_PROVIDER_MODE=razorpay`. |

### Switching from `mock` to `razorpay`

1. Complete the 8-point Razorpay onboarding, compliance, and escrow/marketplace fund-flow verification checklist documented in `../docs/PAYMENT_AND_RAZORPAY_INTEGRATION.md`.
2. Implement and wire the live Razorpay API calls inside `RazorpayProvider` (replacing `RazorpayDisabledAdapter` in `src/modules/razorpay/razorpayProviderAdapter.ts`) implementing `PaymentProvider`.
3. Provision real merchant credentials in your environment secret manager (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and a separate `RAZORPAY_WEBHOOK_SECRET`).
4. Set `PAYMENT_PROVIDER_MODE=razorpay` — `src/config/env.ts` validates at startup that all three Razorpay credentials are non-empty before accepting traffic.
5. Configure your Razorpay Dashboard webhook target to `POST /api/v1/webhooks/payments/razorpay`.

---

## Booking Lifecycle & Payout Settlement (`ACCEPT_FIRST` Default)

1. **Request Booking (`POST /api/v1/bookings`)** — Creates booking in `awaiting_talent_response` with `payment_status = 'not_required'` and `talent_response_deadline_at = created_at + talent_response_deadline_hours` (default `48` hours, configurable `24–48`).
2. **Celebrity Accepts (`POST /api/v1/bookings/:id/accept`)** — Transitions booking to awaiting payment (`pending_payment` / `AWAITING_PAYMENT`) with `payment_status = 'pending'`.
3. **Patron Pays (`POST /api/v1/payments/initiate` + webhook capture)** — Records full gross payment (`DEBIT customer_clearing`, `CREDIT escrow_holding`), sets `payment_status = 'paid'`, and confirms booking (`accepted`).
4. **Celebrity Completes (`POST /api/v1/bookings/:id/complete` or approved inspection)** — Transitions booking to `completed`, calculates commission & GST, posts balanced ledger entries releasing `escrow_holding` into `talent_payable` (net payout), `platform_fee_revenue` (commission), and `tax_payable` (GST), and runs `PayoutEligibilityService`.

### Platform Config Keys (`system_configurations`)

| Key | Default | Range / Meaning |
|---|---|---|
| `talent_response_deadline_hours` | `48` | Hours (`24–48`) for celebrity to respond before worker auto-expiry |
| `platform_commission_percent` | `10` | Platform commission percentage (`0–50`) deducted at completion |
| `gst_percent_on_commission` | `18` | GST percentage (`0–50`) applied on the platform commission |
