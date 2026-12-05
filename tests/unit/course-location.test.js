const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync(require('node:path').join(__dirname,'../../lib/course-location.js'),'utf8');
function setup(fetch){const ctx={fetch};vm.runInNewContext(code,ctx);return ctx.PARKDA_LOCATION;}
test('trusted coordinates bypass geocoding and address lookup never changes source course',async()=>{
 let calls=0;const api=setup(async()=>{calls++;return {ok:true,json:async()=>({lat:37.5,lng:127})};});
 const course={address:'서울특별시 주소',map_visible:false,latitude:0,longitude:0};
 const [a,b]=await Promise.all([api.resolve(course),api.resolve(course)]);assert.equal(calls,1);assert.equal(a,b);assert.equal(a.addressBased,true);assert.equal(course.latitude,0);
 await api.resolve(course);assert.equal(calls,1);
 const coord=await api.resolve({map_visible:true,latitude:37.2,longitude:127.2});assert.equal(coord.addressBased,false);assert.equal(calls,1);
});
test('failed and invalid address results can retry instead of poisoning cache',async()=>{
 let calls=0;const api=setup(async()=>({ok:true,json:async()=>++calls===1?{lat:0,lng:0}:{lat:37.5,lng:127}}));
 const c={address:'경기도 가평군 주소'};assert.equal(await api.resolve(c),null);assert.equal((await api.resolve(c)).addressBased,true);assert.equal(await api.resolve({}),null);
});
test('descriptive addresses fall back to the actual address in parentheses',async()=>{
 const queries=[];const api=setup(async url=>{queries.push(decodeURIComponent(url));return queries.length===1?{ok:false,status:404}:{ok:true,json:async()=>({lat:37.5,lng:127})};});
 assert.ok(await api.resolve({region:'서울',address:'여의도 한강시민공원 내 (영등포구 여의도동 8)'}));assert.match(queries[1],/서울 영등포구 여의도동 8/);
});
