const crypto=require('node:crypto'),R=require('../international');
const fail=(code,status=400)=>{throw Object.assign(new Error(code),{status});};
async function commitHole(sql,event,actor,input){
 const state=event.state,first=state.players.find(p=>p.id===input.entries?.[0]?.playerId);
 const group=Number(input.group??first?.group),hole=Number(input.hole);
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.requestId||''))fail('request_id_required');
 if(!Number.isInteger(input.scopeVersion)||input.scopeVersion<0)fail('scope_version_required');
 if(input.entries?.some(e=>state.players.find(p=>p.id===e.playerId)?.group!==group))fail('invalid_scope');
 const reason=String(input.reason||'').trim();if(reason.length>500)fail('invalid_reason');
 // Check replay before state rules: a confirmed retry remains successful after finalization.
 const hash=crypto.createHash('sha256').update(JSON.stringify([actor,input.action,group,hole,input.scopeVersion,input.entries||null,input.confirmed??null,reason])).digest('hex');
 const prior=(await sql.query('select actor,command_hash,result from international_operations where event_id=$1 and request_id=$2',[event.id,input.requestId]))[0];
 if(prior){if(prior.actor!==actor||prior.command_hash!==hash)fail('request_id_reused',409);return prior.result;}
 let next;
 if(input.action==='hole-out')next=R.holeOut(state,{...input,group},actor);
 else if(input.action==='draft-scores')next=R.stage(state,input,actor);
 else if(input.action==='verify-scores')next=R.verify(state,{...input,group},actor);
 else fail('invalid_action');
 const slice={};for(const p of state.players.filter(p=>p.group===group)){
  const pending=next.pendingScores?.[p.id]||{};
  slice[p.id]={score:next.scores[p.id]?.[hole]??null,pending:pending[hole]??null,hasPending:Object.hasOwn(pending,hole)};
 }
 const [result]=await sql.query('select international_commit_hole($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) as result',[event.id,actor,group,hole,input.scopeVersion,input.requestId,hash,input.action,JSON.stringify(slice),reason]);
 return result.result;
}
module.exports={commitHole};
