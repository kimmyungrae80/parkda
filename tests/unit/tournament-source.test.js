const {test}=require('node:test'),assert=require('node:assert/strict');
const {normalize,fetchOfficial,merge}=require('../../lib/tournament-source');
const row={id:'11111111-1111-4111-8111-111111111111',name:'전국 파크골프 대회',start_at:'2026-12-19T00:00:00.000Z',end_at:'2026-12-20T00:00:00.000Z',venue:'밀양 구장',status:'CLOSED'};
test('official normalization preserves real dates, source identity and separates registration from event status',()=>{const t=normalize(row,'2026-12-05');assert.equal(t.date_start,'2026-12-19');assert.equal(t.source_status,'CLOSED');assert.equal(t.organizer,null);assert.match(t.source_url,/competitions\/111/);assert.equal(normalize({...row,name:'다른 종목'},'2026-12-05'),null);assert.equal(merge([t],[{...t,venue:'변경 구장'}]).length,1);assert.equal(merge([t],[{...t,venue:'변경 구장'}])[0].venue,'변경 구장');});
test('all official pages are read; checked date uses Korea and empty upstream is rejected',async()=>{let count=0;const rows=await fetchOfficial(async()=>({ok:true,json:async()=>({status:'success',data:[{...row,id:count++?'22222222-2222-4222-8222-222222222222':row.id}],pagination:{totalPages:2}})}),new Date('2026-12-04T16:00:00Z'));assert.equal(rows.length,2);assert.equal(rows[0].checked_at,'2026-12-05');await assert.rejects(fetchOfficial(async()=>({ok:true,json:async()=>({status:'success',data:[]})})),/official_empty/);});
test('API preserves verified records when the official feed fails and rejects writes',async()=>{
 const old=global.fetch;global.fetch=async()=>{throw Error('offline');};const handler=require('../../api/tournaments');
 const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},end(body){this.body=JSON.parse(body);}});
 try{const r=response();await handler({method:'GET'},r);assert.equal(r.body.officialRefresh,'snapshot');assert.ok(r.body.items.length>=50);assert.ok(r.body.items.some(x=>x.date_start==='2026-12-19'));const bad=response();await handler({method:'POST'},bad);assert.equal(bad.statusCode,405);}
 finally{global.fetch=old;}
});
