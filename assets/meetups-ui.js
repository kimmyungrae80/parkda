/* Shared meetups use server Kakao identities. Legacy local previews stay separate. */
window.MEETUP_UI={authenticated:false,mode:'public',listMode:'public',meetings:[],version:0};
const MEETUP_ERRORS={meetups_setup_pending:'모임 공유를 준비 중이에요. 잠시 후 다시 확인해 주세요.',login_required:'카카오 로그인 후 이용할 수 있어요.',not_found:'종료되거나 삭제된 초대, 또는 접근할 수 없는 모임이에요.',revision_conflict:'다른 참가자가 먼저 변경했어요. 최신 내용을 불러왔으니 다시 확인해 주세요.',full:'정원이 찼어요.',closed:'모집이 마감됐어요.',forbidden:'모임을 만든 사람만 할 수 있어요.',invalid_date:'오늘 이후의 올바른 날짜를 선택해 주세요.',invalid_capacity:'모집은 2~4명, 내 그룹은 2~200명으로 설정해 주세요.',daily_limit:'오늘 만들 수 있는 모임 수를 모두 사용했어요.',owner_cannot_leave:'모임장은 참가를 취소할 수 없어요. 모임 관리에서 마감하거나 삭제해 주세요.'};
function meetingError(e){return MEETUP_ERRORS[e.message]||'연결하지 못했어요. 작성한 내용은 유지됩니다. 잠시 후 다시 시도해 주세요.';}
function sharedMeetingRoute(){const r=PARKDA_FLOW.parse(location.hash);return r?.id==='pg-together'?{id:r.meeting||'',token:r.invite||''}:{id:'',token:''};}
async function meetupRequest(action,{id='',token='',data}={}){
 const q=new URLSearchParams({service:'meetups',action});if(id)q.set('id',id);if(token)q.set('token',token);
 const r=await fetch('/api/community?'+q,{cache:'no-store',...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
 const result=await r.json().catch(()=>({}));if(!r.ok)throw Error(result.error||'unavailable');return result;
}
function setMeetingMode(mode){
 MEETUP_UI.mode=mode==='private'?'private':'public';const privateMode=MEETUP_UI.mode==='private';
 document.querySelectorAll('input[name="meeting-mode"]').forEach(i=>i.checked=i.value===MEETUP_UI.mode);
 document.getElementById('tg-cap').max=privateMode?'200':'4';if(!privateMode&&+V('tg-cap')>4)document.getElementById('tg-cap').value='4';
 document.getElementById('meeting-cap-label').textContent=privateMode?'참가 인원 (나 포함 2~200명)':'모집 인원 (나 포함 2~4명)';
 document.getElementById('meeting-mode-note').textContent=privateMode?'공개 모집 목록에는 표시되지 않아요. 모임을 만든 뒤 카카오톡으로 링크를 보내세요. 링크를 받은 사람은 로그인 후 참가할 수 있어요.':'공개 모집 목록에 표시됩니다. 같은 지역에서 함께 칠 사람을 만나보세요.';
}
async function meetingServerLogin(){
 sessionStorage.setItem('pd_shared_meeting_return',location.hash.startsWith('#/together')?location.hash:'#/together');
 if(_tgTab==='create'){saveTgDraft();sessionStorage.setItem('pd_shared_meeting_create',MEETUP_UI.mode);}
 await kakaoLogin();
}
async function openSharedMeetingCreate(mode){
 const chosen=mode||MEETUP_UI.mode;
 const status=document.getElementById('meeting-feedback');status.textContent='로그인 상태를 확인하고 있어요…';
 try{
  const auth=await communityRequest('me');MEETUP_UI.authenticated=auth.authenticated;
  if(!auth.authenticated){
   sessionStorage.setItem('pd_shared_meeting_create',chosen);sessionStorage.setItem('pd_shared_meeting_return','#/together');
   status.innerHTML='<span>모임 만들기는 카카오 로그인이 필요해요.</span> <button class="hub-act meeting-login" onclick="meetingServerLogin()">카카오 로그인하고 만들기</button>';return;
  }
  if(!S.user)applyKakaoProfile(auth.id.replace('kakao:',''),auth.nickname);
  if(sharedMeetingRoute().id||document.querySelector('.pg.on')?.id!=='pg-together')go('pg-together',{replace:true});
  status.textContent='';await setTgTab('create');setMeetingMode(chosen);saveTgDraft();
 }catch(e){status.textContent=meetingError(e);}
}
function setMeetingListMode(mode){MEETUP_UI.listMode=mode;if(sharedMeetingRoute().id)go('pg-together');else renderSharedMeetings();}
function meetingBackToList(){go('pg-together');setTgTab('list');}
async function renderSharedMeetings(){
 const list=document.getElementById('tg-list'),v=++MEETUP_UI.version,route=sharedMeetingRoute();document.getElementById('pg-together').classList.toggle('meeting-detail',!!route.id);
 list.innerHTML='<p class="hub-note">모임을 불러오고 있어요…</p>';
 document.querySelectorAll('#meeting-list-modes button').forEach((b,i)=>{const on=(i===1)===(MEETUP_UI.listMode==='private');b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);});
 try{
  const result=await meetupRequest('list',{id:route.id,token:route.token});if(v!==MEETUP_UI.version)return;
  const rows=result.meeting?[result.meeting]:result.meetings;if(route.id&&route.token&&result.meeting?.joined)sessionStorage.setItem('pd_meetup_invite_'+route.id,route.token);MEETUP_UI.meetings=rows;MEETUP_UI.authenticated=result.authenticated??result.meeting?.authenticated;
  const visible=route.id?rows:rows.filter(m=>m.visibility===MEETUP_UI.listMode&&(!V('tg-region')||m.region===V('tg-region')));
  list.innerHTML=(route.id?'<button class="hub-act" onclick="meetingBackToList()">‹ 모임 목록</button>':'')+visible.map(sharedMeetingCard).join('');
  if(!visible.length)list.innerHTML=MEETUP_UI.listMode==='private'&&!MEETUP_UI.authenticated?'<div class="meeting-list-login"><p>로그인하면 내가 만들거나 참가한 그룹을 볼 수 있어요.</p><button class="hub-act" onclick="meetingServerLogin()">카카오 로그인</button></div>':'<p class="hub-note">'+(MEETUP_UI.listMode==='private'?'참가한 내 그룹이 없어요. 그룹을 만들거나 받은 초대 링크를 열어 주세요.':'이 지역의 공개 모집이 아직 없어요. 첫 모임을 만들어 보세요.')+'</p>';
 }catch(e){if(v!==MEETUP_UI.version)return;list.innerHTML='<p class="meeting-error" role="alert">'+escHtml(meetingError(e))+'</p><button class="hub-act" onclick="renderSharedMeetings()">다시 불러오기</button>'+(route.id?'<button class="hub-act" onclick="meetingBackToList()">모임 목록</button>':'');}
 const legacy=meetAll().filter(m=>m.status!=='deleted');document.getElementById('legacy-meetings').innerHTML=legacy.length?'<details><summary>이 기기에 저장된 이전 모임 '+legacy.length+'개</summary><p class="hub-note">이전 기능 미리보기 자료입니다. 다른 기기에 공유되지 않습니다.</p>'+legacy.map(tgCardHtml).join('')+'</details>':'';
}
function sharedMeetingCard(m){
 const action=(name,label,cls='')=>`<button type="button" class="hub-act ${cls}" data-shared-meeting="${escHtml(m.id)}" data-meeting-action="${name}">${label}</button>`;
 const status={open:'모집 중',closed:'모집 마감',confirmed:'참가 확정'}[m.status]||'';
 const roster=m.participants.length?'<ul class="meeting-roster">'+m.participants.map(p=>'<li>'+escHtml(p.name)+(p.status==='confirmed'?' · 확정':'')+'</li>').join('')+'</ul>':'';
 let actions=!m.authenticated?action('login','카카오 로그인하고 참가','meeting-primary'):m.joined?(m.isOwner?'':action('leave','참가 취소')):m.status==='open'&&m.count<m.capacity?action('join','참가하기','hub-act-g meeting-primary'):'';
 if(m.isOwner)actions+=action('close',m.status==='closed'?'모집 다시 열기':'모집 마감')+action('confirm','참가자 확정')+action('game','경기 만들기','hub-act-g')+action('delete','모임 삭제');
 const share=m.isOwner||m.joined&&(m.visibility==='public'||sharedMeetingRoute().token||sessionStorage.getItem('pd_meetup_invite_'+m.id))?`<div class="meeting-share"><b>모임 초대</b><p>카카오톡에서 받을 사람을 직접 선택해 보내세요.${m.visibility==='private'?' 링크를 전달받은 사람도 참가할 수 있으니 그룹 안에서 공유해 주세요.':''}</p><div class="hub-acts">${action('kakao','카카오톡으로 초대')}${action('copy','초대 링크 복사')}</div></div>`:'';
 return `<article class="meeting-card" data-meeting-card="${escHtml(m.id)}"><span class="meeting-tag">${m.visibility==='private'?'내 그룹 · 링크 초대':'함께 칠 사람 모집'}</span><h3>${escHtml(m.title)}</h3><p>${escHtml(m.date)} ${escHtml(m.time||'시간 미정')}<br>${escHtml(m.courseName)}</p><p>${m.count}/${m.capacity}명 · ${status} · 모임장 ${escHtml(m.ownerName)}</p>${m.memo?'<p>'+escHtml(m.memo)+'</p>':''}${roster}<div class="hub-acts">${actions}</div>${share}<p role="status" aria-live="polite"></p></article>`;
}
async function createSharedMeeting(e){
 e.preventDefault();const form=e.currentTarget,button=form.querySelector('[type=submit]'),status=document.getElementById('tg-form-status');saveTgDraft();button.disabled=true;
 try{
  const {meeting,token}=await meetupRequest('create',{data:{visibility:MEETUP_UI.mode,title:V('tg-title'),courseId:V('tg-venue'),date:V('tg-date'),time:V('tg-time'),capacity:+V('tg-cap'),memo:V('tg-memo')}});
  sessionStorage.removeItem('pd_tg_draft_'+S.user?.phone);sessionStorage.setItem('pd_meetup_invite_'+meeting.id,token);form.reset();MEETUP_UI.listMode=meeting.visibility;
  setTgTab('list');go('pg-together',{meeting:meeting.id,invite:token});toast('모임을 만들었어요. 초대 링크를 공유해 보세요.');
 }catch(e){status.textContent=meetingError(e);if(e.message==='login_required')status.innerHTML+=' <button type="button" class="hub-act" onclick="meetingServerLogin()">카카오 로그인</button>';}
 finally{button.disabled=false;}
}
async function meetingInvite(m){
 const route=sharedMeetingRoute();let token=route.id===m.id?route.token:'';token||=sessionStorage.getItem('pd_meetup_invite_'+m.id)||'';
 if(!token&&m.isOwner){const r=await meetupRequest('invite',{id:m.id,data:{revision:m.revision}});token=r.token;sessionStorage.setItem('pd_meetup_invite_'+m.id,token);Object.assign(m,r.meeting);}
 if(m.visibility==='private'&&!token)throw Error('not_found');
 const url=new URL(location.origin+'/');url.hash=PARKDA_FLOW.hashFor('pg-together',{meeting:m.id,invite:token});return url.href;
}
async function shareMeeting(m,kind){
 const url=await meetingInvite(m),text=`${m.title}\n${m.date} ${m.time||''}\n${m.courseName}\n${m.count}/${m.capacity}명 · 파크다에서 참가해 주세요.`;
 if(kind==='kakao'){await kakaoInit();if(window.Kakao?.isInitialized?.()&&Kakao.Share?.sendDefault){await Kakao.Share.sendDefault({objectType:'text',text,link:{webUrl:url,mobileWebUrl:url},buttonTitle:'모임 확인·참가'});return;}if(navigator.share){await navigator.share({title:m.title,text,url});return;}}
 if(navigator.clipboard){await navigator.clipboard.writeText(text+'\n'+url);toast(kind==='kakao'?'초대 링크를 복사했어요. 카카오톡에 붙여넣어 주세요.':'초대 링크를 복사했어요');}else{fbCopy(text+'\n'+url);toast('초대 링크를 복사했어요. 카카오톡에 붙여넣어 주세요.');}
}
async function createGameFromSharedMeeting(m){
 const names=m.participants.filter(p=>p.status==='confirmed').map(p=>p.name);if(names.length<2){toast('참가자를 2명 이상 확정한 뒤 경기 만들기를 눌러주세요');return;}
 // Duplicate display names need an explicit distinction in the existing name-based game format.
 const counts={};const players=names.map(n=>{counts[n]=(counts[n]||0)+1;return names.filter(x=>x===n).length>1?n+String.fromCharCode(64+counts[n]):n;});
 MEETUP_UI.gamePlayers=players;go('pg-create');const region=document.getElementById('c-region-sel');region.value=[...region.options].some(o=>o.value===m.region)?m.region:'';await loadCourseVenues();document.getElementById('c-title').value=m.title;document.getElementById('c-date').value=m.date;document.getElementById('c-players').value=players.join('\n');
 document.getElementById('c-course').value=m.courseName;document.getElementById('c-course').dataset.courseId=m.courseId;document.getElementById('c-course-wrap').style.display='block';const selected=document.getElementById('c-venue-sel');const course=(selected._catalogueRows||[]).find(c=>c.id===m.courseId);if(course){selected.value=selected._catalogueValue(course);onCourseSelect();showCoursePicked('c-venue-sel-picked',course);}document.getElementById('c-venue-search').value=m.courseName;document.getElementById('c-venue-search').setAttribute('aria-expanded','false');document.getElementById('c-course-candidates').hidden=true;document.getElementById('c-course-status').textContent='모임에서 선택한 구장';
 const option=[9,18,27,36].includes(Number(m.holes))?Number(m.holes):18;const radio=document.querySelector(`input[name="holes"][value="${option}"]`);if(radio)radio.checked=true;
 toast('모임 참가자와 구장을 가져왔어요. 설정을 확인하고 경기를 만드세요.');
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-shared-meeting]');if(!b||b.disabled)return;const m=MEETUP_UI.meetings.find(m=>m.id===b.dataset.sharedMeeting);if(!m)return;
 const action=b.dataset.meetingAction,status=b.closest('article').querySelector('[role=status]');
 if(action==='login'){await meetingServerLogin();return;}
 if(action==='game'){await createGameFromSharedMeeting(m);return;}
 if(action==='delete'&&!await PARKDA_CONFIRM({title:'모임 삭제',detail:'모임을 삭제하면 초대 링크로도 참가할 수 없어요. 기존 경기 기록은 유지됩니다.'}))return;
 b.disabled=true;
 try{
  if(['kakao','copy'].includes(action)){await shareMeeting(m,action);return;}
  await meetupRequest(action,{id:m.id,token:sharedMeetingRoute().token,data:{revision:m.revision,closed:m.status!=='closed'}});
  if(action==='delete'){meetingBackToList();toast('모임을 삭제했어요');}else{await renderSharedMeetings();toast(action==='join'?'참가했어요':action==='confirm'?'참가자를 확정했어요':'변경 내용을 저장했어요');}
 }catch(e){if(e.name==='AbortError')return;status.textContent=meetingError(e);if(e.message==='revision_conflict'){await renderSharedMeetings();toast(meetingError(e));}}
 finally{b.disabled=false;}
});
