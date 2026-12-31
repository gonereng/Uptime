# Go-live checklist

Work through this on the real server before you open sign-ups. Each line says what to do, then → what must happen.

- **[M]** = must pass before going live. The rest should pass, but can follow in the first week.
- Paths are relative to your domain, e.g. `/dashboard` is `https://uptime.example.de/dashboard`.
- Write the date and any problem next to the line. A test you skipped is not a test that passed.

**Time:** plan about a day, plus waiting time for DNS, the lawyer and Stripe's account review.

## What you need

- Three email inboxes at different providers (e.g. Gmail, Outlook, one German provider such as GMX), called **A**, **B** and **C** below
- A **test page you can switch off**, e.g. a small nginx app in Coolify with its own domain. It must not be the monitoring app itself
- An authenticator app, a phone, a private browser window
- A Stripe account in **test mode**, if you charge from day one
- Database access: open the terminal of the `db` container in Coolify and run `psql -U "$POSTGRES_USER" uptime`

---

## 0. Decide or fix first

These came up while reading the code and settings for this list. They are not tests; sort them out before you start.

- [ ] **[M] 30-second checks.** The Business plan advertises checks every 30 s, but `MIN_INTERVAL_SEC` defaults to 60 and overrides it, so customers would only get 60 s. Set `MIN_INTERVAL_SEC=30` in Coolify. Other plans keep their own minimum.
- [ ] **[M] Sender address.** `MAIL_FROM` defaults to `alerts@example.de`. Set it to an address on your own domain.
- [ ] **[M] "0 transfers to third countries".** The landing page says this, but the subprocessor list names Stripe with processing in the USA. Slack, Discord or PagerDuty alerts can also leave the EU. Reword the claim or have the lawyer confirm it.
- [ ] **[M] Hosting claim.** The site says "servers in Germany" everywhere. Confirm that the VPS, the backups and the mail provider match what the site and the subprocessor list say.
- [ ] **[M] Cookies in the privacy policy.** It lists a session and a language cookie. The app also sets a `theme` cookie (light/dark) and a short-lived one during 2FA login. Add both.
- [ ] **[M] Governing law.** The terms, the privacy policy and the imprint are templates for a company in Germany. If your company is based elsewhere, e.g. in Luxembourg, tell the lawyer, because the wording must change.
- [ ] **Landing page switch.** `LANDING_PAGE=false` has no effect under Coolify, because `docker-compose.coolify.yml` doesn't pass it on. Only relevant if you want to hide the landing page.
- [ ] **Browser icon.** The app has no favicon yet.

---

## 1. Server and deployment

- [ ] **[M] 1.1** Open `/api/health` → `{"ok":true,"db":true,"worker":true}`
- [ ] **[M] 1.2** Open the site with `http://` → redirects to `https://`, valid certificate, no browser warning
- [ ] **[M] 1.3** In Coolify, `db`, `app` and `worker` are all healthy
- [ ] **[M] 1.4** `APP_URL` is your real `https://` address → the links in emails (section 2) point there
- [ ] **[M] 1.5** From another computer, try the database: `nc -vz <server-ip> 5432` → no connection
- [ ] **[M] 1.6** Save a copy of `APP_SECRET` in your password manager → without it, users with 2FA can't log in after a restore
- [ ] **[M] 1.7** Reboot the server → everything comes back by itself, `/api/health` is OK, monitors keep checking
- [ ] **[M] 1.8** Redeploy from Coolify → accounts, monitors and 2FA logins still work
- [ ] **1.9** Stop only the `worker` for 2 minutes → `/api/health` returns 503 and the dashboard shows a red banner. Start it → both recover

### Backups

- [ ] **[M] 1.10** Automatic daily backups run and are stored **off** the server
- [ ] **[M] 1.11** Restore a backup into a separate, empty database → users and monitors are there. A backup you never restored doesn't count

### Who monitors the monitor

- [ ] **[M] 1.12** Create a check at a provider **elsewhere** (e.g. healthchecks.io), put its URL in `WATCHDOG_URL`, then stop the `worker` → that provider alerts you

---

## 2. Email

Email carries sign-up, password resets and alerts, so nothing else works without it.

