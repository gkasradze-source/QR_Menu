-- A restaurant's earlier web addresses (Control room › change web address). Guests who open an old one are sent to
-- the current one, so saved and shared links keep working. Printed QR codes use /t/<code> and never depend on it.
CREATE TABLE venue_old_slugs (
  slug       TEXT PRIMARY KEY,
  venue_id   TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX venue_old_slugs_venue ON venue_old_slugs(venue_id);
