-- The owner's own guest wording and dish tags: {w: {key: {lang: text}}, tags: {tagId: {lang: text}}, custom: [{id, name: {lang: text}}]}.
-- See src/lib/words.ts. Empty means the built-in wording everywhere.
ALTER TABLE venues ADD COLUMN words_json TEXT NOT NULL DEFAULT '{}';

-- Dish tags are no longer a fixed list: the venue's own tags (c + random id) sit next to the six built-in ones.
-- SQLite can't drop a CHECK, so the table is rebuilt; nothing references item_tags.
CREATE TABLE item_tags_new (
  item_id  TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  venue_id TEXT NOT NULL,
  tag      TEXT NOT NULL CHECK (length(tag) BETWEEN 1 AND 40),
  PRIMARY KEY (item_id, tag)
);
INSERT INTO item_tags_new (item_id, venue_id, tag) SELECT item_id, venue_id, tag FROM item_tags;
DROP TABLE item_tags;
ALTER TABLE item_tags_new RENAME TO item_tags;
