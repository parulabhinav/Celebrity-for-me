# CelebrityForMe — Booking Lifecycle & State Machine

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  

---

## 1. Strict Separation of Lifecycles

CelebrityForMe maintains **four independent state machines**—never a single generic status field:

1. **`quote_status`** (for quote-based services prior to booking)
2. **`booking_status`** (operational fulfillment lifecycle)
3. **`payment_status`** (gateway collection, capture, refund state on `payments`)
4. **`payout_eligibility_status` & `payout_status`** (post-clearance settlement state)

---

## 2. Booking State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> pending_payment : Booking created (Shoutout / Accepted Quote)
    pending_payment --> awaiting_talent_response : Payment authorized/captured (sets 24h deadline)
    pending_payment --> cancelled : Customer cancels before payment / payment timeout

    awaiting_talent_response --> accepted : Talent/Manager accepts before 24h deadline
    awaiting_talent_response --> rejected : Talent/Manager rejects -> Refund policy triggered
    awaiting_talent_response --> expired : 24h deadline elapsed -> Refund policy triggered

    accepted --> in_progress : Talent begins fulfillment / milestone start
    accepted --> cancelled : Policy cancellation / approved emergency cancel
    in_progress --> delivered : Private deliverable / event evidence submitted
    in_progress --> cancelled : Policy cancellation / approved emergency cancel

    delivered --> under_inspection : Inspection window opened
    under_inspection --> revision_requested : Customer requests revision (where permitted)
    revision_requested --> delivered : Updated deliverable submitted
    under_inspection --> completed : Customer approves OR inspection window clears

    accepted --> disputed : Dispute opened
    in_progress --> disputed : Dispute opened
    delivered --> disputed : Dispute opened
    under_inspection --> disputed : Dispute opened
    revision_requested --> disputed : Dispute opened

    disputed --> completed : Dispute resolved in favor of completion
    disputed --> cancelled : Dispute resolved via cancellation / full refund
    disputed --> partially_refunded : Dispute resolved with partial refund & partial settlement

    completed --> [*]
    cancelled --> [*]
    rejected --> [*]
    expired --> [*]
    partially_refunded --> [*]
