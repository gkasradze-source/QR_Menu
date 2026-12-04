-- Google rating and reviews on the guest menu (Places API). Only the place ID is kept (in venues.features_json,
-- under gplace); rating and reviews are fetched live. This counts the calls per venue and month (Georgia time),
-- so the owner's monthly limit holds.
CREATE TABLE google_calls (
  venue_id TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  month    TEXT NOT NULL,
  n        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (venue_id, month)
);

-- Erdinger Batumi asked to show its own Google listing: what to search for once the API key is added. Off until
-- the owner turns it on in Admin › More › Reviews.
UPDATE venues SET features_json = json_set(COALESCE(NULLIF(features_json, ''), '{}'), '$.gplace',
  json('{"on":false,"placeId":"","query":"Erdinger Batumi","cap":1000}'))
 WHERE slug = 'erdinger-batumi' AND json_extract(COALESCE(NULLIF(features_json, ''), '{}'), '$.gplace') IS NULL;
