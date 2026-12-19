# CelebrityForMe — Payment Architecture & Razorpay Integration Strategy

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  
**Integration Status:** **BLOCKED PENDING PROVIDER & ACCOUNT VERIFICATION** (Architecture & Provider Boundary Ready to Build)  

---

## 1. Critical Disclaimer & Current Truthfulness Posture

The client has selected **Razorpay Escrow** as the intended payment solution. However:

1. **No Razorpay product, API endpoint, request payload, webhook event name, or escrow/nodal hold capability is assumed or invented in this specification.**
2. In India, marketplace holding/splitting/payout of customer funds is governed by Reserve Bank of India (RBI) Payment Aggregator / Payment Gateway (PA-PG) regulations and specific Razorpay product onboarding (e.g., standard Payment Gateway vs. Razorpay Route / Linked Accounts / Hold Settlements vs. RazorpayX / specialized Escrow/Nodal partnerships).
3. Until the client's actual Razorpay account eligibility, onboarded product(s), and official Razorpay API documentation are verified, **CelebrityForMe will implement the provider-independent payment core, double-entry ledger, webhook idempotency pipeline, and a disabled/boundary `RazorpayProviderAdapter` stub**.
4. **We will never simulate mock payment success in production application flows or claim that funds are being held in escrow until the live Razorpay flow is verified and integration-tested.**

---

## 2. Mandatory 8-Point Verification Gate Before Live Razorpay Implementation

Before writing live Razorpay API calls or releasing fund flows:

| # | Verification Requirement | Owner | Status |
|---|---|---|---|
| 1 | Identify the exact Razorpay product(s) the client has contracted/access to | Client / Razorpay | Pending |
| 2 | Review official current Razorpay documentation for that exact product | Backend Lead | Pending |
| 3 | Verify merchant account eligibility, KYC, and RBI PA-PG / marketplace onboarding requirements | Client / Legal / Razorpay | Pending |
| 4 | Verify API availability, key/secret structure, webhook secrets, and sandbox/test-mode parity | Backend Lead | Pending |
| 5 | Confirm exact mechanics for collection, authorization vs capture, holding period limits, release, refund, and reversal | Backend Lead / Finance | Pending |
| 6 | Confirm whether multi-party split / delayed settlement / escrow release aligns with Brand Endorsement post-inspection payout rules | Client / Razorpay | Pending |
| 7 | Identify tax/TDS/GST, invoice, and compliance requirements for talent payouts | Finance / Legal | Pending |
| 8 | Document any unsupported assumptions, hold-duration limits, or missing provider approvals in `TECHNICAL_DECISION_REGISTER.md` | Architect | Pending |

---

## 3. Provider-Independent Payment Architecture

The `bookings`, `quotes`, `inspections`, and `disputes` modules never import Razorpay-specific code. They interact solely through domain ports:

```
[ Bookings / Disputes / Admin ]
             │
             ▼
[ PaymentService / RefundService / PayoutService ]
             │
             ├──► [ FinancialLedgerService ] (Double-entry PostgreSQL ledger)
             │
             └──► [ PaymentProvider Port ]  ◄── Implemented by ── [ RazorpayProviderAdapter ]
                  [ PayoutProvider Port ]       (Isolated in src/modules/razorpay/)
                  [ WebhookVerifier Port ]
```

### Port Interfaces (Conceptual Contract)
- `PaymentProvider`:
  - `createPaymentOrder(input: CreateOrderInput): Promise<ProviderOrderResult>`
  - `fetchPaymentStatus(providerOrderId: string): Promise<ProviderPaymentStatus>`
  - `capturePayment(input: CaptureInput): Promise<ProviderCaptureResult>` (if manual capture is supported by verified product)
  - `initiateRefund(input: RefundInput): Promise<ProviderRefundResult>`
- `PayoutProvider`:
  - `createOrUpdateBeneficiary(input: BeneficiaryInput): Promise<ProviderBeneficiaryResult>`
  - `executePayout(input: ExecutePayoutInput): Promise<ProviderPayoutResult>`
  - `fetchPayoutStatus(providerPayoutId: string): Promise<ProviderPayoutStatus>`
- `WebhookVerifier`:
  - `verifyAndNormalize(rawBody: Buffer, headers: Record<string, string>): VerifiedWebhookEvent`

If the client's Razorpay product is not yet provisioned, `RazorpayProviderAdapter` returns `PAYMENT_PROVIDER_UNCONFIGURED` (`501`) on live money-movement calls, while unit/integration tests verify all state machines, ledger math, and webhook idempotency using explicit test fixtures scoped strictly to `NODE_ENV=test`.

---

## 4. Financial Ledger & Immutability

