const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),config=path.join(root,'config/client.js');
// Keep an explicitly supplied environment configuration; never invent backend credentials.
if(!fs.existsSync(config))fs.writeFileSync(config,'window.PARKDA_CONFIG={env:"public",supabaseUrl:"",supabaseAnonKey:""};\n');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
for(const block of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(block[1].trim())new vm.Script(block[1]);
for(const file of ['config/public-services.js','lib/public-flows.js','lib/market-ui.js','assets/community-ui.js'])new vm.Script(fs.readFileSync(path.join(root,file),'utf8'),{filename:file});
console.log('PARKDA build: configuration ready; JavaScript syntax valid.');
