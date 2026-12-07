(function(root){'use strict';
 const fields=['title','date','course','courseId','holes','gs','players','groups','par','unit','groupsConfirmed','status','paused','final','editApproval','editRequest','manualLogs'];
 const clone=v=>JSON.parse(JSON.stringify(v)),metadata=m=>Object.fromEntries(fields.filter(k=>m[k]!==undefined).map(k=>[k,m[k]])),value=v=>v===null||v===undefined||v===''||v===0?null:Number(v),queues=new Map();let identity=null,checked=0;
 async function request(action,body,id){const response=await fetch('/api/games?action='+action+(id?'&id='+encodeURIComponent(id):''),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const data=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(new Error(data.error||'unavailable'),{status:response.status});return data;}
 async function health(force=false){if(!force&&identity&&Date.now()-checked<30000)return identity;try{identity=await request('me');}catch{identity={ready:false,authenticated:false};}checked=Date.now();return identity;}
 function hydrate(g){g.serverBase={sd:clone(g.sd||{}),metadata:clone(metadata(g))};return g;}
 async function publish(m){const who=await health(true);if(!who.ready)throw Error('online_games_setup_pending');if(!who.authenticated)throw Error('login_required');const result=await request('create',{game:m});Object.assign(m,hydrate(result.game));return result;}
 async function sync(m){
  const previous=queues.get(m.id)||Promise.resolve();const next=previous.catch(()=>{}).then(async()=>{
   const snapshot=clone(m),base=m.serverBase||{sd:{},metadata:{}};const changes=[];
   for(const player of m.players)for(let hole=0;hole<m.holes;hole++){const from=value(base.sd?.[player]?.[hole]),to=value(snapshot.sd?.[player]?.[hole]);if(from!==to)changes.push({player,hole,from,value:to});}
   const meta=metadata(snapshot),body={revision:m.serverRevision,changes};if(JSON.stringify(meta)!==JSON.stringify(base.metadata))body.metadata=meta;
   if(!changes.length&&!body.metadata)return {game:m};
   let result;for(let offset=0;offset<Math.max(1,changes.length);offset+=200){const batch={revision:result?.revision||m.serverRevision,changes:changes.slice(offset,offset+200)};if(offset===0&&body.metadata)batch.metadata=body.metadata;result=await request('save',batch,m.serverId);for(const c of batch.changes){base.sd[c.player]||=[];base.sd[c.player][c.hole]=c.value;}if(batch.metadata)base.metadata=clone(metadata(result.game));m.serverRevision=result.revision;m.serverBase=base;}const fresh=hydrate(result.game),pending=[];
   for(const player of m.players)for(let hole=0;hole<m.holes;hole++)if(value(m.sd?.[player]?.[hole])!==value(snapshot.sd?.[player]?.[hole]))pending.push({player,hole,value:m.sd[player][hole]});
   const localMeta=JSON.stringify(metadata(m))!==JSON.stringify(meta)?metadata(m):null;Object.assign(m,fresh);if(localMeta)Object.assign(m,localMeta);for(const c of pending){m.sd[c.player]||=[];m.sd[c.player][c.hole]=c.value;}return result;
  });queues.set(m.id,next);try{return await next;}finally{if(queues.get(m.id)===next)queues.delete(m.id);}
 }
 async function lookup(code){const r=await fetch('/api/games?action=lookup&code='+encodeURIComponent(code));if(!r.ok)return null;return r.json();}
 async function load(code){await health();const r=await fetch('/api/games?action=state&code='+encodeURIComponent(code));if(!r.ok)return null;return hydrate((await r.json()).game);}
 async function list(){try{await health(true);const d=await request('list');return d.games.map(hydrate);}catch{return [];}}
 root.PARKDA_GAME_SYNC={request,health,hydrate,publish,sync,lookup,load,list,metadata,belongs:m=>!!identity?.userId&&m.serverUserId===identity.userId,reset:()=>{identity=null;checked=0;}};
})(window);
