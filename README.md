# QR menu

A fast, calm mobile menu for restaurants in Georgia, filled from the restaurant's own POS export.
Guests scan a QR code and find a dish and its price in two taps, in Georgian, English or Russian.
Staff manage the menu from a phone and update it by uploading the POS's Excel or CSV export.

Erdinger Batumi is the first venue: `/erdinger-batumi`.

**Stack:** Astro 5 (server output) on Cloudflare Workers, D1 for data, R2 for photos and menu snapshots,
plain CSS with custom properties and a small dependency-free script on the guest page. Vitest and Playwright.

## Run it locally

```sh
npm ci
npm run db:migrate:local          # create the local D1 schema
npm run db:seed:local             # Erdinger Batumi's menu (seed/erdinger.json -> seed/seed.sql)
node scripts/create-owner.mjs you@example.com 'a-long-password' erdinger-batumi You > .wrangler/owner.sql
npx wrangler d1 execute DB --local --file=.wrangler/owner.sql
npm run build && npm run preview  # wrangler dev on http://127.0.0.1:8787
```

Open `http://127.0.0.1:8787/erdinger-batumi` for the guest menu and `/admin` (or "Restaurant sign-in" on `/`) to sign in.

In the admin: Menu (getting started, scans overview, menu health, every dish), Import, QR, Look (restaurant name, logo,
version and colour), and More (add a dish by hand, venue info, photos from a zip, prices table, Team, Your account).
A forgotten password is reset from the emailed link on "Forgot your password?" (when email is on, see Deploy), or
by an owner from Team; owners and staff change their own under Your account.
Add `?home=light|dark` to preview either look, `?layout=list|rounds` for the dish layout, and `?lang=ka|en|ru` to force a language.

## Tests

```sh
npm run check   # astro check + test types
npm test        # unit and fixture tests: price formats, variant merging, every validation rule, diff, apply, two-miss archive, rollback
npm run e2e     # Playwright on a phone viewport: guest flow, admin, import (builds, seeds and starts wrangler dev itself)
```

## Deploy

`.github/workflows/deploy.yml` tests every push and deploys `main` to Cloudflare. It needs two repository secrets
(Settings > Secrets and variables > Actions):

