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
- (Retired 4 Dec 2026, see Code review below: only the light and dark looks remain, in Noto Sans/Serif and Oswald.)
- Fonts: Inter Tight (A), Manrope (B), Noto Sans (C), each with Noto Sans Georgian for Georgian and a tiny
  Lari-sign subset, split by unicode-range so a page only downloads the scripts it shows. FiraGO was considered for C
  but has no Georgian subset in fontsource.
- Black plate (D, added 2 Dec 2026 after a review of award-winning restaurant sites): Erdinger's photos are dishes cut
  out on pure black, so this version uses #000 as the page colour and shows photos uncropped (`object-fit: contain`),
  which makes them float without a box. Names and prices are set in Noto Serif with Noto Serif Georgian (fontsource
  variable files, OFL); body text stays Noto Sans. The home screen opens on one dish: the priciest one with a photo in
  the first section, picked on the server so it costs no script.
- Plate grid (E, same review): every dish in a section list is a square tile, two to a row. A dish with a photo shows
  it (black behind it, so cut-outs sit on black); one without shows the accent colour with its name, so the grid never
  has grey placeholder boxes. Search results stay a plain list. Golos Text for Latin and Cyrillic, Noto Sans Georgian
  for Georgian.
- Owner accent colours are adjusted for 4.5:1 contrast against each version's background.
- Empty sections (Hookah, Sparkling wine) show as "soon" rather than disappearing, to match the restaurant's menu.

## Caching and security
- Guest HTML is cached with the Cache API per page × language × theme preview with our own
  stale-while-revalidate (fresh 60 s, stale up to 24 h), because workers.dev has no zone cache. Every admin write
  purges that venue's entries. `CF_PURGE_TOKEN`/`CF_ZONE_ID` add a zone purge for custom domains.
- Astro's own `checkOrigin` is off; the middleware checks `Origin` on every non-GET admin request instead, so the
  JSON API is covered too.
