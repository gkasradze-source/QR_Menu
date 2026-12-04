-- The control room: the platform owner's view across every restaurant.
-- users.is_platform = 1 marks the people who run the platform (set by the deploy for ADMIN_EMAIL).
ALTER TABLE users ADD COLUMN is_platform INTEGER NOT NULL DEFAULT 0;
-- 'active' | 'paused' (a paused restaurant's menu shows "not available right now"; its admin still works)
ALTER TABLE venues ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE venues ADD COLUMN plan TEXT NOT NULL DEFAULT '';
ALTER TABLE venues ADD COLUMN paid_until TEXT;            -- YYYY-MM-DD, Georgia time
ALTER TABLE venues ADD COLUMN contact TEXT NOT NULL DEFAULT '';
ALTER TABLE venues ADD COLUMN client_note TEXT NOT NULL DEFAULT '';
