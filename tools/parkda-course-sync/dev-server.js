// Local preview routes the same CommonJS Vercel handlers; no production env is loaded.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(['/api/courses','/api/course-sync','/api/course-sync-auth'].includes(u.pathname)){
  let body='';for await (const chunk of req){body+=chunk;if(body.length>16000){res.writeHead(413).end();return;}}
  if(body){try{req.body=JSON.parse(body)}catch{res.writeHead(400).end();return;}}
  return require(path.join(root,u.pathname+'.js'))(req,res);
 }
 const file=path.resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
 if(!file.startsWith(root+path.sep)||file.includes('/.git/')||file.includes('/data/imports/')||file.includes('/node_modules/')){res.writeHead(403).end();return;}
 fs.readFile(file,(e,data)=>{if(e){res.writeHead(404).end();return;}res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(data);});
}).listen(4173,'127.0.0.1',()=>console.log('PARKDA preview http://127.0.0.1:4173'));
