-- The guest and admin menus read these tables by restaurant (venue_id). Without an index each read scanned the
-- whole table, every restaurant's rows, on every page build. Numbered 0013 so it sits after the control room's 0012.
CREATE INDEX IF NOT EXISTS item_translations_venue ON item_translations(venue_id);
CREATE INDEX IF NOT EXISTS category_translations_venue ON category_translations(venue_id);
CREATE INDEX IF NOT EXISTS item_prices_venue ON item_prices(venue_id, position);
CREATE INDEX IF NOT EXISTS item_tags_venue ON item_tags(venue_id);

-- Waiter calls were removed (PR 22); their table goes too.
DROP INDEX IF EXISTS waiter_calls_venue;
DROP TABLE IF EXISTS waiter_calls;
