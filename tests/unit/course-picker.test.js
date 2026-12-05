const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../../index.html'),'utf8');
const code=html.slice(html.indexOf('function courseSearchHits'),html.indexOf('function showCoursePicked'));
const ctx={};vm.createContext(ctx);vm.runInContext(code,ctx);
test('name, region and address search tolerates Korean spaces and limits candidates to eight',()=>{const rows=Array.from({length:12},(_,i)=>({id:'pg-'+i,name:'가평 파크골프장 '+i,region:'경기',address:'가평군 청평면'}));for(const q of ['가평파크','경기 가평','청평면'])assert.equal(ctx.courseSearchHits(rows,q).length,8);assert.equal(ctx.courseSearchHits(rows,'없는구장').length,0);assert.equal(ctx.courseSearchHits(rows,'가평 11')[0].id,'pg-11');});
test('same-name courses preserve different shared IDs and location choices',()=>{const rows=[{id:'one',name:'공설 파크골프장',address:'양주시 광적면'},{id:'two',name:'공설 파크골프장',address:'가평군 청평면'}];assert.equal(ctx.courseSearchHits(rows,'양주')[0].id,'one');assert.equal(ctx.courseSearchHits(rows,'청평')[0].id,'two');});
