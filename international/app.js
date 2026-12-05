(()=>{'use strict';
const $=id=>document.getElementById(id),R=window.PARKDA_INT,params=new URLSearchParams(location.search),id=params.get('id');
let current,timer,editorRevision,reviewRevision,dirty=false,fetching=null,screen=params.get('screen'),selectedGroup='',selectedHole='1',storage=null,storageIdentity=null,outboxSending=false,readFailures=0,readNextAt=0;
const readOnly=params.get('view')==='board';if(readOnly)document.body.classList.add('spectator');
const notice=s=>{$('notice').textContent=s;};
function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
function option(select,value,text){const o=el('option',text);o.value=value;select.append(o);}
async function api(method='GET',data,full=false){const suffix=id?'?id='+encodeURIComponent(id)+(method==='GET'&&current&&!full?'&since='+current.revision:''):'';const response=await fetch('/api/international'+suffix,{method,headers:{'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});const result=await response.json();if(!response.ok){const err=Error(({scope_conflict:'이 조·홀을 다른 기기에서 수정했습니다. 최신 타수와 입력값을 비교한 뒤 다시 확인하세요.',request_id_reused:'같은 요청 번호에 다른 입력이 감지됐습니다. 새로 확인해 주세요.',correction_reason_required:'기존 검증 점수 정정 사유를 3글자 이상 입력하세요.',field_operations_setup_pending:'현장 운영 저장 기능의 DB 연결이 준비 중입니다.',tournament_setup_pending:'국제대회 서버 연결 준비 중입니다.',login_required:'카카오 로그인 후 이용할 수 있습니다. MY에서 회원번호를 확인하세요.',forbidden:'국제대회 운영 권한이 필요합니다.',judge_forbidden:'담당 조의 점수만 입력·검증할 수 있습니다.',revision_conflict:'다른 기기에서 자료가 변경됐습니다. 최신 자료를 불러왔으니 다시 확인해 주세요.',confirm_venue_and_judges:'모든 조의 심판을 배정하고 현지 개최 확인을 체크하세요.',scores_incomplete:'미입력 또는 검증 대기 점수가 남아 있습니다.',event_locked:'시작된 대회의 조편성과 PAR는 변경할 수 없습니다.',event_not_live:'진행 중인 대회만 입력·검증할 수 있습니다.',confirm_all_hole_scores:'이번 홀 조원 전원의 타수를 입력하고 확인해 주세요.',not_found:'삭제되었거나 찾을 수 없는 대회입니다.',confirm_delete:'삭제 확인이 필요합니다.',confirm_stop_live:'진행 중인 대회를 중지하고 삭제할지 확인하세요.',invalid_group:'이동할 다른 조를 선택하세요.',no_pending_scores:'선택한 조·홀에 검증 대기 점수가 없습니다.'})[result.error]||'연결 또는 입력을 확인하세요. 저장되지 않았습니다.');err.status=response.status;err.code=result.error;throw err;}return result;}
function useScreen(next){if(!current)return;if(dirty&&!confirm('저장하지 않은 타수가 있습니다. 화면을 이동할까요?'))return;dirty=false;screen=readOnly?'dashboard':next;
 const hasJudge=current.judgeGroups.length>0&&current.state.status==='live';
 if(screen==='groups'&&!current.owner||screen==='score'&&!hasJudge)screen='dashboard';
 $('organizer').hidden=screen!=='groups'||!current.owner;$('judge').hidden=screen!=='score'||!hasJudge;$('dashboard-panel').hidden=!['dashboard','result'].includes(screen);
 for(const b of $('flow').querySelectorAll('button')){b.hidden=b.dataset.screen==='groups'&&!current.owner||b.dataset.screen==='score'&&!hasJudge;b.setAttribute('aria-pressed',String(b.dataset.screen===screen));}
 $('board-heading').textContent=screen==='result'?(current.state.status==='finished'?'최종 결과':'결과 미확정 · 잠정 순위'):'종합 대시보드';
 const url=new URL(location);url.searchParams.set('screen',screen);history.replaceState(null,'',url);
}
function scopeVersion(group,hole){return current?.state.scoreVersions?.[group+':'+hole]||0;}
function persistDraft(edited=false){if(!storage||!current)return;const group=$('score-group').value,hole=$('hole').value;if(!group||!hole)return;try{const old=storage.get(group,hole)||{};storage.put(group,hole,{...old,blocked:edited===true&&old.command?true:old.blocked,inputs:[...$('group-scores').querySelectorAll('input')].map(i=>({id:i.dataset.player,value:i.value})),reason:$('correction-reason').value,scopeVersion:editorRevision});transfer('입력을 기기에 보관했습니다.');}catch{transfer('기기 저장 공간을 사용할 수 없습니다. 서버 저장 여부를 꼭 확인하세요.');}}
function transfer(message){const pending=storage?.all().filter(x=>x.command).length||0;$('transfer-status').textContent=(navigator.onLine?'온라인':'오프라인')+' · '+(message||'')+(pending?' · 전송 대기 '+pending+'건':'');}
async function act(data,replay=null){
 const scored=['draft-scores','verify-scores','hole-out'].includes(data.action),group=Number(data.group||$('score-group').value),hole=Number(data.hole||$('hole').value);
 let payload=replay||{...data,revision:current.revision};
 if(scored&&!replay){persistDraft();payload={...payload,group,hole,reason:$('correction-reason').value.trim(),scopeVersion:data.action==='verify-scores'?reviewRevision:editorRevision,requestId:crypto.randomUUID()};try{const draft=storage.get(group,hole)||{};storage.put(group,hole,{...draft,command:payload,blocked:false});}catch{notice('전송 요청을 기기에 저장하지 못했습니다. 공간을 확인하세요.');return false;}}
 try{await api('POST',payload);if(scored)storage.remove(group,hole);dirty=false;await load(true,true);if(!current&&id)return false;transfer('서버 저장 완료');notice(data.action==='draft-scores'?'입력을 저장했습니다. 내용을 확인하고 검증 완료를 눌러주세요.':['verify-scores','hole-out'].includes(data.action)?'검증 완료. 전체 순위와 홀 진행 현황에 반영됐습니다.':'저장됐습니다.');return true;}
 catch(e){if(scored){const draft=storage.get(group,hole)||{};const retryable=!e.status||e.status>=500;const attempts=(draft.attempts||0)+1;storage.put(group,hole,{...draft,command:payload,blocked:!retryable,attempts,nextRetryAt:Date.now()+Math.min(30000,1000*2**Math.min(attempts-1,5))});dirty=true;transfer(retryable?'전송 대기 · 연결되면 같은 요청을 재전송합니다.':'전송 중단 · 확인 후 다시 저장하세요.');if(!retryable){await load(true,true);if(current)changeEditor(String(group),String(hole));}}notice((e.message||'통신 실패')+' 입력은 기기에 보관했습니다.');return false;}
}
async function flushOutbox(){if(outboxSending||!storage||!current||!navigator.onLine)return;outboxSending=true;try{for(const item of storage.all().filter(x=>x.command&&!x.blocked&&(!x.nextRetryAt||x.nextRetryAt<=Date.now()))){if(!current)break;if(!current.judgeGroups.includes(String(item.group)))continue;await act(item.command,item.command);}}finally{outboxSending=false;}}
function dashboard(d){const p=d.progress||R.progress(d.state);$('overview').replaceChildren();for(const [label,value] of [['전체 선수',p.players+'명'],['검증 완료',p.entered+' / '+p.slots+'홀'],['검증 대기',p.pending+'건'],['완주 선수',p.completed+' / '+p.players+'명'],['전체 진행률',p.percent+'%']]){const tile=el('div',undefined,'stat');tile.append(el('span',label),el('strong',value));$('overview').append(tile);}$('overall-progress').value=p.percent;
 $('hole-progress').replaceChildren();for(const h of p.holes){const tile=el('div',undefined,'hole-tile'+(h.entered===h.total?' complete':''));tile.append(el('strong',h.hole+'홀 · PAR '+h.par),el('span',h.entered+'/'+h.total+'명 검증 · 대기 '+h.pending+'건'));$('hole-progress').append(tile);}
 $('group-progress').replaceChildren();for(const g of p.groups){const tr=el('tr');for(const value of [g.group+'조',g.players+'명',g.entered+'/'+g.slots+'홀',g.pending+'건',g.completed+'/'+g.players+'명',Math.round(g.entered/g.slots*100)+'%'])tr.append(el('td',value));$('group-progress').append(tr);}
 renderBoard();
}
function renderBoard(){if(!current)return;const d=current,q=$('board-search').value.trim().toLowerCase(),rows=d.board.filter(p=>!q||p.name.toLowerCase().includes(q)||(p.group+'조').includes(q));
 $('board-count').textContent='전체 '+d.board.length+'명 · 표시 '+rows.length+'명 · 검증 대기 점수는 순위 미반영';
 const hr=el('tr');for(const title of ['순위','선수','조','진행','대기',...Array.from({length:d.state.holes},(_,i)=>(i+1)+'H'),'합계','PAR 대비'])hr.append(el('th',title));$('board-head').replaceChildren(hr);
 const pr=el('tr',undefined,'par-row');for(const value of ['','PAR','','','',...Array.from({length:d.state.holes},(_,i)=>R.par(d.state,i+1)),Array.from({length:d.state.holes},(_,i)=>R.par(d.state,i+1)).reduce((a,b)=>a+b,0),''])pr.append(el('th',value));$('board-head').append(pr);
 const body=$('board');body.replaceChildren();for(const r of rows){const tr=el('tr');tr.dataset.player=r.id;
 for(const text of [r.rank??'—',r.name,r.group+'조',r.played+'/'+d.state.holes,r.pending?r.pending+'건':'—'])tr.append(el('td',text));
 for(let h=1;h<=d.state.holes;h++){const score=d.state.scores[r.id]?.[h],pending=r.pendingHoles?.includes(h);const cell=el('td',score==null?(pending?'대기':'—'):String(score)+(pending?'*':''),pending?'pending':score==null?'unplayed':score<R.par(d.state,h)?'under':score>R.par(d.state,h)?'over':'even');if(pending)cell.title=score==null?'입력됨 · 검증 대기':'기존 검증 점수 · 수정 검증 대기';tr.append(cell);}
 tr.append(el('td',r.total??'—'),el('td',r.relative==null?'—':r.relative>0?'+'+r.relative:r.relative));body.append(tr);
 }
 $('ranking-note').textContent=(d.state.status==='finished'?'전체 점수가 검증된 최종 결과입니다.':'검증된 점수와 설정된 홀별 PAR로 계산한 잠정 순위입니다. 진행 홀 수가 다르면 최종 순위와 달라질 수 있습니다.')+(d.state.tieRule==='countback'?' 최종 동점은 마지막 9·6·3·1홀 카운트백 규정을 적용합니다.':' 동점은 공동 순위입니다.');
}
function scoreEditor(){if(!current)return;editorRevision=scopeVersion($('score-group').value,$('hole').value);reviewRevision=editorRevision;dirty=false;const group=Number($('score-group').value),hole=Number($('hole').value);selectedGroup=String(group);selectedHole=String(hole);if(storage&&!readOnly&&group&&hole){try{storage.setCursor(group,hole);}catch{}}
 $('group-scores').replaceChildren();$('pending-review').replaceChildren();let pending=0;
 for(const p of current.state.players.filter(p=>p.group===group)){const staged=current.pendingScores?.[p.id]||{},has=Object.hasOwn(staged,hole),published=current.state.scores[p.id]?.[hole];
 const label=el('label',p.name+' · '+hole+'홀 · PAR '+R.par(current.state,hole));const input=el('input');input.type='number';input.min='1';input.max='30';input.inputMode='numeric';input.dataset.player=p.id;input.setAttribute('aria-label',p.name+' '+hole+'홀 타수');input.value=(has?staged[hole]:published)??'';input.oninput=()=>{dirty=true;persistDraft(true);};label.append(input);$('group-scores').append(label);
 if(has){pending++;$('pending-review').append(el('p',p.name+' · '+hole+'홀 · '+(staged[hole]===null?'점수 삭제':staged[hole]+'타')+' → '+(published??'미입력')+'에서 변경'));}
 }
 const draft=storage?.get(group,hole);$('correction-reason').value=draft?.reason||'';if(draft?.inputs){for(const input of $('group-scores').querySelectorAll('input')){const old=draft.inputs.find(x=>x.id===input.dataset.player);if(old)input.value=old.value;}if(draft.command&&!draft.blocked)editorRevision=draft.scopeVersion??editorRevision;dirty=true;transfer('기기에 보관한 입력을 복원했습니다.');}else transfer('서버 자료를 불러왔습니다.');
 if(!pending)$('pending-review').append(el('p','이 조·홀의 검증 대기 점수가 없습니다.'));$('verify-scores').disabled=!pending;
}
function groupCards(d){const groups=[...new Set(d.state.players.map(p=>p.group))].sort((a,b)=>a-b),root=$('groups');root.replaceChildren();
 for(const g of groups){const card=el('div',undefined,'group-card');card.dataset.search=(g+'조 '+d.state.players.filter(p=>p.group===g).map(p=>p.name).join(' ')).toLowerCase();card.append(el('h4',g+'조 · '+d.state.players.filter(p=>p.group===g).map(p=>p.name).join(', ')));
 for(const p of d.state.players.filter(p=>p.group===g)){const row=el('div',undefined,'player-move');row.append(el('span',p.name));const sel=el('select');sel.setAttribute('aria-label',p.name+' 이동할 조');groups.forEach(x=>option(sel,x,x+'조'));sel.value=g;sel.disabled=d.state.status!=='draft';row.append(sel);const b=el('button','이동·교환');b.type='button';b.disabled=sel.disabled;b.onclick=()=>act({action:'move',playerId:p.id,group:Number(sel.value)});row.append(b);card.append(row);}
 const label=el('label',g+'조 심판 회원번호');const input=el('input');input.placeholder='kakao:회원번호';input.setAttribute('aria-label',g+'조 심판 회원번호');input.value=d.judges?.[g]||'';input.disabled=d.state.status!=='draft';label.append(input);card.append(label);const b=el('button','심판 저장');b.type='button';b.disabled=input.disabled;b.onclick=()=>act({action:'judge',group:g,judgeId:input.value.trim()});card.append(b);root.append(card);
 }filterGroups();
 $('pars').replaceChildren();for(let h=1;h<=d.state.holes;h++){const label=el('label',h+'홀');const input=el('input');input.type='number';input.min=2;input.max=7;input.value=R.par(d.state,h);input.setAttribute('aria-label',h+'홀 PAR');input.disabled=d.state.status!=='draft';label.append(input);$('pars').append(label);}
}
function filterGroups(){const q=$('group-search').value.trim().toLowerCase();for(const c of $('groups').children){c.hidden=!!q&&!c.dataset.search.includes(q);if(q&&!c.hidden)c.open=true;}}
function draw(d,controls){const changed=!current||current.state.status!==d.state.status||current.userId!==d.userId;const unchanged=current?.revision===d.revision;current=d;if(d.userId&&storageIdentity!==d.userId){storage=window.PARKDA_INT_STORAGE.create(localStorage,id,d.userId);storageIdentity=d.userId;}if(!d.userId){storage=null;storageIdentity=null;}$('audit-panel').hidden=!d.owner||readOnly;if(unchanged&&!controls&&!changed){$('updated').textContent='수신 '+new Date().toLocaleTimeString('ko-KR')+' · 1초마다 자동 확인 · 변경 없음';return;}$('event').hidden=false;$('event-title').textContent=d.state.title;const venue=R.venues.find(v=>v.id===d.state.venueId);$('event-meta').textContent=`${venue?.country||''} · ${venue?.name||''} · ${d.state.holes}홀 · ${d.state.players.length}명 · ${{draft:'조편성 준비',live:'진행 중',finished:'결과 확정'}[d.state.status]}`;
 dashboard(d);$('updated').textContent='수신 '+new Date().toLocaleTimeString('ko-KR')+' · 1초마다 자동 갱신 · 자료 수정 '+new Date(d.updatedAt).toLocaleTimeString('ko-KR');
 $('finish').hidden=!d.owner||d.state.status!=='live';
 const share=new URL(location);share.searchParams.delete('actor');share.searchParams.set('screen','dashboard');share.searchParams.set('view','board');$('open-dashboard').href=share.href;
 if(!controls&&!changed)return;
 if(d.owner)groupCards(d);$('start').hidden=d.state.status!=='draft';$('save-pars').hidden=d.state.status!=='draft';$('venue-confirm').disabled=d.state.status!=='draft';
 const cursor=storage?.getCursor();const priorGroup=$('score-group').value||cursor?.group,priorHole=$('hole').value||cursor?.hole;$('score-group').replaceChildren();d.judgeGroups.forEach(g=>option($('score-group'),g,g+'조'));if(d.judgeGroups.includes(priorGroup))$('score-group').value=priorGroup;$('hole').replaceChildren();for(let h=1;h<=d.state.holes;h++)option($('hole'),h,h+'홀');if(priorHole&&Number(priorHole)<=d.state.holes)$('hole').value=priorHole;else $('hole').value=String(R.nextHole({...d.state,pendingScores:d.pendingScores},$('score-group').value)||d.state.holes);
 scoreEditor();if(readOnly)screen='dashboard';if(!screen)screen=d.state.status==='draft'&&d.owner?'groups':d.judgeGroups.length&&d.state.status==='live'?'score':'dashboard';useScreen(screen);
}
function load(controls=false,preserveNotice=false){if(fetching)return controls?fetching.then(()=>load(controls,preserveNotice)):fetching;fetching=fetchData(controls,preserveNotice).finally(()=>{fetching=null;});return fetching;}
async function fetchData(controls,preserveNotice){try{let d=await api('GET',undefined,controls);readFailures=0;readNextAt=0;if(d.unchanged){if(d.authenticatedUserId===current?.userId){$('updated').textContent='연결 확인 '+new Date().toLocaleTimeString('ko-KR')+' · 변경 없음';return;}d=await api('GET',undefined,true);}if(!id){$('setup').hidden=!d.canCreate;$('my-events').replaceChildren();d.events.forEach(e=>{const a=el('a',e.title);a.href='?id='+e.id;const row=el('div',undefined,'my-event-row');row.append(a);const del=el('button','삭제');del.type='button';del.className='danger-action';del.setAttribute('aria-label',e.title+' 대회 삭제');del.onclick=()=>deleteEvent(e.id,e.title,e.status);row.append(del);$('my-events').append(row);});notice(d.canCreate?'운영자 연결 완료':'대회 생성은 운영자만 가능합니다. 심판은 전달받은 대회 주소로 접속하세요. 내 회원번호: '+d.userId);return;}draw(d,controls);if(!preserveNotice&&controls)notice('서버 연결 완료. 검증된 점수를 자동 갱신합니다.');}catch(e){readNextAt=Date.now()+Math.min(30000,1000*2**Math.min(readFailures++,5));if(e.code==='not_found'){current=null;$('event').hidden=true;clearInterval(timer);}notice(e.message);$('updated').textContent='동기화 실패 · 현재 표시는 이전 수신 자료입니다.';}}
R.venues.forEach(v=>option($('venue'),v.id,v.country+' · '+v.name));$('venue').onchange=()=>{const v=R.venues.find(v=>v.id===$('venue').value);$('venue-info').replaceChildren(el('span',v.country+' · '+v.region+' · '));const a=el('a','공식 시설 안내');a.href=v.url;a.target='_blank';a.rel='noopener';$('venue-info').append(a);};$('venue').onchange();
function previewRoster(){
 const names=R.parsePlayers($('player-names').value,$('player-format').value),size=Number($('event-form').elements.groupSize.value),seen=new Set(),duplicates=new Set();
 for(const name of names){if(seen.has(name))duplicates.add(name);seen.add(name);}
 const invalid=names.length<2||names.length>200||names.some(n=>n.length>60);
 $('roster-count').textContent='인식된 선수 '+names.length+'명 · '+(names.length?Math.ceil(names.length/size)+'개 조 예정 · ':'')+'최대 200명';
 $('roster-warning').textContent=names.length>200?'200명을 초과했습니다. 명단을 줄여주세요.':names.some(n=>n.length>60)?'60자를 넘는 이름이 있습니다. 이름 구분 방식을 확인하세요.':duplicates.size?'동명이인 확인: '+[...duplicates].slice(0,8).join(', ')+' · 같은 이름도 각각 등록합니다.':names.length===1?'선수를 2명 이상 입력하세요.':'';
 $('create-event').disabled=invalid;$('roster-list').replaceChildren();
 for(const [i,name] of names.slice(0,201).entries())$('roster-list').append(el('li',name+' · '+(Math.floor(i/size)+1)+'조'));
 return !invalid;
}
$('player-names').addEventListener('input',e=>{if(!e.isComposing)previewRoster();});$('player-names').addEventListener('compositionend',previewRoster);$('player-format').onchange=previewRoster;$('event-form').elements.groupSize.onchange=previewRoster;previewRoster();
async function deleteEvent(eventId,title,status){
 const live=status==='live';
 if(!await PARKDA_CONFIRM({title:'대회 삭제',detail:'"'+title+'"\n'+(live?'진행 중인 경기와 심판 입력이 중지됩니다.\n':'')+'목록과 공개 순위표에서 제외됩니다. 기존 점수와 변경 이력은 운영 기록으로 보관됩니다.'}))return;
 const buttons=[...document.querySelectorAll('.danger-action')];buttons.forEach(b=>b.disabled=true);
 try{
 const response=await fetch('/api/international?id='+encodeURIComponent(eventId),{credentials:'same-origin'}),latest=await response.json();if(!response.ok)throw Error(response.status===404?'이미 삭제되었거나 찾을 수 없는 대회입니다.':'대회 정보를 확인하지 못했습니다.');
 if(!latest.owner)throw Error('대회를 만든 운영자만 삭제할 수 있습니다.');
 if(latest.state.status==='live'&&!live&&!await PARKDA_CONFIRM({title:'진행 중인 대회 삭제',detail:'대회가 진행 중으로 바뀌었습니다. 심판 입력을 중지하고 삭제할까요?'}))return;
 const result=await fetch('/api/international?id='+encodeURIComponent(eventId),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',revision:latest.revision,confirmed:true,stopLive:latest.state.status==='live'})});
 if(!result.ok){const error=await result.json();throw Error(error.error==='revision_conflict'?'다른 기기에서 대회가 변경됐습니다. 최신 상태를 확인하고 다시 삭제하세요.':'대회를 삭제하지 못했습니다. 권한과 연결을 확인하세요.');}
 if(id)location.href='?';else{await load(true,true);notice('대회를 삭제했습니다.');}
 }catch(e){notice(e.message);}finally{buttons.forEach(b=>b.disabled=false);}
}
$('delete-event').onclick=()=>{if(current?.owner)deleteEvent(id,current.state.title,current.state.status);};
$('event-form').onsubmit=async e=>{e.preventDefault();if(!previewRoster())return;const b=e.submitter;b.disabled=true;try{const made=await api('POST',Object.fromEntries(new FormData(e.target)));location.href='?id='+made.id;}catch(err){notice(err.message);}finally{b.disabled=false;}};
for(const b of $('flow').querySelectorAll('button'))b.onclick=()=>useScreen(b.dataset.screen);
$('group-search').oninput=filterGroups;$('board-search').oninput=renderBoard;
$('start').onclick=async()=>{if(await act({action:'start',confirmedVenue:$('venue-confirm').checked}))useScreen('dashboard');};$('finish').onclick=async()=>{if(confirm('전체 선수의 검증된 점수를 최종 확정할까요?')&&await act({action:'finish'}))useScreen('result');};$('save-pars').onclick=()=>act({action:'pars',pars:[...$('pars').querySelectorAll('input')].map(i=>Number(i.value))});
function changeEditor(group,hole){if(dirty&&!confirm('저장하지 않은 타수가 있습니다. 이동할까요?')){$('score-group').value=selectedGroup;$('hole').value=selectedHole;return;}$('score-group').value=group;$('hole').value=hole;scoreEditor();}
$('score-group').onchange=()=>changeEditor($('score-group').value,$('hole').value);$('hole').onchange=()=>changeEditor($('score-group').value,$('hole').value);$('prev-hole').onclick=()=>changeEditor($('score-group').value,Math.max(1,Number($('hole').value)-1));$('next-hole').onclick=()=>changeEditor($('score-group').value,Math.min(current.state.holes,Number($('hole').value)+1));
$('score-form').onsubmit=async e=>{e.preventDefault();const entries=[];const hole=Number($('hole').value);for(const input of $('group-scores').querySelectorAll('input')){const old=current.state.scores[input.dataset.player]?.[hole];if(input.value!==''||old!=null||Object.hasOwn(current.pendingScores?.[input.dataset.player]||{},hole))entries.push({playerId:input.dataset.player,value:input.value===''?null:Number(input.value)});}if(!entries.length){notice('저장할 타수를 입력하세요.');return;}const b=e.submitter;b.disabled=true;await act({action:'draft-scores',hole,entries});b.disabled=false;};
$('verify-scores').onclick=async()=>{const b=$('verify-scores');b.disabled=true;await act({action:'verify-scores',group:Number($('score-group').value),hole:Number($('hole').value)});};
$('share').onclick=async()=>{try{await navigator.clipboard.writeText($('open-dashboard').href);notice('종합 대시보드 주소를 복사했습니다.');}catch{notice('대시보드 새 창을 열어 주소를 복사하세요.');}};
$('hole-out').onclick=async()=>{
 const group=Number($('score-group').value),hole=Number($('hole').value),inputs=[...$('group-scores').querySelectorAll('input')];
 if(inputs.some(i=>!i.value||!i.checkValidity())){notice('이번 홀 조원 전원의 타수를 1~30 사이로 입력하세요.');return;}
 const entries=inputs.map(i=>({playerId:i.dataset.player,value:Number(i.value)}));
 if(!confirm(group+'조 '+hole+'홀 홀아웃 확인\n'+inputs.map(i=>i.getAttribute('aria-label')+': '+i.value+'타').join('\n')+'\n타수가 맞으면 검증 완료 후 전체 순위에 반영합니다.'))return;
 const b=$('hole-out');b.disabled=true;
 if(await act({action:'hole-out',group,hole,entries,confirmed:true})){const next=R.nextHole({...current.state,pendingScores:current.pendingScores},group,hole);if(next){changeEditor(String(group),String(next));notice(group+'조 '+hole+'홀 검증 완료 · 전체 순위 반영 · '+next+'홀 입력으로 이동했습니다.');}else notice(group+'조 모든 홀 검증 완료 · 전체 순위에 반영했습니다.');}
 b.disabled=false;
};
$('correction-reason').oninput=()=>persistDraft(true);
$('export-csv').onclick=()=>{const blob=new Blob([R.resultsCSV(current.state)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='PARKDA-'+(current.state.status==='finished'?'최종':'잠정')+'-결과.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);};
$('load-history').onclick=async()=>{try{const response=await fetch('/api/international?id='+encodeURIComponent(id)+'&action=history');const data=await response.json();if(!response.ok)throw Error('이력 조회 권한을 확인하세요.');$('history').replaceChildren();for(const h of data.history){const box=el('div',undefined,'audit-entry');box.append(el('strong',new Date(h.at).toLocaleString('ko-KR')+' · '+(h.group?h.group+'조 '+h.hole+'홀':h.action)),el('p','담당: '+h.actor+' · 처리: '+h.action+' · 사유: '+(h.reason||'최초 입력/운영 변경')));if(h.after)for(const [pid,v] of Object.entries(h.after)){const player=current.state.players.find(p=>p.id===pid);const before=h.action==='draft-scores'?(h.before?.[pid]?.hasPending?h.before[pid].pending:h.before?.[pid]?.score):h.before?.[pid]?.score,after=h.action==='draft-scores'?v.pending:v.score;if((before??null)!==(after??null))box.append(el('p',(h.action==='draft-scores'?'[검증 대기] ':'')+(player?.name||pid)+': '+(before??'미입력')+' → '+(after??'미입력')));}$('history').append(box);}}catch(e){notice(e.message);}};
window.addEventListener('online',()=>{transfer('연결 복구');readNextAt=0;for(const item of storage?.all()||[])if(item.command&&!item.blocked)storage.put(item.group,item.hole,{...item,nextRetryAt:0});flushOutbox();});window.addEventListener('offline',()=>{persistDraft();transfer('입력을 기기에 보관합니다.');});
load(true).then(()=>{if(id)timer=setInterval(()=>{if(!document.hidden&&navigator.onLine){flushOutbox();if(Date.now()>=readNextAt)load(false,true);}},1000);});window.addEventListener('pagehide',()=>clearInterval(timer));window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
})();
