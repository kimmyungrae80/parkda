const {send,config,wrap}=require('../lib/server/course-sync');
module.exports=wrap('auth_config',async(req,res)=>{
 if(req.method!=='GET')return send(res,405,{error:'method_not_allowed'});
 const {url,key}=config();
 // Supabase anon key is public; no service-role key is used or returned.
 return send(res,200,{url,key});
});