- [ ] **[M] 2.1** The worker log shows `[mail] SMTP connection OK` after start
- [ ] **[M] 2.2** SPF, DKIM and DMARC are set for the sender domain. Send a message to a mail-tester.com address (e.g. by inviting it to your team) → 9/10 or better
- [ ] **[M] 2.3** Emails reach A, B and C in the **inbox**, not spam
- [ ] **[M] 2.4** Sender name and address are right, and umlauts (ä, ö, ü, ß) are readable
- [ ] **2.5** Set a wrong SMTP password in Coolify, redeploy, trigger an email → the error is in the worker log. Fix the password and redeploy → the email still arrives, because failed emails are retried after 2 minutes, then at growing intervals

---

## 3. Accounts and login

- [ ] **[M] 3.1** Register with A → confirmation email arrives within a minute, the link confirms the account
- [ ] **[M] 3.2** Click the same link again → a clear message, no error page
- [ ] **[M] 3.3** Register without ticking the legal checkbox, and with a password shorter than 10 characters → both refused
- [ ] **[M] 3.4** Log in with a wrong password → generic error. Keep trying → login is blocked for a while
- [ ] **[M] 3.5** "Forgot password" → email arrives, the new password works, the old one doesn't, other browsers are logged out, a "password changed" email arrives
- [ ] **[M] 3.6** "Forgot password" with an unknown address → same answer as for a known one
- [ ] **[M] 3.7** Turn on 2FA → login asks for a code; a wrong code is refused
- [ ] **[M] 3.8** Log in with a recovery code → works once, not a second time
- [ ] **3.9** Reset the password of an account with 2FA → the code is still required
- [ ] **3.10** Change the email address → confirmation goes to the new address, a notice to the old one
- [ ] **[M] 3.11** Log out, then press the browser's back button and reload → login page, no data

---

## 4. Monitoring

This is the product. Use your test page, a 60 s interval and an email channel.

- [ ] **[M] 4.1** Create an HTTP monitor → "Online" within about a minute, response time appears
- [ ] **[M] 4.2** Switch the test page off → "Down" within about 2 minutes (next check, then 2 retries 20 s apart), **one** alert arrives
- [ ] **[M] 4.3** Leave it off for 10 minutes → no further alerts from the monitor's own channels
- [ ] **[M] 4.4** Switch it back on → "Online", recovery message with the right downtime duration
- [ ] **[M] 4.5** Stop the page for under 20 seconds → no alert
- [ ] **[M] 4.6** Test every monitor type once, up **and** down:

  | Type | How to make it fail | Up | Down |
  |---|---|---|---|
  | HTTP | Switch the page off, or return status 500 | [ ] | [ ] |
  | Keyword | Remove the word from the page | [ ] | [ ] |
  | Ping | Ping an unused address | [ ] | [ ] |
  | Port | Use a closed port | [ ] | [ ] |
  | SSL | Use `expired.badssl.com` | [ ] | [ ] |
  | Heartbeat | Call the URL with `curl`, then stop calling it | [ ] | [ ] |

- [ ] **[M] 4.7** Create monitors for `http://127.0.0.1`, `http://10.0.0.1`, `http://169.254.169.254` and `http://db:5432` → every one refused or fails with "not allowed" / "private address". Nobody may look into your server through a monitor
- [ ] **[M] 4.8** Pause a monitor and switch the page off → no alert. Resume → checks continue
- [ ] **4.9** Plan a maintenance window for now, switch the page off → no alert, not counted as downtime
- [ ] **4.10** Block outgoing traffic on the server for 2 minutes → no wave of false alarms; the dashboard shows a banner
- [ ] **[M] 4.11** Run 10 or more real websites for **at least 3 days** → no false alarms, uptime figures are plausible

---

## 5. Alert channels

Use the "send test" button, then trigger **one real outage and recovery**, because those messages are built differently. None of these has been tested against the real services yet.

| Channel | Must | Test | Down | Recovery |
|---|---|---|---|---|
| Email | [M] | [ ] | [ ] | [ ] |
| Slack | [M] | [ ] | [ ] | [ ] |
| Microsoft Teams | [M] | [ ] | [ ] | [ ] |
| Telegram | [M] | [ ] | [ ] | [ ] |
| Webhook | [M] | [ ] | [ ] | [ ] |
| Discord | | [ ] | [ ] | [ ] |
| Google Chat | | [ ] | [ ] | [ ] |
| Mattermost | | [ ] | [ ] | [ ] |
| Matrix | | [ ] | [ ] | [ ] |
| ntfy | | [ ] | [ ] | [ ] |
| Pushover | | [ ] | [ ] | [ ] |
| Gotify | | [ ] | [ ] | [ ] |
| PagerDuty (alert closes itself) | | [ ] | [ ] | [ ] |
| Opsgenie (alert closes itself) | | [ ] | [ ] | [ ] |

