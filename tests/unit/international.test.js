const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const R=require('../../lib/international'),{PGlite}=require('@electric-sql/pglite');
process.env.COMMUNITY_SESSION_SECRET='isolated-test-secret';
let activeDb;process.env.DATABASE_URL='isolated';const neonPath=require.resolve('@neondatabase/serverless');require(neonPath);require.cache[neonPath].exports={neon:()=>({query:async(q,p)=>(await activeDb.query(q,p)).rows})};
const C=require('../../lib/server/community'),api=require('../../api/international');
test('200 players, stable player identities, absent scores and shared ranks',()=>{
 const s=R.setup({title:'국제대회',venueId:R.venues[0].id,holes:9,players:Array.from({length:200},(_,i)=>'선수'+i).join('\n')});
 assert.equal(s.players.length,200);assert.equal(new Set(s.players.map(p=>p.group)).size,50);assert.equal(R.board(s)[0].total,null);
 assert.throws(()=>R.setup({title:'x',venueId:R.venues[0].id,holes:9,players:Array(201).fill('선수').join('\n')}));
 s.status='live';s.judges={'1':'kakao:1002'};const a=R.score(s,{playerId:'p1',hole:1,value:4},'kakao:1002');const b=R.score(a,{playerId:'p2',hole:1,value:4},'kakao:1002');assert.equal(R.board(b)[0].rank,1);assert.equal(R.board(b)[1].rank,1);
 assert.throws(()=>R.score(s,{playerId:'p1',hole:1,value:4},'kakao:999'));assert.throws(()=>R.score(s,{playerId:'p1',hole:1,value:0},'kakao:1002'));
});
test('isolated DB API enforces ownership, assignment, atomic audit, conflicts and finish',async()=>{
 const db=new PGlite();activeDb=db;try{await db.exec(fs.readFileSync('db/community.sql','utf8'));await db.exec(fs.readFileSync('db/international.sql','utf8'));await db.exec(fs.readFileSync('db/international-field-operations.sql','utf8'));
 C.db=()=>({query:async(q,p)=>(await db.query(q,p)).rows});await db.exec("insert into community_members(id,nickname) values('kakao:1001','운영자');insert into community_admins values('kakao:1001')");
 async function call(method,id,actor,input){let result;const req={method,url:'/api/international'+(id?'?id='+id:''),headers:{host:'test.local',origin:'https://test.local',cookie:actor?C.COOKIE+'='+C.tokenFor(actor,'테스트'):''},body:input};const res={statusCode:200,setHeader(){},end(s){result={status:this.statusCode,body:JSON.parse(s)}}};await api(req,res);return result;}
 const input={title:'국제대회',venueId:R.venues[0].id,holes:9,players:'선수1\n선수2'};
 assert.equal((await call('POST',null,'kakao:1002',input)).status,403);
 const made=await call('POST',null,'kakao:1001',input),id=made.body.id;assert.equal(made.status,201);assert.equal((await call('GET',id,null)).status,404);
 let revision=0;async function post(actor,data){let scoped={};if(['hole-out','draft-scores','verify-scores'].includes(data.action)){const state=(await db.query('select state from international_events where id=$1',[id])).rows[0].state;scoped={requestId:require('node:crypto').randomUUID(),scopeVersion:state.scoreVersions?.['1:'+data.hole]||0};}return call('POST',id,actor,{revision,...scoped,...data});}
 assert.equal((await post('kakao:1001',{action:'start',confirmedVenue:true})).status,409);
 assert.equal((await post('kakao:1001',{action:'judge',group:1,judgeId:'kakao:1002'})).status,200);revision++;
 assert.equal((await post('kakao:1001',{action:'start',confirmedVenue:true})).status,200);revision++;
 const publicBoard=await call('GET',id,null);assert.equal(publicBoard.status,200);assert.equal(publicBoard.body.judges,undefined);assert.equal(publicBoard.body.board[0].total,null);
 assert.equal((await post('kakao:1003',{action:'draft-scores',hole:1,entries:[{playerId:'p1',value:4}]})).status,403);
 assert.equal((await post('kakao:1001',{action:'finish'})).status,409);
 assert.equal((await post('kakao:1002',{action:'draft-scores',hole:1,entries:[{playerId:'p1',value:4}]})).status,200);
 const staged=await call('GET',id,null);assert.equal(staged.body.board[0].total,null);assert.equal(staged.body.progress.pending,1);assert.deepEqual(staged.body.pendingScores,{});assert.equal(staged.body.state.pendingScores,undefined);
 assert.equal((await post('kakao:1002',{action:'verify-scores',group:1,hole:1,scopeVersion:0})).status,409);revision++;
 assert.equal((await post('kakao:1002',{action:'verify-scores',group:1,hole:1})).status,200);revision++;
 assert.equal((await call('GET',id,null)).body.progress.pending,0);
 assert.equal((await post('kakao:1002',{action:'hole-out',group:1,hole:2,confirmed:true,entries:[{playerId:'p1',value:4},{playerId:'p2',value:4}]})).status,200);revision++;
 assert.equal((await call('GET',id,null)).body.progress.entered,3);
 for(let hole=1;hole<=9;hole++){if(hole===2)continue;
  const entries=(hole===1?['p2']:['p1','p2']).map(playerId=>({playerId,value:4}));
  assert.equal((await post('kakao:1002',{action:'draft-scores',hole,entries})).status,200);revision++;
  assert.equal((await post('kakao:1001',{action:'finish'})).status,409);
  assert.equal((await post('kakao:1002',{action:'verify-scores',group:1,hole})).status,200);revision++;
 }
 assert.equal((await post('kakao:1001',{action:'finish'})).status,200);revision++;
 assert.equal((await post('kakao:1002',{action:'draft-scores',hole:1,entries:[{playerId:'p1',value:5}]})).status,400);
 const unchanged=await call('GET',id+'&since='+revision,null);assert.equal(unchanged.body.unchanged,true);assert.equal(unchanged.body.state,undefined);
 const final=await call('GET',id,null);assert.equal(final.body.board[0].total,36);assert.equal(final.body.board[1].rank,1);
 assert.equal((await db.query('select count(*)::int as n from international_audit')).rows[0].n,revision);
 assert.equal((await post('kakao:1002',{action:'delete',confirmed:true})).status,403);
 assert.equal((await post('kakao:1001',{action:'delete'})).status,400);
 assert.equal((await call('POST',id,'kakao:1001',{action:'delete',confirmed:true,revision:revision-1})).status,409);
 assert.equal((await post('kakao:1001',{action:'delete',confirmed:true})).status,200);
 assert.equal((await call('GET',id,null)).status,404);
 assert.equal((await call('GET',id+'&since='+revision,null)).status,404);
 assert.equal((await call('POST',id,'kakao:1002',{action:'draft-scores'})).status,404);
 assert.equal((await call('GET',null,'kakao:1001')).body.events.length,0);
 const archived=(await db.query('select state from international_events where id=$1',[id])).rows[0].state;
 assert.equal(archived.status,'deleted');assert.equal(archived.scores.p1['1'],4);
 assert.equal((await db.query("select action from international_audit where event_id=$1 order by id desc limit 1",[id])).rows[0].action,'delete');
 for(const status of ['draft','live']){
  const other=await call('POST',null,'kakao:1001',input),eid=other.body.id;
  if(status==='live'){await db.query("update international_events set state=jsonb_set(state,'{status}','\"live\"'::jsonb) where id=$1",[eid]);assert.equal((await call('POST',eid,'kakao:1001',{action:'delete',confirmed:true,revision:0})).status,409);}
  assert.equal((await call('POST',eid,'kakao:1001',{action:'delete',confirmed:true,stopLive:status==='live',revision:0})).status,200);
 }

 }finally{await db.close();}
});

