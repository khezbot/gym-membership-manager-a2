# Gym Membership Manager

A MERN (MongoDB, Express, React, Node.js) web app that lets gym **members** browse membership plans, request to join one and view their gym visits, and lets gym **admins** (staff) manage plans, approve or reject requests and check members in at the front desk. Built for IFQ636 Assignment 1 and extended in Assignment 2 by Mohammad Shayan Khezri Nassab, Ho Ming (Felix) Ho and George Gerges.

- **Live URL:** http://gym-alb-865409892.ap-southeast-2.elb.amazonaws.com/ (an Application Load Balancer in front of two EC2 instances; the shared QUT AWS account stops the instances overnight)
- **Jira:** https://shayanknassab.atlassian.net/jira/software/projects/GMA/boards/4
- **Postman collections:** [`postman/`](postman/)
- **Figma (Assignment 1):** https://www.figma.com/design/VlwMWRZee8uhJeuUoBq1sd/Gym-Membership-Manager-2?node-id=1-3 (hi-fi prototype on page "3 Hi-fi"; press ▶ Present and choose Member flow or Admin flow)

## What Assignment 2 added

| Work package | Owner | Requirements | Design pattern and OOP |
|---|---|---|---|
| WP0 Shared platform | Mohammad | NFR-01, NFR-03, NFR-10: consistent JSON errors, a health check that names the serving EC2 instance, CI/CD to two load-balanced instances | Adapter (EC2 instance metadata) |
| WP1 Membership expiry | Mohammad | FR-09, NFR-05: active memberships expire on their end date, checked at start-up, every hour and on demand | Singleton, encapsulation |
| WP2 Concession pricing | Felix | FR-10, NFR-06: Standard, Student (20% off) and Senior 65+ (25% off) prices, promo codes on Standard price, every price calculated on the server | Strategy, inheritance, polymorphism |
| WP4 Front-desk check-in | George | FR-12, NFR-08: staff check members in by email (admitted only with a membership active today in Brisbane time, at most once per gym day), members view their own visits | Chain of Responsibility, inheritance, polymorphism |

## Features

| Role | What they can do |
|------|------------------|
| Member | Register / log in, browse active plans, request a plan with a start date and a price type (Standard, Student or Senior with a card number) or a promo code, see the price before sending, see request status (pending / active / expired / rejected / cancelled), cancel a pending or active membership, join again after a membership expires, view own gym visits, edit profile |
| Admin | Log in, create / edit / deactivate / delete plans, view requests filtered by status (including expired) with each request's price and card number, approve (end date is calculated) or reject (reason required), run the expiry check on demand, check members in at the front desk by email and view daily check-ins |

**Business rules:** one open (pending or active) membership per member, and an expired membership is not open; a plan with open memberships can't be deleted (deactivate it instead); plan names are unique; start date must be today to 60 days ahead; rejecting needs a reason; nobody can self-register as admin; a student needs a student number (n plus 8 or 9 digits) and a senior a 7 or 8 digit Seniors Card number; promo codes can't be combined with a Student or Senior price; prices are calculated on the server, rounded to the cent and never below $0.00; front-desk check-in admits only a member whose membership is active on today's Brisbane calendar day, at most once per member per gym day (enforced by a rule and a unique database index).

## Architecture

```
Browser (React SPA)
   │  HTTP :80
   ▼
Application Load Balancer ──► EC2 gym-1 and gym-2 (one per Availability Zone), each running:
    Nginx :80 ──/api/*──► Express API :5001 (pm2 "backend") ──► MongoDB Atlas
              └── /* ───► React build :3000 (pm2 "frontend")

GitHub Actions: tests every push and pull request; deploys each merge to main
through a self-hosted runner on each instance, one instance at a time.
```

