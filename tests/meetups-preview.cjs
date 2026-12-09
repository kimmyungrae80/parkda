// Local-only isolated QA server. Never included in the public build or deployed functions.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');process.env.DATABASE_URL='qa-pglite';process.env.COMMUNITY_SESSION_SECRET='local-only-meetup-qa';
const {PGlite}=require('@electric-sql/pglite'),db=new PGlite();const np=require.resolve('@neondatabase/serverless');require(np);require.cache[np].exports={neon:()=>({query:async(q,p)=>(await db.query(q,p)).rows})};const C=require('../lib/server/community');
(async()=>{await db.exec(fs.readFileSync(path.join(root,'db/community.sql'),'utf8'));await db.exec(fs.readFileSync(path.join(root,'db/meetups.sql'),'utf8'));await db.exec("insert into community_members(id,nickname) values('kakao:1','점검모임장'),('kakao:2','점검참가자')");
http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/__qa/login'){const actor=url.searchParams.get('actor')==='2'?'2':'1';res.setHeader('Set-Cookie','qa_actor='+actor+'; Path=/; HttpOnly; SameSite=Lax');res.writeHead(302,{Location:'/#/together'});return res.end();}
 if(url.pathname==='/__qa/logout'){res.setHeader('Set-Cookie','qa_actor=; Path=/; Max-Age=0');res.writeHead(302,{Location:'/#/together'});return res.end();}
 if(['/api/community','/api/courses'].includes(url.pathname)){const actor=/qa_actor=([12])/.exec(req.headers.cookie||'')?.[1];if(actor)req.headers.cookie=C.COOKIE+'='+C.tokenFor('kakao:'+actor,actor==='1'?'점검모임장':'점검참가자');if(req.method==='POST')req.headers.origin='https://'+req.headers.host;return require(path.join(root,url.pathname+'.js'))(req,res);}
 if(url.pathname.startsWith('/api/'))return res.writeHead(503,{'Content-Type':'application/json'}).end('{"error":"isolated_test"}');
 let file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));if(!file.startsWith(root+'/'))return res.writeHead(403).end();
 fs.readFile(file,(err,body)=>{if(err)return res.writeHead(404).end();res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(body);});
}).listen(4195,'127.0.0.1',()=>console.log('Isolated meetup QA: http://127.0.0.1:4195'));})().catch(console.error);
