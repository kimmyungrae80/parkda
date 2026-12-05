/* One accessible, cancel-first confirmation for destructive owner actions. */
window.PARKDA_CONFIRM=({title,detail,confirmLabel='삭제하기',tone='danger'})=>new Promise(resolve=>{
 if(document.querySelector('.parkda-confirm')){resolve(false);return;}
 const previous=document.activeElement,d=document.createElement('dialog');d.className='parkda-confirm';d.setAttribute('aria-labelledby','parkda-confirm-title');
 const h=document.createElement('h2');h.id='parkda-confirm-title';h.textContent=title;const p=document.createElement('p');p.textContent=detail;const actions=document.createElement('div');actions.className='parkda-confirm-actions';
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent='취소';cancel.onclick=()=>d.close('cancel');
 const ok=document.createElement('button');ok.type='button';ok.className=tone==='normal'?'parkda-confirm-accept':'parkda-confirm-delete';ok.textContent=confirmLabel;ok.onclick=()=>d.close('confirm');
 actions.append(cancel,ok);d.append(h,p,actions);d.addEventListener('close',()=>{const confirmed=d.returnValue==='confirm';d.remove();if(previous?.isConnected)previous.focus();resolve(confirmed);},{once:true});document.body.append(d);d.showModal();cancel.focus();
});
