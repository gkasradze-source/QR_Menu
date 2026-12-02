-- Forgot-password links. Only a SHA-256 of the emailed token is stored, so a database copy can't reset anyone.
-- A link works once, for one hour; asking again replaces any earlier unused link.
CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX password_resets_user ON password_resets(user_id);
