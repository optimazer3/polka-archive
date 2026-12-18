BEGIN;
SELECT pg_advisory_xact_lock(733182);
CREATE TABLE IF NOT EXISTS cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  original text NOT NULL,
  category text NOT NULL DEFAULT 'Находка',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cards ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE cards ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE cards ADD COLUMN IF NOT EXISTS sources text[] NOT NULL DEFAULT '{}';
ALTER TABLE cards ADD COLUMN IF NOT EXISTS image_type text;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS image_name text;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending';
ALTER TABLE cards ADD COLUMN IF NOT EXISTS processing_started timestamptz;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS processing_error text;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS search_note text;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS cover_type text;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS cover_url text;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS cover_checked boolean NOT NULL DEFAULT false;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS cover_query text NOT NULL DEFAULT '';
ALTER TABLE cards ADD COLUMN IF NOT EXISTS description_version integer NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS cards_pending_idx ON cards (status, created_at);
CREATE TABLE IF NOT EXISTS shelves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS card_shelves (
  card_id uuid NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  shelf_id uuid NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
  PRIMARY KEY(card_id, shelf_id)
);
CREATE INDEX IF NOT EXISTS card_shelves_shelf_idx ON card_shelves(shelf_id);
COMMIT;
