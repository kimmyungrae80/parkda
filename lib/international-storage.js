(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.PARKDA_INT_STORAGE=api;})(typeof window==='object'?window:this,()=>{
 function create(storage,event,user){
  const prefix='pd_int_field_v1:'+event+':'+user+':';
  function get(group,hole){try{return JSON.parse(storage.getItem(prefix+group+':'+hole)||'null');}catch{return null;}}
  function put(group,hole,data){storage.setItem(prefix+group+':'+hole,JSON.stringify({...data,group:Number(group),hole:Number(hole),savedAt:new Date().toISOString()}));}
  function remove(group,hole){storage.removeItem(prefix+group+':'+hole);}
  function all(){const items=[];for(let n=0;n<storage.length;n++){const k=storage.key(n);if(k?.startsWith(prefix)&&k!==prefix+'cursor'){try{const v=JSON.parse(storage.getItem(k));if(v)items.push(v);}catch{}}}return items;}
  return {get,put,remove,all,getCursor(){try{return JSON.parse(storage.getItem(prefix+'cursor')||'null');}catch{return null;}},setCursor(group,hole){storage.setItem(prefix+'cursor',JSON.stringify({group:String(group),hole:String(hole)}));}};
 }
 return {create};
});
