-- A deleted table code keeps working: its printed sticker opens the menu instead of "Not found".
ALTER TABLE tables ADD COLUMN deleted_at TEXT;
-- Category cover photo (content hash, same R2 layout as dish photos: p/<hash>-400.webp and -800.webp)
ALTER TABLE categories ADD COLUMN photo_key TEXT;
-- The owner's name for a category in the menu's main language. The POS name stays in `name`, so imports still match it.
ALTER TABLE category_translations ADD COLUMN name_override TEXT;
-- How the printed QR codes look: {color:'accent'|'black', dots:'square'|'round', logo:bool, layout:'card'|'tent'|'sticker', cta:{ka,en,ru}}
ALTER TABLE venues ADD COLUMN qr_json TEXT NOT NULL DEFAULT '{}';
