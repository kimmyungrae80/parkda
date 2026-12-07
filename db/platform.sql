-- Additive migration. Apply only after operator approval. No existing rows are changed.
BEGIN;
CREATE TABLE IF NOT EXISTS platform_organizations (
 id uuid PRIMARY KEY, owner_id text NOT NULL, revision integer NOT NULL DEFAULT 1,
 state jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_org_owner ON platform_organizations(owner_id);
CREATE TABLE IF NOT EXISTS platform_policy (
 id integer PRIMARY KEY CHECK(id=1), revision integer NOT NULL DEFAULT 1,
 settings jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS platform_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, organization_id uuid REFERENCES platform_organizations(id),
 action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE platform_organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_events ENABLE ROW LEVEL SECURITY;
-- No public policies: access only via authenticated server handlers and the database owner.
CREATE OR REPLACE FUNCTION platform_save(p_id uuid,p_revision integer,p_state jsonb,p_action text)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE v integer;
BEGIN
 UPDATE platform_organizations SET state=p_state,revision=revision+1,updated_at=now()
 WHERE id=p_id AND revision=p_revision RETURNING revision INTO v;
 IF v IS NULL THEN RAISE EXCEPTION 'revision_conflict'; END IF;
 INSERT INTO platform_events(organization_id,action) VALUES(p_id,p_action);
 RETURN v;
END; $$;
COMMIT;
