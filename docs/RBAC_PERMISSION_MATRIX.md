# CelebrityForMe — RBAC & Permission Matrix

**Document Status:** Phase 1 Deliverable (Baseline v1.0)  
**Authorization Model:** Role-Based Access Control (RBAC) + Resource-Ownership Policy + Delegated Manager Permissions  

---

## 1. Core Authorization Principles

1. **Deny by default**: Every route and service action requires an explicit permission + resource-scope validation.
2. **Dual enforcement**:
   - **Coarse-grained RBAC**: Checks if the authenticated user holds the required `permission_code` via `user_roles -> role_permissions`.
   - **Fine-grained Ownership / Delegation Policy**: Checks whether the user owns the `customer_profile`, owns the `talent_account`, or holds a `talent_managers` grant with that specific `permission_code` for the target `talent_account` / `talent_profile`.
3. **Privileged Super-Admin**: Treated as a high-privilege permission bundle (`super_admin` role holding all admin permissions including `admin:create` and `config:write`), rather than bypassing audit logs or state invariants. Even `super_admin` cannot violate ledger immutability or release payout on an open dispute.
4. **No shared admin credentials**: Every administrator has an individual `users` + `admin_accounts` record. Initial admin is bootstrapped strictly via a protected CLI command (`npm run cli:bootstrap-admin`).

---

## 2. Role Definitions

| Role Code | Description | Creation Path |
|---|---|---|
| `customer` | Registered user managing one or more customer profiles | Self-registration |
| `talent` | User who owns a `talent_account` (restricted until `verification_status = 'verified'`) | Authenticated talent onboarding + Admin verification |
| `talent_manager` | User delegated by a verified `talent_account` owner with configurable subset of permissions | Invited/authorized by Talent Account Owner |
| `support_admin` | Handles read-only support triage and non-financial customer assistance | Created by authorized Admin (`admin:create`) |
| `ops_admin` | Manages talent verifications, catalog, and booking operations | Created by authorized Admin (`admin:create`) |
| `trust_admin` | Investigates and resolves disputes, moderates content/accounts | Created by authorized Admin (`admin:create`) |
| `finance_admin` | Manages payout authorizations, refunds, reconciliation, ledger audits | Created by authorized Admin (`admin:create`) |
| `super_admin` | Privileged administrative role holding all admin permissions + `admin:create` + `config:write` | Bootstrap CLI (first) / `super_admin` thereafter |

---

## 3. Permission Matrix

Legend:
- **Y** = Permitted (subject to resource ownership / active verification)
- **C** = Configurable per-manager via `manager_permissions`
- **N** = Strictly Prohibited

| Permission Code | Customer | Unverified Talent | Verified Talent Owner | Talent Manager | Support Admin | Ops Admin | Trust Admin | Finance Admin | Super Admin |
|---|---|---|---|---|---|---|---|---|---|
| `customer_profile:manage_own` | **Y** | Y | Y | Y (own) | N | N | N | N | N |
| `talent_account:apply_verification` | N | **Y** | Y | N | N | N | N | N | N |
| `talent_profile:create` | N | N | **Y** | N | N | N | N | N | N |
| `talent_profile:update_permitted` | N | N | **Y** | **C** | N | N | N | N | N |
| `talent_offering:manage` | N | N | **Y** | **C** | N | N | N | N | N |
| `talent_availability:manage` | N | N | **Y** | **C** | N | N | N | N | N |
| `talent_manager:authorize` | N | N | **Y** | **N** | N | N | N | N | N |
| `quote:create_and_negotiate` | **Y** | N | N | N | N | N | N | N | N |
| `quote:respond_and_negotiate` | N | N | **Y** | **C** | N | N | N | N | N |
| `booking:create` | **Y** | N | N | N | N | N | N | N | N |
| `booking:read_own_scoped` | **Y** | Y (own) | **Y** | **C** | Y (ticket) | Y | Y | Y | Y |
| `booking:accept_reject` | N | N | **Y** | **C** | N | N | N | N | N |
| `booking:communicate` | **Y** | N | **Y** | **C** | N | N | N | N | N |
| `booking:upload_deliverable` | N | N | **Y** | **C** | N | N | N | N | N |
| `booking:change_order_propose` | **Y** | N | **Y** | **C** | N | N | N | N | N |
| `inspection:approve_or_revise` | **Y** | N | N | N | N | Y | N | N | Y |
| `dispute:open_and_submit_evidence` | **Y** | N | **Y** | **C** | N | N | N | N | N |
| `review:create` | **Y** | N | N | N | N | N | N | N | N |
| **`payout:bank_manage`** | N | N | **Y** | **N (Hard Blocked)** | N | N | N | N | N |
| **`payout:view_own`** | N | N | **Y** | **N (Hard Blocked)** | N | N | N | Y | Y |
| **`talent_account:transfer_ownership`** | N | N | **N** | **N (Hard Blocked)** | N | N | N | N | N |
| `talent:verify` | N | N | N | N | N | **Y** | **Y** | N | **Y** |
| `dispute:resolve` | N | N | N | N | N | N | **Y** | N | **Y** |
| `refund:execute` | N | N | N | N | N | N | Y (via dispute) | **Y** | **Y** |
| `payout:authorize` | N | N | N | N | N | N | N | **Y** | **Y** |
| `ledger:read` | N | N | N | N | N | N | N | **Y** | **Y** |
| `audit:read` | N | N | N | N | N | Y (scoped) | Y (scoped) | Y (scoped) | **Y** |
| `admin:read` | N | N | N | N | **Y** | **Y** | N | N | **Y** |
| `config:write` | N | N | N | N | N | N | N | N | **Y** |
| `admin:create` | N | N | N | N | N | N | N | N | **Y** |

---

## 4. Hard Security Invariants

1. **Manager Lockout**: `manager_permissions` refuses any grant of `payout:bank_manage`, `payout:view_own`, `talent_manager:authorize`, `talent_account:transfer_ownership`, or any `admin:*` permission at both the API validation layer and database constraint/trigger layer.
2. **Unverified Talent Restriction**: A `talent_account` with `verification_status != 'verified'` cannot publish discoverable `talent_profiles`, create active `talent_service_offerings`, accept bookings, or receive payouts.
3. **Cross-Tenant Isolation**: Every query for customer bookings, quotes, private deliverables, and disputes filters explicitly by verified ownership (`customer_profiles.user_id = actor.userId` or `talent_profiles` belonging to actor's `talent_account_id` or active `talent_managers` link). Attempting to access another party's private booking returns `403` or `404` without leaking existence where sensitive.
4. **Admin Separation**: Public `/auth/register` never assigns any admin role. Every admin mutation writes an immutable entry to `audit_logs` containing `actor_user_id`, `action`, `resource_type`, `resource_id`, `before_state`, `after_state`, `ip_hash`, and `request_id`.
