-- Additive only. Apply to a separate staging project first. NO parkda_store mutations.
begin;
create table public.course_sync_admins (user_id uuid primary key references auth.users(id));
alter table public.course_sync_admins enable row level security;
create policy admin_self on public.course_sync_admins for select to authenticated using(user_id=auth.uid());
create function public.is_course_sync_admin() returns boolean language sql stable security definer set search_path=public,pg_temp as $$ select exists(select 1 from course_sync_admins where user_id=auth.uid()) $$;
revoke all on function public.is_course_sync_admin() from public;
grant execute on function public.is_course_sync_admin() to authenticated;
create table public.course_import_batches (
 id text primary key, source text not null check(source in ('A','B','C')), created_at timestamptz not null default now(),
 expected_count integer not null check(expected_count>=0), actual_count integer not null, complete boolean not null,
 permission jsonb not null, baseline_sha256 text not null, metadata jsonb not null default '{}',
 check(complete and expected_count=actual_count), check(permission->>'collection_allowed'='true'),
 check(permission ? 'evidence_url' and permission ? 'approved_by' and permission ? 'expires_at')
);
create table public.course_import_items (
 id text primary key, batch_id text not null references course_import_batches(id), source_key text not null,
 course jsonb not null, kind text not null check(kind in ('new','matched','review','duplicate','conflict')),
 confidence numeric not null, target_id text, candidates jsonb not null default '[]', changes jsonb not null default '{}',
 before_data jsonb, review_status text not null default 'pending' check(review_status in ('pending','approved','held','excluded','imported','rolled_back')),
 reviewed_by uuid references auth.users(id), reviewed_at timestamptz, review_note text, imported_at timestamptz,
 unique(batch_id,source_key)
);
-- Published overlays preserve IDs of the static catalogue and never modify scores/favorites.
create table public.course_publications (id text primary key, data jsonb not null, version bigint not null default 1, updated_at timestamptz not null default now(), check(data->>'id'=id));
create table public.course_sources (
 source text not null check(source in ('A','B','C')), source_key text not null, course_id text not null references course_publications(id),
 source_url text not null, collected_at timestamptz not null, source_modified_at text, raw_data jsonb not null,
 primary key(source,source_key)
);
create table public.course_certifications (
 id text primary key, course_id text not null references course_publications(id), source text not null,
 source_key text not null, data jsonb not null, unique(course_id,source,source_key)
);
create table public.course_change_history (
 id bigint generated always as identity primary key, item_id text not null references course_import_items(id), course_id text not null,
 before_data jsonb, after_data jsonb not null, source_before jsonb, source_after jsonb not null,
 certifications_before jsonb not null, certifications_after jsonb not null, actor uuid not null, created_at timestamptz not null default now(), rolled_back_at timestamptz
);
-- Staging, raw sources, history, rights receipts are NEVER public.
do $$ declare t text; begin
 foreach t in array array['course_import_batches','course_import_items','course_sources','course_certifications','course_change_history'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy admin_read on public.%I for select to authenticated using(public.is_course_sync_admin())',t);
 end loop;
end $$;
alter table public.course_publications enable row level security;
create policy publication_read on public.course_publications for select to anon,authenticated using(true);
grant select on public.course_publications to anon,authenticated;
grant select on public.course_sync_admins,public.course_import_batches,public.course_import_items,public.course_sources,public.course_certifications,public.course_change_history to authenticated;
-- No table write grants to browser roles. All transitions checked inside transactional RPCs.
create function public.stage_course_batch(payload jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare b text:=payload->>'id'; item jsonb; n integer;
begin
 if auth.role()<>'service_role' then raise exception 'service_role_required'; end if;
 if payload->'permission'->>'collection_allowed' is distinct from 'true' or (payload->'permission'->>'expires_at')::date<current_date or payload->'permission'->>'source' is distinct from payload->>'source' then raise exception 'permission_invalid'; end if;
 n:=jsonb_array_length(payload->'items');
 if (payload->>'complete')::boolean is distinct from true or (payload->>'expected_count')::int<>n then raise exception 'incomplete_batch'; end if;
 if exists(select 1 from course_import_batches where id=b) then
  if exists(select 1 from course_import_batches where id=b and metadata->>'sha256'=payload->>'sha256') then return jsonb_build_object('batch_id',b,'idempotent',true); end if;
  raise exception 'batch_id_collision';
 end if;
 insert into course_import_batches(id,source,expected_count,actual_count,complete,permission,baseline_sha256,metadata) values(b,payload->>'source',n,n,true,payload->'permission',payload->>'baseline_sha256',jsonb_build_object('sha256',payload->>'sha256','missing_from_source',payload->'missing_from_source'));
 for item in select value from jsonb_array_elements(payload->'items') loop
  if item->'course'->>'source' is distinct from payload->>'source' then raise exception 'source_mismatch'; end if;
  insert into course_import_items(id,batch_id,source_key,course,kind,confidence,target_id,candidates,changes,before_data)
  values(b||'-'||(item->>'id'),b,item->'course'->>'source_key',item->'course',item->>'kind',(item->>'confidence')::numeric,item->>'target_id',item->'candidates',item->'changes',nullif(item->'before','null'::jsonb));
 end loop;
 return jsonb_build_object('batch_id',b,'staged',n,'imported',0);
end $$;
revoke all on function public.stage_course_batch(jsonb) from public,anon,authenticated;
grant execute on function public.stage_course_batch(jsonb) to service_role;

create function public.review_course_item(item_id text, decision text, note text default '') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare i course_import_items; b course_import_batches;
begin
 if not is_course_sync_admin() then raise exception 'forbidden'; end if;
 if decision not in ('approved','held','excluded') then raise exception 'invalid_decision'; end if;
 select * into strict i from course_import_items where id=item_id for update;
 if i.review_status in ('imported','rolled_back') then raise exception 'immutable_applied_item'; end if;
 if decision='approved' then
  select * into strict b from course_import_batches where id=i.batch_id;
  if (b.permission->>'expires_at')::date<current_date then raise exception 'permission_expired'; end if;
  if b.permission->>'republication_allowed' is distinct from 'true' then raise exception 'republication_review_required'; end if;
  if i.kind in ('review','duplicate','conflict') then raise exception 'manual_resolution_required'; end if;
  if (i.course->'issues') ?| array['holes_invalid','coordinates_outside_korea','coordinate_source_missing'] then raise exception 'invalid_data_requires_correction'; end if;
  if coalesce(i.course->>'name','')='' or coalesce(i.course->>'address','')='' then raise exception 'name_and_address_required'; end if;
 end if;
 update course_import_items set review_status=decision,reviewed_by=auth.uid(),reviewed_at=now(),review_note=left(note,2000) where id=item_id;
 return jsonb_build_object('id',item_id,'status',decision);
end $$;

-- Explicit conflict resolution is separate from approval and records the chosen target.
create function public.resolve_course_item(item_id text, target text, snapshot jsonb, note text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare i course_import_items;
begin
 if not is_course_sync_admin() then raise exception 'forbidden'; end if;
 if length(trim(note))<5 then raise exception 'resolution_note_required'; end if;
 select * into strict i from course_import_items where id=item_id for update;
 if i.review_status in ('imported','rolled_back') then raise exception 'immutable_applied_item'; end if;
 if target is not null and (snapshot is null or snapshot->>'id' is distinct from target) then raise exception 'target_snapshot_required'; end if;
 update course_import_items set target_id=target,before_data=snapshot,kind=case when target is null then 'new' else 'matched' end,review_status='pending',review_note=left(note,2000),reviewed_by=auth.uid(),reviewed_at=now() where id=item_id;
 return jsonb_build_object('id',item_id,'status','pending');
end $$;

create function public.apply_course_item(item_id text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare i course_import_items; b course_import_batches; old jsonb; merged jsonb; cid text; f text; cert jsonb; prev_source jsonb; next_source jsonb; prev_certs jsonb; next_certs jsonb;
begin
 if not is_course_sync_admin() then raise exception 'forbidden'; end if;
 select * into strict i from course_import_items where id=item_id for update;
 if i.review_status='imported' then return jsonb_build_object('id',item_id,'idempotent',true); end if;
 if i.review_status<>'approved' then raise exception 'approval_required'; end if;
 select * into strict b from course_import_batches where id=i.batch_id;
 if (b.permission->>'expires_at')::date<current_date then raise exception 'permission_expired'; end if;
  if b.permission->>'republication_allowed' is distinct from 'true' then raise exception 'republication_review_required'; end if;
 cid:=coalesce(i.target_id,'kpga-'||md5(b.source||':'||i.source_key));
 perform pg_advisory_xact_lock(hashtextextended(cid,0));
 select data into old from course_publications where id=cid for update;
 if i.target_id is null and exists(select 1 from course_publications p where p.id<>cid and regexp_replace(lower(p.data->>'name'),'[[:space:]()]','','g')=regexp_replace(lower(i.course->>'name'),'[[:space:]()]','','g') and regexp_replace(p.data->>'address','[[:space:]]','','g')=regexp_replace(i.course->>'address','[[:space:]]','','g')) then raise exception 'duplicate_review_required'; end if;
 if old is not null and old is distinct from i.before_data then raise exception 'stale_snapshot_recompare_required'; end if;
 if exists(select 1 from course_sources where source=b.source and source_key=i.source_key and course_id<>cid) then raise exception 'source_already_linked'; end if;
 select to_jsonb(s) into prev_source from course_sources s where source=b.source and source_key=i.source_key;
 select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]') into prev_certs from course_certifications c where course_id=cid;
 merged:=coalesce(old,i.before_data,'{}'::jsonb)||jsonb_build_object('id',cid);
 foreach f in array array['operating_status','opening_date','expected_opening_date','status_note','name','region','city','district','address','road_address','phone','operator','description','website','holes','course_count','course_names','size','parking','amenities','accessibility','opening_hours','closed_days','fee','reservation_method','reservation_url','eligible_users','resident_restrictions','nonresident_access'] loop
  if i.course->f is not null and i.course->f<>'null'::jsonb then merged:=jsonb_set(merged,array[f],i.course->f); end if;
 end loop;
 -- Coordinates only accepted when the supplied source is explicit and inside Korea.
 if i.course->>'coordinate_source' is not null and (i.course->>'latitude')::numeric between 33 and 39.5 and (i.course->>'longitude')::numeric between 124 and 132 then
  merged:=merged||jsonb_build_object('latitude',i.course->'latitude','longitude',i.course->'longitude','coordinate_source',i.course->'coordinate_source','map_visible',true,'coordinate_match','official_coord');
 end if;
 merged:=merged||jsonb_build_object('verified_at',current_date,'verification_status','official_page_checked','source_name',coalesce(i.course->>'source_name','대한파크골프협회'),'source_url',i.course->>'source_url');
 insert into course_publications(id,data) values(cid,merged) on conflict(id) do update set data=excluded.data,version=course_publications.version+1,updated_at=now();
 insert into course_sources(source,source_key,course_id,source_url,collected_at,source_modified_at,raw_data) values(b.source,i.source_key,cid,i.course->>'source_url',(i.course->>'collected_at')::timestamptz,i.course->>'source_modified_at',i.course)
 on conflict(source,source_key) do update set collected_at=excluded.collected_at,source_modified_at=excluded.source_modified_at,raw_data=excluded.raw_data;
 if b.source='B' then
  cert:=i.course->'certification';
  insert into course_certifications(id,course_id,source,source_key,data) values(md5(cid||':'||b.source||':'||i.source_key),cid,b.source,i.source_key,cert)
  on conflict(course_id,source,source_key) do update set data=excluded.data;
 end if;
 select coalesce(jsonb_agg(c.data order by c.id),'[]') into cert from course_certifications c where course_id=cid;
 select coalesce(jsonb_agg(jsonb_build_object('source',s.source,'source_key',s.source_key,'source_name',coalesce(i.course->>'source_name','대한파크골프협회'),'source_url',s.source_url,'collected_at',s.collected_at)),'[]') into next_source from course_sources s where course_id=cid;
 merged:=merged||jsonb_build_object('certifications',cert,'sources',coalesce(merged->'sources','[]')||next_source);
 update course_publications set data=merged where id=cid;
 select to_jsonb(s) into next_source from course_sources s where source=b.source and source_key=i.source_key;
 select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]') into next_certs from course_certifications c where course_id=cid;
 insert into course_change_history(item_id,course_id,before_data,after_data,source_before,source_after,certifications_before,certifications_after,actor) values(item_id,cid,old,merged,prev_source,next_source,prev_certs,next_certs,auth.uid());
 update course_import_items set review_status='imported',imported_at=now() where id=item_id;
 return jsonb_build_object('id',cid,'status','imported');
end $$;

create function public.rollback_course_item(item_id text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare h course_change_history; live jsonb; certs jsonb;
begin
 if not is_course_sync_admin() then raise exception 'forbidden'; end if;
 perform 1 from course_import_items where id=item_id for update;
 select * into strict h from course_change_history where course_change_history.item_id=rollback_course_item.item_id and rolled_back_at is null order by id desc limit 1 for update;
 perform pg_advisory_xact_lock(hashtextextended(h.course_id,0));
 select data into live from course_publications where id=h.course_id for update;
 select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]') into certs from course_certifications c where course_id=h.course_id;
 if live is distinct from h.after_data or certs is distinct from h.certifications_after then raise exception 'subsequent_change_prevents_rollback'; end if;
 delete from course_certifications where course_id=h.course_id;
 insert into course_certifications select * from jsonb_populate_recordset(null::course_certifications,h.certifications_before);
 delete from course_sources where source=h.source_after->>'source' and source_key=h.source_after->>'source_key';
 if h.source_before is not null then insert into course_sources select * from jsonb_populate_record(null::course_sources,h.source_before); end if;
 if h.before_data is null then
  if exists(select 1 from course_sources where course_id=h.course_id) then raise exception 'other_sources_prevent_rollback'; end if;
  delete from course_publications where id=h.course_id;
 else update course_publications set data=h.before_data,version=version+1,updated_at=now() where id=h.course_id; end if;
 update course_change_history set rolled_back_at=now() where id=h.id;
 update course_import_items set review_status='rolled_back' where id=rollback_course_item.item_id;
 return jsonb_build_object('id',h.course_id,'status','rolled_back');
end $$;
revoke all on function public.review_course_item(text,text,text),public.resolve_course_item(text,text,jsonb,text),public.apply_course_item(text),public.rollback_course_item(text) from public,anon;
grant execute on function public.review_course_item(text,text,text),public.resolve_course_item(text,text,jsonb,text),public.apply_course_item(text),public.rollback_course_item(text) to authenticated;
commit;

create function public.course_sync_summary(batch_filter text default null) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not is_course_sync_admin() then raise exception 'forbidden'; end if;
 return (select jsonb_build_object(
 'total',count(*),'new',count(*) filter(where kind='new'),'matched',count(*) filter(where kind='matched'),
 'duplicate',count(*) filter(where kind='duplicate'),'conflict',count(*) filter(where kind='conflict'),
 'certified',count(*) filter(where course->>'source'='B'),
 'address_missing',count(*) filter(where coalesce(course->>'address','')=''),
 'coordinates_unknown',count(*) filter(where course->>'latitude' is null or course->>'longitude' is null),
 'pending',count(*) filter(where review_status in ('pending','approved')),'imported',count(*) filter(where review_status='imported'))
 from course_import_items where batch_filter is null or batch_id=batch_filter);
end $$;
revoke all on function public.course_sync_summary(text) from public,anon;
grant execute on function public.course_sync_summary(text) to authenticated;
