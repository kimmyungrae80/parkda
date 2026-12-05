'use strict';
const URL_BASE='https://kpga7330.com/api/competitions';
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10):null;
function normalize(row,checkedAt){
 if(!row||!/^[-0-9a-f]{36}$/i.test(row.id||'')||!row.name?.includes('파크골프'))return null;
 return {id:'kpga-'+row.id,title:row.name.trim(),venue:row.venue?.trim()||null,date_start:day(row.start_at),date_end:day(row.end_at),region:row.area||null,organizer:null,
 registration_open_at:row.registration_open_at||null,registration_close_at:row.registration_close_at||null,source_status:row.status||null,
 source_url:'https://kpga7330.com/competitions/'+row.id+'/register',publisher:'대한파크골프협회',source_name:'대한파크골프협회 대회·행사 일정',
 created_at:row.created_at||null,checked_at:checkedAt,verification_status:'official_page_checked'};
}
async function fetchOfficial(fetcher=fetch,now=new Date()){
 const records=[];let page=1,totalPages=1;
 do{const r=await fetcher(URL_BASE+'?'+new URLSearchParams({page:String(page),limit:'50',order:'desc'}),{signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error('official_unavailable');
 const data=await r.json();if(data.status!=='success'||!Array.isArray(data.data))throw Error('official_invalid');
 records.push(...data.data);totalPages=Number(data.pagination?.totalPages||1);if(!Number.isInteger(totalPages)||totalPages>10)throw Error('official_pagination_changed');page++;
 }while(page<=totalPages);
 const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const rows=records.map(r=>normalize(r,checkedAt)).filter(Boolean);if(!rows.length)throw Error('official_empty');return rows;
}
function merge(...lists){const rows=new Map();for(const list of lists)for(const r of list)rows.set(r.id,r);return [...rows.values()];}
module.exports={normalize,fetchOfficial,merge};
