# NB Hub

One app for the NoBroker Loans team. The home screen is the hub's tile grid, and every NB app is a
module inside it, with one sign-in, one top bar, one notification bell and one shared Convex backend.
The original apps (Referrals, NB 360, CreateVE, Catalog, NB Live) keep running on their own until
each is migrated.

Stack: Next.js 15, Clerk (sign-in), Convex (data).

## Modules

| Module | Path | Status |
| --- | --- | --- |
| Bank Wall Kit | `/wallkit` | Built (new) |
| NB 360 (with VH360) | `/nb360` | Built |
| NB CreateVE | `/createve` | Built |
| NB Socials (part of CreateVE, own tile) | `/socials` | Built |
| NB Referrals (+ public form `/r/<id>`, `/refer`) | `/referrals` | Built |
| NB Catalog | `/catalog` | Built |
| NB Live | `/live` | Being rebuilt |

Add a module: one entry in `src/lib/modules.ts`, its id in `APP_IDS` (`convex/lib/roles.ts`) and its
pages under `src/app/<id>`. Tiles always form an even, centered grid of at most 3 per row
(1, 2, 3 in a row; 4 as 2x2; 5 as 3 + 2; 6 as 3x2; 7 as 3 + 3 + 1).

## Who sees what

- Anyone signed in with a `@nobroker.in` email sees the hub and the Bank Wall.
- Other modules open for people on the hub's people list who have that app ticked
  (**People and access**, `/admin/people`, hub admins only). Admins open everything.
- **Leadership approver** (Suraj, Adityaman): approves Wall Kit updates and, later, brand rules and email templates.
- **Approves referral payouts**: the NB 360 super admin.

## Bank Wall Kit

Banking notifications and updates everyone can see (rate changes, offers, policy and process changes,
new banks, announcements), plus team wins (rankings, milestones, achievements) from Banking Alliance,
CRM, Collections and BFA.

- **Post an update** (anyone on the people list): each waits for a leadership approver unless an approver posted it.
  Urgent updates can be pinned; an end date takes an update off the wall by itself.
- **Approvals**: approve and post, ask for changes (with a note), or reject. The author is notified in the bell.
- **Ask Branding for a graphic**: when the update goes live, a `wallkit.graphic_wanted` event is written for CreateVE.
- Every live update is written to the shared `events` feed, which NB 360 reads.
- **Team tasks**: the internal team's tasks, details and escalations; escalations alert leadership.
- **Office screen**: `/wallkit/screen?t=<WALLKIT_SCREEN_TOKEN>` shows the wall full-screen on a TV with no sign-in.

## NB 360

For VHs and the internal team (people with NB 360 ticked).

- **VH360** (`/nb360`): a VH's referral partners, milestones and payouts at a glance, plus the latest Bank Wall updates.
  The internal team (leadership, Branding, Operations, staff, payout super admin) sees every VH side by side and can open one.
- **Milestones**: each partner from 100 leads to paid out, with email status. VHs see only their own.
- **Feed**: every module's events (Bank Wall, Referrals, and later Catalog, CreateVE, Socials, Live). Events kept to one VH
  show only to that VH and the internal team.
- **Payout approvals**: paid-out stages wait for the super admin; approving emails the VH.
- **Email templates** and **Outbox**: Branding writes templates with `{{fields}}`, leadership approves them, and emails only
  go out from approved templates (held emails are released on approval). The outbox is shared by every module.
- Referrals sends milestones to `POST https://<deployment>.convex.site/referrals/milestone` with
  `Authorization: Bearer <REFERRALS_WEBHOOK_SECRET>` (same body as the separate NB 360 app).

## NB CreateVE and NB Socials

CreateVE (pronounced "Creative") is the Brand team's side of creative requests, rebuilt from
thegreatloanshark/nb-createVE with the same pages and rules: Approvals, Board, My tasks (with the Asana
tasksheet), request pages, the Create Engine chat (Prompts), the Studio, Templates, the Library and Settings.
Socials has its own hub tile at `/socials` (the Brand team only). Its styles are scoped under `.cv`.

What changed in the hub:
- **People**: CreateVE's team list is the hub's people list. A person's CreateVE role (Brand lead, Video,
  SMM & Graphics, Leadership, Internal, Admin) is set in CreateVE Settings, which also ticks NB CreateVE (and
  NB Socials for the Brand team). On first run, a hub admin becomes the first Brand lead.
- **Requesters** raise and follow requests in **NB 360 → Creative requests** (no separate API and no webhook).
  They hear about each stage in the hub bell and by email.
- **Bank Wall**: an update marked "Ask Branding for a graphic" raises a poster request (`wallkit_banking`)
  when it goes live, waiting for the Brand lead like any other.
