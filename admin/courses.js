(()=>{
'use strict';
const $=id=>document.getElementById(id),esc=v=>String(v??'미확인').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={new:'신규 구장',matched:'기존 일치',duplicate:'중복 의심',conflict:'정보 충돌',review:'수동 검토',pending:'반영 대기',approved:'승인됨',held:'보류',excluded:'제외',imported:'반영 완료',rolled_back:'되돌림'};
const fieldLabels={name:'구장명',address:'주소',region:'시·도',city:'시·군·구',district:'구',road_address:'도로명주소',holes:'홀 수',phone:'전화번호',fee:'이용요금',opening_hours:'운영시간',closed_days:'휴장일',reservation_method:'예약방법',reservation_url:'예약주소',operator:'운영기관',website:'공식 홈페이지',certification:'공인인증',operating_status:'운영 상태',opening_date:'개장·전면개방일',expected_opening_date:'예정 개장 시기',status_note:'운영 확인 내용',resident_restrictions:'지역주민 제한',course_count:'코스 수'};
const issueLabels={coordinates_unknown:'좌표 미확인',address_missing:'주소 누락',name_missing:'구장명 누락',certification_validity_unknown:'인증 유효기간 미확인',synthetic_key_collision:'원본 식별정보 중복 의심',region_needs_review:'지역 표기 검토 필요',holes_invalid:'홀 수 확인 필요',coordinate_source_missing:'좌표 출처 누락',coordinates_outside_korea:'좌표 범위 이상'};
let token='',items=[],batches=[],next=null,current=null,summary={};
function message(t){$('message').textContent=t;}
async function api(body,offset=0){
 const r=await fetch('/api/course-sync'+(body?'':'?offset='+offset+'&batch='+encodeURIComponent($('batch').value)),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json(); if(!r.ok)throw new Error(({unauthorized:'로그인이 필요합니다.',forbidden:'구장 데이터 관리자 권한이 없습니다.',not_configured:'스테이징 DB 연결과 마이그레이션 설정이 필요합니다.',republication_review_required:'출처 이용 범위 검토가 필요합니다. 검토·보류·제외는 계속할 수 있습니다.',manual_resolution_required:'충돌을 먼저 해결해 주세요.',stale_snapshot_recompare_required:'다른 변경이 반영됐습니다. 다시 비교해 주세요.',approval_required:'개별 승인이 필요합니다.',permission_expired:'출처 이용 허락이 만료됐습니다.'})[data.error]||data.error); return data;
}
function render(){
 const counts=[['수집 건수',summary.total||0],['신규 후보',summary.new||0],['기존 일치',summary.matched||0],['중복 의심',summary.duplicate||0],['정보 충돌',summary.conflict||0],['인증 목록',summary.certified||0],['주소 누락',summary.address_missing||0],['좌표 미확인',summary.coordinates_unknown||0],['반영 대기',summary.pending||0],['반영 완료',summary.imported||0]];
 $('stats').innerHTML=counts.map(([l,v])=>`<div class="stat">${esc(l)}<b>${v}</b></div>`).join('');
 const q=$('query').value.trim().toLowerCase(),s=$('state').value;
 const visible=items.filter(i=>(!s||i.review_status===s)&&(!q||(i.course.name+' '+i.course.address).toLowerCase().includes(q)));
 $('list').innerHTML=visible.length?visible.map(i=>`<article class="row"><div><h2>${esc(i.course.name)}</h2><p>${esc(i.course.address)}</p><span class="badge">출처 ${esc(i.course.source)}</span> <span class="badge">${esc(labels[i.kind])}</span> <span class="badge">${esc(labels[i.review_status])}</span><p>일치 신뢰도 ${Math.round(i.confidence*100)}% · 품질 ${esc(i.course.quality_score)}점</p></div><button data-detail="${esc(i.id)}">검토</button></article>`).join(''):'<div class="empty">조건에 맞는 수집 결과가 없습니다.</div>';
 $('more').hidden=next===null;
}
async function load(append=false){try{
 const d=await api(null,append?next:0);items=append?items.concat(d.items):d.items;batches=d.batches;next=d.next;summary=d.summary;
 const selected=$('batch').value;$('batch').innerHTML='<option value="">전체 배치</option>'+batches.map(b=>`<option value="${esc(b.id)}">출처 ${esc(b.source)} · ${b.actual_count}건 · ${esc(new Date(b.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))}</option>`).join('');$('batch').value=selected;
 $('auth').hidden=true;render();message(`최근 수집: ${batches[0]?.created_at?new Date(batches[0].created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'없음'} · 전체 집계 ${summary.total}건 / 목록 ${items.length}건을 불러왔습니다.${next!==null?' 다음 페이지가 있습니다.':''}`);
 }catch(e){message(e.message);}}
function detail(id){current=items.find(i=>i.id===id);const i=current;if(!i)return;const changes=Object.keys(i.changes||{}).length?i.changes:Object.fromEntries(Object.keys(fieldLabels).filter(k=>i.course[k]!=null).map(k=>[k,{before:null,after:i.course[k]}]));
 $('detail-body').innerHTML=`<h2>${esc(i.course.name)}</h2><p>${esc(i.course.address)}</p><p>기존 PARKDA ID: ${esc(i.target_id)} · 원본 ID: ${esc(i.course.source_id)} · 출처 키: ${esc(i.source_key)}</p><p>인증: ${esc(({valid:'유효',unknown:'미확인',validity_unknown:'유효기간 미확인',expired:'만료'})[i.course.certification?.current_status]||'미확인')} · 유효기간이 확인되지 않으면 공인 표시를 하지 않습니다.</p><h3>변경사항</h3><table><thead><tr><th>필드</th><th>기존</th><th>수집</th></tr></thead><tbody>${Object.entries(changes).map(([k,v])=>`<tr><th>${esc(fieldLabels[k]||k)}</th><td>${esc(typeof v.before==='object'?JSON.stringify(v.before):v.before)}</td><td>${esc(typeof v.after==='object'?JSON.stringify(v.after):v.after)}</td></tr>`).join('')}</tbody></table><h3>검증 결과</h3><p class="warn">${esc((i.course.issues||[]).map(x=>issueLabels[x]||x).join(' · ')||'추가 경고 없음')}</p><h3>원본 확인</h3><p><a href="${esc(/^https:\/\//.test(i.course.source_url||'')?i.course.source_url:'https://www.kpga7330.com/park-golf/courses')}" target="_blank" rel="noopener noreferrer">공개 원문</a></p><details><summary>수집 원본 필드</summary><pre>${esc(JSON.stringify(i.course,null,2))}</pre></details><label>검토 메모<textarea id="note">${esc(i.review_note||'')}</textarea></label>${!['imported','rolled_back'].includes(i.review_status)?`<label>연결할 기존 ID (비워두면 별도 신규 구장)<input id="target" value="${esc(i.target_id||'')}"></label><p>후보: ${esc(i.candidates.map(c=>c.id+' '+c.name+' '+c.address).join(' / '))}</p><button data-action="resolve">선택한 연결로 충돌 해결</button>`:''}<div class="actions">${['pending','held','excluded','approved'].includes(i.review_status)?'<button data-action="approved">승인</button><button data-action="held">보류</button><button data-action="excluded">제외</button>':''}${i.review_status==='approved'?'<button data-action="apply">승인 데이터 반영</button>':''}${i.review_status==='imported'?'<button data-action="rollback">이 변경 되돌리기</button>':''}</div>`;
 if(!$('detail').open)$('detail').showModal();
}
$('list').onclick=e=>{const b=e.target.closest('[data-detail]');if(b)detail(b.dataset.detail);};
$('detail-body').onclick=async e=>{const b=e.target.closest('[data-action]');if(!b)return;b.disabled=true;try{await api({id:current.id,action:b.dataset.action,note:$('note').value,target_id:$('target')?.value.trim()||null});$('detail').close();await load();message('처리했습니다.');}catch(e){message(e.message);}finally{b.disabled=false;}};
$('login').onclick=async()=>{try{
 const r=await fetch('/api/course-sync-auth');const cfg=await r.json();if(!r.ok)throw Error('관리자 로그인 연결 설정이 필요합니다.');
 if(cfg.mode==='local_review'){const sessionResponse=await fetch('/api/course-sync-local-session',{method:'POST'});const session=await sessionResponse.json();if(!sessionResponse.ok)throw Error('로컬 검토 세션을 만들지 못했습니다.');token=session.access_token;await load();return;}
 const bytes=crypto.getRandomValues(new Uint8Array(32));const verifier=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
 const challenge=btoa(String.fromCharCode(...hash)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 sessionStorage.setItem('parkda_course_pkce',verifier);
 const url=new URL(cfg.url+'/auth/v1/authorize');url.searchParams.set('provider','kakao');url.searchParams.set('redirect_to',location.origin+location.pathname);url.searchParams.set('code_challenge',challenge);url.searchParams.set('code_challenge_method','s256');location.assign(url);
 }catch(e){message(e.message);}};$('logout').onclick=()=>{token='';items=[];batches=[];summary={};render();$('auth').hidden=false;message('로그아웃했습니다.');};
$('refresh').onclick=()=>load();$('batch').onchange=()=>load();$('state').onchange=render;$('query').oninput=render;$('more').onclick=()=>load(true);
fetch('/api/course-sync-auth').then(r=>r.ok?r.json():null).then(cfg=>{if(cfg?.mode==='local_review'){$('login').textContent='이 기기에서 검토 시작';$('auth').querySelector('p').textContent='이 기기에 저장된 비공개 수집 결과를 검토합니다. 운영 서비스와 연결되지 않습니다.';}}).catch(()=>{});
// OAuth PKCE callback: the access token is kept only in page memory.
(async()=>{const code=new URLSearchParams(location.search).get('code');if(!code)return;
 history.replaceState(null,'',location.pathname);const verifier=sessionStorage.getItem('parkda_course_pkce');sessionStorage.removeItem('parkda_course_pkce');
 try{if(!verifier)throw Error('로그인 요청이 만료됐습니다. 다시 로그인하세요.');const c=await fetch('/api/course-sync-auth');const cfg=await c.json();if(!c.ok)throw Error('로그인 연결 설정이 필요합니다.');
 const r=await fetch(cfg.url+'/auth/v1/token?grant_type=pkce',{method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json'},body:JSON.stringify({auth_code:code,code_verifier:verifier})});const session=await r.json();if(!r.ok||!session.access_token)throw Error('로그인하지 못했습니다. 다시 시도하세요.');token=session.access_token;await load();}catch(e){message(e.message);}
})();
})();
