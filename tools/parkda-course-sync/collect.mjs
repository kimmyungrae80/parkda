/** Audited public DOM only. Standalone operator CLI; never calls undocumented APIs. */
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
const args=Object.fromEntries(process.argv.slice(2).reduce((r,x,i,a)=>{if(x.startsWith('--'))r.push([x.slice(2),a[i+1]]);return r;},[]));
const urls={A:'https://www.kpga7330.com/park-golf/courses',B:'https://www.kpga7330.com/certification/certified-courses'};
const regions=['서울','수도권','강원권','경상권','전라권','충청권','제주'];
const source=args.source||'A',url=urls[source];
if(!url||!args.permission||!args.output)throw Error('--source A|B --permission receipt.json --output private/export.json required');
const rights=JSON.parse(await fs.readFile(args.permission,'utf8'));
if(rights.source!==source||rights.collection_allowed!==true||!rights.evidence_url||!rights.approved_by||rights.expires_at<new Date().toISOString().slice(0,10))throw Error('collection_permission_required');
// Fail closed if robots directives exist: operator must review exact snapshot first.
const robot=await fetch('https://www.kpga7330.com/robots.txt');
let robotText=robot.status===404?'':await robot.text();
if(![200,404].includes(robot.status))throw Error('robots_unavailable');
if(robotText && crypto.createHash('sha256').update(robotText).digest('hex')!==rights.robots_reviewed_sha256)throw Error('robots_changed_review_required');
if(/Disallow:\s*\/(?:\s|$)/i.test(robotText))throw Error('robots_disallow_all');
// An operator may authorize a path only after reviewing current robots rules.
if(robotText && !rights.allowed_paths?.includes(new URL(url).pathname))throw Error('path_permission_required');
const {chromium}=await import('playwright');
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const checkpoint=args.output+'.checkpoint.json';
let state={source,url,rows:[],pages:{},observed_requests:[],expected_count:0,complete:false};
try{const saved=JSON.parse(await fs.readFile(checkpoint,'utf8'));if(saved.source===source&&saved.url===url)state=saved;}catch{}
const save=async()=>{await fs.mkdir(path.dirname(checkpoint),{recursive:true});await fs.writeFile(checkpoint,JSON.stringify(state,null,2));};
// Only record origin/path, method/status; query strings and authorization headers are never persisted.
page.on('response',r=>{const q=r.request();if(['xhr','fetch'].includes(q.resourceType())){const u=new URL(r.url());const info={origin:u.origin,path:u.pathname,method:q.method(),status:r.status()};if(!state.observed_requests.some(x=>JSON.stringify(x)===JSON.stringify(info)))state.observed_requests.push(info);}});
async function loaded(){await page.waitForFunction(()=>{const t=document.querySelector('main')?.innerText||'';return t&&!/로딩 중|목록을 불러오는 중/.test(t)},{},{timeout:25000});}
async function pause(){await new Promise(r=>setTimeout(r,1500));}
async function retry(fn){for(let i=0;i<3;i++){try{return await fn();}catch(e){if(i===2)throw e;await new Promise(r=>setTimeout(r,2000*(i+1)));}}}
try{
 await page.goto(url,{waitUntil:'domcontentloaded'});await loaded();
 if(await page.locator('iframe[src*="captcha"], input[name*="captcha"]').count())throw Error('captcha_stop');
 if(source==='A'){
  for(const region of regions){
   if(state.pages[region])continue;
   await page.getByRole('button',{name:region,exact:true}).click();await pause();await loaded();
   const data=await retry(async()=>{
    const content=await page.locator('main').innerText();const expected=Number(/전체\s*(\d+)건/.exec(content)?.[1]);
    if(!Number.isInteger(expected))throw Error('total_count_missing');
    const rows=await page.locator('main button').evaluateAll(buttons=>buttons.map(b=>b.innerText.split('\n').map(x=>x.trim()).filter(x=>x&&x!=='공인인증')).filter(v=>v.length===3&&/^\d+$/.test(v[2])).map(v=>({name:v[0],name_original:v[0],address:v[1],holes:Number(v[2])})));
    if(rows.length!==expected)throw Error('rendered_count_mismatch');return {expected,rows};
   });
   state.rows.push(...data.rows.map(r=>({...r,region_filter:region,collected_at:new Date().toISOString()})));state.expected_count+=data.expected;state.pages[region]={expected:data.expected,actual:data.rows.length};await save();await pause();
  }
 }else{
  const buttons=await page.locator('main button').allTextContents();let last=Math.max(...buttons.map(x=>/^\d+$/.test(x.trim())?Number(x):0));
  if(last<1||last>100)throw Error('pagination_unknown');
  for(let n=1;n<=last;n++){
   if(n>1){
    const previous=await page.locator('main').innerText();
    await page.getByRole('button',{name:String(n),exact:true}).click();await pause();await loaded();
    await page.waitForFunction(prev=>{const t=document.querySelector('main')?.innerText||'';const a=t.match(/제\s*\d+호/);const b=prev.match(/제\s*\d+호/);return a&&b&&a[0]!==b[0];},previous,{timeout:25000});
   }
   if(state.pages[n])continue;
   const rows=await page.locator('main').evaluate(main=>{
    const desktop=Array.from(main.querySelectorAll('div')).find(e=>e.classList.contains('lg:flex')&&e.children.length===4&&e.firstElementChild?.innerText.startsWith('인증번호'));
    if(!desktop)throw Error('certification_columns_missing');
    const cols=Array.from(desktop.children).map(c=>Array.from(c.children).slice(1).map(r=>r.innerText.trim()));
    if(!cols.every(c=>c.length===cols[0].length))throw Error('certification_columns_misaligned');
    return cols[0].map((num,i)=>({name:cols[1][i],name_original:cols[1][i],address:cols[2][i],phone:cols[3][i]==='-'?null:cols[3][i],certification_number:num,certification_url:location.href}));
   });
   if(!rows.length||(n<last&&rows.length!==10))throw Error('certification_page_incomplete');
   state.rows.push(...rows.map(r=>({...r,collected_at:new Date().toISOString()})));state.pages[n]={actual:rows.length};state.expected_count+=rows.length;await save();await pause();
  }
 }
 const hashes=state.rows.map(r=>crypto.createHash('sha256').update(JSON.stringify([r.name,r.address,r.certification_number||null])).digest('hex'));
 state.duplicate_rows=hashes.length-new Set(hashes).size;
 if(source==='B'&&state.duplicate_rows)throw Error('duplicate_certificates_recheck_pages');
 // Duplicates are retained for manual review. Never silently discard a different course.
 state.complete=true;state.completed_at=new Date().toISOString();await save();await fs.writeFile(args.output,JSON.stringify(state,null,2));
 console.log(JSON.stringify({source,expected:state.expected_count,actual:state.rows.length,duplicates:state.duplicate_rows,complete:true}));
}finally{await browser.close();}
