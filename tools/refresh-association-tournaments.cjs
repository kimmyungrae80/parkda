// Explicit maintenance command; fetch failure preserves the last verified file.
const fs=require('node:fs'),path=require('node:path');
const {fetchOfficial}=require('../lib/tournament-source');
fetchOfficial().then(rows=>{const file=path.join(__dirname,'../data/verified/association-tournaments.json');fs.writeFileSync(file,JSON.stringify(rows,null,2)+'\n');console.log(`협회 공식 대회 ${rows.length}건 갱신`);}).catch(()=>{console.error('협회 연결 실패: 기존 확인 자료를 보존합니다.');process.exitCode=1;});
