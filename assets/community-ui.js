/* Server-backed course contributions and reward history. No browser-side balance. */
const COMMUNITY_FIELDS={fee:'이용료',opening_hours:'운영시간',closed_days:'휴장일',reservation_method:'예약 방법',reservation_url:'예약 링크',reservation_open_at:'예약 오픈 일시 (ISO 시간대 포함)',reservation_open_source_url:'예약 오픈 공식 공지 주소',phone:'구장 전화',parking:'주차',restroom:'화장실',address:'주소',holes:'홀 수'};
const COMMUNITY_HINTS={fee:'예: 일반 5,000원 / 주민 2,000원',opening_hours:'예: 09:00~18:00, 마지막 입장 17:00',closed_days:'예: 매주 월요일, 우천 시 휴장',reservation_method:'예: 온라인 사전예약 / 현장 접수',reservation_url:'https://',reservation_open_at:'예: 2026-12-15T09:00:00+09:00',reservation_open_source_url:'https:// 공식 공지 주소',phone:'예: 000-000-0000',parking:'예: 무료 주차장 80면, 입구 오른쪽',restroom:'예: 관리동 옆, 장애인 화장실 있음',address:'도로명 또는 지번 주소',holes:'예: 18'};
const COMMUNITY_ERRORS={login_required:'카카오 로그인 후 제보할 수 있어요.',duplicate_submission:'같은 내용의 제보가 이미 접수됐어요.',daily_limit:'오늘은 제보 5건을 모두 접수했어요.',no_new_information:'이미 등록된 내용이에요. 달라진 정보를 적어 주세요.',evidence_required:'출처 링크 또는 10자 이상의 확인 내용을 적어 주세요.',invalid_date:'확인한 날짜를 다시 선택해 주세요.',invalid_phone:'구장 전화번호 형식을 확인해 주세요.',invalid_holes:'홀 수는 1~108 사이 숫자로 입력해 주세요.',empty_fields:'추가하거나 수정할 정보를 한 항목 이상 적어 주세요.',invalid_url:'출처와 예약 링크는 https:// 주소로 적어 주세요.',forbidden:'운영자만 검수할 수 있어요.',self_review_forbidden:'본인이 제보한 내용은 직접 승인할 수 없어요.'};
function communityDate(value){const d=new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(d):'';}
function communityError(code){return COMMUNITY_ERRORS[code]||'잠시 후 다시 시도해 주세요. 작성한 내용은 그대로 남아 있어요.';}
async function communityRequest(action,data){
 const response=await fetch('/api/community?action='+encodeURIComponent(action),data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||'unavailable');return result;
}
function communityReportForm(c){
 const today=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 return `<section class="hub-box" aria-labelledby="contribution-title"><h3 class="hub-sub" id="contribution-title">함께 채우는 구장 정보</h3>
  <p class="hub-note">이용료, 예약 방법, 편의시설을 알려주세요. 검수 후 반영된 새 정보는 항목당 <b>20P</b>가 적립됩니다.</p>
  <details class="contribution-details"><summary class="hub-act">정보 추가·수정하고 포인트 받기</summary>
  <form data-course="${escHtml(c.id)}" onsubmit="submitCommunityReport(event)">
   <p class="hub-vs">아는 항목만 작성해 주세요.</p><div class="contribution-fields">
   ${Object.entries(COMMUNITY_FIELDS).map(([key,label])=>`<label class="hub-field">${label}<input class="hub-input" name="${key}" type="${key==='holes'?'number':key==='reservation_url'?'url':key==='phone'?'tel':'text'}" ${key==='holes'?'min="1" max="108"':'maxlength="300"'} placeholder="${escHtml(COMMUNITY_HINTS[key])}">${c[key]!=null&&c[key]!==''?`<small>현재: ${escHtml(String(c[key]))}</small>`:''}</label>`).join('')}
   <label class="hub-field">확인한 날짜<input class="hub-input" name="observed_on" type="date" max="${today}" value="${today}" required></label>
   <label class="hub-field">출처 링크 (선택)<input class="hub-input" name="source_url" type="url" maxlength="1000" placeholder="https://"></label>
   <label class="hub-field contribution-wide">어떻게 확인했나요?<textarea class="hub-input" name="note" maxlength="1000" rows="3" placeholder="예: 12월 5일 관리사무소 안내문에서 요금과 운영시간을 확인했습니다. 개인정보는 적지 마세요."></textarea></label>
   </div><p class="hub-vs">같은 구장·항목의 포인트는 월 1회 적립됩니다. 이미 등록된 내용과 중복 제보는 적립에서 제외됩니다.</p>
   <div class="hub-acts"><button type="submit" class="hub-btn">제보 접수하기</button><button type="button" class="hub-btn-ghost" onclick="communityLogin()">카카오로 로그인</button></div>
   <p class="contribution-status" role="status" aria-live="polite"></p>
  </form></details></section>`;
}
function communityLogin(){
 sessionStorage.setItem('pd_community_return',location.hash);
 const form=document.querySelector('.contribution-details form');
 if(form)sessionStorage.setItem('pd_community_draft',JSON.stringify({id:form.dataset.course,data:Object.fromEntries(new FormData(form))}));
 kakaoLogin();
}
function restoreCommunityDraft(){
 try{const saved=JSON.parse(sessionStorage.getItem('pd_community_draft')||'null'),form=document.querySelector('.contribution-details form');
  if(!saved||!form||saved.id!==form.dataset.course)return;
  for(const [name,value] of Object.entries(saved.data)){const el=form.elements.namedItem(name);if(el)el.value=value;}
  form.closest('details').open=true;
 }catch(e){}
}
async function submitCommunityReport(event){
 event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type=submit]'),status=form.querySelector('[role=status]');
 const values=Object.fromEntries(new FormData(form)),fields=Object.fromEntries(Object.keys(COMMUNITY_FIELDS).filter(k=>String(values[k]||'').trim()).map(k=>[k,values[k]]));
 button.disabled=true;status.dataset.kind='';status.textContent='제보를 접수하고 있어요…';
 try{await communityRequest('submit',{course_id:form.dataset.course,fields,observed_on:values.observed_on,source_url:values.source_url,note:values.note});
  form.reset();sessionStorage.removeItem('pd_community_draft');status.textContent='접수됐어요. 검수 결과와 적립 포인트는 MY에서 확인할 수 있어요.';
 }catch(e){status.dataset.kind='error';status.textContent=communityError(e.message);}
 finally{button.disabled=false;}
}
async function renderCommunityAccount(){
 const box=document.getElementById('community-account');if(!box)return;
 box.innerHTML='<p class="hub-vs">내 제보와 포인트를 불러오고 있어요…</p>';
 try{const me=await communityRequest('me');if(!box.isConnected)return;
  if(!me.authenticated){box.innerHTML='<section class="points-summary"><h3>구장 정보 제보 포인트</h3><p>승인된 새 정보 1항목마다 20P를 모으세요.</p><button class="hub-btn" onclick="kakaoLogin()">카카오 로그인하고 시작</button></section>';return;}
  const courses=await getCourses(),names=new Map(courses.map(c=>[c.id,c.name]));
  box.innerHTML=`<section class="points-summary"><h3>${escHtml(me.nickname)}님의 제보 포인트</h3><strong>${Number(me.points).toLocaleString()}P</strong><p class="hub-vs">승인된 정보 항목당 20P · 경기 점수와 별도로 적립</p>
   <details><summary>내 회원번호</summary><p>${escHtml(me.id)}</p></details>
   <h4>내 제보 내역</h4><ul class="contribution-history">${me.submissions.map(s=>`<li><a href="#/course/${encodeURIComponent(s.course_id)}">${escHtml(names.get(s.course_id)||s.course_id)}</a><p>${escHtml(({pending:'검수 대기',approved:'반영 완료',rejected:'반영 보류'})[s.status])} · ${escHtml(communityDate(s.created_at))} · ${Number(s.points)}P</p><p>${escHtml(Object.keys(s.fields).map(k=>COMMUNITY_FIELDS[k]||k).join(' · '))}</p>${s.review_note?`<p>${escHtml(s.review_note)}</p>`:''}</li>`).join('')||'<li>첫 구장 정보를 알려주세요.</li>'}</ul>
   ${me.is_admin?'<details><summary onclick="loadCommunityReviews()">구장 제보 검수</summary><div id="community-reviews"></div></details>':''}</section>`;
 }catch(e){box.innerHTML='<p class="hub-vs">제보 내역을 불러오지 못했어요. <button class="hub-link" onclick="renderCommunityAccount()">다시 불러오기</button></p>';}
}
async function loadCommunityReviews(){
 const box=document.getElementById('community-reviews');if(!box)return;box.textContent='검수 목록을 불러오고 있어요…';
 try{const {submissions}=await communityRequest('review'),courses=await getCourses(),names=new Map(courses.map(c=>[c.id,c.name]));
  box.innerHTML=submissions.map(s=>`<article class="hub-box"><h4>${escHtml(names.get(s.course_id)||s.course_id)}</h4><dl class="hub-dl">${Object.entries(s.fields).map(([k,v])=>`<dt>${escHtml(COMMUNITY_FIELDS[k]||k)}</dt><dd>${escHtml(String(v))}</dd>`).join('')}</dl><p>확인일 ${escHtml(s.observed_on.slice(0,10))}</p><p>${escHtml(s.note)}</p>${s.source_url?`<a href="${escHtml(safeUrl(s.source_url))}" target="_blank" rel="noopener noreferrer">출처 보기 ↗</a>`:''}<label class="hub-field">검수 의견<input class="hub-input" id="review-${escHtml(s.id)}" maxlength="500" required></label><div class="hub-acts"><button class="hub-btn" data-id="${escHtml(s.id)}" data-decision="approved" onclick="reviewCommunitySubmission(this)">승인·반영</button><button class="hub-btn-ghost" data-id="${escHtml(s.id)}" data-decision="rejected" onclick="reviewCommunitySubmission(this)">반영 보류</button></div><p role="status"></p></article>`).join('')||'<p>검수 대기 중인 제보가 없어요.</p>';
 }catch(e){box.textContent=communityError(e.message);}
}
async function reviewCommunitySubmission(button){
 const row=button.closest('article'),reason=row.querySelector('input').value.trim(),status=row.querySelector('[role=status]');
 if(reason.length<2){status.textContent='검수 의견을 적어 주세요.';return;}
 row.querySelectorAll('button').forEach(b=>b.disabled=true);
 try{await communityRequest('review',{id:button.dataset.id,decision:button.dataset.decision,reason});_courses=null;await loadCommunityReviews();}
 catch(e){status.textContent=communityError(e.message);row.querySelectorAll('button').forEach(b=>b.disabled=false);}
}
