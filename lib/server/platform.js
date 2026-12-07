const crypto=require('node:crypto'),RSVP=require('./meeting-rsvp');
const POLICY={billingEnabled:false,trialDays:90,phase:'free',milestones:{acquisition:'2026-12~2027-02',pilot:'2027-03~2027-05',review:'2027-06 이후 검토'}};
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const text=(v,max=200)=>String(v??'').trim().slice(0,max);
function role(s,id){return s.members.find(m=>m.id===id&&m.status==='approved')?.role||null;}
function entitlement(s,now=Date.now()){
 const trial=s.billing_status==='trial'&&Date.parse(s.trial_start_at)<=now&&Date.parse(s.trial_end_at)>now;
 return {plan:trial?'CLUB_PRO':'FREE',billing_status:trial?'trial':'inactive',advanced:trial,billingEnabled:false,recordsReadable:true};
}
function create(input,user){
 const name=text(input.name,40);if(name.length<2)throw fail('invalid_name');
 return {name,region:text(input.region,40),plan:'FREE',billing_status:'inactive',trial_start_at:null,trial_end_at:null,subscription_start_at:null,subscription_end_at:null,trialRequest:null,members:[{id:user.id,name:text(user.nickname,40),role:'owner',status:'approved'}],meetings:[],notices:[],dues:[],games:[],invite:null};
}
function mutate(state,input,user,{admin=false,policy=POLICY,now=Date.now(),courses=[]}={}){
 const s=structuredClone(state),r=role(s,user.id),staff=['owner','admin'].includes(r),action=input.action;
 const requireStaff=()=>{if(!staff)throw fail('forbidden',403);};
 const requirePro=()=>{requireStaff();if(!entitlement(s,now).advanced)throw fail('trial_required',403);};
 const member=id=>s.members.find(m=>m.id===id&&m.status==='approved');
 if(action==='join'){
  if(!s.invite||s.invite.token!==input.token||Date.parse(s.invite.expires_at)<=now)throw fail('invite_expired',410);
  if(!s.members.some(m=>m.id===user.id))s.members.push({id:user.id,name:text(user.nickname,40),role:'member',status:'pending'});
 }else if(action==='member-review'){
  requireStaff();const m=s.members.find(m=>m.id===input.memberId&&m.status==='pending');if(!m)throw fail('not_found',404);m.status=input.approve===true?'approved':'rejected';
 }else if(action==='role'){
  if(r!=='owner')throw fail('forbidden',403);const m=member(input.memberId);if(!m||m.role==='owner'||!['admin','member'].includes(input.role))throw fail('invalid_role');m.role=input.role;
 }else if(action==='invite'){
  requireStaff();s.invite={token:crypto.randomBytes(24).toString('base64url'),expires_at:new Date(now+7*86400000).toISOString()};
 }else if(action==='trial-request'){
  requireStaff();if(s.trialRequest?.status==='pending'||s.trial_start_at)throw fail('trial_already_requested',409);s.trialRequest={status:'pending',requested_at:new Date(now).toISOString(),intent:input.intent==='yes'?'yes':input.intent==='no'?'no':'undecided'};
 }else if(action==='trial-review'){
  if(!admin)throw fail('forbidden',403);if(s.trialRequest?.status!=='pending')throw fail('no_pending_trial',409);
  const days=Number(input.days??policy.trialDays);if(!Number.isInteger(days)||days<1||days>180)throw fail('invalid_trial_days');
  s.trialRequest.status=input.approve===true?'approved':'rejected';
  if(input.approve===true){s.plan='CLUB_PRO';s.billing_status='trial';s.trial_start_at=new Date(now).toISOString();s.trial_end_at=new Date(now+days*86400000).toISOString();}
 }else if(action==='meeting'){
  requireStaff();if(s.meetings.length>=500)throw fail('record_limit');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(input.date||'')||(!Number.isFinite(Date.parse(input.date))||new Date(input.date).toISOString().slice(0,10)!==input.date))throw fail('invalid_date');
  const c=courses.find(c=>c.id===input.courseId);const courseName=c?.name||text(input.courseName,100);if(!courseName)throw fail('course_required');
  s.meetings.push({id:crypto.randomUUID(),title:text(input.title,80)||'정기모임',date:input.date,courseId:c?.id||null,courseName,holes:c?.holes||null,attendance:[],...RSVP.settings(input,now)});
 }else if(['meeting-rsvp','meeting-groups','meeting-close'].includes(action)){
  RSVP.mutate(s,input,user,{staff,pro:entitlement(s,now).advanced,now});
 }else if(action==='attendance'){
  requirePro();const m=s.meetings.find(m=>m.id===input.meetingId);if(!m||!member(input.memberId))throw fail('not_found',404);m.attendance=m.attendance.filter(id=>id!==input.memberId);if(input.present===true)m.attendance.push(input.memberId);
 }else if(action==='notice'){
  requireStaff();const value=text(input.text,2000);if(!value)throw fail('empty_notice');if(s.notices.length>=500)throw fail('record_limit');s.notices.unshift({id:crypto.randomUUID(),text:value,date:new Date(now).toISOString()});
 }else if(action==='dues'){
  requirePro();if(!member(input.memberId)||!Number.isInteger(input.amount)||input.amount<0||input.amount>10000000)throw fail('invalid_dues');if(s.dues.length>=2000)throw fail('record_limit');s.dues.push({id:crypto.randomUUID(),memberId:input.memberId,title:text(input.title,80)||'회비',amount:input.amount,date:new Date(now).toISOString(),recordOnly:true});
 }else if(action==='share-result'){
  requireStaff();const g=s.games.find(g=>g.id===input.gameId);if(!g)throw fail('not_found',404);
  g.publicToken=crypto.randomBytes(24).toString('base64url');
 }else if(action==='game'){
  requireStaff();if(input.sourceGameId&&s.games.some(g=>g.sourceGameId===input.sourceGameId))throw fail('game_already_connected',409);if(s.games.length>=500)throw fail('record_limit');
  const players=input.players;if(!Array.isArray(players)||!players.length||players.length>200||new Set(players.map(p=>p.memberId)).size!==players.length||players.some(p=>!member(p.memberId)||!Array.isArray(p.scores)||![9,18,27,36].includes(p.scores.length)||p.scores.some(v=>!Number.isInteger(v)||v<1||v>30)))throw fail('invalid_game');
  const c=courses.find(c=>c.id===input.courseId);
  s.games.push({id:crypto.randomUUID(),title:text(input.title,80)||'동호회 경기',sourceGameId:text(input.sourceGameId,100)||null,courseId:c?.id||null,courseName:c?.name||text(input.courseName,100),date:/^\d{4}-\d{2}-\d{2}$/.test(input.date||'')&&Number.isFinite(Date.parse(input.date))?input.date:new Date(now).toISOString(),players:players.map(p=>({memberId:p.memberId,name:member(p.memberId).name,scores:p.scores,total:p.scores.reduce((a,b)=>a+b,0)}))});
 }else throw fail('invalid_action');
 return s;
}
function view(row,user,admin=false){
 const s=structuredClone(row.state),r=role(s,user?.id),staff=['owner','admin'].includes(r);
 if(!r&&!admin)return {id:row.id,name:s.name,region:s.region,memberCount:s.members.filter(m=>m.status==='approved').length,joined:s.members.some(m=>m.id===user?.id),revision:row.revision};
 if(!staff&&!admin){s.members=s.members.filter(m=>m.status==='approved').map(m=>({id:m.id,name:m.name,role:m.role,status:m.status}));s.invite=null;s.dues=s.dues.filter(d=>d.memberId===user.id);}
 for(const m of s.meetings)m.roster=RSVP.roster(m,s.members);
 return {id:row.id,revision:row.revision,state:s,role:r,userId:user?.id,entitlement:entitlement(s)};
}
function csv(s){
 const cell=value=>{let v=String(value??'');if(/^[\s]*[=+@-]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
 const rows=[['경기','날짜','구장','회원','홀 수','합계','홀별 타수'],...s.games.flatMap(g=>g.players.map(p=>[g.title,g.date,g.courseName||'',p.name,p.scores.length,p.total,p.scores.join(' ')]))];
 return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
module.exports={POLICY,role,entitlement,create,mutate,view,csv,fail};
