(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PARKDA_FLOW=api;})(typeof window==='undefined'?globalThis:window,function(){
 const paths={'pg-home':'home','pg-dafun':'dafun','pg-venues':'venues','pg-tournaments':'tournaments','pg-video':'videos','pg-market':'market','pg-showroom':'showroom','pg-tradein':'tradein','pg-guide':'guide','pg-my':'my','pg-together':'together','pg-clubs':'clubs','pg-club':'club-pro','pg-mgmt':'games','pg-login':'login','pg-create':'create','pg-groups':'groups','pg-score':'score','pg-result':'result','pg-ranking':'ranking','pg-matching':'matching','pg-market-admin':'market-admin','pg-console':'console','pg-admin':'admin'};
 const ids=Object.fromEntries(Object.entries(paths).map(([id,path])=>[path,id]));
 const children=new Set(['pg-video','pg-tournaments','pg-market','pg-product','pg-showroom','pg-tradein']);
 const sections=['travel','festival','international','education','media','shopping'];
 let origin='parkda';
 function parse(hash){
  if(!hash||hash==='#')return {id:'pg-home',from:'parkda'};
  const [path,qs='']=hash.replace(/^#\//,'').split('?'),parts=path.split('/'),q=new URLSearchParams(qs);
  if(parts[0]==='course'&&/^[\w-]+$/.test(parts[1]||''))return {id:'pg-course',courseId:parts[1],view:q.get('view')};
  if(parts[0]==='product'&&/^[\w-]+$/.test(parts[1]||''))return {id:'pg-product',productCode:parts[1],from:q.get('from')==='dafun'?'dafun':'parkda'};
  const id=ids[parts[0]];if(!id)return null;
  return {id,meeting:q.get('meeting'),invite:q.get('invite'),from:q.get('from')==='dafun'?'dafun':'parkda',section:sections.includes(q.get('section'))?q.get('section'):null,purpose:q.get('purpose'),view:q.get('view'),q:q.get('q')||'',region:q.get('region')||'',district:q.get('district')||''};
 }
 function hashFor(id,opts={}){
  let path=id==='pg-course'?'course/'+(opts.courseId||''):id==='pg-product'?'product/'+(opts.productCode||''):paths[id]||'home';
  const q=new URLSearchParams();if(opts.from==='dafun'&&children.has(id))q.set('from','dafun');
  if(id==='pg-dafun'&&sections.includes(opts.section))q.set('section',opts.section);
  if(id==='pg-venues'){for(const k of ['purpose','q','region','district'])if(opts[k])q.set(k,opts[k]);if(opts.view==='map')q.set('view','map');}
  if(id==='pg-together'){if(opts.meeting)q.set('meeting',opts.meeting);if(opts.invite)q.set('invite',opts.invite);}
  if(id==='pg-course'&&opts.view==='food')q.set('view','food');
  return '#/'+path+(q.size?'?'+q:'');
 }
 function navigate(id,opts={}){
  const current=document.querySelector('.pg.on')?.id,parsed=parse(location.hash);
  origin=opts.origin||(opts.fromHistory?parsed?.from:current==='pg-dafun'&&children.has(id)?'dafun':origin==='dafun'&&children.has(id)?'dafun':'parkda')||'parkda';
  const hash=hashFor(id,{...opts,from:origin});
  if(!opts.fromHistory&&(hash!==location.hash||current!==id)){
   const url=new URL(location.href);url.searchParams.delete('product');
   if(!['pg-login','pg-score','pg-groups','pg-result','pg-mgmt'].includes(id))url.searchParams.delete('game');
   url.hash=hash;
   history[opts.replace?'replaceState':'pushState']({pg:id,from:origin},'',url.pathname+url.search+url.hash);
  }
 }
 function mount(id,opts={}){
  const page=document.getElementById(id);if(!page)return;
  const back=page.querySelector('.hub-bar .hub-back');
  if(back&&['pg-video','pg-tournaments','pg-market'].includes(id)){
   back.textContent=origin==='dafun'?'‹ 다펀':'‹ 홈';back.onclick=()=>go(origin==='dafun'?'pg-dafun':'pg-home',{origin:'parkda'});
  }
  page.querySelector('.flow-return')?.remove();
  if(origin==='dafun'&&children.has(id)){
   const nav=document.createElement('nav');nav.className='flow-return';nav.setAttribute('aria-label','다펀 사업으로 복귀');
   const b=document.createElement('button');b.type='button';b.textContent='다펀으로 돌아가기';b.onclick=()=>go('pg-dafun',{origin:'parkda'});nav.append(b);page.querySelector('.hub-bar')?.after(nav);
  }
  if(id==='pg-dafun'&&sections.includes(opts.section)){
   const section=document.getElementById('dafun-'+opts.section),heading=section?.querySelector('h2');
   if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}section?.scrollIntoView({block:'start'});
  }
  if(id==='pg-venues'){
   let note=page.querySelector('.food-selection-note');
   if(!note){note=document.createElement('p');note.className='hub-note food-selection-note';page.querySelector('.hub-pad').prepend(note);}
   note.hidden=opts.purpose!=='food';note.textContent='주변 음식점을 찾을 기준 구장을 선택해 주세요.';
  }
  renderContacts();
  document.querySelectorAll('[data-public-mode]').forEach(el=>{
   const key=el.dataset.publicMode,mode=(window.PARKDA_SERVICES||{})[key];
   el.textContent=mode==='preview' ? key==='clubPro'?'기능 미리보기 · 실제 구독·운영 권한과 연결되지 않습니다.':'기능 미리보기 · 이 기기에만 저장되며 다른 사용자와 공유되지 않습니다.' : '서비스 준비 중';
  });
 }
 function validContact(c){
  if(!c||!c.verified||!c.value)return false;
  if(c.type==='email')return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.value)&&!/[\r\n]/.test(c.value);
  if(c.type==='phone')return /^\+?[\d -]{7,24}$/.test(c.value);
  try{return ['form','kakao'].includes(c.type)&&new URL(c.value).protocol==='https:';}catch{return false;}
 }
 function contactHref(c,kind,brand='다펀컴퍼니'){
  if(!validContact(c))return '';
  if(c.type==='email')return 'mailto:'+c.value+'?subject='+encodeURIComponent(brand+' '+kind+' 문의');
  if(c.type==='phone')return 'tel:'+c.value.replace(/[^+\d]/g,'');
  const url=new URL(c.value);if(c.type==='form'&&c.prefillField)url.searchParams.set(c.prefillField,kind);return url.href;
 }
 function renderContacts(){
  const cfg=window.PARKDA_SERVICES||{};
  document.querySelectorAll('[data-dafun-inquiry]').forEach(slot=>{
   slot.replaceChildren();const kind=slot.dataset.dafunInquiry;
   const href=contactHref(cfg.dafunContact,kind);
   if(!href){slot.textContent='문의 채널 준비 중';slot.classList.add('contact-pending');return;}
   slot.classList.remove('contact-pending');const a=document.createElement('a');a.href=href;a.className='dafun-primary';a.textContent=kind==='협업'?'협업 문의':kind+' 협업 문의';
   if(href.startsWith('https:')){a.target='_blank';a.rel='noopener noreferrer';}slot.append(a);
  });
  document.querySelectorAll('[data-support-inquiry]').forEach(slot=>{
   slot.replaceChildren();const href=contactHref(cfg.supportContact,slot.dataset.supportPurpose||'서비스','파크다');
   if(!href){slot.textContent='파크다 고객 문의 채널 준비 중';return;}
   const a=document.createElement('a');a.href=href;a.textContent=slot.dataset.supportLabel||'파크다 서비스 문의';slot.append(a);
  });
 }
 function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;}
 function tournamentStatus(t,today=new Date(Date.now()+9*3600000).toISOString().slice(0,10)){
  if(!validDate(t.date_start)||t.date_end&&!validDate(t.date_end)||t.date_end&&t.date_end<t.date_start)return 'unknown';
  const end=t.date_end||t.date_start;return today<t.date_start?'upcoming':today>end?'ended':'ongoing';
 }
 function district(c){
  if(c.region==='세종')return '세종시';
  const raw=[c.city,c.district,c.address].filter(Boolean).join(' '),skip=/특별시|광역시|특별자치시|특별자치도/;
  const tokens=raw.split(/[\s,()]+/).filter(x=>/^[가-힣]+[시군구]$/.test(x)&&!skip.test(x));
  const first=tokens[0];if(!first)return '';
  const next=tokens.find(x=>x!==first&&x.endsWith('구'));
  return first.endsWith('시')&&next?first+' '+next:first;
 }
 function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());}
 function time(value){const d=new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(d):'';}
 return {parse,hashFor,navigate,mount,validContact,contactHref,tournamentStatus,validDate,district,sections,today,time};
});
