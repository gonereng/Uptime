# Uptime

Uptime monitoring SaaS, hosted on a single VPS in Germany. Feature set modelled on a typical "Solo" plan
(50 monitors, 60-second checks, 3 status pages), minus anything that needs several monitoring locations.

## Features

- **Monitors:** HTTP(S), keyword (present/absent), ping, TCP port, SSL certificate expiry, heartbeat (cron jobs)
- **HTTP options:** method, custom headers, request body, accepted status codes, redirects, ignore TLS errors, timeout
- **Alerts:** email, Telegram, Slack, Discord, Microsoft Teams, Google Chat, Mattermost, ntfy, Pushover, Gotify,
  Matrix, PagerDuty (EU/US), Opsgenie (EU/US) and a generic JSON webhook (Zapier, n8n, Make), with a "send test" button.
  PagerDuty and Opsgenie alerts are resolved automatically when the monitor is back up.
- **Alert events:** down, back up (with downtime duration), SSL certificate expiring (30/14/7/1 days)
- **Dashboard:** status, uptime 24h/7d/30d/90d, 90-day bars, 24h response-time chart, monthly report for 24 months
- **Incidents:** root cause notes and team comments per monitor incident
- **Teams:** organizations with members and roles (owner, admin, editor, viewer), email invitations,
  switching between several organizations, audit log of all changes
- **Maintenance windows:** one-off, daily or weekly. Monitors in maintenance are not alerted and don't count
  as downtime; the window is announced on status pages and optionally emailed to subscribers
- **Public status pages:** `/s/<slug>` or a custom domain, logo, accent colour, hidden branding (white label),
  noindex option, German or English, incident announcements with updates, maintenance announcements,
  email subscribers (double opt-in), cookieless view counter. Targets are never shown
- **German and English UI:** German by default, chosen per user, cookie or browser language. Alerts and subscriber
  emails use the organization's language
- **GDPR:** Impressum, Datenschutzerklärung, AVV (DPA) and subprocessor pages filled from env vars, JSON export of
  the organization or account, account and organization deletion, no tracking cookies on status pages
- **Accounts:** email verification (unconfirmed accounts are deleted after 7 days), password reset by email,
  "password changed" notice, all other sessions signed out after a reset, changing the email address (confirmed
  via the new address, the old one is told)
- **Two-factor authentication:** TOTP with any authenticator app (QR code), 10 single-use recovery codes, codes
  can't be reused, 5 attempts per login, email notice when turned on or off, 2FA shown per member on the team page.
  A password reset doesn't skip 2FA. Secrets are encrypted with `APP_SECRET`

### Incident management (Business plan)

- **On-call schedules:** daily or weekly rotations with a handoff day and time in `APP_TIMEZONE` (stays at 09:00
  across daylight saving), overrides for holidays and swaps, upcoming shifts
- **Escalation policies:** up to 5 levels, each paging on-call schedules, people and/or channels, with a delay before
  the next level and up to 5 repeats. A monitor uses a policy in addition to its own channels. Paged people get an
  email plus the personal channels they picked under On-call → "My notification channels"
