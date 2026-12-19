# CelebrityForMe — Project Overview

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  
**Date:** 2026-12-09  
**Scope:** Backend & Database Foundation (Web, Android, and iOS clients deferred until backend foundation and API contracts are stabilized)

---

## 1. Purpose & Vision

**CelebrityForMe** is a commercial, production-oriented talent-booking marketplace connecting verified celebrities, creators, public figures, and approved talent with individual and enterprise customers.

Unlike lightweight creator-tipping or informal DM-based booking tools, CelebrityForMe enforces structured service agreements, auditable booking lifecycles, role-separated talent/manager delegation, private deliverable handling, inspection/dispute safeguards, and an immutable financial ledger designed for real commercial transactions.

This backend is engineered as the single authoritative core that will serve three future client applications:

1. Web application
2. Android application
3. iOS application

---

## 2. Core Paid Services

The platform supports **four distinct paid services**, each with independent pricing, workflow, delivery, inspection, cancellation, and payout rules:

| # | Service | Pricing Model | Key Characteristics |
|---|---|---|---|
| 1 | **Personal Video Shoutouts** | Fixed-price (with configurable express surcharge & commercial license workflow) | Customer supplies recipient name, occasion, and message context; configurable delivery SLA & express option; personal-use license default; commercial use triggers commercial license/pricing workflow. |
| 2 | **Social Media Promotions** | Quote-based / negotiated | Stores target social platform(s), deliverable formats, campaign requirements, and post-delivery evidence; explicitly does **not** guarantee views, engagement, conversions, or sales. |
| 3 | **Brand Endorsements** | Quote-based commercial engagement | Stores campaign scope, deliverables, usage rights (territory, duration, channels, exclusivity), agreement references, and milestone/deliverable tracking; **talent payout only after completion, inspection clearance, and dispute clearance**. |
| 4 | **Live Appearances and Events** | Quote-based | Stores venue, event date/time (UTC + event IANA timezone), duration, location, and agreed deliverables; prohibits silent post-acceptance edits; requires formal written **change orders** or documented cancellation/rebooking. |

---

## 3. Customer Segments

Customers register once at the account level and may maintain multiple typed **Customer Profiles**:

- **Individual Fans** (`individual`)
- **Businesses and Brands** (`business`)
- **Event Organizers** (`event_organizer`)
- **Advertising and Talent Agencies** (`agency`) — treated strictly as customer profiles at launch, not a separate talent-registration category.

---

## 4. End-to-End Platform Journey

```
Registration & Identity Verification
        │
        ▼
Talent Onboarding & Verification (KYC / Identity / Profile Review)
        │
        ▼
Talent Discovery & Service Selection
        │
        ▼
Booking Request (Fixed-price) OR Quote & Negotiation (Quote-based)
        │
        ▼
Payment Authorization / Collection (Escrow / Hold Boundary)
        │
        ▼
Talent Notification & 24-Hour Response Window (Accept / Reject / Expire)
        │
        ▼
Service Delivery & Private Deliverable Upload (+ Change Orders if applicable)
        │
        ▼
Customer / Operations Inspection Window
        │
        ├──► Dispute Initiation & Resolution (if raised; freezes payout)
        │
        ▼
Payout Eligibility Clearance & Settlement
        │
        ▼
Verified Review
```

---

## 5. Confirmed Technology Stack

| Layer | Selection | Notes |
|---|---|---|
| Runtime | Node.js (v24.x verified locally: `v24.15.0`) | Long-term maintainable server runtime |
| Web Framework | Express.js | Mature REST middleware ecosystem |
| Language | TypeScript (`strict: true`) | Compile-time domain and contract safety |
| Database | PostgreSQL (`psql 17.10` verified locally) | ACID transactions, relational constraints, numeric/bigint precision |
| Local Dev DB | Local PostgreSQL | Isolated local development and test databases |
| Staging DB | Supabase PostgreSQL | Managed PostgreSQL via standard connection string & SSL |
| Production DB / Host | **Undecided (Deferred)** | No AWS, Kubernetes, or vendor lock-in introduced without owner approval |
| API Style | Versioned REST (`/api/v1`) + OpenAPI 3.x | Shared contract across Web, Android, and iOS |
| Architecture | Modular Monolith | Strict domain boundaries without microservice overhead |

---

## 6. Key Non-Goals & Constraints for Current Phase

- **No frontend or mobile code** will be written or technology-selected during the backend foundation phase.
- **No microservices, AWS-specific SDK lock-in, or Kubernetes** will be introduced.
- **No unverified payment/escrow simulation in production flows**: Razorpay Escrow product availability, account eligibility, and fund-flow mechanics must be verified before implementing live transfers.
- **No auto-syncing ORM schemas**: All schema changes must go through versioned, reversible database migrations.
