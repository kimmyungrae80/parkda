const test=require('node:test'),assert=require('node:assert/strict');
process.env.COMMUNITY_SESSION_SECRET='local-test-only-not-a-production-secret';
const C=require('../../lib/server/community');
const valid={fields:{fee:'일반 5000원',parking:'무료 40면'},observed_on:'2026-01-01',note:'관리동 안내문에서 직접 확인했습니다.'};
test('typed fields and evidence are required; arbitrary publication fields cannot be submitted',()=>{
 assert.equal(C.validateSubmission(valid).fields.fee,'일반 5000원');
 for(const input of [{...valid,fields:{}},{...valid,fields:{latitude:35}},{...valid,fields:{holes:'999'}},{...valid,note:''},{...valid,source_url:'javascript:alert(1)'},{...valid,observed_on:'2026-02-30'}])assert.throws(()=>C.validateSubmission(input));
});
test('canonical duplicate fingerprint ignores field order and repeated whitespace',()=>{
 assert.equal(C.validateSubmission(valid).fingerprint,C.validateSubmission({...valid,fields:{parking:'무료  40면',fee:'일반 5000원'}}).fingerprint);
});
test('session identity is signed, expires, and cannot be selected from a browser user name',()=>{
 const value=C.tokenFor('kakao:12345','검증회원');
 assert.equal(C.readSession({headers:{cookie:C.COOKIE+'='+value}}).id,'kakao:12345');
 const tamper=Buffer.from(JSON.stringify({id:'kakao:999',exp:9999999999})).toString('base64url')+'.'+value.split('.')[1];
 assert.equal(C.readSession({headers:{cookie:C.COOKIE+'='+tamper}}),null);
 assert.equal(C.readSession({headers:{}}),null);
 const expired=Buffer.from(JSON.stringify({id:'kakao:123',exp:1})).toString('base64url');
 assert.equal(C.readSession({headers:{cookie:C.COOKIE+'='+expired+'.'+C.sign(expired)}}),null);
});
test('cross-origin writes are refused',()=>{
 assert.equal(C.sameOrigin({headers:{host:'www.parkda.co.kr',origin:'https://evil.example'}}),false);
 assert.equal(C.sameOrigin({headers:{host:'www.parkda.co.kr',origin:'https://www.parkda.co.kr'}}),true);
});
test('Kakao login needs signed OAuth state and issues only the provider-verified identity',async()=>{
 const handler=require('../../api/kakao-auth');process.env.KAKAO_REST_KEY='test-key';
 const original=global.fetch;
 global.fetch=async url=>({ok:true,json:async()=>String(url).includes('oauth/token')?{access_token:'provider-test-token'}:{id:12345,properties:{nickname:'검증회원'}}});
 const state='test-state',headers={origin:'https://www.parkda.co.kr',host:'www.parkda.co.kr',cookie:'__Host-parkda_oauth='+state+'.'+C.sign(state)};
 const response=()=>({headers:{},on(){},setHeader(k,v){this.headers[k]=v;},end(v){this.result=JSON.parse(v);}});
 try{
  const bad=response();await handler({method:'POST',headers,body:{code:'code',redirect_uri:'https://www.parkda.co.kr/',state:'wrong'}},bad);assert.equal(bad.statusCode,403);
  const ok=response();await handler({method:'POST',headers,body:{code:'code',redirect_uri:'https://www.parkda.co.kr/',state,id:'attacker'}},ok);assert.equal(ok.statusCode,200);
  assert.equal(C.readSession({headers:{cookie:ok.headers['Set-Cookie']}}).id,'kakao:12345');
  assert.ok(ok.headers['Set-Cookie'].includes('HttpOnly; Secure; SameSite=Lax'));
  assert.equal(JSON.stringify(ok.result).includes('provider-test-token'),false);
 }finally{global.fetch=original;}
});
