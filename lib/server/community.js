const crypto = require('node:crypto');
const { neon } = require('@neondatabase/serverless');
const { metric } = require('@vercel/functions');
const FIELDS = {fee:'이용료',opening_hours:'운영시간',closed_days:'휴장일',reservation_method:'예약 방법',reservation_url:'예약 링크',reservation_open_at:'예약 오픈 일시 (ISO 시간대 포함)',reservation_open_source_url:'예약 오픈 공식 공지 주소',phone:'구장 전화',parking:'주차',restroom:'화장실',address:'주소',holes:'홀 수'};
const COOKIE = '__Host-parkda_community';
const fail = (code,status=400) => Object.assign(new Error(code),{status});
let client;
function db(){if(!process.env.DATABASE_URL)throw fail('not_configured',503);return client ||= neon(process.env.DATABASE_URL);}
function secret(){if(!process.env.COMMUNITY_SESSION_SECRET)throw fail('not_configured',503);return process.env.COMMUNITY_SESSION_SECRET;}
function sign(value){return crypto.createHmac('sha256',secret()).update(value).digest('base64url');}
function cookie(req,name){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||'';}
function equal(a,b){return !!a && !!b && a.length===b.length && crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));}
function tokenFor(id,nickname){const p=Buffer.from(JSON.stringify({id,nickname,exp:Math.floor(Date.now()/1000)+30*86400})).toString('base64url');return p+'.'+sign(p);}
function readSession(req){
 const token=cookie(req,COOKIE); if(token.length>3000)return null;
 const [p,s]=token.split('.');if(!p||!equal(sign(p),s))return null;
 try{const u=JSON.parse(Buffer.from(p,'base64url').toString());return /^kakao:\d+$/.test(u.id)&&u.exp>Date.now()/1000?u:null;}catch{return null;}
}
function setSession(res,id,name){res.setHeader('Set-Cookie',`${COOKIE}=${tokenFor(id,name)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);}
function send(res,status,data){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.end(JSON.stringify(data));}
function sameOrigin(req){const origin=req.headers.origin;const host=req.headers.host;return !!origin&&!!host&&origin===`https://${host}`;}
async function body(req,maxBytes=16000){if(req.body&&typeof req.body==='object'){if(Buffer.byteLength(JSON.stringify(req.body))>maxBytes)throw fail('body_too_large',413);return req.body;}let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>maxBytes)throw fail('body_too_large',413);}try{return JSON.parse(raw||'{}');}catch{throw fail('invalid_json');}}
function validateSubmission(input){
 if(!input.fields||typeof input.fields!=='object'||Array.isArray(input.fields))throw fail('invalid_fields');
 const fields={};for(const [key,v] of Object.entries(input.fields)){
  if(!Object.hasOwn(FIELDS,key))throw fail('invalid_field');
  const value=String(v??'').trim().replace(/\s+/g,' '); if(!value||value.length>300)throw fail('invalid_value');
  if(key==='holes'){if(!/^\d+$/.test(value)||+value<1||+value>108)throw fail('invalid_holes');fields[key]=+value;continue;}
  if(['reservation_url','reservation_open_source_url'].includes(key)&&!validUrl(value))throw fail('invalid_url');
  if(key==='phone'&&!/^[0-9+()\-\s]{7,25}$/.test(value))throw fail('invalid_phone');
  fields[key]=value;
 }
 if(fields.reservation_open_at){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(fields.reservation_open_at)||!Number.isFinite(Date.parse(fields.reservation_open_at))||!fields.reservation_open_source_url)throw fail('invalid_value');fields.reservation_open_at=new Date(fields.reservation_open_at).toISOString();}
 if(fields.reservation_open_source_url&&!fields.reservation_open_at)throw fail('invalid_value');
 if(!Object.keys(fields).length)throw fail('empty_fields');
 const date=input.observed_on, today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>today||date<'2020-01-01')throw fail('invalid_date');
 const url=String(input.source_url||'').trim();if(url&&!validUrl(url))throw fail('invalid_url');
 const note=String(input.note||'').trim();if(note.length>1000)throw fail('note_too_long');
 if(!url&&note.length<10)throw fail('evidence_required');
 const fingerprint=crypto.createHash('sha256').update(JSON.stringify(Object.keys(fields).sort().map(k=>[k,fields[k]]))).digest('hex');
 return {fields,observed_on:date,source_url:url,note,fingerprint};
}
function validUrl(value){try{const u=new URL(value);return value.length<=1000&&u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}}
async function member(req){const u=readSession(req);if(!u)throw fail('login_required',401);await db().query('INSERT INTO community_members(id,nickname) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET nickname=excluded.nickname',[u.id,u.nickname]);return u;}
async function isAdmin(u){return (await db().query('SELECT member_id FROM community_admins WHERE member_id=$1',[u.id])).length>0;}
function wrap(handler,namespace='community'){return async(req,res)=>{const start=performance.now();let outcome='ok';try{await handler(req,res);}catch(e){outcome='error';const known=['daily_limit','no_new_information','self_review_forbidden','invalid_review'].includes(e.message);const status=e.status||(e.code==='23505'||known?409:502);send(res,status,{error:e.status||known?e.message:e.code==='23505'?'duplicate_submission':'service_unavailable'});}finally{metric(namespace+'.requests',1,{outcome});metric(namespace+'.duration_ms',performance.now()-start,{outcome});}};}
module.exports={FIELDS,COOKIE,fail,db,cookie,equal,sign,tokenFor,readSession,setSession,send,sameOrigin,body,validateSubmission,member,isAdmin,wrap};
