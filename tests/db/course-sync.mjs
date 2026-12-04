import {PGlite} from '@electric-sql/pglite';import fs from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$; create function auth.role() returns text language sql stable as $$select current_setting('test.role',true)$$; grant usage on schema auth to authenticated,anon,service_role; grant execute on all functions in schema auth to authenticated,anon,service_role;`);
await db.exec(fs.readFileSync('supabase/migrations/20261205_course_operations.sql','utf8'));
const uid='11111111-1111-1111-1111-111111111111';await db.exec(`insert into auth.users values('${uid}');insert into course_sync_admins values('${uid}');select set_config('test.uid','${uid}',false);select set_config('test.role','service_role',false);`);
const course={source:'A',source_key:'test-1',name:'가상 테스트 구장',address:'서울 중구 테스트로 10',region:'서울',source_url:'https://www.kpga7330.com/park-golf/courses',collected_at:new Date().toISOString(),certification:{listed:false},issues:[]};
const payload={id:'batch-test',source:'A',expected_count:1,complete:true,sha256:'fixture',baseline_sha256:'fixture-baseline',permission:{source:'A',collection_allowed:true,republication_allowed:true,evidence_url:'https://example.org/TEST-ONLY',approved_by:'TEST',expires_at:'2099-01-01'},items:[{id:'item-test',course,kind:'matched',confidence:1,target_id:'legacy-id',candidates:[],changes:{},before:{id:'legacy-id',name:course.name,address:course.address,phone:'0212345678'}}]};
async function rpc(fn,args){return (await db.query(`select ${fn}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as result`,args)).rows[0].result;}
async function reject(fn,pattern){await assert.rejects(fn,pattern);}
await rpc('stage_course_batch',[payload]);assert.equal((await rpc('stage_course_batch',[payload])).idempotent,true);
await db.exec("select set_config('test.role','authenticated',false)");
const id='batch-test-item-test';await reject(()=>rpc('apply_course_item',[id]),/approval_required/);
await rpc('review_course_item',[id,'approved','checked']);await rpc('apply_course_item',[id]);
let live=(await db.query('select * from course_publications')).rows;assert.equal(live[0].id,'legacy-id');assert.equal(live[0].data.phone,'0212345678');assert.equal((await rpc('apply_course_item',[id])).idempotent,true);
await rpc('rollback_course_item',[id]);assert.equal((await db.query('select * from course_publications')).rows.length,0);assert.equal((await db.query('select * from course_sources')).rows.length,0);
// Cross-source certification connects to the same ID after explicit resolution.
await db.exec("select set_config('test.role','service_role',false)");
const a2={...payload,id:'batch-a2'};await rpc('stage_course_batch',[a2]);const a2id='batch-a2-item-test';
await rpc('review_course_item',[a2id,'approved','checked']);await rpc('apply_course_item',[a2id]);
let base=(await db.query('select data from course_publications')).rows[0].data;
const certCourse={...course,source:'B',source_key:'cert-1',certification:{listed:true,certification_number:'TEST-CERT',certification_url:'https://example.org/TEST-ONLY',current_status:'validity_unknown'}};
const b={...payload,id:'batch-b',source:'B',permission:{...payload.permission,source:'B'},items:[{...payload.items[0],course:certCourse,kind:'new',target_id:null,before:null}]};
await rpc('stage_course_batch',[b]);const bid='batch-b-item-test';
await rpc('review_course_item',[bid,'approved','checked']);await reject(()=>rpc('apply_course_item',[bid]),/duplicate_review_required/);
await rpc('resolve_course_item',[bid,'legacy-id',base,'동일 구장 확인']);await rpc('review_course_item',[bid,'approved','checked']);await rpc('apply_course_item',[bid]);
assert.equal((await db.query('select * from course_publications')).rows.length,1);
assert.equal((await db.query('select * from course_certifications')).rows.length,1);
await reject(()=>rpc('rollback_course_item',[a2id]),/subsequent_change_prevents_rollback/);
await rpc('rollback_course_item',[bid]);assert.equal((await db.query('select * from course_certifications')).rows.length,0);assert.equal((await db.query('select * from course_sources')).rows.length,1);
assert.equal((await rpc('course_sync_summary',[null])).total,3);
// An authenticated non-admin is denied by the DB even with a valid user UUID.
await db.exec("select set_config('test.uid','22222222-2222-2222-2222-222222222222',false);set role authenticated");
await reject(()=>rpc('apply_course_item',[a2id]),/forbidden/);assert.equal((await db.query('select * from course_import_items')).rows.length,0);await db.exec('reset role');
await db.exec("select set_config('test.uid','',false)");await reject(()=>rpc('review_course_item',[id,'approved','']),/forbidden/);
await db.exec('set role anon');assert.equal((await db.query('select * from course_publications')).rows.length,1);await reject(()=>db.query('select * from course_import_items'),/permission denied/);await reject(()=>rpc('apply_course_item',[id]),/permission denied/);
console.log('PostgreSQL migration + stage/idempotency/approval/apply/preserve-ID/rollback/RLS: PASS');await db.close();
