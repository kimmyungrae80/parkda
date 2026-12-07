'use strict';
/* PARKDA static SEO build output; read-only catalogue. No database writes. */
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, process.argv[2] || '.');
const OUT = path.join(ROOT, 'public');
const BASE = 'https://www.parkda.co.kr';
const catalogue = JSON.parse(fs.readFileSync(path.join(ROOT,'data/verified/courses.json'),'utf8'));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean = s => String(s ?? '').replace(/\s+/g,' ').trim();
const allowed = c => c && /^pg-[a-f0-9]{12}$/.test(c.id || '') && clean(c.name) && clean(c.region) && clean(c.address || c.road_address) && /^https:\/\//.test(c.source_url || '') && /^(이용허락범위 제한 없음|공공저작물 : 자유이용 \(제 0유형\))$/.test(c.source_license || '');
const courses = catalogue.filter(allowed).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
const uniq = new Set();
const rows = courses.filter(c => {if(uniq.has(c.id))return false; uniq.add(c.id);return true;});
const css = `:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#1d1d1f;background:#fff;font-size:18px;line-height:1.7}a{color:#246245}a:focus-visible{outline:3px solid #1669c8;outline-offset:3px}.wrap{max-width:920px;margin:auto;padding:20px 20px 88px}.nav{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:64px;border-bottom:1px solid #ddd}.nav strong{font-size:23px}h1{font-size:clamp(32px,5vw,52px);line-height:1.18;letter-spacing:-.04em;margin:60px 0 22px}h2{font-size:25px;margin:42px 0 16px}p{overflow-wrap:anywhere}.lead{color:#555;line-height:1.7}dl{display:grid;grid-template-columns:minmax(100px,160px) 1fr;gap:10px 20px;padding:22px;background:#f5f5f7;border-radius:16px}dt{font-weight:700}dd{margin:0;overflow-wrap:anywhere}.button{display:inline-flex;background:linear-gradient(135deg,#39855d,#307653);color:#fff;border-radius:10px;padding:13px 22px;text-decoration:none;font-weight:700;min-height:52px;align-items:center}.list{padding:0;list-style:none}.list li{padding:15px 0;border-bottom:1px solid #ececec}.note{font-size:15px;color:#656565}footer{margin-top:60px;padding-top:20px;border-top:1px solid #eee;color:#666;font-size:15px}@media(max-width:480px){dl{grid-template-columns:1fr;gap:1px;padding:18px}dd{margin-bottom:12px}h1{margin-top:40px}}`;
fs.mkdirSync(OUT,{recursive:true});
fs.writeFileSync(path.join(OUT,'seo-course.css'),css);
const indexDir = path.join(OUT,'park-golf','courses');fs.mkdirSync(indexDir,{recursive:true});
const lastmod = c => /^20\d\d-\d\d-\d\d$/.test(c.verified_at || '') ? c.verified_at : null;
const head = (title,description,canonical,ld) => `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="index,follow"><title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${esc(canonical)}"><meta property="og:type" content="website"><meta property="og:locale" content="ko_KR"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical)}"><link rel="stylesheet" href="/seo-course.css">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g,'\\u003c')}</script>` : ''}`;
const site = [{loc:BASE+'/'},{loc:BASE+'/park-golf/courses/'}];
for(const c of rows){
 const address=clean(c.road_address || c.address), region=clean(c.region);
 const url=`${BASE}/park-golf/courses/${encodeURIComponent(c.id)}/`;
 const title=`${clean(c.name)} | 위치·홀수·이용정보 | PARKDA`;
 const desc=`${region} ${clean(c.name)}의 주소${Number.isInteger(c.holes) ? `, ${c.holes}홀` : ''} 및 공개 구장 정보를 확인하세요. 출처와 확인일을 함께 안내합니다.`;
 const data=[['주소',address],['지역',region],['홀 수',Number.isInteger(c.holes)?`${c.holes}홀`:null],['이용요금',c.fee],['운영시간',c.opening_hours],['휴장일',c.closed_days],['문의처',c.phone],['확인일',c.verified_at]];
 const ld={'@context':'https://schema.org','@type':'Place',name:clean(c.name),url,address:{'@type':'PostalAddress',streetAddress:address,addressRegion:region,addressCountry:'KR'}};
 const body=`<!doctype html><html lang="ko"><head>${head(title,desc,url,ld)}</head><body><main class="wrap"><nav class="nav" aria-label="주요 메뉴"><strong>PARKDA</strong><a href="/park-golf/courses/">전국 구장 보기</a></nav><h1>${esc(c.name)}</h1><p class="lead">${esc(region)} 파크골프장 정보 · 확인된 공개 자료를 기준으로 제공합니다.</p><dl>${data.filter(x=>x[1]!=null&&String(x[1]).trim()).map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl><p class="note">운영 정보와 확인일은 공개 원본 자료를 기준으로 안내합니다.</p><p><a href="${esc(c.source_url)}" rel="noopener noreferrer" target="_blank">공식 출처 확인</a></p><p><a class="button" href="/#/course/${encodeURIComponent(c.id)}">PARKDA에서 구장 상세 보기</a></p><footer>파크골프의 시작부터 즐거움까지 · PARKDA</footer></main></body></html>`;
 const folder=path.join(indexDir,c.id);fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'index.html'),body);
 site.push({loc:url,lastmod:lastmod(c)});
}
const indexTitle='전국 파크골프장 찾기 | 지역별 구장 정보 | PARKDA';
const indexDesc='전국 파크골프장 위치와 홀 수, 이용정보를 지역별로 확인하세요. 파크골프 경기관리와 구장 검색을 함께 제공하는 PARKDA.';
const grouped=new Map();for(const c of rows){let list=grouped.get(c.region)||[];list.push(c);grouped.set(c.region,list)}
const indexHtml=`<!doctype html><html lang="ko"><head>${head(indexTitle,indexDesc,BASE+'/park-golf/courses/',null)}</head><body><main class="wrap"><nav class="nav"><strong>PARKDA</strong><a href="/">홈으로</a></nav><h1>전국 파크골프장 찾기</h1><p class="lead">주소와 출처가 확인된 구장 정보를 지역별로 살펴보세요.</p><p><a class="button" href="/#/venues">구장 검색·지도 열기</a></p>${[...grouped].sort((a,b)=>a[0].localeCompare(b[0],'ko')).map(([region,cs])=>`<section><h2>${esc(region)} (${cs.length}곳)</h2><ul class="list">${cs.map(c=>`<li><a href="/park-golf/courses/${encodeURIComponent(c.id)}/">${esc(c.name)}</a><div class="note">${esc(c.address||c.road_address)}</div></li>`).join('')}</ul></section>`).join('')}<footer>출처와 확인일은 각 구장 상세 페이지에서 확인하세요. 수집 데이터 전체가 아닌 출처 확인 및 재이용 조건을 충족한 자료만 우선 표시합니다.</footer></main></body></html>`;
fs.writeFileSync(path.join(indexDir,'index.html'),indexHtml);
const xmlEsc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const sitemap='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+site.map(x=>`  <url><loc>${xmlEsc(x.loc)}</loc>${x.lastmod?`<lastmod>${x.lastmod}</lastmod>`:''}</url>`).join('\n')+'\n</urlset>\n';
fs.writeFileSync(path.join(OUT,'sitemap.xml'),sitemap);
fs.writeFileSync(path.join(OUT,'robots.txt'),`User-agent: *\nAllow: /\nSitemap: ${BASE}/sitemap.xml\n`);
console.log(JSON.stringify({catalogue:catalogue.length,eligible:rows.length,sitemapUrls:site.length,output:OUT}));
