-- Erdinger Batumi's wine card reads "glass" and "bottle" (ჭიქა / ბოთლი / Бокал / Бутылка) without the volume.
-- The POS label stays as it is, so imports still match; only the display label (label_override) is set, and only
-- where the owner has not set one of their own. Spirits ("glass 50 ml") keep their volume.
UPDATE item_prices SET label_override = 'glass'
 WHERE label = 'glass 150 ml' AND label_override IS NULL
   AND venue_id IN (SELECT id FROM venues WHERE slug = 'erdinger-batumi');
UPDATE item_prices SET label_override = 'bottle'
 WHERE label = 'bottle 750 ml' AND label_override IS NULL
   AND venue_id IN (SELECT id FROM venues WHERE slug = 'erdinger-batumi');
