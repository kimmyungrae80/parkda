const crypto=require('node:crypto'),C=require('../lib/server/community'),R=require('../lib/international');
const {metric}=require('@vercel/functions');
const {commitHole}=require('../lib/server/international-operations');
const J=require('../lib/server/international-judges'),REG=require('../lib/server/international-registration');
async function tournamentBody(req){if(req.body&&typeof req.body==='object'){if(Buffer.byteLength(JSON.stringify(req.body))>64000)throw C.fail('body_too_large',413);return req.body;}let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>64000)throw C.fail('body_too_large',413);}try{return JSON.parse(raw||'{}');}catch{throw C.fail('invalid_json');}}
let readyUntil=0;
module.exports=async(req,res)=>{const start=performance.now();let outcome='ok';try{
 const url=new URL(req.url,'https://'+req.headers.host),id=url.searchParams.get('id');
 if(Date.now()>readyUntil){const available=await C.db().query("select to_regclass('public.international_events') is not null as ready");if(!available[0]?.ready)return C.send(res,503,{error:'tournament_setup_pending'});readyUntil=Date.now()+60000;}
 if(id&&!/^[0-9a-f-]{36}$/i.test(id))throw C.fail('invalid_id');
 const user=C.readSession(req);
 if(req.method==='GET'&&!id){if(!user)throw C.fail('login_required',401);const rows=await C.db().query("select id,revision,state,owner_id from international_events where owner_id=$1 and coalesce(state->>'status','')<>'deleted' order by created_at desc limit 30",[user.id]);return C.send(res,200,{events:rows.map(r=>({id:r.id,title:r.state.title,status:r.state.status})),userId:user.id,canCreate:await C.isAdmin(user)});}
 if(req.method==='GET'&&id&&url.searchParams.get('action')!=='judge-join'&&url.searchParams.has('since')&&url.searchParams.get('action')!=='history'){const meta=(await C.db().query("select revision,owner_id,state->>'status' as status,state->'judges' as judges from international_events where id=$1",[id]))[0];if(!meta||meta.status==='deleted')throw C.fail('not_found',404);if(meta.status==='draft'&&user?.id!==meta.owner_id&&!Object.values(meta.judges||{}).includes(user?.id))throw C.fail('not_published',404);if(String(meta.revision)===url.searchParams.get('since'))return C.send(res,200,{unchanged:true,revision:meta.revision,authenticatedUserId:user?.id||null});}
 const event=id?(await C.db().query('select * from international_events where id=$1',[id]))[0]:null;
 if(id&&(!event||event.state.status==='deleted'))throw C.fail('not_found',404);
 if(req.method==='GET'&&url.searchParams.get('action')==='judge-join'){
  if(!id||!J.validInvite(event.state,url.searchParams.get('invite')))throw C.fail('invalid_invite',404);
  return C.send(res,200,J.invitation(event,user));
 }
 if(req.method==='GET'&&url.searchParams.get('action')==='registration')return C.send(res,200,REG.view(event,user,url.searchParams.get('token')));
 if(req.method==='GET'){
  if(url.searchParams.get('action')==='history'){if(user?.id!==event.owner_id)throw C.fail('forbidden',403);const rows=await C.db().query('select actor,action,before_state,after_state,created_at from international_audit where event_id=$1 order by id desc limit 50',[id]);return C.send(res,200,{history:rows.map(r=>({actor:r.actor,action:r.action,at:r.created_at,group:r.after_state?.group,hole:r.after_state?.hole,reason:r.after_state?.reason||'',before:r.before_state?.format==='hole-delta-v1'?r.before_state.values:null,after:r.after_state?.format==='hole-delta-v1'?r.after_state.values:null}))});}
  const owner=user?.id===event.owner_id,groups=user?Object.keys(event.state.judges).filter(g=>event.state.judges[g]===user.id):[];
  if(event.state.status==='draft'&&!owner&&!groups.length)throw C.fail('not_published',404);
  const {judges,pendingScores,judgeInvite,judgeRequests,judgeNames,registration,checkins,...publicState}=event.state;
  const pending=Object.fromEntries(Object.entries(pendingScores||{}).filter(([pid])=>owner||groups.includes(String(event.state.players.find(p=>p.id===pid)?.group))));
  return C.send(res,200,{id,revision:event.revision,updatedAt:event.updated_at,state:publicState,board:R.board(event.state),progress:R.progress(event.state),pendingScores:pending,owner,judgeGroups:groups,userId:user?.id||null,...(owner?{registration:registration||null,checkins:checkins||{},judges,judgeRequests:judgeRequests||[],judgeNames:judgeNames||{},judgeInviteToken:judgeInvite?.enabled?judgeInvite.token:null}:{} )});
 }
 if(req.method!=='POST')throw C.fail('method_not_allowed',405);
 if(!C.sameOrigin(req))throw C.fail('invalid_origin',403);
 if(!user)throw C.fail('login_required',401);
 const input=await tournamentBody(req);
 if(!id){if(!await C.isAdmin(user))throw C.fail('forbidden',403);const state=R.setup(input),eid=crypto.randomUUID();await C.db().query('insert into international_events(id,owner_id,state) values($1,$2,$3::jsonb)',[eid,user.id,JSON.stringify(state)]);return C.send(res,201,{id:eid});}
 let next;const owner=user.id===event.owner_id;
 if(['hole-out','draft-scores','verify-scores'].includes(input.action)){const result=await commitHole(C.db(),event,user.id,input);return C.send(res,200,result);}
 {
  if(input.action?.startsWith('registration-')){next=REG.update(event.state,input,user,owner);}
  else if(input.action==='judge-request'){next=J.update(event.state,input,user);}
  else {
  if(!owner)throw C.fail('forbidden',403);next=JSON.parse(JSON.stringify(event.state));
  if(['judge-invite','judge-review'].includes(input.action)){next=J.update(event.state,input,user);}
  else if(input.action==='delete'){
   if(input.confirmed!==true)throw C.fail('confirm_delete');
   if(next.status==='live'&&input.stopLive!==true)throw C.fail('confirm_stop_live',409);
   next.deletedAt=new Date().toISOString();next.statusBeforeDeletion=next.status;next.status='deleted';
  }else if(input.action==='move'){next=R.move(event.state,input.playerId,input.group);}
  else if(input.action==='pars'){
   if(next.status!=='draft')throw C.fail('event_locked',409);
   if(!Array.isArray(input.pars)||input.pars.length!==next.holes||input.pars.some(p=>!Number.isInteger(p)||p<2||p>7))throw C.fail('invalid_pars');
   next.pars=input.pars;
  }else if(input.action==='judge'){
   if(next.status!=='draft')throw C.fail('event_locked',409);
   const group=String(input.group);if(!next.players.some(p=>String(p.group)===group)||!/^kakao:\d+$/.test(input.judgeId||''))throw C.fail('invalid_judge');
   next.judges[group]=input.judgeId;delete next.judgeNames?.[group];
  }else if(input.action==='start'){
   if(next.status!=='draft'||input.confirmedVenue!==true||new Set(next.players.map(p=>p.group)).size!==Object.keys(next.judges).length)throw C.fail('confirm_venue_and_judges',409);
   next.status='live';next.confirmedVenue=true;
  }else if(input.action==='finish'){
   if(next.status!=='live'||R.board(next).some(p=>!p.complete||p.pending))throw C.fail('scores_incomplete',409);next.status='finished';
  }else throw C.fail('invalid_action');
  }
 }
 if(!Number.isInteger(input.revision)||input.revision!==event.revision)throw C.fail('revision_conflict',409);
 await C.db().query('select international_save($1,$2,$3,$4::jsonb,$5)',[id,user.id,input.revision,JSON.stringify(next),input.action]);return C.send(res,200,{ok:true});
 }catch(e){outcome='error';const known=['scope_conflict','request_id_reused','correction_reason_required','event_not_live','judge_forbidden'];const conflict=e.message?.includes('revision_conflict');const code=known.find(k=>e.message?.includes(k));C.send(res,conflict||code==='scope_conflict'||code==='request_id_reused'?409:code==='judge_forbidden'?403:e.status||code&&400||503,{error:conflict?'revision_conflict':code|| (e.code==='42883'||e.code==='42P01'?'field_operations_setup_pending':e.status?e.message:'tournament_service_unavailable')});}finally{metric('international.requests',1,{outcome});metric('international.duration_ms',performance.now()-start,{outcome});}};
