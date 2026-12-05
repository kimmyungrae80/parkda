/* Invitation links request a role; only the event owner can grant scoring access. */
(()=>{'use strict';
const params=new URLSearchParams(location.search),invite=params.get('invite'),id=params.get('id');if(!params.has('invite'))return;
const $=id=>document.getElementById(id),panel=$('judge-invitation'),body=$('invitation-body'),status=$('invitation-status');panel.hidden=false;
let current,selection='',busy=false,timer;
const endpoint='/api/international?id='+encodeURIComponent(id||'')+'&action=judge-join&invite='+encodeURIComponent(invite||'');
const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
function rememberLogin(){try{sessionStorage.setItem('pd_international_return',location.pathname+location.search);}catch{status.textContent='로그인 후 이 초대 링크를 다시 열어주세요.';}}
const loginLink=document.querySelector('header>a[href*="#/my"]');if(loginLink){loginLink.textContent='카카오 로그인';loginLink.onclick=rememberLogin;}
const errors={invalid_invite:'사용할 수 없는 초대 링크입니다. 운영자에게 새 초대 링크를 요청하세요.',login_required:'카카오 로그인 후 신청하세요.',event_locked:'신청이 마감됐습니다. 경기 시작 후에는 담당 조를 바꿀 수 없습니다.',group_assigned:'이미 배정된 조입니다. 다른 조를 선택하세요.',already_assigned:'이미 담당 조가 배정됐습니다.',revision_conflict:'다른 신청이 접수됐습니다. 최신 상태를 확인하고 다시 신청하세요.',judge_request_limit:'신청 정원이 찼습니다. 운영자에게 문의하세요.'};
function draw(d){current=d;$('invitation-event').textContent=d.title;body.replaceChildren();
 if(d.judgeGroups.length){body.append(el('p',(d.user?.nickname||'심판')+'님 · '+d.judgeGroups.map(g=>g+'조').join(', ')+' 심판으로 승인됐습니다.'));if(d.status==='draft')body.append(el('p','대회가 시작되면 담당 조의 점수를 입력·검증할 수 있습니다.'));const a=el('a',d.status==='live'?'담당 조 점수 입력하기':'대회 화면 열기');a.href='?id='+encodeURIComponent(id)+'&screen=score';a.className='invite-primary-link';body.append(a);return;}
 if(d.status!=='draft'){body.append(el('p','심판 신청이 마감됐습니다. 담당 배정은 운영자에게 확인하세요.'));return;}
 if(!d.user){body.append(el('p','카카오 로그인 후 이름과 담당 조를 확인해 신청하세요. 회원번호를 따로 보낼 필요가 없습니다.'));const a=el('a','카카오 로그인하고 신청');a.href='/index.html#/my';a.className='invite-primary-link';a.onclick=rememberLogin;body.append(a);return;}
 body.append(el('p',d.user.nickname+'님으로 신청합니다. 운영자가 승인해야 점수를 입력할 수 있습니다.'));
 if(d.myRequest?.status==='pending')body.append(el('p',d.myRequest.group+'조 신청 접수 · 운영자 승인 대기 중입니다.'));
 if(d.myRequest?.status==='rejected')body.append(el('p','이전 신청이 반려됐습니다. 다른 조로 다시 신청하거나 운영자에게 확인하세요.'));
 const form=el('form'),label=el('label','담당할 조'),select=el('select');select.id='invite-group';select.setAttribute('aria-label','심판 신청 담당 조');
 for(const g of d.groups){const option=el('option',g.group+'조 · '+g.players.join(', ')+(g.assigned?' · 배정 완료':''));option.value=g.group;option.disabled=g.assigned;select.append(option);}
 const desired=selection||d.myRequest?.group;if(d.groups.some(g=>g.group===desired&&!g.assigned))select.value=desired;else select.value=d.groups.find(g=>!g.assigned)?.group||'';
 select.onchange=()=>{selection=select.value;};label.append(select);form.append(label);const b=el('button',d.myRequest?.status==='pending'?'신청 조 변경':'담당 조 신청');b.disabled=busy||!select.value;form.append(b);form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;b.disabled=true;selection=select.value;status.textContent='신청을 접수하고 있어요…';
 try{const r=await fetch('/api/international?id='+encodeURIComponent(id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'judge-request',invite,group:select.value,revision:current.revision})}),data=await r.json();if(!r.ok)throw Error(data.error||'unavailable');status.textContent='신청이 접수됐습니다. 운영자 승인 후 담당 조 입력 화면이 열립니다.';await load();}catch(e){status.textContent=errors[e.message]||'신청을 저장하지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.';await load();}finally{busy=false;if(current)draw(current);}};body.append(form);
}
async function load(){try{const r=await fetch(endpoint),data=await r.json();if(!r.ok)throw Error(data.error||'unavailable');if(!current||current.revision!==data.revision||current.user?.id!==data.user?.id)draw(data);$('notice').textContent='심판 초대 · 카카오 로그인 → 담당 조 신청 → 운영자 승인';}catch(e){current=null;body.replaceChildren();status.textContent=errors[e.message]||'초대 정보를 불러오지 못했습니다. 연결 상태를 확인해 주세요.';}}
load();timer=setInterval(()=>{if(!busy&&!document.hidden&&navigator.onLine)load();},3000);window.addEventListener('pagehide',()=>clearInterval(timer));
})();
