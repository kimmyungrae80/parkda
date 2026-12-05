/* Shared deterministic tournament rules; unknown scores are never zero. */
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.PARKDA_INT=api;})(typeof window==='object'?window:this,()=>{
 const venues=[
 {id:'artitaya-bangkok',name:'아티타야 CC',country:'태국',region:'방콕',holes:36,url:'https://www.artitaya.com/sub.php?code=RXR2HJSY'},
 {id:'artitaya-chiangmai',name:'치앙마이 CC',country:'태국',region:'치앙마이',holes:27,url:'https://www.artitaya.com/sub.php?code=SKI92HYQ'},
 {id:'artitaya-borneo',name:'보르네오 CC',country:'말레이시아',region:'보르네오',holes:18,url:'https://www.artitaya.com/sub.php?code=DSO89IMN'},
 {id:'artitaya-hokkaido',name:'홋카이도 CC',country:'일본',region:'홋카이도',holes:36,url:'https://www.artitaya.com/sub.php?code=hkIntroduction'}
 ];
 const fail=code=>{throw Object.assign(new Error(code),{status:400});};
 // Default accepts clipboard rows/cells and continuous space-separated names.
 // Line mode preserves spaces inside international player names.
 function parsePlayers(value,mode='auto'){
 if(!['auto','lines'].includes(mode))fail('invalid_player_format');
 return String(value||'').replace(/\uFEFF/g,'').split(mode==='lines'?/[\r\n\t]+/:/[\s,;，、；]+/u).map(s=>s.trim()).filter(Boolean);
 }
 function setup(input){
 const title=String(input.title||'').trim(),venue=venues.find(v=>v.id===input.venueId);
 const holes=Number(input.holes),names=parsePlayers(input.players,input.playerFormat||'auto');
 if(!title||title.length>100||!venue||![9,18,27,36].includes(holes)||names.length<2||names.length>200||names.some(s=>s.length>60))fail('invalid_setup');
 const tieRule=input.tieRule||'joint';if(!['joint','countback'].includes(tieRule))fail('invalid_tie_rule');
 const groupSize=Number(input.groupSize||4);if(![3,4].includes(groupSize))fail('invalid_group_size');
 const players=names.map((name,i)=>({id:'p'+(i+1),name,group:Math.floor(i/groupSize)+1}));
 return {title,venueId:venue.id,holes,groupSize,tieRule,pars:Array.from({length:holes},(_,i)=>[4,3,4,3,4,3,4,3,4][i%9]),players,judges:{},scores:{},pendingScores:{},status:'draft',confirmedVenue:false};
 }
 function score(state,input,actor){
 if(state.status!=='live')fail('event_not_live');
 const player=state.players.find(p=>p.id===input.playerId),hole=Number(input.hole),value=input.value===null?null:Number(input.value);
 if(!player||!Number.isInteger(hole)||hole<1||hole>state.holes||value!==null&&(!Number.isInteger(value)||value<1||value>30))fail('invalid_score');
 if(state.judges[String(player.group)]!==actor)throw Object.assign(new Error('judge_forbidden'),{status:403});
 const next=JSON.parse(JSON.stringify(state));next.scores[player.id]||={};
 if(value===null)delete next.scores[player.id][hole];else next.scores[player.id][hole]=value;
 return next;
 }
 function board(state){
 const rows=state.players.map(p=>{const values=Object.values(state.scores[p.id]||{});const played=values.length,total=values.reduce((a,b)=>a+b,0);return {id:p.id,name:p.name,group:p.group,pending:Object.keys(state.pendingScores?.[p.id]||{}).length,pendingHoles:Object.keys(state.pendingScores?.[p.id]||{}).map(Number),played,total:played?total:null,complete:played===state.holes,relative:played?Object.entries(state.scores[p.id]||{}).reduce((sum,[h,value])=>sum+value-par(state,Number(h)),0):null};});
 const tails=p=>[9,6,3,1].map(n=>Array.from({length:Math.min(n,state.holes)},(_,i)=>state.scores[p.id]?.[state.holes-i]||0));
 const tailTotals=p=>tails(p).map(values=>values.reduce((a,b)=>a+b,0));
 const compareTails=(a,b)=>{if(state.status!=='finished'||state.tieRule!=='countback')return 0;const x=tailTotals(a),y=tailTotals(b);return x.map((v,i)=>v-y[i]).find(v=>v!==0)||0;};
 rows.sort((a,b)=>(a.relative===null)-(b.relative===null)||(a.relative??0)-(b.relative??0)||b.played-a.played||compareTails(a,b)||a.name.localeCompare(b.name,'ko'));
 let last=null,rank=0;rows.forEach((r,i)=>{if(r.relative===null){r.rank=null;return;}const key=r.relative+'|'+r.played+(state.status==='finished'&&state.tieRule==='countback'?'|'+tailTotals(r).join('|'):'');if(key!==last)rank=i+1;r.rank=rank;last=key;});return rows;
 }
 function par(state,hole){return state.pars?.[hole-1]??4;}
 function progress(state){
  const rows=board(state),count=state.players.length,slots=count*state.holes,entered=rows.reduce((n,r)=>n+r.played,0);
  const groups=[...new Set(state.players.map(p=>p.group))].sort((a,b)=>a-b).map(g=>{
   const members=rows.filter(p=>p.group===g),done=members.reduce((n,p)=>n+p.played,0);
   return {group:g,players:members.length,entered:done,slots:members.length*state.holes,completed:members.filter(p=>p.complete).length,pending:members.reduce((n,p)=>n+p.pending,0),min:Math.min(...members.map(p=>p.played)),max:Math.max(...members.map(p=>p.played))};
  });
  const holes=Array.from({length:state.holes},(_,i)=>({hole:i+1,par:par(state,i+1),entered:state.players.filter(p=>state.scores[p.id]?.[i+1]!=null).length,pending:state.players.filter(p=>Object.hasOwn(state.pendingScores?.[p.id]||{},i+1)).length,total:count}));
  return {players:count,completed:rows.filter(p=>p.complete).length,started:rows.filter(p=>p.played>0).length,entered,slots,pending:rows.reduce((n,r)=>n+r.pending,0),percent:slots?Math.round(entered/slots*100):0,groups,holes};
 }
 function move(state,playerId,target){
  if(state.status!=='draft')fail('event_locked');
  const next=JSON.parse(JSON.stringify(state)),p=next.players.find(p=>p.id===playerId),g=Number(target),size=next.groupSize||4;
  if(!p||!Number.isInteger(g)||!next.players.some(p=>p.group===g)||p.group===g)fail('invalid_group');
  const from=p.group,members=next.players.filter(p=>p.group===g);
  if(members.length>=size)members[members.length-1].group=from;
  p.group=g;
  if(!next.players.some(p=>p.group===from))delete next.judges[from];
  return next;
 }
 function batch(state,input,actor){
  if(!Array.isArray(input.entries)||!input.entries.length||input.entries.length>4)fail('invalid_batch');
  const seen=new Set();let next=state;
  for(const e of input.entries){if(seen.has(e.playerId))fail('duplicate_player');seen.add(e.playerId);next=score(next,{...e,hole:input.hole},actor);}
  return next;
 }
 function stage(state,input,actor){
  // Validate full batch without publishing any scores.
  batch(state,input,actor);
  const next=JSON.parse(JSON.stringify(state));next.pendingScores||={};
  for(const e of input.entries){next.pendingScores[e.playerId]||={};next.pendingScores[e.playerId][input.hole]=e.value===null?null:Number(e.value);}
  return next;
 }
 function verify(state,input,actor){
  const group=Number(input.group),hole=Number(input.hole);
  const entries=state.players.filter(p=>p.group===group&&Object.hasOwn(state.pendingScores?.[p.id]||{},hole)).map(p=>({playerId:p.id,value:state.pendingScores[p.id][hole]}));
  if(!entries.length)fail('no_pending_scores');
  const next=batch(state,{hole,entries},actor);
  for(const e of entries){delete next.pendingScores[e.playerId][hole];if(!Object.keys(next.pendingScores[e.playerId]).length)delete next.pendingScores[e.playerId];}
  return next;
 }
 function nextHole(state,group,after=0){
 const players=state.players.filter(p=>p.group===Number(group));if(!players.length)return null;
 for(let step=1;step<=state.holes;step++){const h=(Number(after)+step-1)%state.holes+1;if(players.some(p=>state.scores[p.id]?.[h]==null||Object.hasOwn(state.pendingScores?.[p.id]||{},h)))return h;}
 return null;
 }
 function resultsCSV(state){
 const cell=v=>{let s=String(v??'');if(typeof v==='string'&&/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 const rows=[['대회',state.title],['상태',state.status==='finished'?'최종 확정':'잠정 결과'],['동점 규정',state.tieRule==='countback'?'마지막 9·6·3·1홀 카운트백':'공동 순위'],['순위','선수ID','선수','조','검증홀',...Array.from({length:state.holes},(_,i)=>(i+1)+'홀'),'합계','PAR대비']];
 for(const p of board(state))rows.push([p.rank??'',p.id,p.name,p.group,p.played,...Array.from({length:state.holes},(_,i)=>state.scores[p.id]?.[i+1]??''),p.total??'',p.relative??'']);
 return '\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n');
 }
 function holeOut(state,input,actor){
  const group=Number(input.group),members=state.players.filter(p=>p.group===group);
  if(state.judges[String(group)]!==actor)throw Object.assign(new Error('judge_forbidden'),{status:403});
  if(input.confirmed!==true||!members.length||!Array.isArray(input.entries)||input.entries.length!==members.length||input.entries.some(e=>!members.some(p=>p.id===e.playerId)||e.value===null))fail('confirm_all_hole_scores');
  return verify(stage(state,input,actor),{group,hole:input.hole},actor);
 }
 return {venues,parsePlayers,setup,score,board,par,progress,move,batch,stage,verify,holeOut,resultsCSV,nextHole};
});
