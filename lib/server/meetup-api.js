const crypto=require('node:crypto'),C=require('./community'),M=require('./meetups');
module.exports=C.wrap(async(req,res)=>{
 const url=new URL(req.url,'https://'+req.headers.host),action=url.searchParams.get('action')||'list',id=url.searchParams.get('id'),token=url.searchParams.get('token')||'';
 if(id&&!/^[0-9a-f-]{36}$/i.test(id))throw C.fail('invalid_id');
 const db=C.db(),ready=(await db.query("select to_regclass('public.parkda_meetups') is not null as ready"))[0]?.ready;
 if(!ready)return C.send(res,503,{error:'meetups_setup_pending'});
 const user=C.readSession(req);
 if(req.method==='GET'){
  if(id){const row=(await db.query('select * from parkda_meetups where id=$1',[id]))[0];if(!row)throw C.fail('not_found',404);return C.send(res,200,{meeting:M.view(row,user,token)});}
  const rows=await db.query("select * from parkda_meetups where state->>'status'<>'deleted' and (state->>'visibility'='public' or owner_id=$1 or state->'participants' @> $2::jsonb) order by created_at desc limit 200",[user?.id||'',JSON.stringify([{id:user?.id||''}])]);
  return C.send(res,200,{meetings:rows.map(r=>M.view(r,user,'')),authenticated:!!user});
 }
 if(req.method!=='POST')throw C.fail('method_not_allowed',405);
 if(!C.sameOrigin(req))throw C.fail('invalid_origin',403);if(!user)throw C.fail('login_required',401);
 const input=await C.body(req);
 if(action==='create'){
  const recent=(await db.query('select count(*)::int as count from parkda_meetups where owner_id=$1 and created_at>now()-interval \'1 day\'',[user.id]))[0].count;
  if(recent>=20)throw C.fail('daily_limit',429);
  const courses=(await require('../../api/courses').getCatalogue()).courses,{state,token}=M.create(input,user,courses),mid=crypto.randomUUID();
  const [row]=await db.query('insert into parkda_meetups(id,owner_id,state) values($1,$2,$3::jsonb) returning *',[mid,user.id,JSON.stringify(state)]);
  return C.send(res,201,{meeting:M.view(row,user,token),token});
 }
 if(!id)throw C.fail('invalid_id');
 const row=(await db.query('select * from parkda_meetups where id=$1',[id]))[0];if(!row)throw C.fail('not_found',404);
 if(!Number.isInteger(input.revision)||input.revision!==row.revision)throw C.fail('revision_conflict',409);
 const newToken=action==='invite'?crypto.randomBytes(32).toString('base64url'):null;
 const next=M.mutate(row.state,{...input,action,token,newToken},user);
 const saved=await db.query('update parkda_meetups set state=$1::jsonb,revision=revision+1,updated_at=now() where id=$2 and revision=$3 returning *',[JSON.stringify(next),id,row.revision]);
 if(!saved.length)throw C.fail('revision_conflict',409);
 C.send(res,200,{ok:true,meeting:next.status==='deleted'?null:M.view(saved[0],user,newToken||token),...(newToken?{token:newToken}:{})});
},'meetups');
