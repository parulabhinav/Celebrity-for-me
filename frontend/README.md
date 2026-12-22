# CelebrityForMe Web Frontend Monorepo

Isolated **npm workspaces** monorepo containing 4 standalone Next.js 14 App Router applications (one per role) sharing Golden Hour Luminescence packages.

## Monorepo Structure

```text
frontend/
├── apps/
│   ├── public/      # Customer / Patron marketplace app (port 3001)
│   ├── celebrity/   # Celebrity account owner portal (port 3002)
│   ├── manager/     # Delegated talent manager portal (port 3003)
│   └── admin/       # Sovereign platform admin console (port 3004)
├── packages/
│   ├── ui/          # Shared Golden Hour UI (GlassCard, Button, Badge, RoleTopbar, AppProviders)
│   ├── api/         # Shared apiClient, OpenAPI types, AuthContext, ProtectedRoute, domain clients
│   └── config/      # Shared Tailwind Golden Hour tokens, fonts, and globals.css
├── package.json     # npm workspaces root
└── reference/       # Reference screenshots & DESIGN.md (read-only)
```

## Local Development

Ensure the backend API is running on `http://localhost:3000` with `ALLOWED_ORIGINS` including all 4 dev ports (`3001`–`3004`).

```bash
# Install workspace links + concurrently
cd frontend
npm install

# Run a single app
npm run dev:public     # http://localhost:3001
npm run dev:celebrity  # http://localhost:3002
npm run dev:manager    # http://localhost:3003
npm run dev:admin      # http://localhost:3004

# Or run all 4 apps concurrently
npm run dev
```

## Build & Cloudflare Workers Deployment (`vinext` + `cf`)

```bash
# Standard Next.js builds
npm run build:public
npm run build:celebrity
npm run build:manager
npm run build:admin

# Cloudflare Workers production builds (Vite + vinext)
NEXT_PUBLIC_API_BASE_URL=https://<your-render-api>.onrender.com npm run build:cf

# Authenticate Cloudflare CLI and deploy all 4 Workers
npx cf auth login
npm run deploy:cf:public
npm run deploy:cf:celebrity
npm run deploy:cf:manager
npm run deploy:cf:admin
```

> Important: Set `NEXT_PUBLIC_API_BASE_URL` at build time before running `build:cf` or `deploy:cf:*` so each Cloudflare Worker targets your live Render backend URL, and add the 4 deployed Worker URLs to `ALLOWED_ORIGINS` on Render.

## Future Subdomain Mapping (Production Deployment)

Each app is deployed as a separate Vercel project (pointed at its own root directory inside `frontend/apps/<name>` with `NEXT_PUBLIC_API_BASE_URL` pointing to the shared backend API), mapped to dedicated origins:

| App Workspace | Package Name | Local Port | Future Production Domain | Allowed Login Role (`expectedRole`) |
| :--- | :--- | :---: | :--- | :--- |
| `apps/public` | `@cfm/public` | `3001` | `celebrityforme.com` | `customer` |
| `apps/celebrity` | `@cfm/celebrity` | `3002` | `celebrity.celebrityforme.com` | `celebrity` |
| `apps/manager` | `@cfm/manager` | `3003` | `manager.celebrityforme.com` | `manager` |
| `apps/admin` | `@cfm/admin` | `3004` | `admin.celebrityforme.com` | `admin` |

### Auth & Session Isolation
- Every app passes its role explicitly via `expectedRole` to `POST /api/v1/auth/login`; the backend rejects mismatched roles with HTTP `403`.
- In production, each app runs on its own subdomain origin so browser storage is naturally isolated.
- In local development (same `localhost` host across different ports), `packages/api` namespaces tokens by `NEXT_PUBLIC_APP_KEY` (`cfm_public_*`, `cfm_celebrity_*`, `cfm_manager_*`, `cfm_admin_*`) so signing into one app never overwrites or logs you into another.

## Booking Flow (Request → Accept → Pay → Complete)

- Customers submit booking requests on `@cfm/public` (`POST /api/v1/bookings`) with **no upfront payment required** (`bookingStatus = awaiting_talent_response`, `paymentStatus = not_required`, 48h default deadline).
- Celebrities review requests on `@cfm/celebrity/bookings` and accept (`POST /api/v1/bookings/:id/accept`), transitioning the booking to awaiting payment (`pending_payment` / `paymentStatus = pending`).
- Customers click **Pay Now** on `/booking/[id]` (`POST /api/v1/payments/initiate` + mock webhook capture), confirming the booking (`accepted`, `paymentStatus = paid`).
- After the session/delivery, celebrities click **Mark Completed** (`POST /api/v1/bookings/:id/complete`), triggering automatic platform commission + GST ledger calculation and payout eligibility evaluation shown in `@cfm/celebrity/earnings`.
