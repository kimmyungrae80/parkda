const test=require('node:test'),assert=require('node:assert/strict'),R=require('../../lib/home-course-selection');
test('new openings use rolling calendar months, not announcement or verification dates',()=>{
 assert.equal(R.cutoff('2026-12-05'),'2026-09-05');assert.equal(R.cutoff('2026-05-31'),'2026-02-28');
 const row=opened_at=>({kind:'new_opening',opened_at,source_url:'https://official.example/open'});
 assert.deepEqual(R.recent([row('2026-09-04'),row('2026-09-05'),row('2026-12-06'),row('2026-12-05'),{...row('2026-11-01'),kind:'seasonal_reopening'}],'2026-12-05').map(x=>x.opened_at),['2026-12-05','2026-09-05']);
 assert.equal(R.recent([row('2026-02-30')],'2026-03-01').length,0);
});
test('certified collection requires explicit official list evidence and preserves validity uncertainty',()=>{
 const good={name:'나구장',certifications:[{listed:true,certification_number:'제1호',certification_url:'https://www.kpga7330.com/certification/certified-courses',current_status:'validity_unknown'}]};
 assert.equal(R.certified([good,{name:'가구장',certifications:[{...good.certifications[0],certification_url:'https://other.example/list'}]}]).length,1);
 assert.equal(R.certification(good).current_status,'validity_unknown');
});