- [ ] **[M] 5.1** The landing page advertises all 14 channels. Test the others too, or take the untested ones off the page
- [ ] **5.2** Enter a wrong webhook address and send a test → an understandable error

---

## 6. Status pages

- [ ] **[M] 6.1** Create a page and open `/s/<name>` in a private window → visible without login, monitor addresses are **not** shown
- [ ] **[M] 6.2** Switch the test page off → the status page shows the outage
- [ ] **[M] 6.3** Subscribe with B → confirmation email. **Before** confirming, publish an incident → B gets nothing. Confirm, post an update → B gets it
- [ ] **[M] 6.4** The unsubscribe link in the email works, and B gets nothing afterwards
- [ ] **[M] 6.5** Custom domain: set the DNS record, enter the domain, add it to the `app` service in Coolify and redeploy → page opens with a valid certificate
- [ ] **[M] 6.6** Decide how you handle 6.5 for customers. Under Coolify, **you** add every customer domain by hand, while the FAQ says "we take care of the certificate"
- [ ] **[M] 6.7** On that custom domain, open `/dashboard` and `/login` → both send you to your main domain
- [ ] **6.8** Logo, accent colour, hidden branding, German and English look right

---

## 7. Teams and permissions

- [ ] **[M] 7.1** Invite B as editor and C as viewer → both can join through the email link
- [ ] **[M] 7.2** Open an invitation for B while logged in as C → refused
- [ ] **[M] 7.3** Check each role:

  | | Viewer | Editor | Admin | Owner |
  |---|---|---|---|---|
  | See monitors | yes | yes | yes | yes |
  | Create, change, delete monitors | no | yes | yes | yes |
  | Invite people, API keys, audit log | no | no | yes | yes |
  | Billing, delete the organization | no | no | no | yes |

- [ ] **[M] 7.4** **Separation between customers:** log in with an account from a *different* organization and open addresses copied from the first, e.g. `/dashboard/monitors/<id>`, `/dashboard/status-pages/<id>`, `/dashboard/incidents/<id>` → always "not found"
- [ ] **[M] 7.5** Remove C from the team while C is logged in → C loses access on the next click
- [ ] **7.6** The last owner tries to leave → refused

---

## 8. Business features

- [ ] **[M] 8.1** On-call schedule with A and B → the right person is shown as on call now, handover times are right for your time zone
- [ ] **[M] 8.2** Escalation policy: level 1 = A, level 2 = B after 5 minutes. Trigger an outage and don't react → A is alerted first, B after 5 minutes
- [ ] **[M] 8.3** Repeat, and click "Acknowledge" in A's message → B is **not** alerted
- [ ] **8.4** Incident: severity, assignee, comment, postmortem, Markdown export
- [ ] **8.5** Reports: numbers match your test outages, the CSV opens correctly in Excel, umlauts included
- [ ] **[M] 8.6** API, with a read-only key:

  ```bash
  curl -i -H "Authorization: Bearer uk_…" https://<domain>/api/v1/monitors           # → 200
  curl -i -X POST -H "Authorization: Bearer uk_…" -H "Content-Type: application/json" \
    -d '{"name":"x","type":"http","url":"https://example.com","interval_sec":60}' \
    https://<domain>/api/v1/monitors                                                 # → refused
  curl -i https://<domain>/api/v1/monitors                                           # → 401
  ```

- [ ] **[M] 8.7** Revoke the key → it stops working at once
- [ ] **8.8** Require 2FA for the organization → members without it are sent to the setup page

---

## 9. Billing

Skip this section if you start without `STRIPE_SECRET_KEY`. In that case every organization gets all features, limited only by the `MAX_*` settings, and the prices are hidden.

**In Stripe test mode**

