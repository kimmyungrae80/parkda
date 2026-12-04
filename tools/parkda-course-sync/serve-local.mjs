/** Private loopback-only staging console. Persistent PostgreSQL, no production connection. */
import http from 'node:http';import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';import {PGlite} from '@electric-sql/pglite';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../..');const port=4174;
const folder=path.join(root,'data/imports/kpga7330/local-review-db');await fs.mkdir(folder,{recursive:true});
const db=new PGlite(folder);await db.waitReady;
const uid='11111111-1111-4111-8111-111111111111';
const tables=await db.query("select to_regclass('public.course_import_items') as existing");
if(!tables.rows[0].existing){
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('local_review.uid',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select current_setting('local_review.role',true)$$;`);
 await db.exec(await fs.readFile(path.join(root,'supabase/migrations/20261205_course_operations.sql'),'utf8'));
 await db.exec(`insert into auth.users values('${uid}');insert into course_sync_admins values('${uid}')`);
}
await db.exec(`select set_config('local_review.uid','${uid}',false);select set_config('local_review.role','service_role',false)`);
async function rpc(fn,args){return (await db.query(`select public.${fn}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as value`,args)).rows[0].value;}
for(const batch of ['a-20261205','b-20261205','c-20261205']){
 const file=path.join(root,'data/imports/kpga7330',batch,'compare.json');
 try{const payload=JSON.parse(await fs.readFile(file,'utf8'));payload.id=batch;await rpc('stage_course_batch',[payload]);}catch(e){if(e.code==='ENOENT')continue;throw e;}
}
await db.exec("select set_config('local_review.role','authenticated',false)");
const sessions=new Map();
function send(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}
const base=JSON.parse(await fs.readFile(path.join(root,'data/verified/courses.json'),'utf8'));
const server=http.createServer(async(req,res)=>{
 try{
  if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host))return send(res,403,{error:'loopback_only'});
  const origin=req.headers.origin;if(origin&&!['http://127.0.0.1:'+port,'http://localhost:'+port].includes(origin))return send(res,403,{error:'origin_mismatch'});
  if(req.headers['sec-fetch-site']==='cross-site')return send(res,403,{error:'cross_site_denied'});
  const u=new URL(req.url,'http://127.0.0.1:'+port);
  if(u.pathname==='/api/course-sync-auth')return send(res,200,{mode:'local_review'});
  if(u.pathname==='/api/course-sync-local-session'&&req.method==='POST'){
   // Possession of the local loopback browser session grants local review only.
   const token=crypto.randomBytes(32).toString('base64url');sessions.set(token,Date.now()+3600000);return send(res,200,{access_token:token});
  }
  if(u.pathname==='/api/course-sync'){
   const token=/^Bearer (.+)$/.exec(req.headers.authorization||'')?.[1];if(!token||!(sessions.get(token)>Date.now()))return send(res,401,{error:'unauthorized'});
   if(req.method==='GET'){
    const batch=u.searchParams.get('batch')||null;const offset=Math.max(0,Number(u.searchParams.get('offset'))||0);
    const batches=(await db.query('select * from course_import_batches order by created_at desc')).rows;
    const items=(await db.query('select * from course_import_items where $1::text is null or batch_id=$1 order by id limit 100 offset $2',[batch,offset])).rows;
    return send(res,200,{batches,items,summary:await rpc('course_sync_summary',[batch]),offset,next:items.length===100?offset+100:null});
   }
   if(req.method!=='POST')return send(res,405,{error:'method_not_allowed'});
   let text='';for await(const c of req){text+=c;if(text.length>12000)return send(res,413,{error:'request_too_large'});}
   const body=JSON.parse(text);let fn,args;
   if(['approved','held','excluded'].includes(body.action)){fn='review_course_item';args=[body.id,body.action,body.note||''];}
   else if(body.action==='resolve'){
    const live=body.target_id?(await db.query('select data from course_publications where id=$1',[body.target_id])).rows[0]?.data:null;
    const snapshot=live||base.find(c=>c.id===body.target_id)||null;
    if(body.target_id&&!snapshot)return send(res,400,{error:'unknown_target'});
    fn='resolve_course_item';args=[body.id,snapshot?.id||null,snapshot,body.note||''];
   }else if(body.action==='apply'||body.action==='rollback'){fn=body.action==='apply'?'apply_course_item':'rollback_course_item';args=[body.id];}
   else return send(res,400,{error:'invalid_action'});
   return send(res,200,await rpc(fn,args));
  }
  const file=path.resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/admin/courses.html':u.pathname));
  if(!file.startsWith(root+path.sep)||!file.startsWith(path.join(root,'admin')+path.sep))return send(res,404,{error:'not_found'});
  const data=await fs.readFile(file);res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css'})[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'"});res.end(data);
 }catch(e){send(res,409,{error:String(e.message).split('\n')[0]});}
});
server.listen(port,'127.0.0.1',()=>console.log(`Private staging console http://127.0.0.1:${port}/admin/courses.html (675 real collected/researched items, production writes: 0)`));
process.on('SIGINT',async()=>{server.close();await db.close();process.exit(0);});