- **Acknowledge** from the dashboard, the API or the link in every down alert (`/ack/<token>`, a button rather than a
  GET so mail link scanners can't acknowledge). Acknowledging stops the escalation
- **Incidents:** severity (critical/major/minor), assignee, one timeline of pages, acknowledgement, changes and
  comments, postmortem (summary, impact, root cause, resolution, lessons learned), action items with owner and due
  date, Markdown export for wikis and tickets
- **REST API** (`/api/v1`): API keys per organization (read-only or read/write, stored hashed, 600 requests/min):
  monitors (list, get, create, delete, pause, resume), incidents (list, acknowledge, resolve), who is on call.
  The reference is in the app under API
- **Events from other tools:** monitors of type "External events" get an events URL that takes Prometheus
  Alertmanager and Grafana webhooks or `{"action": "trigger" | "resolve", "summary": …, "severity": …}`. A firing
  alert opens an incident with escalation, a resolved one closes it; repeated firings are deduplicated
- **Reports:** MTTA, MTTR, downtime and uptime per monitor, pages per person (and how many outside office hours),
  for 7/30/90/365 days, CSV export
- **Organization security:** require 2FA for all members (members without it are sent to a setup page), audit log
  retention (90 days to forever), audit log CSV export

SSO/SAML and SCIM are not included.

## Plans and billing

Billing uses Stripe Checkout, the Stripe customer portal (plan changes, payment method, invoices, cancellation)
and webhooks. Without `STRIPE_SECRET_KEY` billing is switched off and every organization gets the limits from
`.env` (`MAX_MONITORS_PER_ORG`, `MAX_STATUS_PAGES_PER_ORG`, `MAX_MEMBERS_PER_ORG`, `MIN_INTERVAL_SEC`).

| | Free | Solo | Team | Business |
|---|---|---|---|---|
| Monitors | 10 | 50 | 100 | 250 |
| Shortest interval | 5 min | 1 min | 1 min | 30 s |
| Status pages | 1 | 3 | 20 | 50 |
| Team members | 1 | 1 | 5 | 25 |
| Custom domain, hide branding, subscribers | – | – | ✓ | ✓ |
| On-call, escalation, postmortems, API, events, reports, enforced 2FA | – | – | – | ✓ |

The limits live in `lib/plans.ts`. A new user's first organization gets a `TRIAL_DAYS` (14) trial of Business.
When a trial or subscription ends, intervals are raised to the plan minimum and the newest monitors over the
limit are paused (not deleted); they resume automatically after an upgrade. Features the plan lacks are ignored
on public pages and in subscriber emails, but their settings are kept.

**Stripe setup:**

1. Create three products (Solo, Team, Business), each with a monthly and a yearly price, and put the price IDs in
   `STRIPE_PRICE_*`. Prices are shown as entered in Stripe; for B2B set the tax behavior to "exclusive".
2. Add a webhook endpoint `https://<DOMAIN>/api/stripe/webhook` with the events `checkout.session.completed`,
   `customer.subscription.created/updated/deleted/paused/resumed` and `invoice.payment_failed`, and put its
   signing secret in `STRIPE_WEBHOOK_SECRET`.
3. Configure the customer portal in Stripe (allow plan switching between the six prices, cancellation at
   period end, invoice history).
4. Optional: enable Stripe Tax and set `STRIPE_AUTOMATIC_TAX=true`. Checkout always collects the billing
   address and VAT ID.

Webhooks are verified, deduplicated, and every handler re-reads the subscription from Stripe, so events arriving
out of order are harmless. Deleting an organization or account cancels its subscription first.
The checkout is for businesses only (§ 14 BGB), which avoids the consumer withdrawal-right rules. `/agb` is a
B2B terms template (or set `TERMS_URL`); like the other legal pages it needs a lawyer's review.

## Custom domains for status pages

Customers point a CNAME (or A/AAAA record) for e.g. `status.example.com` to your server and enter the domain on
the status page. `proxy.ts` serves the page for that host. Caddy issues the certificate on demand, but only after
asking `/api/domains/allowed`, so certificates are only requested for domains that belong to a status page.
Set `SERVER_IPS` so the dashboard can show whether the DNS record is correct.

## Legal pages

`/impressum`, `/datenschutz`, `/avv`, `/subprocessors` and `/agb` are German templates filled from `LEGAL_NAME`,
`LEGAL_ADDRESS`, `LEGAL_EMAIL`, `HOSTING_PROVIDER`, `MAIL_PROVIDER`, `SUBPROCESSORS` and the other `LEGAL_*`
variables in `.env.example`. **They are templates, not legal advice.** Have them checked by a lawyer, then set
`LEGAL_REVIEWED=true` to remove the notice shown on them.

## Avoiding false alarms with one location

With only one server, a network problem on *our* side would otherwise look like every customer going down at once.
The worker protects against that in three ways:

1. **Confirmation:** a monitor is only marked down after `CONFIRM_CHECKS` failures in a row (default 3),
   re-checked every `RETRY_INTERVAL_SEC` (default 20 s), so a real outage is reported within about a minute.
2. **Canary checks:** every 15 s the worker connects to well-known hosts (`CANARY_TARGETS`). If at least half
   fail, the server's own network is assumed broken and no monitor is moved to down.
3. **Mass-failure guard:** if at least `MASS_FAILURE_MIN_MONITORS` monitors were checked in the last 2 minutes and
   `MASS_FAILURE_RATIO` of them are failing, down alerts are held back as well.

While degraded, the dashboard shows a banner. Checks keep running, so real outages are reported as soon as the
network is healthy again. Set `WATCHDOG_URL` to a heartbeat check hosted **elsewhere** (for example a free
healthchecks.io check) so that you are told if the whole server goes down.

## Landing page and design

`/` is a public landing page in German and English (`app/page.tsx`, styles in `app/landing.css`, copy in
`lib/landing-copy.ts`). Prices come from your Stripe prices; without `STRIPE_SECRET_KEY` the pricing section is
hidden. Set `LANDING_PAGE=false` to skip it: `/` then redirects to the dashboard or the login page.

The dashboard has a light and a dark theme (toggle in the top bar, stored in the `theme` cookie; without it the
OS setting applies). Fonts (Inter, Inter Tight, JetBrains Mono, Manrope) are self-hosted from npm packages, so no
browser request goes to Google.

The screenshots in `public/landing/` come from a demo organization. To recreate it locally:

```bash
DEMO_PASSWORD=choose-one npm run seed:demo   # creates demo@example.com with "Acme Shop GmbH" and sample data
```

The script deletes and recreates the demo users and organization; do not run it against production.

## Architecture

```
Caddy (HTTPS) ──> app (Next.js: dashboard, status pages, heartbeat endpoint)
                     │
                 PostgreSQL <── worker (scheduler, checks, alerts, rollups)
```

- `app/`: Next.js App Router pages and server actions
- `worker/`: one long-running process. It claims due monitors with `FOR UPDATE SKIP LOCKED`
  (so a second worker could be added later), runs up to `WORKER_CONCURRENCY` checks in parallel,
  evaluates heartbeats, rolls up daily stats and deletes old raw data
- `lib/checks/`: check implementations; `lib/netguard.ts` blocks private/loopback/metadata addresses
  so customers cannot probe the VPS or its internal network (also protects against DNS rebinding)
- `migrations/`: plain SQL, applied in order by `npm run migrate`

**Data retention:** raw check results are kept for `RAW_RETENTION_DAYS` (30). Daily aggregates
(`daily_stats`: checks, successes, avg and p95 response time) are kept for `DAILY_RETENTION_DAYS` (760, about 25 months). Uptime percentages
are calculated from incidents, so they stay accurate after raw data is deleted.

## Local development

```bash
# Postgres 16 must be running; then:
cp .env.example .env              # adjust as needed
export DATABASE_URL=postgres://uptime:uptime@localhost:5432/uptime
export ALLOW_PRIVATE_TARGETS=true APP_URL=http://localhost:3000
npm install
npm run migrate
npm run dev                       # web app on :3000
npm run worker                    # in a second terminal
npm test && npm run typecheck
```

Without `SMTP_URL`, emails are printed to the worker log instead of being sent. All emails (invitations,
subscriber notifications) go through the `email_outbox` table, which the worker sends with retries.

Before opening sign-ups, work through the [go-live checklist](docs/go-live-checklist.md).

## Deploying on the VPS

```bash
git clone <repo> uptime && cd uptime
cp .env.example .env    # set DOMAIN, APP_URL, POSTGRES_PASSWORD, SMTP_URL, …
docker compose up -d --build
```

Point the domain's DNS A/AAAA record to the VPS first and open ports 80 and 443; Caddy then gets the Let's Encrypt
certificate itself. Set `APP_SECRET` (e.g. `openssl rand -hex 32`) before the first start: it encrypts 2FA secrets.

| Service | What it does |
|---|---|
| `db` | Postgres 16, data in the `db-data` volume, not reachable from outside |
| `app` | applies pending migrations, then runs Next.js on port 3000 (internal), health check on `/api/health` |
| `worker` | checks, alerts, escalations, cleanup; starts once the app is healthy and finishes running checks on shutdown |
| `caddy` | HTTPS for `DOMAIN` and for customers' custom status page domains |

`app` and `worker` share one image (`uptime-app`), which runs as a non-root user. Logs are rotated
(5 × 10 MB per container). Status: `docker compose ps`; logs: `docker compose logs -f worker`.

**Updating:** `git pull && docker compose up -d --build` (new migrations run automatically).

## Deploying with Coolify

`docker-compose.coolify.yml` runs the same image under Coolify. Coolify's proxy handles domains and HTTPS,
so there's no Caddy and no published port.

1. In Coolify: **New resource → Public/Private Repository**, pick this repository, build pack
   **Docker Compose**, and set the Docker Compose location to `/docker-compose.coolify.yml`.
2. Under the `app` service, set its domain, e.g. `https://uptime.example.de`. It is routed to port 3000 and
   becomes `APP_URL`.
3. Under **Environment Variables**, fill in the required ones: `LEGAL_NAME`, `LEGAL_ADDRESS`, `LEGAL_EMAIL` and
   `SMTP_URL`. Every other setting from `.env.example` is listed there with its default. The database user and
   password and `APP_SECRET` are generated by Coolify and kept between deployments. Don't change `APP_SECRET`
   later, or users with 2FA can't log in.
4. Deploy. The app applies migrations on startup; the worker starts once the app is healthy.

Notes:
- **Custom status page domains:** Coolify's proxy can't issue certificates on demand the way Caddy does. Add each
  customer domain to the `app` service's domains in Coolify (comma-separated, e.g.
  `https://uptime.example.de,https://status.kunde.de`) and redeploy; Coolify then gets the certificate.
- **Backups:** set up scheduled backups of the `db` service's volume in Coolify, or use
  `pg_dump` as above (`docker exec <db container> pg_dump -U <user> uptime`).
- Ping monitors need ICMP from the container, which Docker's default settings allow.

**Backups:** back up the `db-data` volume, e.g. a nightly
`docker compose exec -T db pg_dump -U uptime uptime | gzip > backup.sql.gz` sent off the server
(e.g. to a Hetzner Storage Box).

## Roadmap

- Slow-response alerts, DNS record monitoring, UDP monitoring
- Domain (WHOIS/RDAP) expiry monitoring
- SSO (SAML/OIDC) and SCIM provisioning
- SMS/voice alerts (credit-based)
- Password-protected status pages
- Third-party service status monitoring (Statuspage APIs)
- Passkeys (WebAuthn)
- Usage-based extras (SMS credits), dunning emails beyond the first failed payment
- Monthly email reports, API endpoints for status pages and maintenance windows
