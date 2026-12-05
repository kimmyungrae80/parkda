(()=>{'use strict';let pending=null,loaded=false;
 async function loadVideo(){if(loaded||pending)return pending;const img=document.getElementById('home-video-thumb'),caption=document.getElementById('home-video-caption');if(!img||!caption)return;
 pending=(async()=>{try{const res=await fetch('/api/youtube?category='+encodeURIComponent('대회'));if(!res.ok)return;const data=await res.json();const v=data.items?.find(v=>v.thumbnail&&v.title);if(!v)return;const u=new URL(v.thumbnail);if(u.protocol!=='https:'||!['i.ytimg.com','img.youtube.com'].includes(u.hostname))return;
 const preview=new Image();preview.onload=()=>{img.src=u.href;caption.textContent=v.title+(v.channel?' · '+v.channel:'');loaded=true;};preview.src=u.href;
 }catch{/* Keep the category illustration. */}finally{pending=null;}})();return pending;
 }

 let courses=[],features=[],mode='new',expanded=false,featuresLoaded=false;
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
 async function loadCourses(rows){courses=rows;if(!featuresLoaded){const r=await fetch('/data/home-course-features.json');if(!r.ok)throw Error('features_unavailable');features=await r.json();featuresLoaded=true;}renderCourses();}

 const locations=new Map();let mapObservers=[];
 function coordinates(c){
 if(c.map_visible&&Number.isFinite(c.latitude)&&Number.isFinite(c.longitude))return Promise.resolve({lat:c.latitude,lng:c.longitude,addressBased:false});
 if(!c.address)return Promise.resolve(null);
 if(!locations.has(c.address))locations.set(c.address,fetch('/api/geocode?address='+encodeURIComponent(c.address)).then(async r=>{if(!r.ok)return null;const p=await r.json();return Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&p.lat>=-90&&p.lat<=90&&p.lng>=-180&&p.lng<=180?{lat:p.lat,lng:p.lng,addressBased:true}:null;}).catch(()=>null));
 return locations.get(c.address);
 }
 function courseMap(c){
 const wrap=node('div',null,'home-course-map'),link=node('a',null,'home-course-map-link');
 link.href='https://map.kakao.com/?q='+encodeURIComponent(c.address||c.name);link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label',c.name+' 지도에서 보기');
 const placeholder=node('span',null,'home-course-map-placeholder');placeholder.append(node('strong',c.region+' '+(c.city||'')),node('span',c.address||c.name));link.append(placeholder,node('span','지도에서 보기 ↗','home-course-map-action'));wrap.append(link);
 const observer=new IntersectionObserver(entries=>{if(!entries.some(e=>e.isIntersecting))return;observer.disconnect();coordinates(c).then(p=>{
 if(!p||!wrap.isConnected)return;
 const url=new URL('https://www.openstreetmap.org/export/embed.html');url.searchParams.set('bbox',[p.lng-.004,p.lat-.0025,p.lng+.004,p.lat+.0025].join(','));url.searchParams.set('layer','mapnik');url.searchParams.set('marker',p.lat+','+p.lng);
 const frame=node('iframe');frame.src=url.href;frame.title=c.name+(p.addressBased?' 주소 기준 위치 미리보기':' 지도 미리보기');frame.loading='lazy';frame.tabIndex=-1;frame.referrerPolicy='no-referrer';link.prepend(frame);link.append(node('span',p.addressBased?'주소 기준 위치':'지도 위치','home-course-map-label'));placeholder.hidden=true;
 });},{rootMargin:'250px'});mapObservers.push(observer);observer.observe(wrap);return wrap;
 }
 function renderCourses(){
 const R=window.PARKDA_HOME_COURSES,today=window.PARKDA_FLOW.today(),root=document.getElementById('home-nearby'),basis=document.getElementById('home-course-basis'),more=document.getElementById('home-course-more');if(!root)return;
 mapObservers.forEach(o=>o.disconnect());mapObservers=[];root.replaceChildren();root.classList.toggle('home-course-grid-new',mode==='new');let selected;
 if(mode==='new'){selected=R.recent(features,today).map(f=>({course:courses.find(c=>c.id===f.course_id),feature:f})).filter(x=>x.course);basis.textContent=R.cutoff(today)+' ~ '+today+' · 공식 자료로 개장일을 확인한 '+selected.length+'곳';}
 else{selected=R.certified(courses).map(course=>({course,cert:R.certification(course)}));basis.textContent='파크다 구장과 연결된 협회 공인 목록 '+selected.length+'곳 · 가나다순 · 상세에서 인증정보 확인';}
 more.hidden=mode!=='certified'||expanded||selected.length<=3;
 for(const {course:c,feature:f,cert} of selected.slice(0,mode==='certified'&&!expanded?3:undefined)){
 const li=node('li'),card=node('article',null,'home-course-card'),tag=node('p',f?'새로 문 연 구장':'협회 공인목록 등재','home-course-tag'),a=node('a',c.name);a.href='#/course/'+encodeURIComponent(c.id);const h=node('h3');h.append(a);const info=node('div',null,'home-course-info');card.append(courseMap(c),info);info.append(tag,h,node('p',[c.region,c.city,c.holes?c.holes+'홀':null].filter(Boolean).join(' · ')));
 if(f){info.append(node('p',f.opened_at+' '+f.opening_label));if(f.regular_opened_at<=today)info.append(node('p',f.regular_opened_at+' 정식 운영 시작'));}else info.append(node('p',cert.certification_number));
 const source=node('a',f?'개장 공식 안내':'협회 공식 목록','home-course-source');source.href=f?f.source_url:cert.certification_url;source.target='_blank';source.rel='noopener noreferrer';info.append(source);li.append(card);root.append(li);
 }
 if(!selected.length)root.append(node('li',mode==='new'?'최근 3개월 내 개장일이 확인된 구장을 준비하고 있습니다. 협회 공인 목록이나 전체 구장을 둘러보세요.':'연결된 공인 목록을 준비하고 있습니다.','home-empty'));
 document.querySelectorAll('[data-home-course]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.homeCourse===mode));b.onclick=()=>{mode=b.dataset.homeCourse;expanded=false;renderCourses();};});
 more.onclick=()=>{expanded=true;renderCourses();};
 }

 let film=null,filmPromise=null;
 function loadFilm(){if(filmPromise)return filmPromise;
 filmPromise=(async()=>{try{const r=await fetch('/api/youtube?q='+encodeURIComponent('드론'));if(!r.ok)return;const data=await r.json();film=(data.items||[]).filter(v=>/^[A-Za-z0-9_-]{11}$/.test(v.videoId||'')&&/드론/.test(v.title||'')).sort((a,b)=>String(b.publishedAt||'').localeCompare(String(a.publishedAt||'')))[0];if(!film)return;
 const b=document.getElementById('home-film-open'),dialog=document.getElementById('home-film-dialog'),player=document.getElementById('home-film-player');
 b.disabled=false;b.onclick=()=>{const f=document.createElement('iframe');f.src='https://www.youtube-nocookie.com/embed/'+film.videoId+'?autoplay=1&playsinline=1&rel=0';f.title=film.title;f.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';f.allowFullscreen=true;player.replaceChildren(f);document.getElementById('home-film-title').textContent='구장을 영상으로 만나보세요.';document.getElementById('home-film-credit').textContent=film.title+' · '+film.channel;document.getElementById('home-film-original').href='https://www.youtube.com/watch?v='+film.videoId;dialog.showModal();};
 dialog.addEventListener('close',()=>{player.replaceChildren();b.focus();});
 window.addEventListener('hashchange',()=>{if(dialog.open)dialog.close();});
 }catch{/* Search and navigation remain available when video is unavailable. */}})();return filmPromise;}
 window.PARKDA_HOME_FEATURES={loadVideo,loadCourses,loadFilm};loadFilm();if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',loadVideo,{once:true});else loadVideo();
})();
