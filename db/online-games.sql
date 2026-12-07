-- Additive only. Operator approval required before production application.
BEGIN;
CREATE TABLE IF NOT EXISTS parkda_games (
 id text PRIMARY KEY CHECK(length(id) BETWEEN 1 AND 80), code text NOT NULL UNIQUE,
 owner_id text NOT NULL, revision integer NOT NULL DEFAULT 1,
 state jsonb NOT NULL, access jsonb NOT NULL DEFAULT '{}',
 invite jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parkda_games_owner ON parkda_games(owner_id);
CREATE TABLE IF NOT EXISTS parkda_game_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 game_id text NOT NULL REFERENCES parkda_games(id), actor text NOT NULL,
 operation text NOT NULL, change jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE parkda_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE parkda_game_audit ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION parkda_game_commit(gid text,expected integer,next_state jsonb,next_access jsonb,next_invite jsonb,uid text,op text,delta jsonb)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE v integer;
BEGIN
 UPDATE parkda_games SET state=next_state,access=next_access,invite=next_invite,revision=revision+1,updated_at=now()
 WHERE id=gid AND revision=expected RETURNING revision INTO v;
 IF v IS NULL THEN RAISE EXCEPTION 'revision_conflict'; END IF;
 INSERT INTO parkda_game_audit(game_id,actor,operation,change) VALUES(gid,uid,op,delta);
 RETURN v;
END; $$;
COMMIT;
