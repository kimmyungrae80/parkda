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
 const db=new PGlite();activeDb=db;try{await db.exec(fs.readFileSync('db/community.sql','utf8'));await db.exec(fs.readFileSync('db/international.sql','utf8'));
 C.db=()=>({query:async(q,p)=>(await db.query(q,p)).rows});await db.exec("insert into community_members(id,nickname) values('kakao:1001','운영자');insert into community_admins values('kakao:1001')");
 async function call(method,id,actor,input){let result;const req={method,url:'/api/international'+(id?'?id='+id:''),headers:{host:'test.local',origin:'https://test.local',cookie:actor?C.COOKIE+'='+C.tokenFor(actor,'테스트'):''},body:input};const res={statusCode:200,setHeader(){},end(s){result={status:this.statusCode,body:JSON.parse(s)}}};await api(req,res);return result;}
 const input={title:'국제대회',venueId:R.venues[0].id,holes:9,players:'선수1\n선수2'};
 assert.equal((await call('POST',null,'kakao:1002',input)).status,403);
 const made=await call('POST',null,'kakao:1001',input),id=made.body.id;assert.equal(made.status,201);assert.equal((await call('GET',id,null)).status,404);
 let revision=0;async function post(actor,data){return call('POST',id,actor,{revision,...data});}
 assert.equal((await post('kakao:1001',{action:'start',confirmedVenue:true})).status,409);
 assert.equal((await post('kakao:1001',{action:'judge',group:1,judgeId:'kakao:1002'})).status,200);revision++;
 assert.equal((await post('kakao:1001',{action:'start',confirmedVenue:true})).status,200);revision++;
 const publicBoard=await call('GET',id,null);assert.equal(publicBoard.status,200);assert.equal(publicBoard.body.judges,undefined);assert.equal(publicBoard.body.board[0].total,null);
 assert.equal((await post('kakao:1003',{action:'score',playerId:'p1',hole:1,value:4})).status,403);
 assert.equal((await post('kakao:1001',{action:'finish'})).status,409);
 assert.equal((await post('kakao:1002',{action:'score',playerId:'p1',hole:1,value:4})).status,200);
 assert.equal((await post('kakao:1002',{action:'score',playerId:'p1',hole:1,value:5})).status,409);revision++;
 for(const playerId of ['p1','p2'])for(let hole=1;hole<=9;hole++){if(playerId==='p1'&&hole===1)continue;assert.equal((await post('kakao:1002',{action:'score',playerId,hole,value:4})).status,200);revision++;}
 assert.equal((await post('kakao:1001',{action:'finish'})).status,200);revision++;
 assert.equal((await post('kakao:1002',{action:'score',playerId:'p1',hole:1,value:5})).status,400);
 const final=await call('GET',id,null);assert.equal(final.body.board[0].total,36);assert.equal(final.body.board[1].rank,1);
 assert.equal((await db.query('select count(*)::int as n from international_audit')).rows[0].n,revision);
 }finally{await db.close();}
});