Every financial event creates balanced double-entry rows sharing a `journal_id` inside a single PostgreSQL transaction:

| Account Code | Type | Normal Balance | Purpose |
|---|---|---|---|
| `customer_clearing` | Asset | Debit | Funds collected from customer via gateway |
| `escrow_holding` | Liability | Credit | Held funds allocated to active booking |
| `platform_fee_revenue` | Revenue | Credit | Platform commission earned upon settlement |
| `tax_payable` | Liability | Credit | GST / TDS withholding placeholders (configurable) |
| `talent_payable` | Liability | Credit | Net amount owed to verified talent account |
| `refund_liability` | Liability | Credit | Pending/issued refunds to customer |
| `payout_clearing` | Asset | Credit | Funds remitted to talent bank account |

### Commission Recognition and Reversal
- **Recognition Timing**: Platform commission revenue (`platform_fee_revenue`) is recognized **at booking completion** (`booking_status = 'completed'`), **NOT** at payment capture (when funds sit in `escrow_holding`) and **NOT** at payout execution.
- **Full Refund Reversal**:
  - If refunded *before* completion (e.g., talent rejection or 24-hour expiry), no commission was recognized; the reversal moves directly out of `escrow_holding`: `DEBIT escrow_holding` / `CREDIT refund_liability`.
  - If refunded *after* completion (e.g., post-completion dispute settled for full refund), post explicit reversal entries: `DEBIT platform_fee_revenue` and `DEBIT talent_payable` (plus `DEBIT tax_payable` if applicable) / `CREDIT refund_liability`.
- **Partial Refund Proration**: On a partial refund (e.g., `partially_refunded` dispute resolution), commission reversal is **prorated** proportionally to the refunded share (`refunded_amount_minor / total_captured_minor`, rounded to nearest minor unit with remainder absorbed transparently in `platform_fee_revenue` or documented rounding line so `SUM(debit_minor) = SUM(credit_minor)`), posting `DEBIT platform_fee_revenue` / `CREDIT refund_liability` for the prorated commission portion alongside the talent payable adjustment.

### Ledger Rules
- **Immutable**: Database trigger blocks `UPDATE` and `DELETE` on `financial_ledger_entries`. Corrections are posted exclusively as compensating reversal/adjustment journals.
- **No status-derived balances**: Account and booking balances are always computed by summing `financial_ledger_entries`—never inferred from `bookings.booking_status`.
- **Minor units only**: All `debit_minor` and `credit_minor` values are `BIGINT >= 0` in INR paise (`currency = 'INR'`).

---

## 5. Webhook Infrastructure & Idempotency

1. **Raw Body Preservation**: Webhook route mounts `express.raw({ type: 'application/json' })` **before** global `express.json()` so cryptographic signature verification operates on exact payload bytes (`raw_body BYTEA`).
2. **Signature Verification**: Performed immediately via `WebhookVerifier` (`HMAC-SHA256` with the webhook secret—not API key secret—and `crypto.timingSafeEqual`) before any database mutation. Invalid signatures are logged and rejected with HTTP `401` and an **empty body**.
3. **Deduplication**: Insert into `provider_webhook_events` with `UNIQUE (provider_name, provider_event_id)`.
   - Duplicate event IDs return HTTP `200` with an **empty body** without creating duplicate ledger entries or state transitions.
4. **Transactional Processing & Retry**:
   - Event persisted with `processing_status = 'received'`, processed inside a transaction (`SELECT ... FOR UPDATE` on target payment/refund/payout), updating status to `'processed'` or `'failed'` with error details for retry-safe replay.
5. **Reconciliation Job**: Scheduled `reconciliation` worker compares `payments`, `refunds`, and `payouts` against settled gateway records and flags mismatches to operations/finance admins.

---

## 6. Payout Eligibility Gate (Especially Brand Endorsements)

A booking moving to `completed` **never** triggers an automatic payout transfer. `PayoutEligibilityService` evaluates:

1. `booking.booking_status === 'completed'`
2. All required `booking_milestones` / `booking_deliverables` are marked submitted and verified.
3. `inspections` record is explicitly `approved` or `auto_cleared` (and inspection window has elapsed where applicable).
4. Zero `disputes` exist in `open` or `under_review` status.
5. Any `refunds` or financial adjustments are finalized.
6. `talent_accounts.verification_status === 'verified'` and `payout_bank_accounts.verification_status === 'verified'`.
7. Provider settlement / compliance hold checks pass.

Only when all 7 checks pass does `payout_eligibility_status` transition to `eligible`, allowing authorized `finance_admin` / scheduled payout batch execution according to the approved Razorpay settlement flow.
