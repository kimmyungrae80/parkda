const test=require('node:test'),assert=require('node:assert/strict'),R=require('../../lib/international');
const names=['이선미','장재홍','이상철','정일수'];
test('clipboard whitespace, Excel rows and cells, Hangul paragraphs and punctuation keep order',()=>{
 for(const input of [names.join(' '),names.join('\t'),names.join('\r\n'), '\uFEFF이선미\u00a0장재홍\u3000이상철 정일수', '이선미,장재홍;이상철、정일수'])assert.deepEqual(R.parsePlayers(input),names);
});
test('line mode preserves names containing spaces and retains equal names',()=>{
 assert.deepEqual(R.parsePlayers('Kim Sun Mi\tLee John\r\nKim Sun Mi','lines'),['Kim Sun Mi','Lee John','Kim Sun Mi']);
 assert.throws(()=>R.parsePlayers('가 나','unsupported'));
});
test('server setup uses same parser, preserves player IDs and enforces 200 limit',()=>{
 const base={title:'명단검증',venueId:R.venues[0].id,holes:9};
 assert.deepEqual(R.setup({...base,players:names.join(' ')}).players.map(p=>[p.id,p.name,p.group]),names.map((n,i)=>['p'+(i+1),n,1]));
 assert.equal(R.setup({...base,players:Array(200).fill('동명이인').join('\t')}).players.length,200);
 assert.throws(()=>R.setup({...base,players:Array(201).fill('선수').join(' ')}));
 assert.throws(()=>R.setup({...base,players:'선수'}));
 assert.equal(R.setup({...base,players:'Kim Sun Mi\nLee John',playerFormat:'lines'}).players[0].name,'Kim Sun Mi');
});
