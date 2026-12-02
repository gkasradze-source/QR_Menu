-- Sizes the owner manages on any dish, and dishes the owner removed.
-- Field authority stays as in 0001: the POS owns a size's label and price; the owner owns
-- whether it shows, how its label reads to guests, any price override and any size they add.

-- Set when the owner removes a dish. Imports and rollbacks keep such a dish off the menu
-- until the owner restores it (is_archived alone also covers dishes the POS dropped).
ALTER TABLE items ADD COLUMN removed_at TEXT;

-- 'pos': came from an import, which updates or removes it. 'admin': added by the owner; imports never remove it.
ALTER TABLE item_prices ADD COLUMN source TEXT NOT NULL DEFAULT 'pos' CHECK (source IN ('pos','admin'));
-- What guests see instead of the POS label ("1 pc" for a khinkali row the POS sends without a size).
ALTER TABLE item_prices ADD COLUMN label_override TEXT;
-- The owner can take one size off the menu (no bottles today) without hiding the dish.
ALTER TABLE item_prices ADD COLUMN is_visible INTEGER NOT NULL DEFAULT 1;

-- Sizes of dishes added by hand are the owner's.
UPDATE item_prices SET source = 'admin'
 WHERE item_id IN (SELECT id FROM items WHERE source = 'admin' AND pos_id IS NULL);
