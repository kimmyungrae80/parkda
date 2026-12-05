(()=>{'use strict';let pending=null,loaded=false;
 async function loadVideo(){if(loaded||pending)return pending;const img=document.getElementById('home-video-thumb'),caption=document.getElementById('home-video-caption');if(!img||!caption)return;
 pending=(async()=>{try{const res=await fetch('/api/youtube?category='+encodeURIComponent('대회'));if(!res.ok)return;const data=await res.json();const v=data.items?.find(v=>v.thumbnail&&v.title);if(!v)return;const u=new URL(v.thumbnail);if(u.protocol!=='https:'||!['i.ytimg.com','img.youtube.com'].includes(u.hostname))return;
 const preview=new Image();preview.onload=()=>{img.src=u.href;caption.textContent=v.title+(v.channel?' · '+v.channel:'');loaded=true;};preview.src=u.href;
 }catch{/* Keep the category illustration. */}finally{pending=null;}})();return pending;
 }

 let courses=[],features=[],mode='new',expanded=false,featuresLoaded=false;
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
 async function loadCourses(rows){courses=rows;if(!featuresLoaded){const r=await fetch('/data/home-course-features.json');if(!r.ok)throw Error('features_unavailable');features=await r.json();featuresLoaded=true;}renderCourses();}
 function renderCourses(){
 const R=window.PARKDA_HOME_COURSES,today=window.PARKDA_FLOW.today(),root=document.getElementById('home-nearby'),basis=document.getElementById('home-course-basis'),more=document.getElementById('home-course-more');if(!root)return;
 root.replaceChildren();let selected;
 if(mode==='new'){selected=R.recent(features,today).map(f=>({course:courses.find(c=>c.id===f.course_id),feature:f})).filter(x=>x.course);basis.textContent=R.cutoff(today)+' ~ '+today+' · 공식 자료로 개장일을 확인한 '+selected.length+'곳';}
 else{selected=R.certified(courses).map(course=>({course,cert:R.certification(course)}));basis.textContent='파크다 구장과 연결된 협회 공인 목록 '+selected.length+'곳 · 가나다순 · 상세에서 인증정보 확인';}
 more.hidden=mode!=='certified'||expanded||selected.length<=3;
 for(const {course:c,feature:f,cert} of selected.slice(0,mode==='certified'&&!expanded?3:undefined)){
 const li=node('li'),card=node('article',null,'home-course-card'),tag=node('p',f?'새로 문 연 구장':'협회 공인목록 등재','home-course-tag'),a=node('a',c.name);a.href='#/course/'+encodeURIComponent(c.id);const h=node('h3');h.append(a);card.append(tag,h,node('p',[c.region,c.city,c.holes?c.holes+'홀':null].filter(Boolean).join(' · ')));
 if(f){card.append(node('p',f.opened_at+' '+f.opening_label));if(f.regular_opened_at<=today)card.append(node('p',f.regular_opened_at+' 정식 운영 시작'));}else card.append(node('p',cert.certification_number));
 const source=node('a',f?'개장 공식 안내':'협회 공식 목록','home-course-source');source.href=f?f.source_url:cert.certification_url;source.target='_blank';source.rel='noopener noreferrer';card.append(source);li.append(card);root.append(li);
 }
 if(!selected.length)root.append(node('li',mode==='new'?'최근 3개월 내 개장일이 확인된 구장을 준비하고 있습니다. 협회 공인 목록이나 전체 구장을 둘러보세요.':'연결된 공인 목록을 준비하고 있습니다.','home-empty'));
 document.querySelectorAll('[data-home-course]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.homeCourse===mode));b.onclick=()=>{mode=b.dataset.homeCourse;expanded=false;renderCourses();};});
 more.onclick=()=>{expanded=true;renderCourses();};
 }
 window.PARKDA_HOME_FEATURES={loadVideo,loadCourses};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',loadVideo,{once:true});else loadVideo();
})();