- CSP allows inline script and style (the menu's data block, admin pages). Since 4 Dec 2026 the guest page's styles and
  script are versioned files under `/assets/`, cached for a year (see Code review below).
- Passwords: PBKDF2-SHA256 at 100,000 iterations (the Workers maximum). Login is limited to 5 attempts per 15
  minutes per IP; every attempt counts. Sessions are random 256-bit tokens stored as SHA-256 hashes, HttpOnly cookie.
- `scan_events` stores venue, table, day and language only.
- Photos are resized in the browser to 400 px (square) and 800 px WebP; Safari can't encode WebP, so it uploads JPEG
  and the file is served with its real type. Keys are content hashes with one-year immutable caching.

## Name, logo and password recovery
- **Name and logo live together under Look,** with a preview on each version's background. The logo is resized in the
  browser to 512 px on its longest side, never cropped (wordmarks are wide), and keeps transparency (WebP, or PNG where
  the browser can't make WebP). Its size is stored so the page doesn't jump while it loads.
- **"The logo already shows the name"** shows the logo alone (the name stays as its alt text and page title).
  **White backing** puts a plate behind a dark logo on the dark version. The guest markup is one component
  (`VenueBrand.astro`) styled only by `guest-brand.css`, so a redesign can restyle it without touching data.
- **Forgot password uses Resend** over plain `fetch` (works on Workers, free tier, no SDK). Links are single use, valid
  60 minutes, only the newest one works, only a SHA-256 of the token is stored, and using one signs the person out
  everywhere. The page answers the same for unknown emails and sends after the response, so it can't find accounts.
  Requests share the sign-in rate limit table (5 per 15 minutes per IP). Without a key the page says email is off and
  points to an owner, and the owner reset in Team keeps working either way.
- The reset page sends `Referrer-Policy: same-origin` so the token never reaches another site; `no-referrer` would make
  the browser send `Origin: null` and fail our own origin check on the form.

## Deploy
- Deploys go through GitHub Actions because the build environment could not reach the Cloudflare API directly.
- The first deploy seeds Erdinger; later deploys skip the seed so imported data is never overwritten.
- Without `ADMIN_PASSWORD`, the first deploy creates an owner with a random password shown once in the job summary.

## Admin tools (December 2026 UX pass)
- **Dishes added by hand** use the existing `items.source = 'admin'` with no POS ID; no schema change. (An admin
  row that already carries a POS ID is still matched by imports, so nothing adopted earlier gets duplicated.) The importer never adopts
  them (they are left out of POS-ID and name matching, so a POS dish with the same name is added beside the manual one
  and the owner hides whichever they don't want), never counts them as missing, and a rollback leaves a manual dish
  that still exists as it is today. Their prices are the owner's own and are edited directly (no POS value to
  override); they are saved in the same batch as the rest of the dish. Removing one asks for a tick and archives it.
- **Passwords without email:** a user changes their own password by entering the current one (their other sessions
  end, this one stays); an owner sets a new password for a teammate from Team (all the teammate's sessions end). That
  is refused when the teammate also belongs to a venue this owner doesn't own, because accounts are shared across
  venues. Co-owners can reset each other, since they can already remove each other from the team. Wrong guesses at
  the current password count against the same per-IP limit as sign-in. No email provider was added; that needs an
  account and costs money.
- **Scans overview** reads `scan_events` (venue, table, day, language) for the last 14 Georgian days and the 14 before.
- **Getting started** is derived from data (applied imports or manual dishes, photo share ≥ 25%, venue info, a look
  or logo saved, a table code that has been scanned), so it needs no stored state.
- **Admin layout:** phone keeps the bottom bar; from 960 px the same nav becomes a left sidebar. Dark mode follows the
  device. No webfonts in the admin.
- **Guest inline script and CSS are minified at build time** by a small Vite plugin in `astro.config.mjs` (esbuild),
  so the sources keep their comments while the page stays small.
- **Front page `/`** explains the product and holds the only "Restaurant sign-in" entry; guest menus never link to the admin.

## Not built (by design, per the brief)
Spacem and Poster API connections (the Poster stub was removed; it is in git history), ordering, payments, waiter call, guest accounts.

## D1 and R2 placed in Western Europe
The first deploy created D1 `qr-menu` in WNAM (North America) because no location hint was given. The app now uses `qr-menu-weur`, created by `scripts/ensure-d1.mjs` with `--location weur`, the D1 region closest to Georgia. The script never deletes a database; the unused `qr-menu` can be deleted by hand in the dashboard. The R2 bucket was created with the WEUR hint. `public/.assetsignore` keeps the server bundle out of the public assets, and the deploy step uses `pipefail` so a failed `wrangler deploy` fails the job.

## Sizes and removing dishes (December 2026)
- **Removing works for every dish.** `items.removed_at` marks a dish the owner removed (it is also archived). An import
  that still has it matches it as usual but leaves it off the menu and lists it in the preview as "you removed these";
  a rollback skips it. Removed dishes are listed at /admin/removed and can be put back. Nothing is deleted.
- **Sizes have an owner side.** `item_prices` gains `source` (`pos`/`admin`), `label_override` and `is_visible`.
  The POS still owns a POS size's label and price; the owner owns its display label, price override and whether it
  shows, and any size they add. Imports remove only POS sizes that left the file. When the POS starts sending a label
  the owner had added, the POS size takes it over and the owner's price stays as an override, so guests see no change.
  A dish whose sizes are all hidden is not shown to guests.
- **Size presets** (src/lib/sizes.ts) are English labels built from words and units the guest page already
  translates, so a preset shows in Georgian and Russian without anyone typing a translation. Sets ("glass + bottle",
  "0.33 + 0.4 + 0.5 L") fill several rows in one tap. Size labels typed in Georgian or Russian are now recognised too
  ("ბოთლი" shows as "Bottle"), units can be written without a space ("500ml"), and Russian gets a decimal comma.
  Wine glass 150 ml and bottle 0.75 L, beer 0.3/0.33/0.4/0.5 L, spirits 50 ml, khinkali per piece, food by
  weight in grams and pizza/khachapuri small/medium/large follow common Georgian menu practice.
- **Sizes in dish names.** When the size column is empty, the importer reads a size off the end of the name
  ("Saperavi glass", "Kindzmarauli (ბოთლი)", "Erdinger 0.5", "Khinkali 5 pcs"), but only joins rows when at least two
  rows in the same category then share a name, so a lone "Borjomi 0.5" keeps its POS name. This is shown in the
  preview without needing a tick. A venue whose earlier imports made "Saperavi glass" and "Saperavi bottle" separate
  dishes will see them become one dish; the second one is reported missing and archived after two imports.

## Reviews, allergens, calories and waiter calls (3 Dec 2026)

Giorgi picked these from the options board (https://claude.ai/artifact/PuxvcXTCqkFvYJneR7fGWt): R1+R4, A2+A3, W2, plus calories.
- **All three are off until the owner turns them on** (Admin › More › Reviews), stored in
  `venues.features_json`. The allergy filter appears by itself once any dish has its allergens checked.
- **Reviews.** A "How was your visit?" card sits under the sections on the first screen and a "Rate your visit" row in
  the info sheet. Stars are saved on the tap. 1 to 3 stars ask for a private note (and optional contact) to the
  manager; 4 and 5 ask to post on Google. The low-star form still carries a small Google link, because Google's
  policy forbids offering the review link only to happy guests. Nothing identifies the guest: no IP or device id is
  stored; a per-review key in the guest's session lets them add the note, and a cap of 500 ratings a day per venue
  limits abuse.
- **Allergens** are the 14 EU major allergens, ticked per dish by the owner. A dish nobody checked is never shown as
  safe: the dish card says "Allergens not listed" and the filter marks it as unknown, not as fine. "Checked, none" is
  stored separately from "not checked". Imports never touch allergens or calories.
- **Calories** are one whole number per dish (kcal per portion, 0 to 10,000), shown in the dish card.
- **Waiter calls** were built here and **removed on 4 Dec 2026** at Giorgi's request: no guest bar, no Admin › Waiter
  calls page, no staff link. Table QR codes still count scans and now open the plain menu (no `?t=`). The
  `waiter_calls` table stays in the database untouched (no migration), and an old `waiter` setting in
  `venues.features_json` is ignored and dropped the next time the owner saves Reviews.

## Round photos dish lists and Google reviews (4 Dec 2026)

Giorgi sent screenshots of another QR menu (round dish photos alternating sides, three dishes per group, "(N) More",
Google reviews at the bottom) and asked for the style and Google reviews, brand-neutral so it sells to other venues.
- **Round photos is a choice, not a replacement** (Admin › Look › Dish lists, `home_json.layout`, default `list`).
  Each group of a section (or the section's own dishes) is one block: a round photo (category photo, else first dish
  photo, else a plate drawing) on alternating sides, the group heading, its first 3 dishes on dotted rows and an
  "N more" button that opens the rest in place. Sub-groups stay as small headings. Section buttons get small round
  photos. Descriptions and thumbnails are left to the dish card. Search, allergy filter, dish card, sizes, waiter bar
  and the light/dark look work unchanged. `?layout=rounds|list` previews either.
- **Watermark** (`home_json.watermark`): the venue's own uploaded logo, faint and large, behind the menu pages. No
  brand is built in.
- **Google reviews** come from the Places API (New), Place Details with `rating,userRatingCount,googleMapsUri,reviews`.
  Google returns at most 5 reviews in its "most relevant" order and its policies forbid storing anything but the place
  ID, so the guest page fetches them live through `/api/g/<venue>/google` when the guest scrolls near the block, and
  shows author name, photo and profile link, a link to each review on Google Maps, "Translated by Google" when so, an
  order note and the Google Maps attribution (text for now; swap in Google's logo file). Reviews are never edited or
  filtered. A monthly per-venue limit (`google_calls`, default 1,000 = the free tier) caps cost; past it, without the
  key or on any error, guests get a link to the place on Google. The owner finds the place by name or a Google Maps
  link; Text Search with only `places.id` (free) resolves it.
- **Our own reviews stay**: with Google reviews on, the "How was your visit?" stars move under the Google block as
  "Rate us" and work as before (1 to 3 stars private to the manager, 4 to 5 asked to post on Google).
- **Simpler setup for restaurants** (4 Dec, Giorgi found the first version too technical): the API key is one platform
  secret, never shown to restaurants (without it the Google card is hidden). A restaurant types its name and city (or
  pastes a Google Maps link), picks its place from up to 5 results (name and address), and switches it on. Picking also
  fills the "write a Google review" link for happy guests when it's empty. Monthly limits moved from each restaurant's
  settings to the platform: 500 calls per restaurant and 1,000 in all by default (`GOOGLE_VENUE_MONTHLY`,
  `GOOGLE_TOTAL_MONTHLY`), so one busy restaurant can't use up the free tier for the others.


## Code review (4 Dec 2026)

A review for repeated code and speed. What changed, and why:

- **Indexes on `venue_id`** for dish names, category names, prices and tags (migration 0013). The guest and admin menus
  read these tables per restaurant, and without the indexes every read scanned the whole table. The same migration
  drops the old waiter-call table.
- **Translation over plain `fetch`** instead of the Anthropic SDK. The SDK was about half of the Worker's size. The
  call keeps the same model, JSON output and retries (408, 409, 429, 5xx, honouring `retry-after`).
- **Only the light and dark looks remain.** The compass, plate and grid versions, their fonts and the `?theme=` preview
  are gone. The QR code colour follows the look's accent when a restaurant has none of its own, the same on the print
  page and the download.
- **Versioned files under `/assets/`**: the guest styles (one file per look), the guest script, the admin styles, the
  admin picture tools and the Georgian/Russian admin wording. Each name carries a hash of its content, so browsers keep
  it for a year and only fetch it again after a change. A page cached before a deploy still gets a file (today's,
  cached for 5 minutes).
- **Google reviews** load once per visit, when the section comes into view, and a language switch reuses them.
- **Admin translation** (Georgian/Russian) groups its patterns by their first letters and remembers what it already
  translated, so each admin page costs about a third of the time it did.
- **Menu reads in one round trip**: the guest and admin menus read all their tables in one D1 batch. Saving a dish
  re-reads only that dish.
- **Retention**: each restaurant keeps its newest 20 import snapshots plus the first one (the menu before any import)
  and the current one; older ones and their stored files are removed after an import. Scan records older than 400
  days are removed now and then, on about 1 in 100 scans.
- Shared pieces instead of copies: star ratings and sheet close buttons are components; photo crop-and-upload lives in
  one admin script; colour and QR helpers nobody used are gone; the unused Poster adapter stub is removed (it stays in
  git history and will be rebuilt when Poster access exists).
