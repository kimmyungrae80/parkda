import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();await db.exec(fs.readFileSync('db/community.sql','utf8'));
await db.exec("INSERT INTO community_members(id,nickname) VALUES ('kakao:1','제보자'),('kakao:2','검수자'); INSERT INTO community_course_details(course_id,data) VALUES ('course-1','{\"fee\":\"1000원\"}');");
async function submit(fields,fp){return (await db.query('SELECT community_submit($1,$2,$3,$4,$5,$6,$7) AS result',['kakao:1','course-1',JSON.stringify(fields),'2026-01-01','','관리동 안내문에서 직접 확인함',fp])).rows[0].result;}
async function review(id,decision='approved',actor='kakao:2'){return (await db.query('SELECT community_review($1,$2,$3,$4) AS result',[id,decision,actor,'안내문 출처 대조 완료'])).rows[0].result;}
const first=await submit({fee:'2000원',parking:'무료'},'first');
assert.equal(first.status,'pending');
assert.equal((await db.query('SELECT count(*)::int AS n FROM community_points')).rows[0].n,0);
await assert.rejects(()=>review(first.id,'approved','kakao:1'),/self_review_forbidden/);
assert.equal((await review(first.id)).points,40);
assert.equal((await review(first.id)).already_reviewed,true);
assert.equal((await db.query('SELECT sum(points)::int AS n FROM community_points')).rows[0].n,40);
assert.equal((await db.query('SELECT data FROM community_course_details')).rows[0].data.fee,'2000원');
await assert.rejects(()=>submit({fee:'2000원'},'same-value'),/no_new_information/);
await assert.rejects(()=>submit({fee:'2000원',parking:'무료'},'first'),/no_new_information|duplicate/);
const second=await submit({fee:'3000원'},'second');
assert.equal((await review(second.id)).points,0); // Same member/course/field/month cannot farm points.
const held=await submit({restroom:'관리동 옆'},'held');assert.equal((await review(held.id,'rejected')).points,0);
assert.equal((await db.query('SELECT data FROM community_course_details')).rows[0].data.restroom,undefined);
const staleA=await submit({opening_hours:'09:00~18:00'},'a');
const staleB=await submit({opening_hours:'09:00~18:00',fee:'3000원'},'b');
await review(staleA.id);await assert.rejects(()=>review(staleB.id),/no_new_information/);
await assert.rejects(()=>submit({closed_days:'월요일'},'sixth'),/daily_limit/);
console.log('PASS: pending isolation, atomic approval, self-review, idempotency, changed facts, no duplicate rewards, rejected/stale submissions, daily cap');
await db.close();