```

Terminal states of `bookings.booking_status` are: `completed`, `cancelled`, `rejected`, `expired`, and `partially_refunded`.

---

## 3. State Transition Rules & Guards

Every state transition executes inside a PostgreSQL transaction (`SELECT ... FOR UPDATE` on `bookings`), validates guards, writes `booking_status_history` + `audit_logs`, and enqueues `notifications`:

| From | To | Permitted Actors | Mandatory Preconditions / Guards | Side Effects |
|---|---|---|---|---|
| `[*] ` | `pending_payment` | Customer | Fixed offering active OR `quote.status = 'accepted'`; availability checked | Creates `bookings` + service detail row |
| `pending_payment` | `awaiting_talent_response` | System (Payment Event) | `payment.status IN ('authorized', 'captured')` matching `booking.total_amount_minor` | Sets `talent_response_deadline_at = now() + 24h`; schedules `booking_expiry` job |
| `awaiting_talent_response` | `accepted` | Verified Talent / Permitted Manager | `now() <= talent_response_deadline_at`; `payment` still valid; talent account `verified` | Reserves availability block; notifies customer |
| `awaiting_talent_response` | `rejected` | Verified Talent / Permitted Manager | `now() <= talent_response_deadline_at` | Triggers full refund job per policy; releases availability |
| `awaiting_talent_response` | `expired` | System Expiry Job (or lazy guard) | `now() > talent_response_deadline_at` | Triggers full refund job per policy; notifies both parties |
| `accepted` | `in_progress` | Talent / Permitted Manager | Valid booking | Updates milestone/progress timestamps |
| `accepted`/`in_progress`/`revision_requested` | `delivered` | Talent / Permitted Manager | Required deliverables uploaded & `media_assets.scan_status = 'clean'` | Opens `inspections` record with configurable `inspection_deadline_at` |
| `delivered` | `under_inspection` | System (immediate or upon delivery) | Inspection record active | Notifies customer to inspect |
| `under_inspection` | `revision_requested` | Customer | Within inspection window & service allows revisions | Notifies talent |
| `under_inspection` | `completed` | Customer / Ops Admin / Inspection Expiry Job | Inspection approved or auto-cleared; no active dispute | Evaluates `payout_eligibility_status` (does **not** auto-send payout without clearance checks) |
| `accepted`/`in_progress`/`delivered`/`under_inspection`/`revision_requested` | `disputed` | Customer / Talent / Admin | Valid dispute reason & no existing open dispute | **Immediately sets `payout_eligibility_status = 'blocked_by_dispute'`** |
| `disputed` | `completed` / `cancelled` / `partially_refunded` | Trust Admin / Super Admin | Dispute resolution decision recorded | Triggers ledger adjustment, full or prorated refund (if any), and recalculates payout eligibility |

---

## 4. Service-Specific Business Rules

### A. Personal Video Shoutouts (`personal_video_shoutout`)
- **Pricing**: Fixed price from `talent_service_offerings` + optional express surcharge (`express_delivery = true`).
- **License**: `personal` default. Selecting `commercial` triggers commercial pricing tier / commercial license workflow before payment.
- **Required Input**: `recipient_name`, `occasion`, `message_context`, `delivery_deadline_hours`.
- **Delivery**: Private video deliverable stored in private storage (`scan_status = 'clean'` required before customer access).
- **Inspection**: Deliverable-level inspection over a configurable window (`system_configurations` key `inspection_window_hours.personal_video_shoutout`), verifying audio/video deliverable matches the requested recipient/context.

### B. Social Media Promotions (`social_media_promotion`)
- **Pricing**: Quote-based via `quotes` & `quote_revisions`.
- **Required Input**: `target_platform`, `deliverable_format`, `campaign_requirements`, `scheduled_window`.
- **Evidence**: Post-delivery URL + screenshot/proof uploaded as `booking_deliverables`.
- **Inspection**: Evidence review over a shorter configurable window (`system_configurations` key `inspection_window_hours.social_media_promotion`), verifying the agreed post/story/reel was published per brief (never evaluating views/engagement).
- **Legal/Product Rule**: Explicit `no_performance_guarantee_acknowledged = true` stored on booking/quote (platform does not guarantee views, engagement, conversions, or sales).

### C. Brand Endorsements (`brand_endorsement`)
- **Pricing**: Quote-based commercial engagement.
- **Required Input**: `campaign_scope`, `deliverables_summary`, `usage_rights` (territory, duration, channels, exclusivity), `agreement_media_id`.
- **Milestones**: Supports multi-milestone tracking via `booking_milestones`, with deliverables linked to milestones via `booking_deliverables.milestone_id`.
- **Inspection**: Per-milestone inspection (`inspections.milestone_id`) as each milestone's deliverables are submitted, followed by a final booking-level inspection gate once all milestones have cleared.
- **Owner-Confirmed Payout Rule**: Talent payout becomes eligible **only after**:
  1. All agreed milestones/deliverables are submitted (`booking_status = 'completed'`),
  2. All milestone inspections and the final booking inspection gate are explicitly cleared (`inspection.status IN ('approved', 'auto_cleared')`),
  3. Zero open disputes (`disputes` none in `open`/`under_review`),
  4. Refund/adjustment decisions are finalized, and
  5. Provider & compliance checks pass.
  - Exact inspection duration & payout settlement timing remain configurable in `system_configurations` pending Razorpay/legal confirmation.

### D. Live Appearances and Events (`live_appearance_event`)
- **Pricing**: Quote-based.
- **Required Input**: `venue_name`, `location_address`, `event_start_at` (UTC), `event_end_at` (UTC), `event_timezone` (IANA), `duration_minutes`, `agreed_deliverables`.
- **Inspection**: Attendance and completion confirmation only—not a subjective quality-of-work review. Evidence consists of event-contact OTP confirmation and/or signed attendance acknowledgement uploaded as `booking_deliverables`. The inspection window is configurable and may be short or zero (`0` hours, i.e., immediate clearance upon verified attendance evidence).
- **Strict Immutability After Acceptance**: Once `booking_status >= 'accepted'`, direct mutation of venue, date, duration, or deliverables is **blocked**.
- **Change Orders**: Any scope, schedule, or fee change requires a `change_orders` proposal signed off by both Customer and Talent (and any positive `price_delta_minor` paid/authorized before the change order becomes active). Emergencies follow documented cancellation/rebooking or an approved written change order.
