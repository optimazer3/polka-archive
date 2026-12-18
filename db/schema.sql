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
CREATE INDEX IF NOT EXISTS cards_pending_idx ON cards (status, created_at);
COMMIT;