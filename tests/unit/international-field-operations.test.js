const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite'),R=require('../../lib/international'),{commitHole}=require('../../lib/server/international-operations'),Store=require('../../lib/international-storage');
test('50 simultaneous groups merge without lost scores; retries deduplicate and same-scope conflicts are refused',async()=>{
 const db=new PGlite();try{await db.exec(fs.readFileSync('db/international.sql','utf8'));await db.exec(fs.readFileSync('db/international-field-operations.sql','utf8'));
 const sql={query:async(q,p)=>(await db.query(q,p)).rows},id=crypto.randomUUID(),state=R.setup({title:'동시입력200명',venueId:R.venues[0].id,holes:9,players:Array.from({length:200},(_,i)=>'선수'+i).join('\n')});state.status='live';for(let g=1;g<=50;g++)state.judges[g]='kakao:'+g;
 await sql.query('insert into international_events(id,owner_id,state) values($1,$2,$3::jsonb)',[id,'kakao:999',JSON.stringify(state)]);
 const event={id,state};const commands=Array.from({length:50},(_,n)=>({action:'hole-out',group:n+1,hole:1,confirmed:true,scopeVersion:0,requestId:crypto.randomUUID(),entries:state.players.filter(p=>p.group===n+1).map(p=>({playerId:p.id,value:4}))}));
 const replies=await Promise.all(commands.map((c,i)=>commitHole(sql,event,'kakao:'+(i+1),c)));assert.ok(replies.every(r=>r.ok));
 const saved=(await sql.query('select state,revision from international_events where id=$1',[id]))[0];assert.equal(R.progress(saved.state).entered,200);assert.equal(saved.revision,50);assert.equal(Object.keys(saved.state.scoreVersions).length,50);
 await Promise.all(Array.from({length:8},()=>commitHole(sql,{id,state:saved.state},'kakao:1',commands[0])));
 assert.equal((await sql.query('select count(*)::int n from international_audit where event_id=$1',[id]))[0].n,50);
 await assert.rejects(()=>commitHole(sql,{id,state:saved.state},'kakao:1',{...commands[0],requestId:crypto.randomUUID()}),/scope_conflict/);
 const change={...commands[0],scopeVersion:1,requestId:crypto.randomUUID(),entries:commands[0].entries.map(e=>({...e,value:3}))};
 await assert.rejects(()=>commitHole(sql,{id,state:saved.state},'kakao:1',change),/correction_reason_required/);
 await commitHole(sql,{id,state:saved.state},'kakao:1',{...change,reason:'기록지 대조 후 정정'});
 const audit=(await sql.query('select after_state from international_audit order by id desc limit 1'))[0].after_state;assert.equal(audit.reason,'기록지 대조 후 정정');assert.equal(audit.format,'hole-delta-v1');
 }finally{await db.close();}
});
test('device drafts survive recreation, and are isolated by event and signed-in identity',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),key:n=>[...data.keys()][n],get length(){return data.size;}};
 const a=Store.create(storage,'event-a','kakao:1');a.put(1,2,{inputs:[{id:'p1',value:'3'}],command:{requestId:'stable'}});
 a.setCursor(1,2);assert.deepEqual(a.getCursor(),{group:'1',hole:'2'});assert.equal(a.all().length,1);assert.equal(Store.create(storage,'event-a','kakao:1').get(1,2).inputs[0].value,'3');assert.equal(Store.create(storage,'event-a','kakao:2').get(1,2),null);assert.equal(Store.create(storage,'event-b','kakao:1').all().length,0);a.remove(1,2);assert.equal(a.all().length,0);
});
test('CSV formula protection and countback affect finalized ties only',()=>{
 const s=R.setup({title:'=formula',venueId:R.venues[0].id,holes:9,tieRule:'countback',players:'=HYPERLINK("bad")\n정상선수'});s.status='live';s.scores={p1:{1:5,2:4,3:4,4:4,5:4,6:4,7:4,8:4,9:3},p2:{1:3,2:4,3:4,4:4,5:4,6:4,7:4,8:4,9:5}};
 assert.equal(R.board(s)[0].rank,1);assert.equal(R.board(s)[1].rank,1);s.status='finished';assert.equal(R.board(s)[0].id,'p1');assert.equal(R.board(s)[1].rank,2);const csv=R.resultsCSV(s);assert.ok(csv.includes("'=formula"));assert.ok(csv.includes("'=HYPERLINK"));
});

test('next hole selection resumes missing shotgun holes and returns null only when all are verified',()=>{const s=R.setup({title:'재개',venueId:R.venues[0].id,holes:9,players:'가\n나'});s.scores={p1:{1:4,2:3,4:3,5:4,6:3,7:4,8:3,9:4},p2:{1:4,2:3,4:3,5:4,6:3,7:4,8:3,9:4}};assert.equal(R.nextHole(s,1,9),3);s.scores.p1[3]=4;s.scores.p2[3]=4;assert.equal(R.nextHole(s,1,3),null);});
