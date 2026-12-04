/* PARKDA MARKET 업무 로직 (순수 함수, 브라우저·Node 공용)
 * - 화면이나 저장소에 의존하지 않는다. 금액·상태·공개 범위 규칙만 담는다.
 * - 매입원가·공급처 같은 내부 정보는 publicProduct()로 걸러낸 뒤에만 공개 화면에 넘긴다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ParkdaMarket = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* 상품 분류 (판매관 화면 순서) */
  const CATEGORIES = [
    { id: 'beginner', label: '입문용 파크골프채' },
    { id: 'general', label: '일반 중고 파크골프채' },
    { id: 'premium', label: '프리미엄 중고 파크골프채' },
    { id: 'women-short', label: '여성용·짧은 길이 제품' },
    { id: 'left-hand', label: '왼손용' },
    { id: 'accessory', label: '공·가방·기타 용품' }
  ];

  /* 제품 상태 등급. 기준은 화면에 그대로 공개한다. */
  const GRADES = {
    S: { label: 'S급', summary: '미사용에 가까운 상태', criteria: '흠집·수리 이력 없음, 헤드·샤프트·그립 모두 새것에 가까움' },
    A: { label: 'A급', summary: '사용감이 적은 상태', criteria: '가벼운 생활 흠집만 있고 기능·외관 문제 없음, 그립 교체 이력 가능' },
    B: { label: 'B급', summary: '사용감이 뚜렷한 상태', criteria: '사용 흔적과 흠집이 있으나 기능에 문제 없음, 필요 시 수리 이력 표기' },
    C: { label: 'C급', summary: '사용감이 많고 수리가 필요한 상태', criteria: '흠집·수리 이력이 많음, 기능은 사용 가능하나 외관 상태가 낮음' }
  };

  /* 상품 상태 (관리자 재고관리) */
  const STATUSES = ['매입 검토', '매입 완료', '일본 창고', '국내 배송 중', '검수 중', '판매 가능', '예약 중', '판매 완료'];
  /* 고객 화면에 노출 가능한 상태 (판매 가능·예약 중만 보인다, 판매 완료는 목록에서 숨김) */
  const PUBLIC_STATUSES = ['판매 가능', '예약 중'];

  /* 허용 전이. 판매 완료는 종결 상태 (되돌리려면 관리자가 사유와 함께 별도 처리) */
  const TRANSITIONS = {
    '매입 검토': ['매입 완료'],
    '매입 완료': ['일본 창고', '국내 배송 중'],
    '일본 창고': ['국내 배송 중'],
    '국내 배송 중': ['검수 중'],
    '검수 중': ['판매 가능'],
    '판매 가능': ['예약 중', '판매 완료'],
    '예약 중': ['판매 가능', '판매 완료'],
    '판매 완료': []
  };

  function canTransition(from, to) {
    return (TRANSITIONS[from] || []).indexOf(to) !== -1;
  }

  /* 고객에게 보이면 안 되는 필드 (매입원가, 공급처, 비용 항목, 내부 메모) */
  const INTERNAL_FIELDS = [
    'purchasePriceJPY', 'exchangeRate', 'jpDomesticShipJPY', 'intlShipKRW', 'dutyRate', 'dutyKRW',
    'vatKRW', 'agencyFeeRate', 'inspectionRepairKRW', 'landedCostKRW', 'supplierId', 'supplierName',
    'sourceUrl', 'internalMemo', 'sales'
  ];

  /* 고객 공개용 상품 정보만 남긴다. 목록·상세·QR 공유 화면은 반드시 이 함수를 거친다. */
  function publicProduct(p) {
    const out = {};
    Object.keys(p || {}).forEach(function (k) { if (INTERNAL_FIELDS.indexOf(k) === -1) out[k] = p[k]; });
    out.statusPublic = PUBLIC_STATUSES.indexOf(p.status) !== -1 ? p.status : '준비 중';
    return out;
  }

  /* 국내 도착원가 계산
   * 과세가격(CIF) = (일본 매입가 + 일본 국내 배송비) × 환율 + 국제 배송비(원)
   * 관세 = 과세가격 × 관세율, 부가세 = (과세가격 + 관세) × 10%
   * 구매대행 수수료 = 매입가(원) × 수수료율, 검수·수리비 별도
   * 관세율을 입력하지 않으면 계산하지 않는다 (추정 금지). */
  function landedCost(input) {
    const i = input || {};
    const num = function (v) { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
    const price = num(i.purchasePriceJPY), rate = num(i.exchangeRate), jpShip = num(i.jpDomesticShipJPY) || 0;
    const intl = num(i.intlShipKRW) || 0, dutyRate = num(i.dutyRate), agency = num(i.agencyFeeRate) || 0;
    const inspect = num(i.inspectionRepairKRW) || 0;
    const missing = [];
    if (price === null) missing.push('일본 매입가');
    if (rate === null || rate === 0) missing.push('환율');
    if (dutyRate === null) missing.push('관세율');
    if (missing.length) return { ok: false, missing: missing };

    const goodsKRW = (price + jpShip) * rate;
    const cif = Math.round(goodsKRW + intl);
    const duty = Math.round(cif * dutyRate);
    const vat = Math.round((cif + duty) * 0.1);
    const agencyFee = Math.round(price * rate * agency);
    const total = cif + duty + vat + agencyFee + inspect;
    return { ok: true, cifKRW: cif, dutyKRW: duty, vatKRW: vat, agencyFeeKRW: agencyFee, inspectionRepairKRW: inspect, landedCostKRW: total };
  }

  /* 예상 판매 마진. 판매가 - 도착원가 (원, %) */
  function margin(salePriceKRW, landedCostKRW) {
    const sale = Number(salePriceKRW), cost = Number(landedCostKRW);
    if (!Number.isFinite(sale) || !Number.isFinite(cost) || sale <= 0) return null;
    const amount = Math.round(sale - cost);
    return { amountKRW: amount, rate: Math.round((amount / sale) * 1000) / 10 };
  }

  /* 상품 고유번호: PD-YYMMDD-XXXX (영숫자 4자리, 혼동 문자 제외) */
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function productCode(date, rand) {
    const d = date instanceof Date ? date : new Date();
    const yy = String(d.getFullYear()).slice(2), mm = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
    const r = rand || Math.random;
    let s = '';
    for (let k = 0; k < 4; k++) s += CODE_CHARS[Math.floor(r() * CODE_CHARS.length)];
    return 'PD-' + yy + mm + dd + '-' + s;
  }
  const CODE_RE = /^PD-\d{6}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

  /* 상품 등록 검증. 빈 배열이면 통과. */
  function validateProduct(p) {
    const errs = [];
    const req = function (k, label) { if (p[k] === undefined || p[k] === null || String(p[k]).trim() === '') errs.push(label + '을(를) 입력해 주세요.'); };
    req('brand', '브랜드'); req('model', '모델명'); req('title', '상품명');
    if (CATEGORIES.every(function (c) { return c.id !== p.category; })) errs.push('상품 분류를 골라 주세요.');
    if (!GRADES[p.grade]) errs.push('상품 상태 등급(S/A/B/C)을 골라 주세요.');
    if (!(Number(p.salePriceKRW) > 0)) errs.push('판매가를 입력해 주세요.');
    if (STATUSES.indexOf(p.status) === -1) errs.push('재고 상태를 골라 주세요.');
    if (PUBLIC_STATUSES.indexOf(p.status) !== -1 && !(p.photos && p.photos.length)) errs.push('판매 가능 상품은 사진을 1장 이상 올려 주세요.');
    if (p.length !== undefined && p.length !== '' && !(Number(p.length) > 0)) errs.push('길이 값을 확인해 주세요.');
    return errs;
  }

  /* 고객 검색·필터. 미확인 값(null/'미확인')은 가격·길이 범위 필터에서 제외한다. */
  function filterProducts(list, f) {
    const q = (f && f.q) ? String(f.q).trim().toLowerCase() : '';
    return (list || []).filter(function (p) {
      if (p.status && PUBLIC_STATUSES.indexOf(p.status) === -1) return false;
      if (q && (String(p.brand) + ' ' + String(p.model) + ' ' + String(p.title)).toLowerCase().indexOf(q) === -1) return false;
      if (f.category && p.category !== f.category) return false;
      if (f.brand && p.brand !== f.brand) return false;
      if (f.grade && p.grade !== f.grade) return false;
      if (f.hand && p.hand !== f.hand) return false;
      if (f.priceMin && !(p.salePriceKRW >= f.priceMin)) return false;
      if (f.priceMax && !(p.salePriceKRW <= f.priceMax)) return false;
      // 길이·무게 범위를 걸면 값이 없는(미확인) 상품은 제외한다 (null → 0 으로 통과시키지 않음)
      if ((f.lengthMin || f.lengthMax) && !(Number(p.length) > 0)) return false;
      if (f.lengthMin && !(Number(p.length) >= f.lengthMin)) return false;
      if (f.lengthMax && !(Number(p.length) <= f.lengthMax)) return false;
      if ((f.weightMin || f.weightMax) && !(Number(p.weight_g) > 0)) return false;
      if (f.weightMin && !(Number(p.weight_g) >= f.weightMin)) return false;
      if (f.weightMax && !(Number(p.weight_g) <= f.weightMax)) return false;
      if (f.available && p.status !== '판매 가능') return false;  // 예약 중은 지금 바로 살 수 없음
      return true;
    });
  }

  /* 상품 상세 주소 (QR·카카오톡 공유용). base는 절대 주소 */
  function productUrl(base, id) {
    return String(base).replace(/\/+$/, '') + '/index.html?product=' + encodeURIComponent(id);
  }

  /* CSV 셀 이스케이프 (쉼표·따옴표·줄바꿈, 수식 주입 방지) */
  function csvCell(v) {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function toCSV(rows, columns) {
    const head = columns.map(function (c) { return csvCell(c.label); }).join(',');
    const body = (rows || []).map(function (r) {
      return columns.map(function (c) { return csvCell(typeof c.get === 'function' ? c.get(r) : r[c.key]); }).join(',');
    });
    return '﻿' + [head].concat(body).join('\r\n');
  }

  return {
    CATEGORIES: CATEGORIES, GRADES: GRADES, STATUSES: STATUSES, PUBLIC_STATUSES: PUBLIC_STATUSES,
    TRANSITIONS: TRANSITIONS, INTERNAL_FIELDS: INTERNAL_FIELDS,
    canTransition: canTransition, publicProduct: publicProduct, landedCost: landedCost, margin: margin,
    productCode: productCode, CODE_RE: CODE_RE, validateProduct: validateProduct,
    filterProducts: filterProducts, productUrl: productUrl, toCSV: toCSV, csvCell: csvCell
  };
});
