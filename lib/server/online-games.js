const crypto=require('node:crypto');
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const copy=v=>structuredClone(v),num=v=>v===null||v===undefined||v===''||v===0?null:Number(v);
const META=['title','date','course','courseId','holes','gs','players','groups','par','unit','groupsConfirmed','status','paused','final','editApproval','editRequest','manualLogs'];
function sanitize(input){
 if(!input||!Array.isArray(input.players)||input.players.length<2||input.players.length>200||input.players.some(p=>typeof p!=='string'||!p.trim()||p.length>60||!/^([\p{L}\p{M}\p{N} .·'’-])+$/u.test(p)||['__proto__','constructor','prototype'].includes(p))||new Set(input.players).size!==input.players.length)throw fail('invalid_players');
 if(![9,18,27,36].includes(input.holes)||!Array.isArray(input.par)||input.par.length!==input.holes||input.par.some(v=>!Number.isInteger(v)||v<2||v>7))throw fail('invalid_holes');
 if(!Array.isArray(input.groups)||!input.groups.length||input.groups.length>200||input.groups.some(g=>!Array.isArray(g.players)||!g.players.length||g.players.length>8||!g.players.includes(g.leader)))throw fail('invalid_groups');
 const assigned=input.groups.flatMap(g=>g.players);if(assigned.length!==input.players.length||new Set(assigned).size!==assigned.length||assigned.some(p=>!input.players.includes(p)))throw fail('invalid_groups');
 if(!String(input.title||'').trim()||String(input.title).length>100||!/^\d{4}-\d{2}-\d{2}$/.test(input.date||'')||!Number.isFinite(Date.parse(input.date))||new Date(input.date).toISOString().slice(0,10)!==input.date)throw fail('invalid_game');
 if(!['wait','play','done','paused','deleted'].includes(input.status||'wait'))throw fail('invalid_status');
 const s=Object.fromEntries(META.filter(k=>input[k]!==undefined).map(k=>[k,copy(input[k])]));
 if([s.title,s.course].some(v=>/[<>]/.test(String(v||''))))throw fail('invalid_text');s.groups=s.groups.map((g,i)=>({no:i+1,leader:g.leader,players:g.players}));
 s.course=String(s.course||'미지정').slice(0,150);s.courseId=typeof s.courseId==='string'?s.courseId.slice(0,100):null;s.status||='wait';s.sd={};
 for(const p of s.players){s.sd[p]=Array.from({length:s.holes},(_,i)=>{const n=num(input.sd?.[p]?.[i]);if(n!==null&&(!Number.isInteger(n)||n<1||n>30))throw fail('invalid_score');return n;});}
 return s;
}
function metadata(s){return Object.fromEntries(META.filter(k=>s[k]!==undefined).map(k=>[k,s[k]]));}
function invitation(){return {token:crypto.randomBytes(24).toString('base64url'),expires_at:new Date(Date.now()+7*86400000).toISOString()};}
function member(row,user){return user&&row.access?.[user.id]?.status==='approved'?row.access[user.id]:null;}
function lobby(row,user,token){
 const owner=user?.id===row.owner_id,m=member(row,user),valid=token&&row.invite?.token===token&&Date.parse(row.invite.expires_at)>Date.now();
 if(!user&&!valid)throw fail('login_required',401);
 return {id:row.id,code:row.code,title:row.state.title,date:row.state.date,course:row.state.course,holes:row.state.holes,players:user?row.state.players:[],authenticated:!!user,owner,approved:owner||!!m,request:user?row.access?.[user.id]?.status||null:null,revision:row.revision};
}
function view(row,user){
 const owner=user?.id===row.owner_id,m=member(row,user);if(!owner&&!m)throw fail('approval_required',403);
 const groups=owner?row.state.groups.map((g,i)=>String(g.no||i+1)):m.scorer?row.state.groups.filter(g=>g.players.includes(m.player)).map((g,i)=>String(g.no||i+1)):[];
 return {game:{...copy(row.state),id:row.id,code:row.code,by:row.state.by||'',serverId:row.id,serverUserId:user.id,serverRevision:row.revision,serverOwner:owner,serverScoreGroups:groups,serverPlayer:m?.player||null},owner,revision:row.revision,...(owner?{requests:Object.entries(row.access).map(([id,v])=>({id,...v})),invite:row.invite}:{})};
}
function update(row,input,user,now=Date.now()){
 const next=copy(row),owner=user.id===row.owner_id,m=member(row,user),action=input.action;
 if(action==='request'){
  if(!row.state.players.includes(input.player))throw fail('unknown_player');
  if(input.token&&(input.token!==row.invite.token||Date.parse(row.invite.expires_at)<=now))throw fail('invite_expired',410);
  if(Object.keys(row.access).length>=250&&!row.access[user.id])throw fail('request_limit',409);
  if(m||owner)return next;
  next.access[user.id]={name:String(user.nickname||'회원').slice(0,60),player:input.player,status:'pending',scorer:false};
 }else if(action==='review'){
  if(!owner)throw fail('forbidden',403);const request=next.access[input.memberId];if(!request||request.status!=='pending')throw fail('not_pending',409);
  if(input.approve===true&&Object.entries(next.access).some(([id,v])=>id!==input.memberId&&v.status==='approved'&&v.player===request.player))throw fail('player_assigned',409);
  request.status=input.approve===true?'approved':'rejected';request.scorer=input.approve===true&&input.scorer===true;
 }else if(action==='revoke'){
  if(!owner)throw fail('forbidden',403);if(!next.access[input.memberId])throw fail('not_pending',404);
  next.access[input.memberId].status='revoked';next.access[input.memberId].scorer=false;
 }else if(action==='invite'){
  if(!owner)throw fail('forbidden',403);next.invite={...invitation(),resultToken:row.invite.resultToken};
 }else if(action==='share-result'){
  if(!owner)throw fail('forbidden',403);next.invite.resultToken=crypto.randomBytes(24).toString('base64url');
 }else if(action==='save'){
  if(!owner&&!m)throw fail('approval_required',403);
  if(input.metadata){if(!owner)throw fail('forbidden',403);const candidate=sanitize({...row.state,...input.metadata,sd:row.state.sd});
   if(JSON.stringify(metadata(candidate))!==JSON.stringify(metadata(row.state))){if(input.revision!==row.revision)throw fail('revision_conflict',409);if((candidate.holes!==row.state.holes&&row.state.players.some(p=>row.state.sd[p]?.some(v=>num(v)!==null)))||row.state.players.some(p=>!candidate.players.includes(p)&&row.state.sd[p]?.some(v=>num(v)!==null)))throw fail('scored_player_removal',409);next.state={...candidate,by:row.state.by};}}
  if(!Array.isArray(input.changes)||input.changes.length>1000)throw fail('invalid_changes');const seen=new Set();
  for(const c of input.changes){const h=Number(c.hole),v=num(c.value),key=c.player+':'+h;
   if(seen.has(key)||!next.state.players.includes(c.player)||!Number.isInteger(h)||h<0||h>=next.state.holes||v!==null&&(!Number.isInteger(v)||v<1||v>30))throw fail('invalid_score');seen.add(key);
   const allowed=owner||m.player===c.player||m.scorer&&next.state.groups.some(g=>g.players.includes(m.player)&&g.players.includes(c.player));if(!allowed)throw fail('score_forbidden',403);
   if(row.state.paused||row.state.final&&!row.state.editApproval)throw fail('game_locked',409);
   const old=num(row.state.sd?.[c.player]?.[h]);if(old!==v&&old!==num(c.from))throw fail('score_conflict',409);
   next.state.sd[c.player]||=Array(next.state.holes).fill(null);next.state.sd[c.player][h]=v;
  }
 }else throw fail('invalid_action');
 return next;
}
function result(row){return {title:row.state.title,date:row.state.date,course:row.state.course,holes:row.state.holes,players:row.state.players.map(name=>({name,scores:row.state.sd[name]||[],total:row.state.sd[name]?.filter(v=>num(v)!==null).length===row.state.holes?row.state.sd[name].reduce((a,b)=>a+b,0):null}))};}
module.exports={sanitize,metadata,invitation,member,lobby,view,update,result,num};