test('progress exposes every hole and group; pending values cannot change rankings until verification',()=>{
 let s=R.setup({title:'홀진행',venueId:R.venues[0].id,holes:9,groupSize:3,players:'가\n나\n다\n라\n마\n바'});
 assert.equal(new Set(s.players.map(p=>p.group)).size,2);
 s=R.move(s,'p1',2);assert.equal(s.players.find(p=>p.id==='p1').group,2);assert.equal(s.players.find(p=>p.id==='p6').group,1);assert.equal(s.players.length,6);
 s.status='live';s.judges={'1':'kakao:1','2':'kakao:2'};
 const before=JSON.stringify(s);assert.throws(()=>R.stage(s,{hole:1,entries:[{playerId:'p2',value:3},{playerId:'p1',value:3}]},'kakao:1'));assert.equal(JSON.stringify(s),before);
 s=R.stage(s,{hole:3,entries:[{playerId:'p2',value:3}]},'kakao:1');assert.equal(R.board(s).find(p=>p.id==='p2').total,null);assert.equal(R.progress(s).pending,1);
 s=R.verify(s,{group:1,hole:3},'kakao:1');const progress=R.progress(s);
 assert.equal(progress.holes.length,9);assert.equal(progress.groups.length,2);assert.equal(progress.entered,1);assert.equal(progress.holes[0].entered,0);assert.equal(progress.holes[2].entered,1);assert.equal(progress.slots,54);assert.equal(R.board(s).find(p=>p.id==='p2').relative,-1);
 s=R.stage(s,{hole:3,entries:[{playerId:'p2',value:null}]},'kakao:1');assert.equal(R.progress(s).entered,1);s=R.verify(s,{group:1,hole:3},'kakao:1');assert.equal(R.progress(s).entered,0);
});
test('hole-out verifies the entire assigned group atomically without publishing blanks',()=>{
 let s=R.setup({title:'홀아웃',venueId:R.venues[0].id,holes:9,players:'가\n나\n다\n라'});s.status='live';s.judges={'1':'kakao:1'};
 const input={group:1,hole:2,confirmed:true,entries:s.players.map((p,i)=>({playerId:p.id,value:3+i}))};
 const original=JSON.stringify(s);
 assert.throws(()=>R.holeOut(s,{...input,confirmed:false},'kakao:1'));
 assert.throws(()=>R.holeOut(s,{...input,entries:input.entries.slice(1)},'kakao:1'));
 assert.throws(()=>R.holeOut(s,input,'kakao:2'));
 assert.equal(JSON.stringify(s),original);
 const next=R.holeOut(s,input,'kakao:1');assert.equal(R.progress(next).entered,4);assert.equal(R.progress(next).pending,0);assert.equal(R.progress(next).holes[1].entered,4);assert.equal(R.board(next).find(p=>p.id==='p1').relative,0);
});
