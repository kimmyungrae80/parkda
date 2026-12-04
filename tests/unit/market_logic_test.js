// PARKDA MARKET 업무 로직 단위 테스트. 실행: node tests/unit/market_logic_test.js
const M = require('../../lib/market-logic.js');
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) pass++; else { fail++; console.log('FAIL ' + name + (detail !== undefined ? '  [' + JSON.stringify(detail) + ']' : '')); }
}
function eq(name, got, want) { ok(name, JSON.stringify(got) === JSON.stringify(want), { got: got, want: want }); }

// 1. 도착원가 계산
const c = M.landedCost({ purchasePriceJPY: 10000, exchangeRate: 9, jpDomesticShipJPY: 1000, intlShipKRW: 5000, dutyRate: 0.08, agencyFeeRate: 0.05, inspectionRepairKRW: 3000 });
// goods = (10000+1000)*9 = 99000; cif = 104000; duty = 8320; vat = round((104000+8320)*0.1)=11232; agency = 10000*9*0.05=4500; total = 104000+8320+11232+4500+3000 = 131052
eq('도착원가 합계', c.landedCostKRW, 131052);
eq('과세가격', c.cifKRW, 104000);
eq('관세', c.dutyKRW, 8320);
eq('부가세', c.vatKRW, 11232);
eq('구매대행 수수료', c.agencyFeeKRW, 4500);
ok('계산 성공 플래그', c.ok === true);

// 2. 관세율·환율 미입력이면 계산하지 않는다 (추정 금지)
const miss = M.landedCost({ purchasePriceJPY: 10000, exchangeRate: 9 });
ok('관세율 미입력 시 계산 안 함', miss.ok === false && miss.missing.indexOf('관세율') !== -1, miss);
const noRate = M.landedCost({ purchasePriceJPY: 10000, exchangeRate: 0, dutyRate: 0.08 });
ok('환율 0 이면 계산 안 함', noRate.ok === false && noRate.missing.indexOf('환율') !== -1, noRate);
const neg = M.landedCost({ purchasePriceJPY: -1, exchangeRate: 9, dutyRate: 0 });
ok('음수 매입가 거부', neg.ok === false, neg);

// 3. 마진
eq('마진 금액·율', M.margin(200000, 131052), { amountKRW: 68948, rate: 34.5 });
eq('판매가 0 이면 마진 없음', M.margin(0, 1000), null);

// 4. 상태 전이
ok('매입 완료 → 일본 창고 허용', M.canTransition('매입 완료', '일본 창고'));
ok('판매 완료 → 판매 가능 금지', !M.canTransition('판매 완료', '판매 가능'));
ok('매입 검토 → 판매 가능 건너뛰기 금지', !M.canTransition('매입 검토', '판매 가능'));
ok('예약 중 → 판매 가능 허용 (예약 취소)', M.canTransition('예약 중', '판매 가능'));

// 5. 공개 범위: 내부 필드 제거
const internal = { id: 'x', title: 'T', brand: 'B', salePriceKRW: 1, status: '판매 가능', purchasePriceJPY: 9999, supplierName: '비밀업체', landedCostKRW: 5, sourceUrl: 'https://x', internalMemo: 'm', sales: [1] };
const pub = M.publicProduct(internal);
ok('공개 객체에 매입가 없음', !('purchasePriceJPY' in pub) && !('supplierName' in pub) && !('landedCostKRW' in pub));
ok('공개 객체에 판매 정보 유지', pub.title === 'T' && pub.salePriceKRW === 1 && pub.statusPublic === '판매 가능');
eq('내부 상태는 공개용 상태로 변환', M.publicProduct({ id: 'y', status: '국내 배송 중' }).statusPublic, '준비 중');

// 6. 검증
const good = { brand: 'B', model: 'M', title: 'T', category: 'general', grade: 'A', salePriceKRW: 100000, status: '판매 가능', photos: ['a.jpg'] };
eq('정상 상품 검증 통과', M.validateProduct(good), []);
ok('판매 가능인데 사진 없으면 거부', M.validateProduct(Object.assign({}, good, { photos: [] })).length === 1);
ok('등급 Z 거부', M.validateProduct(Object.assign({}, good, { grade: 'Z' })).some(function (e) { return e.indexOf('등급') !== -1; }));
ok('판매가 0 거부', M.validateProduct(Object.assign({}, good, { salePriceKRW: 0 })).length > 0);
ok('매입 검토 상태는 사진 없어도 통과', M.validateProduct(Object.assign({}, good, { status: '매입 검토', photos: [] })).length === 0);

