# CelebrityForMe — Database Entity Relationship Diagram (ERD)

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  
**Database Engine:** PostgreSQL 17+ (Local Dev) / Supabase PostgreSQL (Staging)  

---

## 1. Identity, RBAC, Customer & Talent Accounts

```mermaid
erDiagram
    users ||--o{ user_identities : has
    users ||--o{ otp_challenges : receives
    users ||--o{ sessions : holds
    users ||--o{ user_roles : assigned
    roles ||--o{ user_roles : grants
    roles ||--o{ role_permissions : includes
    permissions ||--o{ role_permissions : mapped
    users ||--o| admin_accounts : "may be"

    users ||--o{ customer_profiles : owns
    users ||--o| talent_accounts : owns
    talent_accounts ||--o{ talent_profiles : manages
    talent_accounts ||--o{ talent_verifications : submits
    talent_accounts ||--o{ talent_managers : authorizes
    users ||--o{ talent_managers : "acts as manager"
    talent_managers ||--o{ manager_permissions : granted
    permissions ||--o{ manager_permissions : scopes
```

---

## 2. Catalog, Offerings, Availability & Discovery

```mermaid
erDiagram
    talent_profiles ||--o{ talent_profile_categories : tagged
    categories ||--o{ talent_profile_categories : classifies
    talent_profiles ||--o{ talent_profile_languages : speaks
    languages ||--o{ talent_profile_languages : defines
    talent_profiles ||--o{ talent_portfolio_items : showcases
    media_assets ||--o| talent_portfolio_items : backs

    services ||--o{ talent_service_offerings : "template for"
    talent_profiles ||--o{ talent_service_offerings : offers
    talent_service_offerings ||--o{ service_pricing_tiers : configures

    talent_profiles ||--o{ talent_availability_rules : defines
    talent_profiles ||--o{ talent_availability_blocks : blocks
```

---

## 3. Quotes, Bookings, Deliverables, Inspections & Disputes

```mermaid
erDiagram
    customer_profiles ||--o{ quotes : requests
    talent_profiles ||--o{ quotes : receives
    talent_service_offerings ||--o{ quotes : prices
    quotes ||--o{ quote_revisions : tracks

    customer_profiles ||--o{ bookings : places
    talent_profiles ||--o{ bookings : fulfills
    talent_service_offerings ||--o{ bookings : instantiates
    quotes ||--o| bookings : converts_to

    bookings ||--o| booking_shoutout_details : "shoutout spec"
    bookings ||--o| booking_promotion_details : "promo spec"
    bookings ||--o| booking_endorsement_details : "endorsement spec"
    bookings ||--o| booking_event_details : "event spec"

    bookings ||--o{ booking_status_history : audits
    bookings ||--o{ booking_milestones : tracks
    booking_milestones ||--o{ booking_deliverables : includes
    bookings ||--o{ booking_deliverables : receives
    media_assets ||--o{ booking_deliverables : stores
    bookings ||--o{ change_orders : modifies

    bookings ||--o{ inspections : undergoes
    booking_milestones ||--o{ inspections : "milestone gate"
    bookings ||--o{ disputes : "may enter"
    disputes ||--o{ dispute_evidence : collects
    bookings ||--o| reviews : receives
```

---

## 4. Financial Core, Ledger, Webhooks & Payouts

```mermaid
erDiagram
    bookings ||--o{ payments : funded_by
    payments ||--o{ payment_attempts : logs
    payments ||--o{ refunds : issues
    bookings ||--o{ refunds : associated_with

    talent_accounts ||--o{ payout_bank_accounts : owns
    bookings ||--o{ payouts : settles_via
    talent_accounts ||--o{ payouts : receives
    payout_bank_accounts ||--o{ payouts : targets

    ledger_accounts ||--o{ financial_ledger_entries : records
    bookings ||--o{ financial_ledger_entries : references
    payments ||--o{ financial_ledger_entries : references
    refunds ||--o{ financial_ledger_entries : references
    payouts ||--o{ financial_ledger_entries : references

    provider_webhook_events ||--o{ payments : reconciles
    provider_webhook_events ||--o{ refunds : reconciles
    provider_webhook_events ||--o{ payouts : reconciles
```

---

## 5. Platform Operations, Media, Jobs & Audit

```mermaid
erDiagram
    users ||--o{ media_assets : uploads
    media_assets ||--o{ file_access_audit_logs : audited_by
    users ||--o{ file_access_audit_logs : accesses
    users ||--o{ notifications : receives
    users ||--o{ audit_logs : actor
    users ||--o{ idempotency_keys : scopes
    system_configurations ||--o{ config_change_history : audits
    users ||--o{ config_change_history : modifies
```