- **Notices** go to the hub bell. **Emails** go through the shared outbox and are sent by Gmail once it is set up
  (CreateVE's emails used to wait unsent).

## NB Referrals

Rebuilt from the separate Referrals app (Supabase replaced by Convex tables in `convex/referrals/`).

- **Directory** (`/referrals/directory`, hub admins): VH, Team and Super Admin (with states) by DSA code and
  sign-in email. Adding someone gives them NB Referrals in the hub and a permanent link `/r/<14-char id>`. Paste
  the roster to import it; put the old app's QR id (`qr_slug`) in the last column to keep printed QRs on the same
  person. The roster file from the old repo holds personal data and is not in this repo.
- **Public form**: `/r/<id>` records the click and opens `/refer`, the partner form (no sign-in). Duplicates by
  mobile (Duplicate, not payable) or email (Maybe Duplicate) are labelled, as before.
- **Workspace**: Overview (stage counts, link, QR), My / All referrals (filters, India map for Super Admins,
  CSV, details), Creative Studio (the same 10 canvas flyers; each download gets its own QR `?f=<flyer>`),
  Profile, and Partner Usage (hub admins and Super Admins marked as usage viewers).
- **Stages**: Operations (people with payout super admin), hub admins, or the Google Sheet change a lead's
  stage, first file and payout, with the old rules (payout needs Business Started, ₹30 lakh+, Paid on FastPay;
  Existing Partner and Duplicate are never paid). Onboarded, first business, paid out and a VH's 100th lead
  go straight to NB 360 milestones.
- **Google Sheet**: `POST https://<deployment>.convex.site/referrals/sheet-sync` with header
  `x-sync-secret: <SHEET_SYNC_SECRET>` and the old actions (`pull`, `ack`, `update`, `snapshot`,
  `directory_sync`). Lead ids are now Convex ids, and `snapshot` pages with `cursor` instead of `offset`, so the
  Apps Script needs its URL, id check and paging changed before it points here.
- Not carried over: the old signed `?ref=` tokens and compact `/r/` links (only permanent link ids), Clerk
  "last signed in" (Partner Usage uses the last portal open), and the PDF report (use Print / PDF).

## NB Catalog

The catalog's own pages (NoBroker / 3rd Party with Codes and Payouts, PDF downloads, Vehicle Loans, Refer & Earn,
change log) are served from `public/catalog-app/` and shown inside the hub frame at `/catalog`. What changed:

- **Data**: Convex instead of Supabase (`convex/catalog/`). The pages call `/catalog-app/api/*` (Next routes) that
  read Convex as the signed-in person. Only people with NB Catalog in the hub get the catalog.
- **Sign-in**: the hub's sign-in. `public/catalog-app/clerk-signin.js` is a small stand-in for the old Clerk script.
- **Change log**: append-only `catalogChanges` with a SHA-256 hash chain, written on every sync. Summary since the
  last download for everyone; the full log, the locked PDF (`src/server/catalog/change-log-pdf.ts`, pdfkit) and
  report verification for people marked "Opens the full catalog change log" under People and access.
- **Sync from the BA sheet**: `POST https://<deployment>.convex.site/catalog/sync`, header
  `x-sync-secret: <CATALOG_SYNC_SECRET>`: `{action:"upsert", products:[{id, sourceRow, row}]}` (500 per call), then
  `{action:"finish", keepIds:[…all ids], metadata}`; `{action:"classes", rows:[{name, category}]}` for the Bank
  Category tab. The Apps Script `syncCatalog` needs to call this instead of Supabase.
- **New banks**: after the first full sync, a bank that appears for the first time goes to the NB 360 feed and
  raises a CreateVE graphic request (Branding approves it).
- **Refer & Earn**: the VH profile comes from the referral directory (no OTP demo).

## Set up

1. **Convex**: create a project (e.g. `nb-hub`) and run `npx convex dev` locally. For Vercel, create a production
   deploy key and set it as `CONVEX_DEPLOY_KEY`; the build (`npm run build:vercel`) deploys Convex and sets
   `NEXT_PUBLIC_CONVEX_URL`.
2. **Clerk**: create one application for the hub (Google sign-in; restrict to the NoBroker domain if you can).
   Add a JWT template named `convex` (Clerk's Convex preset). In Convex, set
   `CLERK_JWT_ISSUER_DOMAIN` to the template's issuer. In Vercel, set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   and `CLERK_SECRET_KEY`.
3. **First admin**: in Convex set `HUB_ADMIN_EMAILS` (comma-separated). Sign in with that email and confirm your
   name; then add everyone else under People and access.
4. **Office screen** (optional): set `WALLKIT_SCREEN_TOKEN` in Convex to a long random string, and open
   `/wallkit/screen?t=<that string>` on the office TV.
5. **NB 360**: set `REFERRALS_WEBHOOK_SECRET` (shared with NB Referrals). For Gmail sending, set `GMAIL_SENDER`,
   optional `GMAIL_SENDER_NAME`, `GOOGLE_SA_EMAIL` and `GOOGLE_SA_PRIVATE_KEY` (a Workspace service account with
   domain-wide delegation for `https://www.googleapis.com/auth/gmail.send`). Until then, emails wait in the outbox.
6. **CreateVE**: `HUB_APP_URL` (the hub's address, for links in emails and the Asana return), and as in CreateVE:
   `ASANA_ACCESS_TOKEN`, `ASANA_PROJECT_GID`, `ASANA_WORKSPACE_GID`, `ASANA_SECTION_GID`, `ASANA_CLIENT_ID`,
   `ASANA_CLIENT_SECRET` (redirect URL `https://<deployment>.convex.site/asana/callback`), and
   `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` for the Create Engine chat and studio. Each feature stays off until set.
7. **Referrals**: `SHEET_SYNC_SECRET` (32+ characters) for the Google Sheet. Then import the directory.
8. **Catalog**: `CATALOG_SYNC_SECRET` (32+ characters) for the BA sheet sync.
9. **Analytics** (optional): `NEXT_PUBLIC_GTM_ID`.
10. **Vercel**: the project's framework preset must be **Next.js** (`vercel.json` sets it).

## Other NB apps

`public/apps.json`, `public/nb-bar.js` and `public/icons.js` are still served at the same addresses, so the
separate apps that show the NB bar keep working until they are migrated.

## Local checks

```bash
npm ci
npm test          # unit tests and Convex function tests (convex-test)
npm run typecheck
npm run build
```

`node scripts/convex-api.mjs` refreshes `convex/_generated/api.d.ts` without a Convex login (for type checks);
`npx convex dev` regenerates it properly.
