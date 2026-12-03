-- The guest front page: a hero photo, headline and big tiles in front of the menu, in a light or dark look.
-- {on, look, hero, kicker, headline, tagline, tiles:[...], location:{on, title, sub, photo}}; see src/lib/home.ts
ALTER TABLE venues ADD COLUMN home_json TEXT NOT NULL DEFAULT '{}';
