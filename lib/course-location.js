/* Shared, read-only course location. Never writes inferred coordinates to course data. */
(function(root){
 const pending=new Map(),cache=new Map();
 const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&p.lat>=33&&p.lat<=39&&p.lng>=124&&p.lng<=132;
 async function resolve(c){
  if(c?.map_visible&&valid({lat:c.latitude,lng:c.longitude}))return {lat:c.latitude,lng:c.longitude,addressBased:false};
  const address=String(c?.address||'').trim();if(address.length<4)return null;
  const parts=[address,...Array.from(address.matchAll(/\(([^)]+)\)/g),m=>[c.region,m[1]].filter(Boolean).join(' '))].filter(x=>x.length>=4);
  if(cache.has(address))return cache.get(address);
  if(!pending.has(address))pending.set(address,(async()=>{
   try{for(const candidate of parts){const r=await fetch('/api/geocode?address='+encodeURIComponent(candidate));if(r.status===404)continue;if(!r.ok)return null;const data=await r.json();if(!valid(data))continue;const p={lat:data.lat,lng:data.lng,addressBased:true};cache.set(address,p);return p;}return null;}
   catch{return null;}finally{pending.delete(address);}
  })());
  return pending.get(address);
 }
 root.PARKDA_LOCATION={resolve};
})(typeof window!=='undefined'?window:globalThis);
