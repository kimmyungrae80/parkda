-- Additive migration. Apply only after owner approval. No legacy tables modified.
create table if not exists international_events (
 id uuid primary key, owner_id text not null, revision integer not null default 0,
 state jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists international_audit (
 id bigint generated always as identity primary key,event_id uuid not null references international_events(id),
 actor text not null, action text not null, before_state jsonb, after_state jsonb not null, created_at timestamptz not null default now()
);
create or replace function international_save(eid uuid, actor_id text, expected integer, next_state jsonb, operation text)
returns integer language plpgsql as $$
declare old_state jsonb; new_revision integer;
begin
 select state into old_state from international_events where id=eid and revision=expected for update;
 if not found then raise exception 'revision_conflict'; end if;
 update international_events set state=next_state,revision=revision+1,updated_at=now() where id=eid returning revision into new_revision;
 insert into international_audit(event_id,actor,action,before_state,after_state) values(eid,actor_id,operation,old_state,next_state);
 return new_revision;
end $$;
