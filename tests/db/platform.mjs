import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
const require=createRequire(import.meta.url),db=new PGlite();
await db.exec(fs.readFileSync('db/community.sql','utf8'));await db.exec(fs.readFileSync('db/platform.sql','utf8'));
await db.exec("insert into community_members(id,nickname) values ('kakao:91001','운영자'),('kakao:91002','회원'),('kakao:91003','관리자'); insert into community_admins(member_id) values ('kakao:91003');");
const mod=require.resolve('@neondatabase/serverless');require(mod);require.cache[mod].exports={neon:()=>({query:async(q,p)=>(await db.query(q,p)).rows})};
process.env.DATABASE_URL='isolated-test';process.env.COMMUNITY_SESSION_SECRET='isolated-test-secret';
const C=require('../../lib/server/community'),P=require('../../lib/server/platform'),handler=require('../../api/platform');
const actors={owner:'kakao:91001',member:'kakao:91002',admin:'kakao:91003'};let checks=0;
async function call(actor,action,body,id,origin=true){const req={url:'/api/platform?action='+action+(id?'&id='+id:''),method:body?'POST':'GET',body,headers:{host:'test.local',...(origin?{origin:'https://test.local'}:{}),...(actor?{cookie:C.COOKIE+'='+C.tokenFor(actors[actor],actor)}:{})}};let result;await handler(req,{setHeader(){},end(value){result={status:this.statusCode,data:JSON.parse(value)};}});return result;}
async function ok(actor,action,body,id){const r=await call(actor,action,body,id);assert.ok(r.status<300,JSON.stringify(r));checks++;return r.data;}
const created=await ok('owner','create',{name:'검증 동호회',region:'경기'}),id=created.id;
assert.equal((await call(null,'notice',{text:'접근 금지'},id)).status,401);checks++;
let row=(await ok('owner','list',null,id)).organizations[0];
assert.equal((await call('owner','notice',{text:'CSRF',revision:row.revision},id,false)).status,403);checks++;
assert.equal((await call('member','notice',{text:'권한 없음',revision:row.revision},id)).status,403);checks++;
async function change(actor,action,fields={}){const r=(await ok(actor,'list',null,id)).organizations[0];return ok(actor,action,{revision:r.revision,...fields},id);}
await change('owner','invite');row=(await ok('owner','list',null,id)).organizations[0];const token=row.state.invite.token;
await change('member','join',{token});assert.equal((await ok('member','list',null,id)).organizations[0].state,undefined);checks++;
await change('owner','member-review',{memberId:actors.member,approve:true});
await change('owner','notice',{text:'함께 라운드해요'});assert.equal((await ok('member','list',null,id)).organizations[0].state.notices[0].text,'함께 라운드해요');checks++;
await change('owner','trial-request',{intent:'yes'});
row=(await ok('owner','list',null,id)).organizations[0];assert.equal((await call('owner','trial-review',{revision:row.revision,approve:true,days:90},id)).status,403);checks++;
await change('admin','trial-review',{approve:true,days:90});
row=(await ok('owner','list',null,id)).organizations[0];assert.equal(row.entitlement.advanced,true);assert.equal(P.entitlement(row.state,Date.now()+91*86400000).advanced,false);checks++;
const course=JSON.parse(fs.readFileSync('data/verified/courses.json'))[0];await change('owner','meeting',{title:'정기 경기',date:'2027-01-01',courseId:course.id});row=(await ok('owner','list',null,id)).organizations[0];assert.equal(row.state.meetings[0].courseName,course.name);checks++;
await change('owner','attendance',{meetingId:row.state.meetings[0].id,memberId:actors.member,present:true});
await change('owner','dues',{memberId:actors.member,amount:10000,title:'12월 회비'});
row=(await ok('owner','list',null,id)).organizations[0];assert.equal((await call('owner','notice',{revision:row.revision-1,text:'충돌'},id)).status,409);checks++;
await change('owner','game',{title:'기록 테스트',sourceGameId:'legacy-preserved-id',courseId:course.id,players:[{memberId:actors.member,scores:Array(9).fill(4)}]});
row=(await ok('owner','list',null,id)).organizations[0];assert.equal(row.state.games[0].sourceGameId,'legacy-preserved-id');assert.equal((await call('owner','game',{revision:row.revision,sourceGameId:'legacy-preserved-id',players:[{memberId:actors.member,scores:Array(9).fill(4)}]},id)).status,409);checks++;await change('owner','share-result',{gameId:row.state.games[0].id});row=(await ok('owner','list',null,id)).organizations[0];const shared=await call(null,'result&token='+row.state.games[0].publicToken,null,id);assert.equal(shared.status,200);assert.equal(shared.data.players[0].memberId,undefined);assert.equal(shared.data.players[0].total,36);checks++;const expired={...row.state,trial_end_at:'2020-01-01T00:00:00Z'};await db.query('update platform_organizations set state=$1 where id=$2',[JSON.stringify(expired),id]);
assert.equal((await call('owner','dues',{revision:row.revision,memberId:actors.member,amount:1},id)).status,403);checks++;
row=(await ok('member','list',null,id)).organizations[0];assert.equal(row.state.games[0].players[0].total,36);assert.equal(row.state.dues[0].amount,10000);checks++;
assert.equal((await call('member','admin')).status,403);checks++;
const dashboard=await ok('admin','admin');assert.equal(dashboard.metrics.actualMRR,0);assert.equal(dashboard.metrics.dau,null);checks++;
await change('owner','invite');assert.equal((await call('member','join',{revision:(await ok('owner','list',null,id)).organizations[0].revision,token},id)).status,410);checks++;
console.log(JSON.stringify({passed:checks,environment:'isolated PGlite + real API handler',checks:'authentication, CSRF, roles, invitation rotation, approval, two users, course IDs, trial expiry, retained records, conflict, admin metrics'}));await db.close();
