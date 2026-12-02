-- QR menu: initial schema.
-- Money is integer tetri (1 GEL = 100 tetri). Nothing is keyed by name.
-- Every venue-owned table carries venue_id, and every query filters on it.

CREATE TABLE venues (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'GEL',
  default_lang  TEXT NOT NULL DEFAULT 'ka',
  theme_json    TEXT NOT NULL DEFAULT '{}',   -- {logoKey, accent, style: 'typeset'|'night'|'compass', photos: bool}
  info_json     TEXT NOT NULL DEFAULT '{}',   -- {hours, address, phone, wifi, wifiPassword, mapUrl}
  price_note    TEXT NOT NULL DEFAULT '',
  menu_updated_at TEXT,                        -- shown in the guest footer
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,               -- pbkdf2$sha256$<iter>$<salt b64>$<hash b64>
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE memberships (
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  venue_id  TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  role      TEXT NOT NULL CHECK (role IN ('owner','editor')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, venue_id)
);

CREATE TABLE sessions (
  id_hash    TEXT PRIMARY KEY,               -- sha-256 of the cookie token; the token itself is never stored
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  venue_id   TEXT REFERENCES venues(id) ON DELETE SET NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE login_attempts (
  ip  TEXT NOT NULL,
  at  INTEGER NOT NULL                       -- unix seconds
);
CREATE INDEX login_attempts_ip_at ON login_attempts(ip, at);

CREATE TABLE categories (
  id         TEXT PRIMARY KEY,
  venue_id   TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  parent_id  TEXT REFERENCES categories(id) ON DELETE SET NULL,
  pos_id     TEXT,
  position   INTEGER NOT NULL DEFAULT 0,
  is_visible INTEGER NOT NULL DEFAULT 1,
  source     TEXT NOT NULL DEFAULT 'admin' CHECK (source IN ('pos','admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX categories_venue ON categories(venue_id, parent_id, position);
CREATE UNIQUE INDEX categories_venue_pos ON categories(venue_id, pos_id) WHERE pos_id IS NOT NULL;

CREATE TABLE category_translations (
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  venue_id    TEXT NOT NULL,
  lang        TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  source_hash TEXT NOT NULL DEFAULT '',      -- hash of the source-language name+description it was made from
  reviewed    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (category_id, lang)
);

CREATE TABLE items (
  id            TEXT PRIMARY KEY,
  venue_id      TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  category_id   TEXT NOT NULL REFERENCES categories(id),
  pos_id        TEXT,
  is_available  INTEGER NOT NULL DEFAULT 1,  -- owned by the POS once an import exists
  available_override INTEGER,                -- admin "sold out" / "back on": NULL = follow the POS
  is_visible    INTEGER NOT NULL DEFAULT 1,  -- admin-owned
  is_archived   INTEGER NOT NULL DEFAULT 0,
  missing_syncs INTEGER NOT NULL DEFAULT 0,  -- consecutive imports this item was absent from
  photo_key     TEXT,                        -- content hash; R2 keys p/<hash>-400.webp and -800.webp
  position      INTEGER NOT NULL DEFAULT 0,
  source        TEXT NOT NULL DEFAULT 'admin' CHECK (source IN ('pos','admin')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX items_venue_cat ON items(venue_id, category_id, position);
CREATE UNIQUE INDEX items_venue_pos ON items(venue_id, pos_id) WHERE pos_id IS NOT NULL;

CREATE TABLE item_translations (
  item_id     TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  venue_id    TEXT NOT NULL,
  lang        TEXT NOT NULL,
  name        TEXT NOT NULL,
  name_override TEXT,                        -- admin override of a POS-owned name (source language only)
  description TEXT NOT NULL DEFAULT '',
  source_hash TEXT NOT NULL DEFAULT '',
  reviewed    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, lang)
);

CREATE TABLE item_prices (
  id             TEXT PRIMARY KEY,
  item_id        TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  venue_id       TEXT NOT NULL,
  pos_id         TEXT,
  label          TEXT NOT NULL DEFAULT '',
  price_minor    INTEGER NOT NULL CHECK (price_minor >= 0),
  override_minor INTEGER CHECK (override_minor IS NULL OR override_minor >= 0),
  position       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX item_prices_item ON item_prices(item_id, position);

CREATE TABLE item_tags (
  item_id  TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  venue_id TEXT NOT NULL,
  tag      TEXT NOT NULL CHECK (tag IN ('vegan','vegetarian','spicy','nuts','new','signature')),
  PRIMARY KEY (item_id, tag)
);

CREATE TABLE import_profiles (
  id              TEXT PRIMARY KEY,
  venue_id        TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  pos_name        TEXT NOT NULL,
  column_map_json TEXT NOT NULL,             -- {columns:{name:'Item',price:'Price',...}, lang:'ka', headerSignature:'...'}
  price_format    TEXT NOT NULL DEFAULT 'auto',
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (venue_id, pos_name)
);

CREATE TABLE snapshots (
  id          TEXT PRIMARY KEY,
  venue_id    TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  r2_key      TEXT NOT NULL,                 -- immutable JSON payload
  item_count  INTEGER NOT NULL,
  is_current  INTEGER NOT NULL DEFAULT 0,
  sync_run_id TEXT,
  created_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX snapshots_venue ON snapshots(venue_id, created_at DESC);

CREATE TABLE sync_runs (
  id          TEXT PRIMARY KEY,
  venue_id    TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('import','rollback')),
  adapter     TEXT NOT NULL,                 -- 'file', later 'poster', 'spacem'
  status      TEXT NOT NULL CHECK (status IN ('previewed','applied','discarded','failed')),
  file_name   TEXT,
  preview_key TEXT,                          -- R2 key of the normalised snapshot awaiting apply
  summary_json TEXT NOT NULL DEFAULT '{}',   -- counts, warnings acknowledged
  created_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  applied_at  TEXT
);
CREATE INDEX sync_runs_venue ON sync_runs(venue_id, created_at DESC);

CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id   TEXT NOT NULL,
  user_id    TEXT,
  action     TEXT NOT NULL,
  entity     TEXT,
  entity_id  TEXT,
  detail_json TEXT NOT NULL DEFAULT '{}',
  at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX audit_venue ON audit_log(venue_id, at DESC);

CREATE TABLE tables (
  id         TEXT PRIMARY KEY,
  venue_id   TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  label      TEXT NOT NULL,                  -- '' = the venue-wide code
  short_code TEXT NOT NULL UNIQUE,           -- 7 chars, random base32
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX tables_venue ON tables(venue_id);

CREATE TABLE scan_events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id TEXT NOT NULL,
  table_id TEXT,
  lang     TEXT NOT NULL DEFAULT '',
  day      TEXT NOT NULL                     -- YYYY-MM-DD; no IP, no user agent
);
CREATE INDEX scan_events_venue_day ON scan_events(venue_id, day);
