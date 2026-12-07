const crypto=require('node:crypto'),C=require('../lib/server/community'),P=require('../lib/server/platform');
const pricing=require('../config/pricing.json') ;
module.exports=C.wrap(async(req,res)=>{
 const url=new URL(req.url,'https://'+req.headers.host),action=url.searchParams.get('action')||'list',id=url.searchParams.get('id');
 if(action==='pricing'&&req.method==='GET'){let policy=P.POLICY,ready=false;try{const rows=await C.db().query('select settings from platform_policy where id=1');policy={...policy,...rows[0]?.settings,billingEnabled:false};ready=true;}catch{}return C.send(res,200,{pricing,policy,ready:ready&&!!process.env.COMMUNITY_SESSION_SECRET&&!!process.env.KAKAO_REST_KEY});}
 if(id&&!/^[0-9a-f-]{36}$/i.test(id))throw C.fail('invalid_id');
 const db=C.db(),ready=(await db.query("select to_regclass('public.platform_organizations') is not null as ready"))[0]?.ready;
 if(!ready)return C.send(res,503,{error:'platform_setup_pending'});
 const user=C.readSession(req),admin=user?await C.isAdmin(user):false;
 if(req.method==='GET'&&action==='export'){
  if(!user)throw C.fail('login_required',401);
  const row=(await db.query('select state from platform_organizations where id=$1',[id]))[0];if(!row)throw C.fail('not_found',404);
  if(!['owner','admin'].includes(P.role(row.state,user.id)))throw C.fail('forbidden',403);
  res.statusCode=200;res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="PARKDA-club-games.csv"');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');return res.end(P.csv(row.state));
 }
 if(req.method==='GET'&&action==='result'){
  const row=(await db.query('select state from platform_organizations where id=$1',[id]))[0];
  const game=row?.state.games.find(g=>g.publicToken&&g.publicToken===url.searchParams.get('token'));
  if(!game)throw C.fail('not_found',404);
  return C.send(res,200,{title:game.title,date:game.date,courseName:game.courseName||'',players:game.players.map(p=>({name:p.name,scores:p.scores,total:p.total}))});
 }
 const settings=(await db.query('select * from platform_policy where id=1'))[0];const policy={...P.POLICY,...settings?.settings,billingEnabled:false};
 if(req.method==='GET'&&action==='admin'){
  if(!admin)throw C.fail('forbidden',403);
  const orgs=await db.query('select * from platform_organizations order by created_at desc');
  const members=(await db.query('select count(*)::int as count from community_members'))[0].count;
  return C.send(res,200,{organizations:orgs.map(row=>P.view(row,user,true)),policy,policyRevision:settings?.revision||0,metrics:{registeredKakaoMembers:members,organizations:orgs.length,trialOrganizations:orgs.filter(r=>P.entitlement(r.state).advanced).length,actualPaidOrganizations:0,actualMRR:0,hypotheticalMRR:orgs.filter(r=>P.entitlement(r.state).advanced).length*pricing.plans.club_pro.monthly,dau:null,mau:null,retention:null,legacyGames:null},events:await db.query('select action,count(*)::int as count from platform_events group by action')});
 }
 if(req.method==='GET'&&action==='invite'){
  const row=(await db.query('select * from platform_organizations where id=$1',[id]))[0];if(!row||row.state.invite?.token!==url.searchParams.get('token')||Date.parse(row.state.invite?.expires_at)<=Date.now())throw C.fail('invite_expired',410);
  return C.send(res,200,{id:row.id,name:row.state.name,region:row.state.region,authenticated:!!user,joined:row.state.members.some(m=>m.id===user?.id)});
 }
 if(req.method==='GET'){
  const rows=id?await db.query('select * from platform_organizations where id=$1',[id]):await db.query('select * from platform_organizations order by created_at desc limit 100');
  if(id&&!rows.length)throw C.fail('not_found',404);
  return C.send(res,200,{organizations:rows.map(row=>P.view(row,user,admin)),authenticated:!!user,authenticationReady:!!process.env.COMMUNITY_SESSION_SECRET&&!!process.env.KAKAO_REST_KEY,isAdmin:admin,policy,pricing});
 }
 if(req.method!=='POST')throw C.fail('method_not_allowed',405);if(!C.sameOrigin(req))throw C.fail('invalid_origin',403);if(!user)throw C.fail('login_required',401);
 const input=await C.body(req,64000);
 if(action==='policy'){
  if(!admin)throw C.fail('forbidden',403);
  if(!['free','pilot','review'].includes(input.phase)||!Number.isInteger(input.trialDays)||input.trialDays<1||input.trialDays>180||!Number.isInteger(input.revision))throw C.fail('invalid_policy');
  const next={...policy,phase:input.phase,trialDays:input.trialDays,milestones:Object.fromEntries(['acquisition','pilot','review'].map(k=>[k,String(input.milestones?.[k]||policy.milestones[k]).slice(0,80)])),billingEnabled:false};
  const rows=await db.query('insert into platform_policy(id,revision,settings) values(1,1,$1::jsonb) on conflict(id) do update set settings=excluded.settings,revision=platform_policy.revision+1,updated_at=now() where platform_policy.revision=$2 returning revision',[JSON.stringify(next),input.revision]);
  if(!rows.length)throw C.fail('revision_conflict',409);return C.send(res,200,{ok:true});
 }
 if(action==='create'){
  const state=P.create(input,user),oid=crypto.randomUUID();await db.query('insert into platform_organizations(id,owner_id,state) values($1,$2,$3::jsonb)',[oid,user.id,JSON.stringify(state)]);return C.send(res,201,{id:oid});
 }
 const row=(await db.query('select * from platform_organizations where id=$1',[id]))[0];if(!row)throw C.fail('not_found',404);
 if(!Number.isInteger(input.revision)||input.revision!==row.revision)throw C.fail('revision_conflict',409);
 const courses=['meeting','game'].includes(action)?(await require('./courses').getCatalogue()).courses:[];
 const next=P.mutate(row.state,{...input,action},user,{admin,policy,courses});
 try{await db.query('select platform_save($1,$2,$3::jsonb,$4)',[id,row.revision,JSON.stringify(next),action]);}catch(e){if(e.message?.includes('revision_conflict'))throw C.fail('revision_conflict',409);throw e;}
 return C.send(res,200,{ok:true});
},'platform');

// Keep the public game URL while sharing one deployment function on the free plan.
const platformHandler=module.exports;
module.exports=(req,res)=>{const u=new URL(req.url,'https://'+req.headers.host);return u.pathname==='/api/games'||u.searchParams.get('service')==='games'?require('../lib/server/game-api')(req,res):platformHandler(req,res);};
