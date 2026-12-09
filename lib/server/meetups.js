const crypto=require('node:crypto');
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const digest=token=>crypto.createHash('sha256').update(String(token||'')).digest('hex');
const text=(v,max)=>String(v||'').trim().slice(0,max);
function tokenMatches(s,token){return !!token&&typeof s.inviteHash==='string'&&digest(token)===s.inviteHash;}
function canView(s,user,token){return s.visibility==='public'||s.ownerId===user?.id||s.participants.some(p=>p.id===user?.id)||tokenMatches(s,token);}
function create(input,user,courses,now=Date.now()){
 if(!['public','private'].includes(input.visibility))throw fail('invalid_visibility');
 const title=text(input.title,80),c=courses.find(c=>c.id===input.courseId);
 if(!title)throw fail('title_required');if(!c)throw fail('course_required');
 const date=text(input.date,10),today=new Date(now+9*3600000).toISOString().slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date<today)throw fail('invalid_date');
 const capacity=Number(input.capacity);if(!Number.isInteger(capacity)||capacity<2||capacity>(input.visibility==='private'?200:4))throw fail('invalid_capacity');
 const token=crypto.randomBytes(32).toString('base64url');
 const state={title,visibility:input.visibility,ownerId:user.id,ownerName:text(user.nickname,40),date,time:text(input.time,40),capacity,memo:text(input.memo,200),courseId:c.id,courseName:c.name,region:c.region||'',holes:c.holes||null,status:'open',participants:[{id:user.id,name:text(user.nickname,40),status:'confirmed'}],inviteHash:digest(token)};
 return {state,token};
}
function mutate(original,input,user,now=Date.now()){
 const s=structuredClone(original),owner=s.ownerId===user.id;
 if(s.status==='deleted')throw fail('not_found',404);
 if(!canView(s,user,input.token))throw fail('not_found',404);
 const joined=s.participants.find(p=>p.id===user.id);
 switch(input.action){
 case 'join':
  if(joined)return s;
  if(s.status!=='open')throw fail('closed',409);
  if(s.participants.length>=s.capacity)throw fail('full',409);
  s.participants.push({id:user.id,name:text(user.nickname,40),status:'joined'});break;
 case 'leave':
  if(owner)throw fail('owner_cannot_leave',409);
  s.participants=s.participants.filter(p=>p.id!==user.id);break;
 case 'close':if(!owner)throw fail('forbidden',403);s.status=input.closed===false?'open':'closed';break;
 case 'confirm':if(!owner)throw fail('forbidden',403);s.participants.forEach(p=>p.status='confirmed');s.status='confirmed';break;
 case 'delete':if(!owner)throw fail('forbidden',403);s.status='deleted';s.deletedAt=new Date(now).toISOString();break;
 case 'invite':if(!owner)throw fail('forbidden',403);s.inviteHash=digest(input.newToken);break;
 default:throw fail('invalid_action');
 }
 return s;
}
function view(row,user,token){
 const s=row.state;if(s.status==='deleted'||!canView(s,user,token))throw fail('not_found',404);
 const owner=s.ownerId===user?.id,joined=s.participants.some(p=>p.id===user?.id);
 const {inviteHash,ownerId,participants,...safe}=s;
 return {id:row.id,revision:row.revision,...safe,isOwner:owner,joined,count:participants.length,participants:owner||joined?participants.map(p=>({name:p.name,status:p.status})):[],authenticated:!!user};
}
module.exports={create,mutate,view,canView,digest,fail};
