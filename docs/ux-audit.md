# UX audit: guest menu and admin

Run on 2 December 2026 against a local build (`wrangler dev`, Erdinger seed, 156 dishes), at 390×844 (phone) and
1280×800 (laptop), guest menu in all three themes and in ka, en and ru. Checks: walking each flow below by hand in
Playwright, axe-core (WCAG 2.0/2.1/2.2 A and AA rules) on every guest view and admin page in light and dark, and
Lighthouse mobile on each theme. Screenshots are in `docs/screenshots/`.

Ranked by impact on a guest finding a dish and its price first, then on an owner keeping the menu correct.

| # | Finding | Where | Status |
|---|---------|-------|--------|
| 1 | A typo-like search (`zzzzqq`) showed a vodka as a result: letters fold down to two (`zk`), and two letters matched inside any word. A guest who mistypes sees a wrong dish instead of "Nothing found". | Guest search, all themes | Fixed: a two-letter token only matches at the start of a word. e2e covers it. |
| 2 | The result count read "1 results", and Russian always used "результатов" (wrong for 1–4). | Guest search | Fixed: plural forms per language via `Intl.PluralRules`. |
| 3 | An empty search was a dead end: "Nothing found" and nothing to tap. | Guest search | Fixed: a "Browse the whole menu" button (44 px) under the message, in all three languages. |
| 4 | A sold-out dish in search results was greyed out but not labelled, so the reason was invisible (and colour-only). | Guest search | Fixed: the "Sold out" flag shown in lists now shows in results too. |
| 5 | Section chips, the "now showing" bar and the Wi-Fi copy button were 34–36 px high, under the 44 px touch target the product holds itself to; short typeset chips ("BBQ") were 33 px wide. | Guest list and info sheet, all themes | Fixed: 44 px high (and wide) with the row padding trimmed, so the sticky bar grows by at most a few pixels. Checked by measuring every control on the list view in all three themes. |
| 6 | The guest page shipped its script and CSS unminified inside the HTML. | Guest page weight | Fixed: minified at build time (sources keep their comments). About 1.3 KB gzipped lighter than before, after the fixes above. |
| 7 | The site root was a two-link stub: nothing said what the product is, and "Restaurant sign-in" was a bare link. | `/` | Fixed: a real front page with what it is, how a restaurant keeps it updated, and the sign-in entry (top right, under the intro, and a section for staff). |
| 8 | The owner's first password lived only in a GitHub Actions job summary, and no one could change a password afterwards. There is no email in the stack. | Admin | Fixed: Your account (change your own password with the current one; other sessions are signed out) and Team (an owner sets a new password for a teammate who forgot theirs). Sign-in page explains what to do on a forgotten password. No email provider added. |
| 9 | Dishes only came from an import, so a venue without a usable POS export could not add a dish. | Admin | Fixed: Add a dish (menu home, each section, More). Hand-added dishes are marked manual: imports never adopt, change or archive them, and a rollback leaves them as they are (tested in `apply`/`diff` and e2e). Their prices are edited directly; they can be removed. |
| 10 | After sign-in nothing told a new owner what to do first. | Admin home | Fixed: a Getting started list worked out from the venue's own data (real menu in, photos, info, look, table codes). It shrinks as steps are done and disappears when all are. |
| 11 | Scans were only shown as per-table counts on the QR page. | Admin home | Fixed: a scans overview on the admin home: last 14 days per day, change against the 14 days before, share by language, busiest codes. |
| 12 | Changing a dish inside a closed section reloaded the page with every section collapsed again, so the owner lost their place after each tap (sold out, move up). | Admin menu | Fixed: the sections around the changed dish open and it scrolls into view. |
| 13 | Section reorder/hide buttons sat inside the `<summary>` (axe `nested-interactive`, 18 per page): screen readers can't reach them reliably. | Admin menu | Fixed: the buttons sit beside the summary, not inside it. |
| 14 | The admin was a phone column with a bottom bar even on a laptop; the off-white background read as unfinished; no dark mode. | Admin, every page | Fixed: from 960 px a left sidebar (venue, sections, your account) and a wider page with two-column forms; a cool grey background; full dark mode via `prefers-color-scheme`. |
| 15 | Small admin buttons and table-name fields were 36 px high. | Admin | Fixed: 44 px everywhere. |
| 16 | "Sign out" was only at the bottom of the long menu list or on More. | Admin | Fixed: Your account is one tap away in the header (phone) and the sidebar (laptop), with Sign out there. |
| 17 | The category chips row on a list gives no hint that it scrolls sideways, other than a chip cut off at the edge. | Guest list, all themes | Deferred: the cut-off chip already signals more, and an edge fade would add CSS for little gain. |
| 18 | Guest pages on a laptop are a 640 px column. | Guest, laptop | Deferred: guests open the menu on a phone from a table code; the column keeps line lengths readable. |
| 19 | The admin home lists every section of a 156-dish menu; finding one dish means opening sections. | Admin menu | Deferred: the guest-side search already exists; an admin search box is a good next step but changes the page's main structure. |
| 20 | No way to reorder or rename sections' guest-facing names in other languages from the admin. | Admin | Deferred: out of scope for this pass (no report of it being needed yet). |
| 21 | No email-based password reset. | Admin | Deferred by design: needs an email provider (cost and an account). Ask before adding. |

## What did not change

- The three themes keep their own idea (Typeset index, Night table, Sticky compass). The guest changes are behavioural
  and shared; visually the themes only gain the empty-search button and 44 px chips.
- axe found no violations on any guest view (home, list, dish sheet) in any theme before or after.
- Lighthouse mobile was 100 / 100 / 100 (performance, accessibility, best practices) on all three themes before and
  after.
