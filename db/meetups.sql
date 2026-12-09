-- Additive; apply to production only after separate schema approval.
BEGIN;
CREATE TABLE IF NOT EXISTS parkda_meetups (
 id uuid PRIMARY KEY,
 owner_id text NOT NULL,
 revision integer NOT NULL DEFAULT 1,
 state jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parkda_meetups_owner ON parkda_meetups(owner_id);
ALTER TABLE parkda_meetups ENABLE ROW LEVEL SECURITY;
-- No anonymous policies. Access is mediated by signed Kakao sessions on the server.
COMMIT;
