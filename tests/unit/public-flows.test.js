const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../../lib/public-flows');
test('public routes retain shareable Dafun, business, course and return context',()=>{
 assert.equal(P.parse(P.hashFor('pg-dafun')).id,'pg-dafun');
 assert.equal(P.parse(P.hashFor('pg-dafun',{section:'education'})).section,'education');
 assert.equal(P.parse(P.hashFor('pg-dafun',{section:'international'})).section,'international');
 assert.equal(P.parse(P.hashFor('pg-video',{from:'dafun'})).from,'dafun');
 assert.equal(P.parse(P.hashFor('pg-course',{courseId:'park-123',view:'food'})).courseId,'park-123');
 assert.equal(P.parse('#/course/<script>'),null);
 assert.equal(P.parse('#/unknown'),null);
 assert.equal(P.parse('#/venues?region=서울&q=한강').q,'한강');
 assert.equal(P.parse(P.hashFor('pg-venues',{q:'경주',view:'map'})).view,'map');
});
test('event status uses actual inclusive dates, not a recent verification timestamp',()=>{
 const day='2026-12-05';
 assert.equal(P.tournamentStatus({date_start:'2025-11-18',checked_at:day},day),'ended');
 assert.equal(P.tournamentStatus({date_start:'2026-12-05'},day),'ongoing');
 assert.equal(P.tournamentStatus({date_start:'2026-12-04',date_end:day},day),'ongoing');
 assert.equal(P.tournamentStatus({date_start:'2026-12-06'},day),'upcoming');
 for(const t of [{},{date_start:'2026-02-30'},{date_start:day,date_end:'2026-12-01'}])assert.equal(P.tournamentStatus(t,day),'unknown');
});
test('district filters never promote 읍 면 동 to 시 군 구',()=>{
 assert.equal(P.district({region:'세종',city:'가람동'}),'세종시');
 assert.equal(P.district({region:'경남',city:'적중면',address:'경상남도 적중면 상부리'}),'');
 assert.equal(P.district({region:'강원',city:'원덕읍',address:'강원특별자치도 원덕읍 월천리'}),'');
 assert.equal(P.district({region:'경기',city:'수원시',address:'경기도 수원시 장안구'}),'수원시 장안구');
 assert.equal(P.district({region:'서울',city:'영등포구'}),'영등포구');
});
test('only verified configured channels become actionable',()=>{
 assert.equal(P.validContact(null),false);
 assert.equal(P.validContact({type:'email',value:'operator@example.com'}),false);
 assert.equal(P.validContact({verified:true,type:'form',value:'javascript:alert(1)'}),false);
 assert.match(P.contactHref({verified:true,type:'email',value:'test@example.com'},'교육'),/^mailto:test@example.com\?subject=/);
 assert.equal(new URL(P.contactHref({verified:true,type:'form',value:'https://example.com/form',prefillField:'category'},'여행')).searchParams.get('category'),'여행');
});
test('game timestamps use the Korean calendar rather than the previous UTC date',()=>{
 assert.match(P.time('2026-12-04T17:12:00Z'),/2026\. 12\. 05\./);
});
