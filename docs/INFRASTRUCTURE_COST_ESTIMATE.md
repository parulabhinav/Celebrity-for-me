# CelebrityForMe — Pilot-Scale Infrastructure Cost Estimate

**Document Status:** Phase 2 Exit Gate Deliverable (Indicative Budget Estimate)  
**Target Scale (Pilot):** ~50 verified talent profiles, ~200 completed/active bookings per month  
**Currency:** USD & approximate INR equivalent (assuming ₹85 / USD)  

> [!IMPORTANT]
> **ALL NUMBERS BELOW ARE PLANNING ASSUMPTIONS PENDING VENDOR CONFIRMATION.**  
> Exact pricing depends on finalized vendor plans, RBI/Razorpay merchant MDR negotiation, GST applicability (18% on SaaS/payment fees in India), and actual bandwidth/media volume.

---

## 1. Monthly Infrastructure & SaaS Line Items (Pilot Scale)

| Component | Recommended Pilot Option | Monthly Cost (USD Assumption) | Monthly Cost (INR Approx. Assumption) | Assumption / Notes |
|---|---|---|---|---|
| **Database (Staging / Pilot PG)** | Supabase Pro (`$25/mo` base compute) *(Assumption)* | `$25 – $35` | `₹2,125 – ₹2,975` | Includes managed PostgreSQL, daily backups, connection pooler; Free tier (`$0`) lacks pause protection & daily backups. |
| **Backend Node.js Host** | Render Starter/Standard, Railway, Fly.io, or small VPS (1–2 vCPU, 1–2 GB RAM) *(Assumption)* | `$15 – $25` | `₹1,275 – ₹2,125` | Runs modular monolith Express API container. |
| **Background Worker Process** | Separate worker process / dyno on same PaaS or shared container *(Assumption)* | `$7 – $15` | `₹595 – ₹1,275` | Executes PostgreSQL `SKIP LOCKED` job queue (24h expiry, notifications, inspection timers, reconciliation). |
| **Private Media Storage** | Supabase Storage (included 100 GB in Pro) or S3-compatible private bucket *(Assumption)* | `$0 – $10` | `₹0 – ₹850` | Assumes ~20–50 GB of video shoutouts, portfolios, and KYC docs at pilot scale; video egress can spike if uncached. |
| **Malware Scanning** | Self-hosted ClamAV sidecar container (`1–2 GB RAM` VPS) or managed scan API *(Assumption)* | `$10 – $20` | `₹850 – ₹1,700` | Required before marking `media_assets.scan_status = 'clean'`. |
| **Monitoring, Logs & Error Tracking** | Sentry Developer/Team + lightweight uptime/log drain (Better Stack / Grafana Cloud free/starter) *(Assumption)* | `$0 – $29` | `₹0 – ₹2,465` | Free tiers cover pilot volume initially; budget ~$29/mo for retention & alerting. |
| **Email & SMS/OTP Delivery** | Transactional Email (Resend/Postmark starter `$0–$15`) + India DLT SMS/OTP (`~1,000–2,000 OTPs/mo @ ~₹0.20–₹0.35/SMS`) *(Assumption)* | `$10 – $25` | `₹850 – ₹2,125` | India TRAI DLT registration (~₹5,000 one-time/annual setup) applies separately for SMS OTPs. |
| **Domain, TLS & DNS** | Cloudflare DNS (Free) + Domain registration amortized *(Assumption)* | `$2` | `₹170` | Standard TLS termination. |

### Fixed Monthly Infrastructure Subtotal (Pilot)
- **Estimated Fixed SaaS / Hosting Range**: **`$69 – $161 / month`** (**`~₹5,865 – ₹13,685 / month`**), excluding one-time TRAI DLT registration and GST on foreign/domestic SaaS invoices.

---

## 2. Variable Transaction Fees (Razorpay Pilot Volume Assumption)

Assuming **200 bookings/month**:
- **Indicative Blended GMV Assumption**:
  - Example A (Low-ticket mix, avg ₹3,500/booking): `₹7,00,000 / month` GMV
  - Example B (Higher-ticket endorsement/event mix, avg ₹10,000/booking): `₹20,00,000 / month` GMV
- **Razorpay MDR Assumption**: `~2.0%` + `18% GST on MDR` = **`2.36%` effective gateway fee** *(Assumption pending contracted Razorpay Escrow/Route/PG rate card; international cards/corporate cards/AMEX can be 3%+ plus GST; UPI may carry different negotiated pricing)*.
- **Payout / Transfer Fee Assumption**: Per-IMPS/NEFT transfer fee if RazorpayX/Route payout APIs incur ₹2–₹10 + GST per payout *(Assumption pending product confirmation — `OPEN-001`)*.

| GMV Scenario (200 bookings/mo) | Assumed Effective MDR (`2.36%`) | Assumed Payout Fees (~200 payouts @ ₹5.90) | Total Variable Payment Cost (Assumption) |
|---|---|---|---|
| **Scenario A (`₹7,00,000` GMV)** | `₹16,520` | `₹1,180` | **`~₹17,700 / month`** |
| **Scenario B (`₹20,00,000` GMV)** | `₹47,200` | `₹1,180` | **`~₹48,380 / month`** |

---

## 3. Total Indicative Monthly Pilot Budget Ceiling

- **Total Monthly Run Rate (Fixed Infra + Variable Payment Fees)**:
  - **Scenario A**: `~₹23,565 – ₹31,385 / month` *(Assumption)*
  - **Scenario B**: `~₹54,245 – ₹62,065 / month` *(Assumption)*
- **Key Cost Drivers to Monitor Before Production**:
  1. Video shoutout egress bandwidth (use direct signed URLs from object storage, never proxy large video bytes through the Node API).
  2. Contracted Razorpay product fees (Escrow/Nodal/Route holds vs standard PG).
  3. ClamAV memory footprint (requires at least ~1.5–2 GB RAM if self-hosted).
