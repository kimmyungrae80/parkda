-- Separate community database. No changes to the legacy scores or local meetings.
create table if not exists community_members (
 id text primary key, nickname text not null, created_at timestamptz not null default now()
);
create table if not exists community_admins (member_id text primary key references community_members(id));
create table if not exists community_course_details (
 course_id text primary key, data jsonb not null default '{}', published_data jsonb not null default '{}', updated_at timestamptz
);
create table if not exists community_submissions (
 id uuid primary key, member_id text not null references community_members(id),
 course_id text not null references community_course_details(course_id), fields jsonb not null,
 observed_on date not null, source_url text not null default '', note text not null default '',
 fingerprint text not null, status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by text, review_note text not null default '',
 approved_fields jsonb not null default '{}', unique(course_id,fingerprint),
 check(jsonb_typeof(fields)='object' and fields<>'{}'::jsonb)
);
create index if not exists community_submissions_member on community_submissions(member_id,created_at desc);
create table if not exists community_points (
 submission_id uuid not null references community_submissions(id), member_id text not null references community_members(id),
 course_id text not null, field text not null, points int not null check(points=20),
 award_month date not null default date_trunc('month',now() at time zone 'Asia/Seoul')::date, created_at timestamptz not null default now(),
 primary key(submission_id,field), unique(member_id,course_id,field,award_month)
);
create or replace function community_submit(uid text, cid text, info jsonb, observed date, link text, details text, digest text)
returns jsonb language plpgsql as $$
declare sid uuid:=gen_random_uuid(); n int;
begin
 perform 1 from community_members where id=uid for update;
 select count(*) into n from community_submissions where member_id=uid and created_at>=(date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul');
 if n>=5 then raise exception 'daily_limit'; end if;
 if not exists(select 1 from jsonb_each(info) f join community_course_details c on c.course_id=cid where c.data->f.key is distinct from f.value) then raise exception 'no_new_information'; end if;
 insert into community_submissions(id,member_id,course_id,fields,observed_on,source_url,note,fingerprint)
 values(sid,uid,cid,info,observed,link,details,digest);
 return jsonb_build_object('id',sid,'status','pending','potential_points',(select count(*) from jsonb_object_keys(info))*20);
end $$;
-- This single transaction serializes reviews and applies only changed, approved fields.
create or replace function community_review(sid uuid, decision text, actor text, reason text)
returns jsonb language plpgsql as $$
declare s community_submissions; current_data jsonb; changes jsonb:='{}'; item record; reward int:=0; earned int;
begin
 if decision not in ('approved','rejected') or length(trim(reason))<2 then raise exception 'invalid_review'; end if;
 select * into strict s from community_submissions where id=sid for update;
 if s.status<>'pending' then return jsonb_build_object('status',s.status,'already_reviewed',true); end if;
 if s.member_id=actor then raise exception 'self_review_forbidden'; end if;
 if decision='approved' then
  select data into strict current_data from community_course_details where course_id=s.course_id for update;
  for item in select key,value from jsonb_each(s.fields) loop
   if current_data->item.key is distinct from item.value then
    changes:=changes||jsonb_build_object(item.key,item.value);
    insert into community_points(submission_id,member_id,course_id,field,points)
     values(s.id,s.member_id,s.course_id,item.key,20) on conflict do nothing;
    get diagnostics earned=row_count; reward:=reward+earned*20;
   end if;
  end loop;
  if changes='{}' then raise exception 'no_new_information'; end if;
  update community_course_details set data=data||changes,published_data=published_data||changes,updated_at=now() where course_id=s.course_id;
 end if;
 update community_submissions set status=decision,reviewed_at=now(),reviewed_by=actor,review_note=reason,approved_fields=changes where id=sid;
 return jsonb_build_object('status',decision,'points',reward,'approved_fields',changes);
end $$;