- [ ] **[M] 9.1** The landing page and the billing page show the right prices, monthly and yearly, with the right VAT note
- [ ] **[M] 9.2** A new account has a 14-day trial of Business
- [ ] **[M] 9.3** Buy Team with card `4242 4242 4242 4242` → plan changes within a minute, invoice is available
- [ ] **[M] 9.4** In Stripe, all webhook deliveries show 200
- [ ] **[M] 9.5** Card `4000 0025 0000 3155` (3-D Secure) → works after the extra confirmation
- [ ] **[M] 9.6** Card `4000 0000 0000 0002` (declined) → clear error, no plan
- [ ] **[M] 9.7** Upgrade, downgrade and cancel in the customer portal → the app follows. A cancelled plan runs until the end of the period
- [ ] **[M] 9.8** End a trial early and wait up to 10 minutes:

  ```sql
  update orgs set trial_ends_at = now() - interval '1 day' where name = '<test organization>';
  ```

  → plan is Free, intervals go up to 5 minutes, monitors beyond 10 are **paused, not deleted**. Upgrade → they resume
- [ ] **[M] 9.9** Payment failure: as a paying customer, switch to card `4000 0000 0000 0341` in the customer portal, then let the renewal fail (e.g. with a Stripe test clock) → the owner gets an email
- [ ] **[M] 9.10** An invoice has your company data, the customer's address, their VAT ID and the right VAT. Check a customer in your country, an EU business with a VAT ID, and one outside the EU. Show them to your tax adviser
- [ ] **[M] 9.11** Delete an organization with a subscription → the subscription in Stripe is cancelled

**Switching to live mode**

- [ ] **[M] 9.12** **Before** you change the key, delete all organizations that went through a test checkout. Their Stripe customer numbers don't exist in live mode and would break billing
- [ ] **[M] 9.13** Set the live secret key, the live webhook secret and all six live price IDs. Test and live values are different for each of them
- [ ] **[M] 9.14** Buy the cheapest plan with your own card, check the invoice, then refund and cancel it

---

## 10. Legal and privacy

- [ ] **[M] 10.1** `/impressum`, `/datenschutz`, `/avv`, `/subprocessors` and `/agb` show your real data and no placeholders
- [ ] **[M] 10.2** A lawyer has reviewed all five, including the points in section 0. Only then set `LEGAL_REVIEWED=true`
- [ ] **[M] 10.3** The subprocessor list names every provider you use: hosting, mail, Stripe, backup storage
- [ ] **[M] 10.4** You have signed data processing agreements with those providers
- [ ] **[M] 10.5** Open the landing page, the login and a status page with the browser's network tab open → requests go to your own domain only
- [ ] **[M] 10.6** Export your data in the settings → the file has your data and nobody else's
- [ ] **[M] 10.7** Delete an account → login no longer works, its status page is gone
- [ ] **10.8** You have a plan for a data breach: who decides, who reports it. The deadline is 72 hours

---

## 11. Look and feel

Do this on a real iPhone and a real Android phone as well as in Chrome, Firefox and Safari.

- [ ] **[M] 11.1** Landing page: every link and button works, nothing scrolls sideways
- [ ] **[M] 11.2** Every dashboard page on a phone → readable, buttons reachable, menu opens and closes
- [ ] **[M] 11.3** Register and create a monitor using only the phone
- [ ] **11.4** Light and dark theme, German and English → no unreadable or untranslated text
- [ ] **11.5** An unknown address such as `/abc` → a proper "not found" page
- [ ] **[M] 11.6** Ask someone who doesn't know the app to sign up and set up a monitor. Watch without helping, and note where they get stuck

---

## 12. Going live

- [ ] **[M] 12.1** Every **[M]** line above is ticked
- [ ] **[M] 12.2** Test accounts, test organizations and test status pages are deleted. The demo data (`npm run seed:demo`) was never loaded on this server
- [ ] **[M] 12.3** `REQUIRE_EMAIL_VERIFICATION=true` and `ALLOW_PRIVATE_TARGETS=false`
- [ ] **[M] 12.4** Someone reads the `LEGAL_EMAIL` inbox every day
- [ ] **[M] 12.5** You know how to go back: Coolify → earlier deployment → redeploy. Take a backup before every update, because database changes are not undone
- [ ] **12.6** Start with 5 to 10 friendly customers for two weeks. `ALLOW_SIGNUP=false` closes sign-ups again; it also stops invited people from registering

### First week, every day

- [ ] `/api/health` is OK and all containers are healthy
- [ ] Worker log: no repeated errors, no failed emails
- [ ] Stripe: no failed webhooks
- [ ] Disk space and memory are stable, and last night's backup exists

---

**Tested by:** ____________  **Date:** ____________  **Version (git commit):** ____________
