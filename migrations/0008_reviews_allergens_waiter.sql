-- Guest features: allergens and calories on dishes, private reviews, waiter calls.

-- Calories per portion, set by the owner (NULL = not given).
ALTER TABLE items ADD COLUMN kcal INTEGER CHECK (kcal IS NULL OR (kcal >= 0 AND kcal <= 10000));
-- 1 = the owner checked this dish's allergens, so an empty list means "none of the 14", not "unknown".
ALTER TABLE items ADD COLUMN allergens_checked INTEGER NOT NULL DEFAULT 0;
-- The 14 allergens EU law requires menus to declare. Owner-owned: imports and rollbacks never touch them.
CREATE TABLE item_allergens (
  item_id  TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  venue_id TEXT NOT NULL,
  allergen TEXT NOT NULL CHECK (allergen IN ('gluten','crustaceans','eggs','fish','peanuts','soy','milk','nuts','celery','mustard','sesame','sulphites','lupin','molluscs')),
  PRIMARY KEY (item_id, allergen)
);
CREATE INDEX item_allergens_venue ON item_allergens(venue_id);

-- {reviews:{on, google}, waiter:{on, bill, staffKey}}; see src/lib/features.ts
ALTER TABLE venues ADD COLUMN features_json TEXT NOT NULL DEFAULT '{}';

-- A guest's rating. Stars are saved on the tap; the note and contact come after, with the edit key the tap returned.
-- No IP address or device id is stored.
CREATE TABLE reviews (
  id         TEXT PRIMARY KEY,
  venue_id   TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  table_id   TEXT,
  stars      INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  note       TEXT NOT NULL DEFAULT '',
  contact    TEXT NOT NULL DEFAULT '',
  lang       TEXT NOT NULL DEFAULT '',
  edit_key   TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at    TEXT
);
CREATE INDEX reviews_venue ON reviews(venue_id, created_at);

-- A guest asking for the waiter or the bill from a table's QR code.
CREATE TABLE waiter_calls (
  id         TEXT PRIMARY KEY,
  venue_id   TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  table_id   TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('waiter','bill_card','bill_cash')),
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','seen','done','cancelled')),
  guest_key  TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX waiter_calls_venue ON waiter_calls(venue_id, created_at);
