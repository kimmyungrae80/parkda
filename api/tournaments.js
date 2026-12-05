// On-demand official refresh, with a verified snapshot when the association is unavailable.
const {metric}=require('@vercel/functions');
const snapshot=require('../data/verified/tournaments.json');
const {fetchOfficial,merge}=require('../lib/tournament-source');
let memo=null,pending=null;const TTL=6*60*60*1000;
module.exports=async(req,res)=>{
 const start=performance.now();let outcome='ok';
 res.setHeader('Content-Type','application/json; charset=utf-8');
 try{
 if(req.method!=='GET'){res.statusCode=405;res.setHeader('Allow','GET');return res.end(JSON.stringify({error:'method_not_allowed'}));}
 if(!memo||Date.now()-memo.at>TTL){
  if(!pending)pending=fetchOfficial().then(items=>memo={at:Date.now(),items}).finally(()=>pending=null);
  try{await pending;}catch{outcome='snapshot';}
 }
 const stale=!memo||Date.now()-memo.at>TTL;
 res.setHeader('Cache-Control',stale?'public, s-maxage=300':`public, s-maxage=${Math.max(1,Math.floor((TTL-(Date.now()-memo.at))/1000))}, stale-while-revalidate=3600`);
 return res.end(JSON.stringify({items:merge(snapshot,memo?.items||[]),officialRefresh:stale?'snapshot':'live',fetchedAt:memo?new Date(memo.at).toISOString():null}));
 }finally{metric('tournaments.requests',1,{outcome});metric('tournaments.duration_ms',performance.now()-start,{outcome});}
};
