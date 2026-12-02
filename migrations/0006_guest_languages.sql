-- Extra guest languages the owner turns on (beyond Georgian, English and Russian), as a JSON array of codes.
-- Their texts come from machine translation; the owner can correct them on the dish page.
ALTER TABLE venues ADD COLUMN extra_langs TEXT NOT NULL DEFAULT '[]';
