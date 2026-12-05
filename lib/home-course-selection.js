(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.PARKDA_HOME_COURSES=api;})(typeof window==='object'?window:this,()=>{
 function date(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return null;const d=new Date(value+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value?d:null;}
 function cutoff(today){const d=date(today);if(!d)throw Error('invalid_date');const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-3);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.toISOString().slice(0,10);}
 function recent(rows,today){const from=cutoff(today);return rows.filter(r=>r.kind==='new_opening'&&date(r.opened_at)&&r.opened_at>=from&&r.opened_at<=today&&/^https:\/\//.test(r.source_url||'')).sort((a,b)=>b.opened_at.localeCompare(a.opened_at));}
 function certification(c){return (c.certifications||[]).find(x=>{try{return x.listed===true&&x.certification_number&&new URL(x.certification_url).hostname==='www.kpga7330.com';}catch{return false;}});}
 function certified(rows){return rows.filter(certification).sort((a,b)=>a.name.localeCompare(b.name,'ko'));}
 return {cutoff,recent,certification,certified};
});
