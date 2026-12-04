// Use with a local, gitignored Vercel production environment file.
const fs=require('node:fs');
const {db,FIELDS}=require('../lib/server/community');
async function main(){
 const [action,id,...parts]=process.argv.slice(2),sql=db();
 if(action==='migrate'){
  const schema=fs.readFileSync('db/community.sql','utf8');
  const statements=schema.split(/;\s*(?=(?:--[^\n]*\n\s*)*create (?:table|index|or replace function))/i).map(s=>s.trim()).filter(Boolean);
  await sql.transaction(statements.map(s=>sql.query(s)));
  await sql.query("ALTER TABLE community_course_details ADD COLUMN IF NOT EXISTS published_data jsonb NOT NULL DEFAULT '{}'");
  await sql.query("ALTER TABLE community_points ALTER COLUMN award_month SET DEFAULT date_trunc('month',now() at time zone 'Asia/Seoul')::date");
  const courses=require('../data/verified/courses.json');
  const seed=courses.map(c=>({id:c.id,data:Object.fromEntries(Object.keys(FIELDS).filter(k=>c[k]!=null&&c[k]!=='').map(k=>[k,c[k]]))}));
  await sql.query("INSERT INTO community_course_details(course_id,data) SELECT item->>'id',item->'data' FROM jsonb_array_elements($1::jsonb) item ON CONFLICT(course_id) DO NOTHING",[JSON.stringify(seed)]);
  console.log('Community schema ready; catalogue seeded:',seed.length);return;
 }
 if(action==='list'){console.log(JSON.stringify(await sql.query("SELECT id,member_id,course_id,fields,observed_on,source_url,note,created_at FROM community_submissions WHERE status='pending' ORDER BY created_at"),null,2));return;}
 if(action==='grant-admin'){
  if(!/^kakao:\d+$/.test(id||''))throw Error('Use the verified member ID shown in MY');
  const rows=await sql.query('INSERT INTO community_admins(member_id) SELECT id FROM community_members WHERE id=$1 ON CONFLICT DO NOTHING RETURNING member_id',[id]);
  console.log(rows.length?'Moderator granted':'Member not found or already a moderator');return;
 }
 if(['approve','reject'].includes(action)){
  if(!/^[\da-f-]{36}$/i.test(id||'')||parts.join(' ').length<2)throw Error('Provide submission UUID and review reason');
  console.log((await sql.query('SELECT community_review($1,$2,$3,$4) AS result',[id,action==='approve'?'approved':'rejected','vercel-operator',parts.join(' ')]))[0].result);return;
 }
 throw Error('Usage: migrate | list | grant-admin kakao:ID | approve/reject UUID reason');
}
main().catch(e=>{console.error(e.code||'community_operation_failed',e.code==='P0001'?e.message:'Check credentials and command arguments.');process.exitCode=1;});
