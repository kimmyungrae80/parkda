const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../../lib/meeting-logic');
test('only creator deletes a meeting; participant history and connected game survive',()=>{
 const m={...M.createMeetup({capacity:2,creatorId:'작성자'}),gameCode:'ABCD'};M.join(m,'참가자');M.join(m,'대기자');
 const before=JSON.stringify(m);assert.equal(M.remove(m,'참가자').reason,'forbidden');assert.equal(M.remove(m,'').reason,'forbidden');assert.equal(JSON.stringify(m),before);
 assert.equal(M.remove(m,'작성자','2026-12-05T12:00:00Z').ok,true);assert.equal(m.status,'deleted');assert.equal(m.gameCode,'ABCD');assert.equal(m.participants.length,2);assert.deepEqual(m.waitlist,['대기자']);
 assert.equal(M.visibleTo([m],[]).length,0);assert.equal(M.join(m,'새 참가자').ok,false);assert.equal(M.setClosed(m,'작성자',false).ok,false);assert.equal(M.confirmAll(m,'작성자').ok,false);assert.equal(M.remove(m,'작성자').reason,'deleted');
 assert.equal(M.visibleTo(JSON.parse(JSON.stringify([m])),[]).length,0);
});
const vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../../index.html'),'utf8'),ui=html.slice(html.indexOf('async function deleteMeeting(id)'),html.indexOf('function updMeeting(id, fn)'));
function controller(){let saved=JSON.stringify([{id:'one',title:'샘플',...M.createMeetup({capacity:2,creatorId:'작성자'})}]);const messages=[];const c={S:{user:{name:'작성자',phone:'test-owner'}},PD_MEET:M,DK:{meets:'test-meetings'},meetAll:()=>JSON.parse(saved),PARKDA_CONFIRM:async()=>true,localStorage:{setItem(k,v){saved=v;}},toast:s=>messages.push(s),renderTogether(){},renderHomeSections(){},messages};c.meName=()=>c.S.user?.name||'';vm.createContext(c);vm.runInContext(ui,c);return c;}
test('cancel and failed persistence never report deletion; successful deletion survives reload',async()=>{
 const c=controller();c.PARKDA_CONFIRM=async()=>false;await c.deleteMeeting('one');assert.equal(c.meetAll()[0].status,'open');assert.equal(c.messages.length,0);
 c.PARKDA_CONFIRM=async()=>true;const save=c.localStorage.setItem;c.localStorage.setItem=()=>{throw Error('quota');};await c.deleteMeeting('one');assert.equal(c.meetAll()[0].status,'open');assert.match(c.messages.pop(),/저장하지 못/);
 c.localStorage.setItem=save;await c.deleteMeeting('one');assert.equal(c.meetAll()[0].status,'deleted');assert.match(c.messages.pop(),/삭제했어요/);
});
test('identity is rechecked after the confirmation dialog',async()=>{const c=controller();c.PARKDA_CONFIRM=async()=>{c.S.user={name:'참가자',phone:'different-owner'};return true;};await c.deleteMeeting('one');assert.equal(c.meetAll()[0].status,'open');assert.match(c.messages.pop(),/로그인 상태/);});
