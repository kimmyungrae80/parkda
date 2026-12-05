const crypto=require('node:crypto');
const fail=(code,status=400)=>{throw Object.assign(new Error(code),{status});};
const groups=state=>[...new Set(state.players.map(p=>String(p.group)))];
function validInvite(state,token){return state.judgeInvite?.enabled===true&&typeof token==='string'&&/^[a-f0-9]{48}$/.test(token)&&typeof state.judgeInvite.token==='string'&&token.length===state.judgeInvite.token.length&&crypto.timingSafeEqual(Buffer.from(token),Buffer.from(state.judgeInvite.token));}
function invitation(event,user){const s=event.state,r=user?(s.judgeRequests||[]).find(r=>r.userId===user.id):null;return {id:event.id,title:s.title,revision:event.revision,status:s.status,user:user?{id:user.id,nickname:user.nickname}:null,groups:groups(s).map(group=>({group,players:s.players.filter(p=>String(p.group)===group).map(p=>p.name),assigned:!!s.judges[group]})),myRequest:r?{status:r.status,group:r.group,requestedAt:r.requestedAt}:null,judgeGroups:user?groups(s).filter(g=>s.judges[g]===user.id):[]};}
function update(state,input,user){
 if(state.status!=='draft')fail('event_locked',409);
 const next=JSON.parse(JSON.stringify(state)),now=new Date().toISOString();next.judgeRequests||=[];
 if(input.action==='judge-invite'){
  next.judgeInvite=input.enabled===false?{...next.judgeInvite,enabled:false}:{token:crypto.randomBytes(24).toString('hex'),enabled:true};return next;
 }
 if(input.action==='judge-request'){
  if(!validInvite(state,input.invite))fail('invalid_invite',404);
  const group=String(input.group);if(!groups(state).includes(group))fail('invalid_group');
  if(groups(state).some(g=>state.judges[g]===user.id))fail('already_assigned',409);
  if(state.judges[group])fail('group_assigned',409);
  const previous=next.judgeRequests.findIndex(r=>r.userId===user.id);
  if(previous<0&&next.judgeRequests.length>=200)fail('judge_request_limit',409);
  const request={id:crypto.randomUUID(),userId:user.id,nickname:String(user.nickname||'심판').slice(0,80),group,status:'pending',requestedAt:now};
  if(previous>=0)next.judgeRequests[previous]=request;else next.judgeRequests.push(request);return next;
 }
 if(input.action==='judge-review'){
  if(!['approve','reject'].includes(input.decision)||!Array.isArray(input.requests)||!input.requests.length||input.requests.length>200)fail('invalid_review');
  const seenIds=new Set(),seenGroups=new Set(),selected=[];
  for(const choice of input.requests){if(!choice||typeof choice!=='object')fail('invalid_review');const r=next.judgeRequests.find(r=>r.id===choice.id&&r.status==='pending');if(!r||seenIds.has(r.id))fail('request_changed',409);seenIds.add(r.id);
   const group=String(choice.group||r.group);if(!groups(state).includes(group))fail('invalid_group');
   if(input.decision==='approve'){
    if(seenGroups.has(group))fail('duplicate_judge_group',409);seenGroups.add(group);
    if(state.judges[group]&&state.judges[group]!==r.userId)fail('group_assigned',409);
    if(groups(state).some(g=>state.judges[g]===r.userId&&g!==group))fail('already_assigned',409);
   }selected.push({r,group});
  }
  for(const {r,group} of selected){r.status=input.decision==='approve'?'approved':'rejected';r.reviewedAt=now;r.reviewedBy=user.id;
   if(input.decision==='approve'){r.group=group;next.judges[group]=r.userId;next.judgeNames||={};next.judgeNames[group]=r.nickname;}
  }
  if(input.decision==='approve')for(const r of next.judgeRequests)if(r.status==='pending'&&seenGroups.has(r.group)){r.status='rejected';r.reviewedAt=now;r.reason='group_assigned';}
  return next;
 }
 fail('invalid_action');
}
module.exports={validInvite,invitation,update};
