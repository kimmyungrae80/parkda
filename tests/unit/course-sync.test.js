const test=require('node:test');const assert=require('node:assert/strict');
const {present}=require('../../api/courses');
function res(){return {headers:{},setHeader(k,v){this.headers[k]=v},end(v){this.body=JSON.parse(v)}};}
test('unconfigured catalogue preserves all 381 legacy IDs',async()=>{const h=require('../../api/courses');const r=res();await h({method:'GET'},r);assert.equal(r.statusCode,200);assert.equal(r.body.courses.length,require('../../data/verified/courses.json').length);const ids=new Set(r.body.courses.map(c=>c.id));assert.ok(require('../fixtures/course_ids_before_kpga.json').every(id=>ids.has(id)));assert.deepEqual(r.body.courses.map(c=>c.id),require('../../data/verified/courses.json').map(c=>c.id));});
test('admin endpoint rejects missing auth before querying data',async()=>{const r=res();await require('../../api/course-sync')({method:'GET',headers:{}},r);assert.equal(r.statusCode,401);assert.equal(r.body.error,'unauthorized');});
test('expired or undated certificates cannot become current',()=>{assert.equal(present({certifications:[{certification_status:'valid',certification_number:'1',certification_url:'https://example.org'}]}).certification_status,'unknown');assert.equal(present({certifications:[{certification_status:'valid',certification_number:'1',certification_url:'https://example.org',valid_from:'2000-01-01',valid_until:'2001-01-01'}]}).certification_status,'unknown');});
test('verified user without admin role is denied',async()=>{
 const old=global.fetch;process.env.COURSE_SYNC_SUPABASE_URL='https://fixture.supabase.co';process.env.COURSE_SYNC_ANON_KEY='fixture-anon';
 global.fetch=async url=>({ok:true,json:async()=>url.includes('/auth/')?{id:'user-1'}:[]});
 try{const r=res();await require('../../api/course-sync')({method:'GET',headers:{authorization:'Bearer fixture'}},r);assert.equal(r.statusCode,403);}finally{global.fetch=old;delete process.env.COURSE_SYNC_SUPABASE_URL;delete process.env.COURSE_SYNC_ANON_KEY;}
});
test('approval calls transactional RPC with authenticated user JWT',async()=>{
 const old=global.fetch;process.env.COURSE_SYNC_SUPABASE_URL='https://fixture.supabase.co';process.env.COURSE_SYNC_ANON_KEY='fixture-anon';let rpc;
 global.fetch=async(url,opts)=>{if(url.includes('/rpc/'))rpc={url,opts};return {ok:true,json:async()=>url.includes('/auth/')?{id:'admin-1'}:url.includes('/rpc/')?{status:'approved'}:[{user_id:'admin-1'}]};};
 try{const r=res();await require('../../api/course-sync')({method:'POST',headers:{authorization:'Bearer fixture',host:'localhost',origin:'http://localhost'},body:{action:'approved',id:'fixture-item',note:'checked'}},r);assert.equal(r.statusCode,200);assert.ok(rpc.url.endsWith('/review_course_item'));assert.equal(JSON.parse(rpc.opts.body).decision,'approved');assert.equal(rpc.opts.headers.Authorization,'Bearer fixture');}finally{global.fetch=old;delete process.env.COURSE_SYNC_SUPABASE_URL;delete process.env.COURSE_SYNC_ANON_KEY;}
});
test('invalid calendar dates cannot produce a current certification',()=>{assert.equal(present({certifications:[{certification_status:'valid',certification_number:'1',certification_url:'https://example.org',valid_from:'0000-00-00',valid_until:'9999-99-99'}]}).certification_status,'unknown');});
