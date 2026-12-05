const crypto=require('node:crypto'),C=require('../lib/server/community'),R=require('../lib/international');
const {metric}=require('@vercel/functions');
async function tournamentBody(req){if(req.body&&typeof req.body==='object'){if(Buffer.byteLength(JSON.stringify(req.body))>64000)throw C.fail('body_too_large',413);return req.body;}let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>64000)throw C.fail('body_too_large',413);}try{return JSON.parse(raw||'{}');}catch{throw C.fail('invalid_json');}}
module.exports=async(req,res)=>{const start=performance.now();let outcome='ok';try{
 const url=new URL(req.url,'https://'+req.headers.host),id=url.searchParams.get('id');
 const available=await C.db().query("select to_regclass('public.international_events') is not null as ready");
 if(!available[0]?.ready)return C.send(res,503,{error:'tournament_setup_pending'});
 if(id&&!/^[0-9a-f-]{36}$/i.test(id))throw C.fail('invalid_id');
 const user=C.readSession(req);
 if(req.method==='GET'&&!id){if(!user)throw C.fail('login_required',401);const rows=await C.db().query('select id,revision,state,owner_id from international_events where owner_id=$1 order by created_at desc limit 30',[user.id]);return C.send(res,200,{events:rows.map(r=>({id:r.id,title:r.state.title,status:r.state.status})),userId:user.id,canCreate:await C.isAdmin(user)});}
 const event=id?(await C.db().query('select * from international_events where id=$1',[id]))[0]:null;
 if(id&&!event)throw C.fail('not_found',404);
 if(req.method==='GET'){
  const owner=user?.id===event.owner_id,groups=user?Object.keys(event.state.judges).filter(g=>event.state.judges[g]===user.id):[];
  if(event.state.status==='draft'&&!owner&&!groups.length)throw C.fail('not_published',404);
  const {judges,pendingScores,...publicState}=event.state;
  const pending=Object.fromEntries(Object.entries(pendingScores||{}).filter(([pid])=>owner||groups.includes(String(event.state.players.find(p=>p.id===pid)?.group))));
  return C.send(res,200,{id,revision:event.revision,updatedAt:event.updated_at,state:publicState,board:R.board(event.state),progress:R.progress(event.state),pendingScores:pending,owner,judgeGroups:groups,userId:user?.id||null,...(owner?{judges}:{} )});
 }
 if(req.method!=='POST')throw C.fail('method_not_allowed',405);
 if(!C.sameOrigin(req))throw C.fail('invalid_origin',403);
 if(!user)throw C.fail('login_required',401);
 const input=await tournamentBody(req);
 if(!id){if(!await C.isAdmin(user))throw C.fail('forbidden',403);const state=R.setup(input),eid=crypto.randomUUID();await C.db().query('insert into international_events(id,owner_id,state) values($1,$2,$3::jsonb)',[eid,user.id,JSON.stringify(state)]);return C.send(res,201,{id:eid});}
 let next;const owner=user.id===event.owner_id;
 if(input.action==='hole-out')next=R.holeOut(event.state,input,user.id);
 else if(input.action==='draft-scores')next=R.stage(event.state,input,user.id);
 else if(input.action==='verify-scores')next=R.verify(event.state,input,user.id);
 else{
  if(!owner)throw C.fail('forbidden',403);next=JSON.parse(JSON.stringify(event.state));
  if(input.action==='move'){next=R.move(event.state,input.playerId,input.group);}
  else if(input.action==='pars'){
   if(next.status!=='draft')throw C.fail('event_locked',409);
   if(!Array.isArray(input.pars)||input.pars.length!==next.holes||input.pars.some(p=>!Number.isInteger(p)||p<2||p>7))throw C.fail('invalid_pars');
   next.pars=input.pars;
  }else if(input.action==='judge'){
   if(next.status!=='draft')throw C.fail('event_locked',409);
   const group=String(input.group);if(!next.players.some(p=>String(p.group)===group)||!/^kakao:\d+$/.test(input.judgeId||''))throw C.fail('invalid_judge');
   next.judges[group]=input.judgeId;
  }else if(input.action==='start'){
   if(next.status!=='draft'||input.confirmedVenue!==true||new Set(next.players.map(p=>p.group)).size!==Object.keys(next.judges).length)throw C.fail('confirm_venue_and_judges',409);
   next.status='live';next.confirmedVenue=true;
  }else if(input.action==='finish'){
   if(next.status!=='live'||R.board(next).some(p=>!p.complete||p.pending))throw C.fail('scores_incomplete',409);next.status='finished';
  }else throw C.fail('invalid_action');
 }
 if(!Number.isInteger(input.revision)||input.revision!==event.revision)throw C.fail('revision_conflict',409);
 await C.db().query('select international_save($1,$2,$3,$4::jsonb,$5)',[id,user.id,input.revision,JSON.stringify(next),input.action]);return C.send(res,200,{ok:true});
 }catch(e){outcome='error';const conflict=e.message?.includes('revision_conflict');C.send(res,conflict?409:e.status||503,{error:conflict?'revision_conflict':e.status?e.message:'tournament_service_unavailable'});}finally{metric('international.requests',1,{outcome});metric('international.duration_ms',performance.now()-start,{outcome});}};