- `backend/` – Express REST API. `models/` (User, Plan, Membership, CheckIn), `controllers/`, `routes/`, `middleware/` (`protect` = JWT check, `authorize(role)` = role check, `errorHandler`, `validateId`), `services/expiry/` (ExpiryScheduler, expireOverdue), `services/pricing/` (PricingStrategy, PriceCalculator), `services/checkin/` (CheckInRule, CheckInService), `services/instance/` (InstanceInfo), `utils/` (validation, calendar dates in the gym's time zone).
- `frontend/` – React 18 + Tailwind. `pages/` (member pages and `pages/admin/`), `components/ui.jsx` (shared Button, Field, Alert, EmptyState, StatusBadge), `ProtectedRoute.jsx`.
- The frontend calls the API on the same origin (`/api/...`), so no server address is hard-coded and only port 80 is public.

### API

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | /api/health | public | Status, database state and the instance that answered (A2) |
| POST | /api/auth/register | public | Create member account |
| POST | /api/auth/login | public | Log in, returns JWT + role |
| GET/PUT | /api/auth/profile | any | View / update own profile |
| GET | /api/plans | any | List plans (members: active only) |
| GET | /api/plans/price-types | any | Price types for the join form (A2) |
| GET | /api/plans/:id/quote | any | Server-calculated price for a price type and promo code (A2) |
| POST | /api/plans | admin | Create plan |
| PUT | /api/plans/:id | admin | Update / (de)activate plan |
| DELETE | /api/plans/:id | admin | Delete plan (blocked if in use) |
| POST | /api/memberships | member | Request a plan (with price type, card number and promo code) |
| GET | /api/memberships/mine | member | Own memberships |
| PATCH | /api/memberships/:id/cancel | member | Cancel own membership |
| GET | /api/memberships?status= | admin | All requests |
| PATCH | /api/memberships/:id/review | admin | Approve / reject |
| POST | /api/memberships/expire | admin | Run the expiry check now (A2) |
| POST | /api/checkins | admin | Check a member in by email (A2) |
| GET | /api/checkins | admin | Today's check-ins, newest first (A2) |
| GET | /api/checkins/mine | member | Own check-in visits, newest first (A2) |

## Local setup

Requires Node.js 22 and a MongoDB Atlas connection string.

```bash
git clone https://github.com/khezbot/gym-membership-manager-a2.git && cd gym-membership-manager-a2
npm run install-all
cp backend/.env.example backend/.env    # then edit MONGO_URI, JWT_SECRET, ADMIN_* and DEMO_PASSWORD
npm run seed --prefix backend           # creates the admin account + 3 sample plans
npm run seed:demo --prefix backend      # demo members alex, sam, jordan, casey and taylor @demo.gym
npm run dev                             # API on :5001, React on :3000
npm test                                # 120 backend unit tests (Mocha/Chai/Sinon)
npm run coverage --prefix backend       # coverage report (c8)
```

Log in at http://localhost:3000 with the `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env` for the admin view, or as a demo member (`DEMO_PASSWORD`) for the member view. API tests: see [`postman/`](postman/).

## CI/CD and deployment

- `.github/workflows/ci.yml` has two jobs. **test** runs the unit tests on Node 22 for every push and pull request to `main`. **deploy** runs only after the tests pass on a push to `main`: it builds the app on the self-hosted runner of each instance listed in the repository variable `DEPLOY_TARGETS` (`["gym-1","gym-2"]`), one instance at a time, writes `backend/.env` from the repository secret `PROD`, restarts the app with pm2 and checks `/api/health`.
- `ecosystem.config.js` defines the two pm2 processes; `deploy/nginx-default.conf` is the Nginx site; `deploy/DEPLOY.md` lists the one-off set-up of a new instance.

**Security:** `.env` is git-ignored and production settings exist only in the `PROD` secret; inbound rules allow HTTP 80, and SSH 22 from the developer's IP only (ports 5001 and 3000 are not exposed); passwords are hashed with bcrypt; roles are checked on the server for every protected route; prices are never taken from the browser.

## Known limitations

- No online payment: payment is taken at the front desk after approval.
- Concession cards are checked for format only; staff check the card itself at the desk.
- HTTP only (no HTTPS or custom domain).
- The instances have no Elastic IPs, so their public IPs change when they are stopped and started; the load balancer's DNS name does not change.
- JWT is stored in `localStorage`; an httpOnly cookie would be safer.
- No password reset or email notifications.
- One admin role only (no separate manager/trainer roles).
- MongoDB Atlas network access is open to all IPs (0.0.0.0/0) so the laptops and both instances can connect; access is protected by the database user's credentials, which exist only in `.env` and the `PROD` secret.
- `npm audit` reports vulnerabilities in the starter's frontend tooling (react-scripts); upgrading is future work.
