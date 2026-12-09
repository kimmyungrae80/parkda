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
async function getCatalogue(){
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
  if(process.env.DATABASE_URL) {
    try {
      const rows=await require('../lib/server/community').db().query('SELECT course_id,published_data AS data,updated_at FROM community_course_details WHERE updated_at IS NOT NULL');
      for(const row of rows) {
        const before=merged.get(row.course_id);if(!before)continue;
        const addressChanged=row.data.address && row.data.address!==before.address;
        merged.set(row.course_id,{...before,...row.data,community_updated_at:row.updated_at,...(addressChanged?{latitude:null,longitude:null,map_visible:false,coordinate_match:'unknown'}:{})});
      }
    } catch(e) { console.warn('community_catalogue_unavailable'); }
  }
  return {courses:Array.from(merged.values()).map(present),sync};
}
module.exports=wrap('public',async(req,res)=>{
  if(req.method!=='GET')return send(res,405,{error:'method_not_allowed'});
  return send(res,200,await getCatalogue());
});
module.exports.getCatalogue=getCatalogue;
module.exports.present=present;
