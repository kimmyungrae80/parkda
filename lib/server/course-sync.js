const { metric } = require('@vercel/functions');
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}
function config() {
  const url = process.env.COURSE_SYNC_SUPABASE_URL;
  const key = process.env.COURSE_SYNC_ANON_KEY;
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url || '') || !key) throw Object.assign(new Error('not_configured'), {status:503});
  return {url,key};
}
async function request(path, token, body, method) {
  const {url,key} = config();
  const r = await fetch(url + path, {method:method || (body ? 'POST' : 'GET'), headers:{apikey:key, Authorization:'Bearer '+(token || key), ...(body ? {'Content-Type':'application/json'} : {})}, ...(body ? {body:JSON.stringify(body)} : {}), signal:AbortSignal.timeout(10000)});
  const data = await r.json().catch(()=>null);
  if (!r.ok) {
    const known = ['approval_required','manual_resolution_required','permission_expired','stale_snapshot_recompare_required','subsequent_change_prevents_rollback','name_and_address_required','resolution_note_required','source_already_linked','republication_review_required','duplicate_review_required','invalid_data_requires_correction'];
    const code = known.find(x=>String(data?.message).includes(x));
    throw Object.assign(new Error(code || (r.status===401 ? 'unauthorized' : r.status===403 ? 'forbidden' : 'database_error')), {status:code ? 409 : r.status===401||r.status===403 ? r.status : 502});
  }
  return data;
}
async function admin(req) {
  const token = /^Bearer ([^\s]+)$/.exec(req.headers.authorization || '')?.[1];
  if (!token) throw Object.assign(new Error('unauthorized'),{status:401});
  const user = await request('/auth/v1/user',token);
  if (!user?.id) throw Object.assign(new Error('unauthorized'),{status:401});
  const rows = await request('/rest/v1/course_sync_admins?select=user_id&user_id=eq.'+encodeURIComponent(user.id),token);
  if (!rows.length) throw Object.assign(new Error('forbidden'),{status:403});
  return token;
}
function wrap(name,handler) {
  return async(req,res)=>{
    const start=performance.now(); let outcome='success';
    try { await handler(req,res); }
    catch(e) { outcome='error'; send(res,e.status || 502,{error:e.status ? e.message : 'upstream_unavailable'}); }
    finally { metric('course_sync.requests',1,{route:name,outcome}); metric('course_sync.duration_ms',performance.now()-start,{route:name,outcome}); }
  };
}
module.exports={send,config,request,admin,wrap};
