# Decisions

Routine technical calls made while building, so they can be reviewed later.

## Data model
- **Added columns:** `items.available_override` (admin "sold out"/"back on"; NULL follows the POS),
  `item_translations.name_override` (admin override of a POS name, source language only) and
  `venues.menu_updated_at` (footer date). Also `sessions` and `login_attempts` tables for auth.
  These store the brief's "from POS / overridden" rule; nothing in the import behaviour changed.
- **Translation freshness:** a translation is served only if `reviewed = 1` and its `source_hash` matches the hash of
  the current source-language name and description. Saving a translation in the dish editor is the review.
- **Seed translations count as reviewed.** They are the restaurant's own published Georgian/English/Russian texts,
  not machine translations.
- **Seed items have no POS IDs.** The first import adopts them by name (category path, then a name unique across the
  menu) and records the POS IDs, so photos survive and later renames match by ID.
- **Price labels** are stored as one string from the POS and translated for display by a small word and unit list
  (`bottle`, `glass`, `ml`, `L`…), e.g. "glass 30 ml" → "ჭიქა 30 მლ" / "Бокал 30 мл".

## Importer
- D1 `batch()` is the transaction (it is atomic). The R2 snapshot is written after the batch commits, then the
  `is_current` pointer flips in a second batch; if that fails, the menu is correct and only the history entry is missing.
- A baseline snapshot of the seed menu is taken before the first import, so "roll back to before the first import" works.
- Rollback restores POS-owned fields (names, prices, availability, category) and keeps admin-owned ones (photos,
  descriptions, translations, tags, overrides), matching the field-authority rule.
- A dot or comma followed by exactly three digits is read as a thousands separator (`1.200` = 1200).
  More than two decimals is rejected as not a price.
- `.xlsx` numbers are rounded to 12 significant digits to undo binary float noise (1.8999999999 → 1.9).
- Column guessing reads English, Georgian and Russian headers; the owner always confirms.
- Photo URLs from a file are fetched through `/api/admin/photo-proxy` (signed-in only, images only, 10 MB cap,
  private addresses refused) because browsers can't read other sites' images into a canvas for resizing.

## Guest page
- One server-rendered page per venue holds every view (home, search, one list per section); hash routes switch
  views and the dish sheet, so the phone's back gesture closes the sheet and scroll is kept.
- All three languages ship in an inline JSON dictionary (~33 KB gzipped page in total) so switching language
  rewrites text in place without a reload. The row at the top of the screen is held in place across the switch,
  including after the other script's font file loads.
- Search is client-side across all three languages with Georgian/Cyrillic → Latin folding ("hinkali" finds ხინკალი).
- Fonts: Inter Tight (A), Manrope (B), Noto Sans (C), each with Noto Sans Georgian for Georgian and a tiny
  Lari-sign subset, split by unicode-range so a page only downloads the scripts it shows. FiraGO was considered for C
  but has no Georgian subset in fontsource.
- Owner accent colours are adjusted for 4.5:1 contrast against each version's background.
- Empty sections (Hookah, Sparkling wine) show as "soon" rather than disappearing, to match the restaurant's menu.

## Caching and security
- Guest HTML is cached with the Cache API per page × language × theme preview with our own
  stale-while-revalidate (fresh 60 s, stale up to 24 h), because workers.dev has no zone cache. Every admin write
  purges that venue's entries. `CF_PURGE_TOKEN`/`CF_ZONE_ID` add a zone purge for custom domains.
- Astro's own `checkOrigin` is off; the middleware checks `Origin` on every non-GET admin request instead, so the
  JSON API is covered too.
- CSP allows inline script and style because the guest page inlines both for speed (no extra requests).
- Passwords: PBKDF2-SHA256 at 100,000 iterations (the Workers maximum). Login is limited to 5 attempts per 15
  minutes per IP; every attempt counts. Sessions are random 256-bit tokens stored as SHA-256 hashes, HttpOnly cookie.
- `scan_events` stores venue, table, day and language only.
- Photos are resized in the browser to 400 px (square) and 800 px WebP; Safari can't encode WebP, so it uploads JPEG
  and the file is served with its real type. Keys are content hashes with one-year immutable caching.

## Deploy
- Deploys go through GitHub Actions because the build environment could not reach the Cloudflare API directly.
- The first deploy seeds Erdinger; later deploys skip the seed so imported data is never overwritten.
- Without `ADMIN_PASSWORD`, the first deploy creates an owner with a random password shown once in the job summary.

## Not built (by design, per the brief)
Spacem and Poster API connections (Poster adapter is a tested stub), ordering, payments, waiter call, guest accounts.

## D1 and R2 placed in Western Europe
The first deploy created D1 `qr-menu` in WNAM (North America) because no location hint was given. The app now uses `qr-menu-weur`, created by `scripts/ensure-d1.mjs` with `--location weur`, the D1 region closest to Georgia. The script never deletes a database; the unused `qr-menu` can be deleted by hand in the dashboard. The R2 bucket was created with the WEUR hint. `public/.assetsignore` keeps the server bundle out of the public assets, and the deploy step uses `pipefail` so a failed `wrangler deploy` fails the job.
