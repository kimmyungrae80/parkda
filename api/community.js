const crypto=require('node:crypto');
const C=require('../lib/server/community');
module.exports=C.wrap(async(req,res)=>{
 const url=new URL(req.url,'https://'+req.headers.host), action=url.searchParams.get('action')||'me';
 if(req.method==='GET'&&action==='login-state'){
  const state=crypto.randomBytes(24).toString('hex');
  res.setHeader('Set-Cookie',`__Host-parkda_oauth=${state}.${C.sign(state)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  return C.send(res,200,{state});
 }
 if(req.method==='GET'&&action==='public'){
  const rows=await C.db().query('SELECT course_id,published_data AS data,updated_at FROM community_course_details WHERE updated_at IS NOT NULL');
  return C.send(res,200,{courses:rows});
 }
 if(req.method==='GET'&&action==='me'){
  const session=C.readSession(req);if(!session)return C.send(res,200,{authenticated:false});
  const u=await C.member(req);
  const submissions=await C.db().query('SELECT id,course_id,fields,observed_on,status,created_at,review_note,(SELECT coalesce(sum(points),0)::int FROM community_points p WHERE p.submission_id=s.id) AS points FROM community_submissions s WHERE member_id=$1 ORDER BY created_at DESC LIMIT 50',[u.id]);
  const [balance]=await C.db().query('SELECT coalesce(sum(points),0)::int AS points FROM community_points WHERE member_id=$1',[u.id]);
  return C.send(res,200,{authenticated:true,id:u.id,nickname:u.nickname,is_admin:await C.isAdmin(u),points:balance.points,submissions});
 }
 if(req.method==='GET'&&action==='review'){
  const u=await C.member(req);if(!await C.isAdmin(u))throw C.fail('forbidden',403);
  const submissions=await C.db().query("SELECT id,member_id,course_id,fields,observed_on,source_url,note,created_at FROM community_submissions WHERE status='pending' ORDER BY created_at LIMIT 100");
  return C.send(res,200,{submissions});
 }
 if(req.method!=='POST')throw C.fail('method_not_allowed',405);
 if(!C.sameOrigin(req))throw C.fail('invalid_origin',403);
 if(action==='logout'){res.setHeader('Set-Cookie',`${C.COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);return C.send(res,200,{ok:true});}
 const u=await C.member(req), input=await C.body(req);
 if(action==='review'){
  if(!await C.isAdmin(u))throw C.fail('forbidden',403);
  if(!/^[\da-f-]{36}$/i.test(input.id||'')||!['approved','rejected'].includes(input.decision)||String(input.reason||'').trim().length<2)throw C.fail('invalid_review');
  const [r]=await C.db().query('SELECT community_review($1,$2,$3,$4) AS result',[input.id,input.decision,u.id,String(input.reason).slice(0,500)]);
  return C.send(res,200,r.result);
 }
 if(action!=='submit')throw C.fail('invalid_action');
 const data=C.validateSubmission(input);
 const rows=await C.db().query('SELECT course_id FROM community_course_details WHERE course_id=$1',[input.course_id]);if(!rows.length)throw C.fail('unknown_course');
 // Locking a member row keeps the daily submission cap atomic across requests.
 const [r]=await C.db().query('SELECT community_submit($1,$2,$3,$4,$5,$6,$7) AS result',[u.id,input.course_id,JSON.stringify(data.fields),data.observed_on,data.source_url,data.note,data.fingerprint]);
 return C.send(res,201,r.result);
});

// Reuse the existing function on the free plan; retain all contribution routes.
const contributionHandler=module.exports;
module.exports=(req,res)=>new URL(req.url,'https://'+req.headers.host).searchParams.get('service')==='meetups'?require('../lib/server/meetup-api')(req,res):contributionHandler(req,res);
