const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const elements = new Map();
class Select { constructor(value=''){this.value=value;this.options=[];this.style={};this.dataset={};this.textContent=''} replaceChildren(...o){this.options=o} add(x){this.options.push(x)} insertAdjacentElement(_p,el){elements.set(el.id,el)} }
class Option {constructor(text,value){this.text=text;this.value=value;this.dataset={}}}
elements.set('c-course',new Select());elements.set('c-venue-search',new Select());elements.set('mt-venue-search',new Select());
const region=new Select('경기'),venue=new Select(),matchRegion=new Select('경기'),matchVenue=new Select(),label=new Select(),wrap=new Select();
for(const [id,x] of [['c-region-sel',region],['c-venue-sel',venue],['c-course-label',label],['c-venue-wrap',wrap],['mt-region',matchRegion],['mt-venue',matchVenue]])elements.set(id,x);
const catalogue=[{id:'1',name:'가평파크골프장',region:'경기',holes:36,address:'경기도 가평군'}, {id:'2',name:'서울구장',region:'서울',holes:18}, {id:'3',name:'경기도 양주 구장',region:null,address:'경기도 양주시',holes:null}];
const context=vm.createContext({Option,console,document:{getElementById:id=>elements.get(id)||null,createElement:()=>new Select()},getCourses:async()=>catalogue,SB_OK:()=>false,SB_URL:'',SB_KEY:'',sbGet:async()=>[],MT:{venues:[]},MT_VENUES_T:'venues'});
const html=fs.readFileSync(require('path').join(__dirname,'../../index.html'),'utf8');
vm.runInContext(html.slice(html.indexOf('/* PARKDA_VENUE_UNIFIED_20261205'),html.indexOf('async function loadMatchList')),context);
vm.runInContext(html.slice(html.indexOf('async function loadCourseVenues()'),html.indexOf('function onCourseSelect()')),context);
(async()=>{
 await vm.runInContext('loadCourseVenues()',context);
 assert.equal(venue.options.length,3);assert.equal(venue.options[1].text,'가평파크골프장 (36홀)'); assert.equal(label.textContent.includes('2곳'),true);
 await vm.runInContext('loadVenues()',context);
 assert.equal(matchVenue.options.length,3);assert.equal(context.MT.venues.length,2);assert.ok(matchVenue.options[1].value.startsWith('catalog:'));
 region.value='제주';await vm.runInContext('loadCourseVenues()',context);assert.equal(venue.options.length,1);assert.ok(venue.options[0].text.includes('직접 입력'));
 await vm.runInContext("filterCourseOptions('c-venue-sel','가평')",context);
 context.SB_OK=()=>true; context.SB_URL='https://test.invalid';context.SB_KEY='test';
 context.sbGet=async()=>[{id:'server-one',name:'가평파크골프장',address:'경기도 가평군'}];
 await vm.runInContext('loadVenues()',context);
 assert.equal(context.MT.venues[0].courseId,'1');assert.equal(context.MT.venues[0].id,'server-one');
 context.sbGet=async()=>[{id:'wrong-place',name:'가평파크골프장',address:'다른 주소'}];
 await vm.runInContext('loadVenues()',context);
 assert.ok(context.MT.venues.every(v=>v.id.startsWith('catalog:')));
 context.sbGet=async()=>[{id:'ambiguous-one',name:'가평파크골프장',address:'경기도 가평군'},{id:'ambiguous-two',name:'가평파크골프장',address:'경기도 가평군'}];
 await vm.runInContext('loadVenues()',context);
 assert.ok(context.MT.venues.every(v=>v.id.startsWith('catalog:')));
 console.log('PASS: 경기 목록, 지역 정규화, 빈 지역 직접 입력, 매칭 카탈로그 연결');
})().catch(err=>{console.error(err);process.exitCode=1});
