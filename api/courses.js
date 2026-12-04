const catalogue=require('../data/verified/courses.json');
const {send,request,wrap}=require('../lib/server/course-sync');
function isDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;}
function validCert(c,today) {
  return c.certification_status==='valid' && c.certification_url && c.certification_number && isDate(c.valid_from) && isDate(c.valid_until) && c.valid_from<=today && today<=c.valid_until;
}
function present(c) {
  const certs=c.certifications || [];
  const today=new Date().toISOString().slice(0,10);
  return {...c,certifications:certs.map(x=>({...x,current_status:validCert(x,today)?'valid':x.valid_until && x.valid_until<today?'expired':'validity_unknown'})),certification_status:certs.some(x=>validCert(x,today))?'valid':'unknown'};
}
module.exports=wrap('public',async(req,res)=>{
  if(req.method!=='GET') return send(res,405,{error:'method_not_allowed'});
  const merged=new Map(catalogue.map(c=>[c.id,c]));
  let sync='not_configured';
  if(process.env.COURSE_SYNC_SUPABASE_URL && process.env.COURSE_SYNC_ANON_KEY) {
    // Paginate to avoid PostgREST's usual 1000-row cap.
    let offset=0;
    for(;;) {
      const rows=await request('/rest/v1/course_publications?select=data&order=id&limit=500&offset='+offset);
      rows.forEach(r=>merged.set(r.data.id,r.data));
      if(rows.length<500) break;
      offset+=500;
      if(offset>20000) throw Object.assign(new Error('catalogue_limit'),{status:503});
    }
    sync='connected';
  }
  return send(res,200,{courses:Array.from(merged.values()).map(present),sync});
});
module.exports.present=present;
