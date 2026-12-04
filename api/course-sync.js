const {send,request,admin,wrap} = require('../lib/server/course-sync');
const catalogue = require('../data/verified/courses.json');
module.exports = wrap('admin',async(req,res)=>{
  if (!['GET','POST'].includes(req.method)) return send(res,405,{error:'method_not_allowed'});
  const token=await admin(req);
  if (req.method==='GET') {
    const u=new URL(req.url,'http://localhost');
    const offset=Math.max(0,Math.min(100000,Number(u.searchParams.get('offset'))||0));
    const batch=u.searchParams.get('batch');
    if (batch && !/^[a-zA-Z0-9_-]{1,100}$/.test(batch)) return send(res,400,{error:'invalid_batch'});
    const [batches,items,summary]=await Promise.all([
      request('/rest/v1/course_import_batches?select=*&order=created_at.desc&limit=100',token),
      request('/rest/v1/course_import_items?select=*&order=id&limit=100&offset='+offset+(batch ? '&batch_id=eq.'+encodeURIComponent(batch) : ''),token),
      request('/rest/v1/rpc/course_sync_summary',token,{batch_filter:batch || null})
    ]);
    return send(res,200,{batches,items,summary,offset,next:items.length===100 ? offset+100 : null});
  }
  // Bearer token auth; no cookies, no CORS. Reject cross-origin browser submissions.
  if (req.headers.origin && req.headers.origin!==`https://${req.headers.host}` && req.headers.origin!==`http://${req.headers.host}`) return send(res,403,{error:'origin_mismatch'});
  const body=typeof req.body==='string' ? JSON.parse(req.body) : req.body;
  if (!body || JSON.stringify(body).length>12000 || !/^[a-zA-Z0-9_-]{1,150}$/.test(body.id || '')) return send(res,400,{error:'invalid_request'});
  let fn,args;
  if (['approved','held','excluded'].includes(body.action)) { fn='review_course_item'; args={item_id:body.id,decision:body.action,note:String(body.note || '').slice(0,2000)}; }
  else if(body.action==='apply') { fn='apply_course_item'; args={item_id:body.id}; }
  else if(body.action==='rollback') { fn='rollback_course_item'; args={item_id:body.id}; }
  else if(body.action==='resolve') {
    // A caller cannot inject an arbitrary existing-course snapshot.
    let snapshot=null;
    if (body.target_id) {
      const live=await request('/rest/v1/course_publications?select=data&id=eq.'+encodeURIComponent(body.target_id),token);
      snapshot=live[0]?.data || catalogue.find(c=>c.id===body.target_id);
      if(!snapshot) return send(res,400,{error:'unknown_target'});
    }
    fn='resolve_course_item'; args={item_id:body.id,target:snapshot?.id || null,snapshot,note:String(body.note || '').slice(0,2000)};
  } else return send(res,400,{error:'invalid_action'});
  return send(res,200,await request('/rest/v1/rpc/'+fn,token,args));
});