| Secret | What |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | API token with Workers Scripts: Edit, D1: Edit, Workers R2 Storage: Edit (and Zone Cache Purge if you use a custom domain) |
| `CLOUDFLARE_ACCOUNT_ID` | The account id from the Cloudflare dashboard |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Optional. The owner login. Without them the first deploy creates `owner@erdinger.ge` with a random password and shows it once in the job summary |
| `GOOGLE_PLACES_API_KEY` | Optional, added once for the whole platform; restaurants never see it. Shows a restaurant's Google rating and up to 5 Google reviews on the menu. A Google Cloud key with **Places API (New)** enabled and billing on; restrict the key to that API. Restaurants then just search for their place in Admin › More › Reviews, pick it and switch it on. Each guest who scrolls to the reviews is one Place Details call (1,000 free a month, then about $25 per 1,000) |
| `GOOGLE_VENUE_MONTHLY`, `GOOGLE_TOTAL_MONTHLY` | Optional Worker vars (`wrangler.jsonc` › vars or the dashboard). Google calls a month per restaurant (default 500) and for all restaurants together (default 1,000, Google's free tier). Past either, guests get a link to the reviews on Google instead |
| `RESEND_API_KEY` | Optional. Turns on forgot-password emails ([Resend](https://resend.com), free tier 3,000 emails a month). The deploy copies it into the Worker's secrets |
| `MAIL_FROM` | Optional. Sender, e.g. `Menu <menu@your-domain.ge>`. The domain must be verified in Resend. Without it the sender is `onboarding@resend.dev`, which Resend only delivers to the Resend account's own email address |

The workflow creates the `qr-menu` D1 database and `qr-menu-media` R2 bucket if missing, applies migrations,
seeds Erdinger only when the venue doesn't exist yet (so later deploys never overwrite imported data), deploys,
and prints the preview URL in the job summary.

Optional Worker secrets for a custom domain: `CF_PURGE_TOKEN` and `CF_ZONE_ID` (`npx wrangler secret put …`) let
publishing also purge the zone cache. On workers.dev the app purges its own Cache API entries.

## Control room

`/platform` is the platform owner's control room, separate from the restaurant admin: its own address, its own
sign-in (cookie `qm_pid`) and no link from any restaurant's screens. Only accounts with `users.is_platform = 1`
get in; the first deploy sets it for `ADMIN_EMAIL` (or `owner@erdinger.ge`), and only while nobody has it. A restaurant owner's password there reads as
wrong, so it doesn't reveal the page exists.

It lists every restaurant with its plan, paid-until date, QR scans this month and last change, and adds a new
restaurant with its owner's login (a first password is shown once). One restaurant's page saves the plan, payment
date, contact and notes, pauses or resumes its menu (guests then see "not available right now"), makes a new
password for its main owner, and opens its admin as the owner would see it, for support: a yellow bar there says so
and leads back. Every action is logged on that restaurant.

The web address (the end of the menu link) can be changed there too. Printed QR codes keep working because they
point to `/t/<code>`, and the old address forwards (301) to the new one (`venue_old_slugs`). Deleting a restaurant
needs its exact name typed; it removes every row it owns, its stored menu versions in R2 and the logins that belong
to no other restaurant. Deleting Erdinger Batumi brings it back as the seed menu on the next deploy.

`/platform/team` is where control room people change their own sign-in email and password (the same login as any
restaurant they run) and add or remove other control room people. A new person gets a first password shown once;
someone who already runs a restaurant keeps theirs. Removing someone signs them out at once; an account made only for
the control room is deleted, one that also runs a restaurant just loses the control room. Nobody can remove
themselves, so there is always at least one. Logged with an empty venue id (`platform.add`, `platform.remove`,
`platform.email`). While the `ADMIN_PASSWORD` secret is set, every deploy puts that password back on
`ADMIN_EMAIL`: delete the secret once you use your own password (keep it only as a way back in).

## Help page

`/help` is a short Georgian guide for restaurant staff (sign in, import, prices and sold out, dishes and photos, QR
codes, team), linked from Admin › More. Set the Worker var `SUPPORT_PHONE` (e.g. `+995 555 12 34 56`) to show a
WhatsApp support link on it.

## Backups

`.github/workflows/backup.yml` runs every night at 05:00 Georgia time and keeps a copy outside Cloudflare, in this
repository's Actions artifacts:

- **Database**: every night, kept 30 days. The run checks the copy opens and holds every restaurant.
- **Photos and menu history (R2)**: every Sunday and on a manual run, kept 15 days, once two more secrets exist:
  `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` (Cloudflare dashboard › R2 › Manage API tokens › Create token,
  "Object Read only" on `qr-menu-media`).

Cloudflare's own Time Travel also lets you rewind the database to any minute in the last 30 days (paid plan; 7 on free):
`npx wrangler d1 time-travel restore qr-menu-weur --timestamp=<when>`.

To restore from an artifact: download `database-<date>` from the run, `gunzip` it, then
`npx wrangler d1 execute <a new or emptied database> --remote --file=database-<date>.sql`. Photos go back with
`rclone copy media r2:qr-menu-media` (same rclone settings as the workflow).

## How importing works

1. The owner uploads `.xlsx` or `.csv`. An `.xlsx` is converted to CSV in the browser (`src/lib/xlsx.ts`).
2. On the first upload of a format they match columns (name, category, subcategory, price, size, POS ID,
   description, photo URL). The mapping is saved as an import profile and filled in next time.
3. Rows are normalised (`src/lib/import/normalize.ts`): prices like `12`, `12.50`, `12,50`, `12 ₾`, `GEL 12`;
   rows sharing a POS ID, or a name within a category, with different size labels become one dish with several prices.
4. Validation (`validate.ts`) blocks negative, non-numeric, over ₾100,000 prices and duplicates that can't be merged,
   and asks the owner to tick warnings: zero prices, an item count that drops by more than 30%, and more than 20% of
   rows without a POS ID (then matching is by name, and a rename in the POS will look like a new dish).
5. The preview shows what is added, changed (old → new price), missing, and photos kept. Nothing is written yet.
6. Apply runs one D1 batch (atomic), writes a snapshot of the result to R2, makes it current, and logs it.
   A dish is archived only after it is missing from two imports in a row.
7. Any earlier snapshot can be restored in one tap.

Field ownership: the POS owns names, prices and availability. The admin owns photos, descriptions, tags,
translations, order and visibility. An admin override of a POS value is stored separately and survives imports.

## Adding a POS adapter

Every source produces the same `MenuSnapshot` (`src/lib/import/types.ts`), so preview, diff, apply and rollback
never know where a menu came from.

1. Create `src/lib/import/adapters/<pos>.ts` exporting a `MenuAdapter<Input>`:
   `id`, `label`, `capabilities` (`stableIds`, `photos`, `incremental`) and `fetch(input) => Promise<MenuSnapshot>`.
   Map the POS's products to `SnapshotItem`s: `posId` from the POS's product id, prices in integer tetri,
   `categoryPath` root first. Put problems in `issues` rather than throwing, so the owner sees them all at once.
2. Call it from the import route, as `src/pages/api/admin/import/preview.ts` calls `fileAdapter`.
3. Add fixture tests next to `tests/unit/normalize.test.ts`.
4. Credentials for an API the restaurant authorises go in Worker secrets, never in the repo or the client.

A Poster API stub (product shape to snapshot) was removed in December 2026 while no restaurant has authorised an API
connection; it is in the git history (`src/lib/import/adapters/poster.ts`) if one does.

## Seed data

`seed/erdinger.json` holds Erdinger Batumi's full public menu (156 items in 39 categories, Georgian, English and
Russian) as published on its current online menu on 2 December 2026. Only names, descriptions, prices and the info
sheet were taken; no code, images or styling. Descriptions that were empty there are empty here. Known quirks copied
as published: "bottle 30 ml" for Erdinger Dunkel (the Georgian says 300 ml), and a few English names in lower case.
Replace it with the restaurant's own POS export through the importer.

## Layout

```
src/pages/[venue]/index.astro   guest menu (all views in one page, hash routing)
src/scripts/guest.js            guest behaviour: sheets, back gesture, language switch, search, scroll-spy
src/styles/                     guest base + one file per version (typeset, night, compass, plate, grid) + admin
src/pages/admin/                admin screens (mobile-first, server-rendered forms)
src/pages/api/admin/            import preview/apply/rollback, photo upload, logo, photo proxy
src/lib/import/                 the importer
src/lib/db/                     menu queries for guests and admin
src/middleware.ts               auth, Origin check, security headers, guest page cache
migrations/                     D1 schema
```
