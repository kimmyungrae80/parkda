-- Additive migration: score commands are scoped and deduplicated. No legacy data rewritten.
create table if not exists international_operations (
 event_id uuid not null references international_events(id), request_id uuid not null,
 actor text not null, command_hash text not null, result jsonb not null,
 created_at timestamptz not null default now(), primary key(event_id,request_id)
);
create or replace function international_commit_hole(eid uuid,actor_id text,g integer,h integer,expected integer,rid uuid,hash text,operation text,slice jsonb,reason text)
returns jsonb language plpgsql as $$
declare s jsonb; old_s jsonb; scope text; actual integer; ids text[]; pid text; v jsonb; prior record; result jsonb; rev integer;
begin
 select state into s from international_events where id=eid for update;
 if not found then raise exception 'event_not_found'; end if;
 select * into prior from international_operations where event_id=eid and request_id=rid;
 if found then
  if prior.actor<>actor_id or prior.command_hash<>hash then raise exception 'request_id_reused';end if;
  return prior.result;
 end if;
 if s->>'status'<>'live' then raise exception 'event_not_live';end if;
 if s->'judges'->>g::text is distinct from actor_id then raise exception 'judge_forbidden';end if;
 if h<1 or h>(s->>'holes')::int or operation not in ('draft-scores','verify-scores','hole-out') then raise exception 'invalid_scope';end if;
 scope=g::text||':'||h::text;actual=coalesce((s->'scoreVersions'->>scope)::int,0);
 if expected is null or expected<>actual then raise exception 'scope_conflict';end if;
 select array_agg(p->>'id') into ids from jsonb_array_elements(s->'players') p where (p->>'group')::int=g;
 if ids is null or cardinality(ids)>4 or jsonb_typeof(slice)<>'object' then raise exception 'invalid_scope';end if;
 if (select count(*) from jsonb_object_keys(slice))<>cardinality(ids) then raise exception 'invalid_slice';end if;
 old_s=jsonb_build_object('format','hole-delta-v1','group',g,'hole',h,'values','{}'::jsonb,'reason',coalesce(reason,''));
 foreach pid in array ids loop
  if not slice ? pid then raise exception 'invalid_slice';end if;
  foreach scope in array array['score','pending'] loop
   v=slice->pid->scope;
   if v is not null and v<>'null'::jsonb and (jsonb_typeof(v)<>'number' or v::text !~ '^([1-9]|[12][0-9]|30)$') then raise exception 'invalid_score';end if;
  end loop;
  if (slice->pid->>'hasPending') is null or (slice->pid->>'hasPending') not in ('true','false') then raise exception 'invalid_slice';end if;
  if operation='hole-out' and (slice->pid->'score'='null'::jsonb or slice->pid->'score' is null or (slice->pid->>'hasPending')::boolean) then raise exception 'invalid_slice';end if;
  old_s=jsonb_set(old_s,array['values',pid],jsonb_build_object('score',s->'scores'->pid->h::text,'pending',s->'pendingScores'->pid->h::text,'hasPending',coalesce(s->'pendingScores'->pid ? h::text,false)),true);
  if operation in ('verify-scores','hole-out') and s->'scores'->pid ? h::text and s->'scores'->pid->h::text is distinct from slice->pid->'score' and length(trim(coalesce(reason,'')))<3 then raise exception 'correction_reason_required';end if;
  s=jsonb_set(s,'{scores}',coalesce(s->'scores','{}'::jsonb),true);
  s=jsonb_set(s,array['scores',pid],coalesce(s->'scores'->pid,'{}'::jsonb),true);
  if slice->pid->'score' is null or slice->pid->'score'='null'::jsonb then s=s#-array['scores',pid,h::text];else s=jsonb_set(s,array['scores',pid,h::text],slice->pid->'score',true);end if;
  s=jsonb_set(s,'{pendingScores}',coalesce(s->'pendingScores','{}'::jsonb),true);
  s=jsonb_set(s,array['pendingScores',pid],coalesce(s->'pendingScores'->pid,'{}'::jsonb),true);
  if (slice->pid->>'hasPending')::boolean then s=jsonb_set(s,array['pendingScores',pid,h::text],coalesce(slice->pid->'pending','null'::jsonb),true);else s=s#-array['pendingScores',pid,h::text];end if;
 end loop;
 scope=g::text||':'||h::text;s=jsonb_set(s,'{scoreVersions}',coalesce(s->'scoreVersions','{}'::jsonb),true);s=jsonb_set(s,array['scoreVersions',scope],to_jsonb(actual+1),true);
 update international_events set state=s,revision=revision+1,updated_at=now() where id=eid returning revision into rev;
 result=jsonb_build_object('ok',true,'revision',rev,'scopeVersion',actual+1);
 insert into international_audit(event_id,actor,action,before_state,after_state) values(eid,actor_id,operation,old_s,jsonb_build_object('format','hole-delta-v1','group',g,'hole',h,'values',slice,'reason',coalesce(reason,'')));
 insert into international_operations(event_id,request_id,actor,command_hash,result) values(eid,rid,actor_id,hash,result);
 return result;
end $$;