// 7. 고유번호
const code = M.productCode(new Date(2026, 10, 30), function () { return 0; });
ok('고유번호 형식', M.CODE_RE.test(code), code);
eq('고유번호 날짜 부분', code.slice(0, 10), 'PD-261130-');

// 8. 필터 (판매 완료·매입 중 상품은 고객 목록에서 숨김, 미확인 길이는 범위 필터에서 제외)
const list = [
  { id: 1, brand: 'A', model: 'x', title: '입문 A', category: 'beginner', grade: 'A', salePriceKRW: 50000, length: 80, hand: 'right', status: '판매 가능' },
  { id: 2, brand: 'B', model: 'y', title: '프리미엄 B', category: 'premium', grade: 'S', salePriceKRW: 200000, length: null, hand: 'left', status: '예약 중' },
  { id: 3, brand: 'A', model: 'z', title: '숨김', category: 'beginner', grade: 'B', salePriceKRW: 40000, length: 82, hand: 'right', status: '판매 완료' }
];
eq('판매 완료 상품 숨김', M.filterProducts(list, {}).map(function (p) { return p.id; }), [1, 2]);
eq('가격 범위 필터', M.filterProducts(list, { priceMin: 100000 }).map(function (p) { return p.id; }), [2]);
eq('길이 범위 필터: 미확인(null) 제외', M.filterProducts(list, { lengthMin: 70, lengthMax: 90 }).map(function (p) { return p.id; }), [1]);
eq('왼손용 필터', M.filterProducts(list, { hand: 'left' }).map(function (p) { return p.id; }), [2]);
// 짧은 편(상한만 있음)에서도 길이 미확인 상품(id 2)은 빠져야 한다
eq('길이 상한만 걸어도 미확인 제외', M.filterProducts(list, { lengthMin: 0, lengthMax: 90 }).map(function (p) { return p.id; }), [1]);
const wlist = [{ id: 'a', weight_g: 380 }, { id: 'b', weight_g: null }, { id: 'c', weight_g: 450 }];
eq('무게 보통 필터: 범위 안만, 미확인 제외', M.filterProducts(wlist, { weightMin: 351, weightMax: 420 }).map(function (p) { return p.id; }), ['a']);
eq('무게 가벼운 편 필터', M.filterProducts(wlist, { weightMin: 0, weightMax: 400 }).map(function (p) { return p.id; }), ['a']);
eq('무게 무거운 편 필터', M.filterProducts(wlist, { weightMin: 421 }).map(function (p) { return p.id; }), ['c']);
eq('검색어', M.filterProducts(list, { q: '프리미엄' }).map(function (p) { return p.id; }), [2]);
eq('판매 가능만 보기', M.filterProducts(list, { available: true }).map(function (p) { return p.id; }), [1]);

// 9. CSV: 쉼표·따옴표·수식 주입 방지
eq('CSV 쉼표 이스케이프', M.csvCell('a,b'), '"a,b"');
eq('CSV 따옴표 이스케이프', M.csvCell('say "hi"'), '"say ""hi"""');
eq('CSV 수식 주입 방지', M.csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
const csv = M.toCSV([{ code: 'PD-1', title: '채, 1' }], [{ key: 'code', label: '고유번호' }, { key: 'title', label: '상품명' }]);
ok('CSV 헤더와 본문', csv.indexOf('고유번호,상품명') !== -1 && csv.indexOf('PD-1,"채, 1"') !== -1, csv);

// 10. 상세 URL
eq('상품 링크 생성', M.productUrl('https://www.parkda.co.kr/', 'PD-261130-ABCD'), 'https://www.parkda.co.kr/index.html?product=PD-261130-ABCD');

console.log('market logic tests: PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail ? 1 : 0);
