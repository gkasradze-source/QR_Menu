-- A deleted table code keeps working: its printed sticker opens the menu instead of "Not found".
ALTER TABLE tables ADD COLUMN deleted_at TEXT;
-- Category cover photo (content hash, same R2 layout as dish photos: p/<hash>-400.webp and -800.webp)
ALTER TABLE categories ADD COLUMN photo_key TEXT;
-- The owner's name for a category in the menu's main language. The POS name stays in `name`, so imports still match it.
ALTER TABLE category_translations ADD COLUMN name_override TEXT;
-- How the printed QR codes look: {color:'accent'|'black', dots:'square'|'round', logo:bool, layout:'card'|'tent'|'sticker', cta:{ka,en,ru}}
ALTER TABLE venues ADD COLUMN qr_json TEXT NOT NULL DEFAULT '{}';
-- The venue's own sizes ("Family", "Half portion", "Pitcher 1.5 L"): how each reads in every guest language.
-- `label` is the text stored on item_prices (matched case- and space-insensitively).
CREATE TABLE venue_sizes (
  id         TEXT PRIMARY KEY,
  venue_id   TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  label      TEXT NOT NULL,
  label_key  TEXT NOT NULL,
  texts_json TEXT NOT NULL DEFAULT '{}',          -- {"ka": "...", "en": "...", ...}; a missing language uses the built-in reading
  position   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (venue_id, label_key)
);
