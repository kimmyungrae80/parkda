const crypto=require('node:crypto'),C=require('../lib/server/community'),G=require('../lib/server/online-games');
let readyUntil=0;
module.exports=C.wrap(async(req,res)=>{
 const url=new URL(req.url,'https://'+req.headers.host),action=url.searchParams.get('action')||'lookup',code=String(url.searchParams.get('code')||'').toUpperCase(),id=url.searchParams.get('id'),db=C.db();
 if(Date.now()>readyUntil){const ready=(await db.query("select to_regclass('public.parkda_games') is not null as ready"))[0]?.ready;if(!ready)return C.send(res,503,{error:'online_games_setup_pending'});readyUntil=Date.now()+60000;}
 const user=C.readSession(req);
 if(action==='me'&&req.method==='GET')return C.send(res,200,{ready:true,authenticated:!!user,userId:user?.id||null});
 if(action==='list'&&req.method==='GET'){if(!user)throw C.fail('login_required',401);const games=await db.query("select * from parkda_games where (owner_id=$1 or access ? $1) and state->>'status'<>'deleted' order by updated_at desc limit 100",[user.id]);return C.send(res,200,{games:games.filter(r=>r.owner_id===user.id||G.member(r,user)).map(r=>G.view(r,user).game)});}
 if(req.method==='POST'&&!C.sameOrigin(req))throw C.fail('invalid_origin',403);
 if(req.method==='POST'&&!user)throw C.fail('login_required',401);
 const input=req.method==='POST'?await C.body(req,64000):null;
 if(action==='create'&&req.method==='POST'){
  const state=G.sanitize(input.game);const gid=String(input.game.id||crypto.randomUUID());if(!/^[\w-]{1,80}$/.test(gid))throw C.fail('invalid_id');
  state.by=String(input.game.by||user.nickname||'').slice(0,60);const invite=G.invitation();let newCode=/^[A-Z0-9]{4}$/.test(input.game.code||'')?input.game.code:null;
  for(let attempt=0;attempt<5;attempt++){newCode||=crypto.randomBytes(3).toString('hex').slice(0,4).toUpperCase();try{await db.query('insert into parkda_games(id,code,owner_id,state,invite) values($1,$2,$3,$4::jsonb,$5::jsonb)',[gid,newCode,user.id,JSON.stringify(state),JSON.stringify(invite)]);return C.send(res,201,G.view({id:gid,code:newCode,owner_id:user.id,state,access:{},invite,revision:1},user));}catch(e){if(e.code!=='23505')throw e;const existing=(await db.query('select owner_id from parkda_games where id=$1',[gid]))[0];if(existing)throw C.fail('game_already_exists',409);newCode=null;}}
  throw C.fail('code_collision',409);
 }
 if(!id&&!/^[A-Z0-9]{4}$/.test(code))throw C.fail('invalid_code');
 const lookup=()=>id?db.query('select * from parkda_games where id=$1',[id]):db.query('select * from parkda_games where code=$1',[code]);
 for(let attempt=0;attempt<4;attempt++){
  const row=(await lookup())[0];if(!row||row.state.status==='deleted')throw C.fail('not_found',404);
  if(req.method==='GET'){
   if(action==='result'){if(!url.searchParams.get('token')||row.invite.resultToken!==url.searchParams.get('token'))throw C.fail('not_found',404);return C.send(res,200,G.result(row));}
   if(action==='lookup')return C.send(res,200,G.lobby(row,user,url.searchParams.get('invite')));
   if(action==='state'){const view=G.view(row,user);return C.send(res,200,url.searchParams.get('since')===String(row.revision)?{unchanged:true,revision:row.revision}:view);}throw C.fail('invalid_action');
  }
  if(req.method!=='POST')throw C.fail('method_not_allowed',405);
  const next=G.update(row,{...input,action},user);
  if(JSON.stringify([next.state,next.access,next.invite])===JSON.stringify([row.state,row.access,row.invite]))return C.send(res,200,{ok:true,revision:row.revision,...(row.owner_id===user.id||G.member(row,user)?G.view(row,user):{})});
  try{await db.query('select parkda_game_commit($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7,$8::jsonb)',[row.id,row.revision,JSON.stringify(next.state),JSON.stringify(next.access),JSON.stringify(next.invite),user.id,action,JSON.stringify({changes:input.changes||[],memberId:input.memberId||null})]);return C.send(res,200,{ok:true,...(row.owner_id===user.id||G.member(next,user)?G.view({...next,revision:row.revision+1},user):{revision:row.revision+1})});}
  catch(e){if(!e.message?.includes('revision_conflict'))throw e;if(attempt===3)throw C.fail('revision_conflict',409);}
 }
},'games');
