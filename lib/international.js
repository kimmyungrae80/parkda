/* Shared deterministic tournament rules; unknown scores are never zero. */
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.PARKDA_INT=api;})(typeof window==='object'?window:this,()=>{
 const venues=[
 {id:'artitaya-bangkok',name:'아티타야 CC',country:'태국',region:'방콕',holes:36,url:'https://www.artitaya.com/sub.php?code=RXR2HJSY'},
 {id:'artitaya-chiangmai',name:'치앙마이 CC',country:'태국',region:'치앙마이',holes:27,url:'https://www.artitaya.com/sub.php?code=SKI92HYQ'},
 {id:'artitaya-borneo',name:'보르네오 CC',country:'말레이시아',region:'보르네오',holes:18,url:'https://www.artitaya.com/sub.php?code=DSO89IMN'},
 {id:'artitaya-hokkaido',name:'홋카이도 CC',country:'일본',region:'홋카이도',holes:36,url:'https://www.artitaya.com/sub.php?code=hkIntroduction'}
 ];
 const fail=code=>{throw Object.assign(new Error(code),{status:400});};
 function setup(input){
 const title=String(input.title||'').trim(),venue=venues.find(v=>v.id===input.venueId);
 const holes=Number(input.holes),names=String(input.players||'').split('\n').map(s=>s.trim()).filter(Boolean);
 if(!title||title.length>100||!venue||![9,18,27,36].includes(holes)||names.length<2||names.length>200||names.some(s=>s.length>60))fail('invalid_setup');
 const players=names.map((name,i)=>({id:'p'+(i+1),name,group:Math.floor(i/4)+1}));
 return {title,venueId:venue.id,holes,players,judges:{},scores:{},status:'draft',confirmedVenue:false};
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
 const rows=state.players.map(p=>{const values=Object.values(state.scores[p.id]||{});const played=values.length,total=values.reduce((a,b)=>a+b,0);return {id:p.id,name:p.name,group:p.group,played,total:played?total:null,complete:played===state.holes,relative:played?total-played*4:null};});
 rows.sort((a,b)=>(a.relative===null)-(b.relative===null)||(a.relative??0)-(b.relative??0)||b.played-a.played||a.name.localeCompare(b.name,'ko'));
 let last=null,rank=0;rows.forEach((r,i)=>{if(r.relative===null){r.rank=null;return;}const key=r.relative+'|'+r.played;if(key!==last)rank=i+1;r.rank=rank;last=key;});return rows;
 }
 return {venues,setup,score,board};
});
