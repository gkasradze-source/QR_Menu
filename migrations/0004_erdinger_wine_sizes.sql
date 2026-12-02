-- Erdinger Batumi's seed menu had unclear size labels: wine glasses read "0.15 ml", wine bottles "0.75 L" or
-- "bottle 0.75 ml", and 50 ml spirit pours "glass 0.05 ml". The restaurant writes them as glass 150 ml and
-- bottle 750 ml (ჭიქა 150 მლ / ბოთლი 750 მლ). Only these exact seed labels on this venue are changed;
-- an owner's own display label (label_override) is left alone and still wins.
UPDATE item_prices SET label = 'glass 150 ml'
 WHERE label = '0.15 ml' AND venue_id IN (SELECT id FROM venues WHERE slug = 'erdinger-batumi');
UPDATE item_prices SET label = 'bottle 750 ml'
 WHERE label IN ('0.75 L', 'bottle 0.75 ml') AND venue_id IN (SELECT id FROM venues WHERE slug = 'erdinger-batumi');
UPDATE item_prices SET label = 'glass 50 ml'
 WHERE label = 'glass 0.05 ml' AND venue_id IN (SELECT id FROM venues WHERE slug = 'erdinger-batumi');
