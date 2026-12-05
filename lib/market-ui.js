/* PARKDA MARKET 화면 (판매관·상품 상세·쇼룸·매입 신청·관리자 계산기)
 * 전제: index.html 에서 config/client.js, lib/market-logic.js 다음, 본문 스크립트 이후에 불러온다.
 * 데이터 원칙
 *  - 상품 목록은 공개 view(market_products_public)에서만 읽는다. 설정이 없으면 빈 목록 → "판매 준비 중".
 *  - 가짜 재고·가짜 후기·가짜 할인율을 넣지 않는다.
 *  - 접수(매입 신청·문의)는 서버가 연결된 경우에만 저장한다. 연결 전에는 저장된 것처럼 보이지 않게 안내한다.
 */
(function () {
  'use strict';
  const M = window.ParkdaMarket;
  const MK = { products: [], loaded: false, loading: null, sel: null, serverOn: false, loadError: false };

  function won(n) { return Number(n).toLocaleString('ko-KR') + '원'; }
  function esc(v) { return escHtml(v); }
  function orUnknown(v) { return (v === null || v === undefined || v === '') ? '<span class="mk-unk">미확인</span>' : esc(v); }
  /* 환경 설정(config/client.js)에서 직접 읽는다. 본문의 const SB_URL 은 window 에 붙지 않는다. */
  function cfg() { const c = window.PARKDA_CONFIG || {}; return { url: c.supabaseUrl || '', key: c.supabaseAnonKey || '' }; }
  function serverReady() { const c = cfg(); return !!(c.url && c.key); }
  function intakeReady(kind) { return serverReady() && (window.PARKDA_SERVICES || {})[kind] === true; }

  /* 상품 불러오기: 서버 공개 view 만. 실패하면 빈 목록(준비 중)으로 둔다 */
  function loadProducts(force) {
    if (MK.loaded && !force) return Promise.resolve(MK.products);
    if (MK.loading && !force) return MK.loading;
    MK.serverOn = serverReady(); MK.loadError = false;
    if (!MK.serverOn) { MK.products = []; MK.loaded = true; return Promise.resolve(MK.products); }
    const c = cfg();
    MK.loading = fetch(c.url + '/rest/v1/market_products_public?select=*&order=created_at.desc',
      { headers: { apikey: c.key, Authorization: 'Bearer ' + c.key } })
      .then(function (r) { if(!r.ok) throw new Error('catalogue_unavailable'); return r.json(); })
      .catch(function () { MK.loadError = true; return []; })
      .then(function (rows) {
        MK.products = (rows || []).map(M.publicProduct);
        MK.loaded = true; MK.loading = null; return MK.products;
      });
    return MK.loading;
  }

  function statusBadge(p) {
    const s = p.statusPublic || p.status;
    const cls = s === '판매 가능' ? 'mk-st-ok' : s === '예약 중' ? 'mk-st-hold' : 'mk-st-wait';
    return '<span class="mk-badge ' + cls + '">' + esc(s) + '</span>';
  }

  function cardHtml(p) {
    const photo = (p.photos && p.photos[0])
      ? '<img src="' + esc(p.photos[0]) + '" alt="' + esc(p.title) + ' 사진" loading="lazy">'
      : '<span class="mk-noimg">사진 준비 중</span>';
    const g = M.GRADES[p.grade];
    return '<li class="mk-card">' +
      '<button type="button" class="mk-card-btn" onclick="mkOpen(\'' + esc(p.code) + '\')">' +
      '<span class="mk-thumb">' + photo + '</span>' +
      '<span class="mk-card-b">' +
      '<span class="mk-card-row">' + statusBadge(p) + (g ? '<span class="mk-badge mk-grade">' + esc(g.label) + '</span>' : '') + '</span>' +
      '<b class="mk-card-t">' + esc(p.title) + '</b>' +
      '<span class="mk-price">' + won(p.salePriceKRW) + '</span>' +
      '</span></button></li>';
  }

  /* ── 판매관 메인 ── */
  function renderMarket(force) {
    const cats = document.getElementById('mk-cat');
    if (cats && !cats.dataset.ready) {
      cats.innerHTML = '<option value="">전체 분류</option>' + M.CATEGORIES.map(function (c) { return '<option value="' + c.id + '">' + esc(c.label) + '</option>'; }).join('');
      cats.dataset.ready = '1';
    }
    const chips = document.getElementById('mk-cat-chips');
    if (chips && !chips.dataset.ready) {
      chips.innerHTML = M.CATEGORIES.map(function (c) {
        return '<button type="button" class="mk-chip" onclick="mkPickCategory(\'' + c.id + '\')">' + esc(c.label) + '</button>';
      }).join('');
      chips.dataset.ready = '1';
    }
    const gradeSel = document.getElementById('mk-grade');
    if (gradeSel && !gradeSel.dataset.ready) {
      gradeSel.innerHTML = '<option value="">전체 등급</option>' + Object.keys(M.GRADES).map(function (g) { return '<option value="' + g + '">' + M.GRADES[g].label + ' · ' + esc(M.GRADES[g].summary) + '</option>'; }).join('');
      gradeSel.dataset.ready = '1';
    }
    loadProducts(force === true).then(function () {
      const brandSel = document.getElementById('mk-brand');
      if (brandSel) {
        const brands = Array.from(new Set(MK.products.map(function (p) { return p.brand; }))).sort();
        brandSel.innerHTML = '<option value="">전체 브랜드</option>' + brands.map(function (b) { return '<option value="' + esc(b) + '">' + esc(b) + '</option>'; }).join('');
      }
      const ready = MK.products.length > 0;
      document.querySelectorAll('#pg-market .mk-stock-only,#pg-market .mk-search,#pg-market section[aria-labelledby="mk-cat-t"],#pg-market section[aria-labelledby="mk-f-t"]').forEach(function(el){el.hidden=!ready;});
      const title=document.getElementById('mk-list-t');if(title)title.hidden=!ready;
      renderMarketList();
      const notice = document.getElementById('mk-server-note');
      if (notice) notice.textContent = ready ? '' : MK.loadError ? '상품 목록을 불러오지 못했습니다.' : '';
    });
  }

  /* "최소-최대" 형식 옵션값을 읽는다. 최대가 0 이면 상한 없음 */
  function range(id) {
    const el = document.getElementById(id);
    const parts = (el && el.value ? el.value : '0-0').split('-').map(Number);
    return { min: parts[0] || 0, max: parts[1] || 0 };
  }
  function marketFilters() {
    const val = function (id) { const el = document.getElementById(id); return el ? el.value : ''; };
    const price = range('mk-price'), len = range('mk-len'), wt = range('mk-weight');
    return {
      q: val('mk-q'),
      category: val('mk-cat'),
      brand: val('mk-brand'),
      grade: val('mk-grade'),
      hand: val('mk-hand'),
      priceMin: price.min, priceMax: price.max,
      lengthMin: len.min, lengthMax: len.max,
      weightMin: wt.min, weightMax: wt.max,
      available: !!(document.getElementById('mk-avail') || {}).checked
    };
  }

  /* 홈: 새로 입고된 상품 최대 3개 (서버 공개 목록이 없으면 준비 중 문구 유지) */
  function renderHomeMarket() {
    const box = document.getElementById('home-market-new');
    if (!box) return;
    loadProducts().then(function () {
      const ready=MK.products.length>0,home=box.closest('.mk-home');
      if(home){home.querySelectorAll('.home-search,.mk-stock-only').forEach(el=>el.hidden=!ready);const heading=box.previousElementSibling;if(heading)heading.hidden=!ready;box.hidden=!ready;}
      const homeDescription=document.querySelector('.svc-market .svc-d');if(homeDescription)homeDescription.textContent=ready?'상품 찾기·상태 등급 확인':'전문 판매관 · 구매 문의·판매 상담';
      if (!ready) return;
      box.innerHTML = MK.products.slice(0, 3).map(cardHtml).join('');
      box.className = 'mk-grid';
    });
  }

  function renderMarketList() {
    const box = document.getElementById('mk-list');
    if (!box) return;
    if (!MK.products.length) {
      box.innerHTML = MK.loadError ? '<li class="mk-empty"><b>상품 목록을 불러오지 못했어요</b><button class="hub-btn" onclick="renderMarket(true)">다시 불러오기</button></li>' : '<li class="mk-empty"><b>판매 상품을 준비하고 있습니다.</b><p>판매 상품이 등록되면 상태·가격·구매 방법을 안내합니다. 구매 문의는 위의 용품 구매 문의를 이용해 주세요.</p><div class="mk-empty-acts"><button class="hub-btn-ghost" onclick="go(\'pg-showroom\')">쇼룸 준비 안내</button><button class="hub-btn-ghost" onclick="openHelp(\'pg-market\')">용품 이용 안내</button></div></li>';
      return;
    }
    const list = M.filterProducts(MK.products, marketFilters());
    box.innerHTML = list.length
      ? list.map(cardHtml).join('')
      : '<li class="mk-empty"><b>조건에 맞는 상품이 없어요</b><p>필터를 바꾸거나 초기화해 보세요.</p><button type="button" class="hub-btn-ghost" onclick="mkReset()">필터 초기화</button></li>';
    const count = document.getElementById('mk-count');
    if (count) count.textContent = '상품 ' + list.length + '개';
  }

  function mkPickCategory(id) {
    const cat = document.getElementById('mk-cat'); if (cat) cat.value = id;
    renderMarketList();
  }
  function mkPriceChip(range) {
    const sel = document.getElementById('mk-price'); if (sel) sel.value = range;
    renderMarketList();
  }
  function mkReset() {
    ['mk-q', 'mk-cat', 'mk-brand', 'mk-grade', 'mk-hand', 'mk-price'].forEach(function (id) { const el = document.getElementById(id); if (el) el.value = ''; });
    const av = document.getElementById('mk-avail'); if (av) av.checked = false;
    renderMarketList();
  }
  function mkSearch(e) { if (e) e.preventDefault(); renderMarketList(); }
  /* 홈 검색창 → 판매관으로 넘기며 검색어 전달 */
  function mkSearchGo(e) {
    if (e) e.preventDefault();
    const q = (document.getElementById('home-mk-q') || {}).value || '';
    go('pg-market');
    const box = document.getElementById('mk-q'); if (box) box.value = q.trim();
    renderMarketList();
  }
  function mkOpen(code,opts) { MK.sel = code; go('pg-product',Object.assign({},opts||{},{productCode:code})); }

  /* ── 상품 상세 ── */
  function renderProduct() {
    const box = document.getElementById('mk-detail');
    if (!box) return;
    box.innerHTML = '<p class="hub-note">불러오는 중이에요.</p>';
    loadProducts().then(function () {
      const p = MK.products.find(function (x) { return x.code === MK.sel; });
      if (!p) {
        box.innerHTML = '<div class="mk-empty"><b>상품을 찾을 수 없어요</b><p>판매가 끝났거나 아직 준비 중인 상품일 수 있어요.</p><button type="button" class="hub-btn" onclick="go(\'pg-market\')">판매관으로 가기</button></div>';
        return;
      }
      const g = M.GRADES[p.grade] || { label: '미확인', criteria: '' };
      const cat = (M.CATEGORIES.find(function (c) { return c.id === p.category; }) || {}).label;
      const origin = p.origin === '일본' ? '일본 직수입' + (p.import_country ? ' (' + esc(p.import_country) + ')' : '') : p.origin === '국내' ? '국내 매입' : '미확인';
      const rows = [
        ['브랜드', orUnknown(p.brand)], ['모델명', orUnknown(p.model)], ['분류', orUnknown(cat)],
        ['제조국·수입국', origin === '미확인' ? '<span class="mk-unk">미확인</span>' : origin],
        ['제품 길이', p.length_cm ? esc(p.length_cm) + ' cm' : '<span class="mk-unk">미확인</span>'],
        ['제품 무게', p.weight_g ? esc(p.weight_g) + ' g' : '<span class="mk-unk">미확인</span>'],
        ['헤드 상태', orUnknown(p.head_condition)], ['샤프트 상태', orUnknown(p.shaft_condition)], ['그립 상태', orUnknown(p.grip_condition)],
        ['흠집·수리 이력', orUnknown(p.damage_history)],
        ['공인 여부', orUnknown(p.certified)], ['구성품', orUnknown(p.included_items)],
        ['상품 고유번호', '<code>' + esc(p.code) + '</code>'],
        ['방문 구매', p.visit_available ? '가능 (대치동 쇼룸)' : '불가'],
        ['배송', p.ship_available ? '가능' : '불가'],
        ['교환·반품', p.return_policy ? esc(p.return_policy) : '<span class="mk-unk">안내 준비 중</span>']
      ];
      const gradeTable = Object.keys(M.GRADES).map(function (k) {
        return '<tr><th scope="row">' + k + '급</th><td><b>' + esc(M.GRADES[k].summary) + '</b><br>' + esc(M.GRADES[k].criteria) + '</td></tr>';
      }).join('');
      const photos = (p.photos || []).map(function (src, i) { return '<img src="' + esc(src) + '" alt="' + esc(p.title) + ' 사진 ' + (i + 1) + '" loading="lazy">'; }).join('');
      box.innerHTML =
        '<div class="mk-gallery">' + (photos || '<span class="mk-noimg">사진 준비 중</span>') + '</div>' +
        '<div class="mk-card-row">' + statusBadge(p) + '<span class="mk-badge mk-grade">' + esc(g.label) + '</span></div>' +
        '<h2 class="mk-dt">' + esc(p.title) + '</h2>' +
        '<p class="mk-price mk-price-big">' + won(p.salePriceKRW) + '</p>' +
        '<p class="hub-note">' + esc(g.summary || '') + '</p>' +
        '<dl class="mk-spec">' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl>' +
        '<details class="mk-acc"><summary>상태 등급 기준 보기 (S·A·B·C)</summary><table class="mk-grade-tbl"><tbody>' + gradeTable + '</tbody></table></details>' +
        '<div class="mk-acts">' +
          '<button type="button" class="hub-btn-ghost" onclick="go(\'pg-showroom\')">쇼룸 안내</button>' +
          '<button type="button" class="hub-btn-ghost" onclick="mkShare()">상품 링크 복사</button>' +
        '</div>' +
        '<p class="mk-share-out" id="mk-share-out" aria-live="polite"></p>' +
        (intakeReady('productInquiries') ? '<section class="mk-inq" aria-labelledby="mk-inq-t"><h3 class="hub-sub" id="mk-inq-t">구매 문의 (로그인 없이 가능)</h3>' +
          '<form onsubmit="mkInquiry(event,\'' + esc(p.code) + '\')">' +
          '<label class="mk-lbl">이름<input name="name" autocomplete="name" maxlength="30"></label>' +
          '<label class="mk-lbl">연락처<input name="phone" type="tel" autocomplete="tel" maxlength="20" placeholder="010-0000-0000"></label>' +
          '<label class="mk-lbl">문의 내용<textarea name="message" rows="3" maxlength="500" required></textarea></label>' +
          '<p class="mk-note" id="mk-inq-msg" aria-live="polite"></p>' +
          '<button type="submit" class="hub-btn-big mk-cta">문의 보내기</button></form></section>' : '<p class="hub-note">구매 문의 채널 준비 중</p>');
    });
  }

  function mkShare() {
    const p = MK.products.find(function (x) { return x.code === MK.sel; });
    if (!p) return;
    const url = M.productUrl(location.origin + location.pathname.replace(/[^/]*$/, ''), p.code);
    const out = document.getElementById('mk-share-out');
    const fallback = function () { out.innerHTML = '링크를 직접 복사해 주세요: <input class="mk-share-in" readonly value="' + esc(url) + '" onclick="this.select()">'; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { out.textContent = '상품 링크를 복사했어요.'; }, fallback);
    } else fallback();
  }

  /* 구매 문의: 서버 연결 시에만 저장 */
  function mkInquiry(e, code) {
    e.preventDefault();
    const f = e.target, msg = document.getElementById('mk-inq-msg');
    const message = (f.message.value || '').trim();
    if (!message) { msg.textContent = '문의 내용을 입력해 주세요.'; return; }
    if (!intakeReady('productInquiries')) {
      msg.textContent = '문의 접수 서버가 아직 연결되지 않아 저장되지 않아요. 방문 예약 안내를 이용해 주세요.';
      return;
    }
    rpc('submit_inquiry', { p_code: code, p_kind: '구매 문의', p_name: f.name.value, p_phone: f.phone.value, p_message: message })
      .then(function () { msg.textContent = '문의가 접수되었어요. 확인 후 연락드릴게요.'; f.reset(); })
      .catch(function () { msg.textContent = '접수하지 못했어요. 잠시 후 다시 시도해 주세요.'; });
  }

  function rpc(fn, body) {
    const c = cfg();
    return fetch(c.url + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error(fn + ' ' + r.status); return r.json(); });
  }

  /* ── 중고채 매입·위탁 신청 ── */
  function renderTradein() {
    const note = document.getElementById('ti-server-note');
    const ready=intakeReady('tradeinIntake');
    const form=document.querySelector('#pg-tradein form');if(form)form.hidden=!ready;
    if (note) note.textContent = ready ? '작성한 정보는 매입·위탁 검토용으로 접수됩니다.' : '온라인 신청서 접수는 준비 중입니다. 현재 이메일로 판매 상담을 받을 수 있습니다.';
    const btn = document.getElementById('ti-submit');
    if (btn) btn.disabled = !ready;
  }
  function tradeinPhotos(input) {
    const out = document.getElementById('ti-photo-msg');
    const n = input.files ? input.files.length : 0;
    if (n > 10) { input.value = ''; out.textContent = '사진은 최대 10장까지 첨부할 수 있어요.'; return; }
    out.textContent = n ? n + '장 선택됨 (사진 업로드는 저장소 연결 후 적용돼요)' : '';
  }
  function tradeinSubmit(e) {
    e.preventDefault();
    const f = e.target, msg = document.getElementById('ti-msg');
    const need = [['brand', '브랜드'], ['model', '모델명'], ['name', '이름'], ['phone', '연락처']];
    for (let i = 0; i < need.length; i++) {
      if (!(f[need[i][0]].value || '').trim()) { msg.textContent = need[i][1] + '을(를) 입력해 주세요.'; f[need[i][0]].focus(); return; }
    }
    if (!f.agree.checked) { msg.textContent = '개인정보 수집·이용에 동의해 주세요.'; return; }
    if (!intakeReady('tradeinIntake')) { msg.textContent = '온라인 신청서 접수는 준비 중입니다. 현재 이메일로 판매 상담을 받을 수 있습니다.'; return; }
    const price = f.price.value === '' ? null : Number(f.price.value);
    rpc('submit_tradein', {
      p_brand: f.brand.value.trim(), p_model: f.model.value.trim(), p_period: f.period.value,
      p_condition: f.condition.value, p_price: price, p_photos: [],
      p_name: f.name.value.trim(), p_phone: f.phone.value.trim(), p_mode: f.mode.value
    }).then(function (id) {
      msg.textContent = '신청이 접수되었어요 (접수번호 ' + String(id).slice(0, 8) + '). 접수는 매입이나 판매 확정을 뜻하지 않아요. 검토 후 연락드릴게요.';
      f.reset();
    }).catch(function () { msg.textContent = '접수하지 못했어요. 잠시 후 다시 시도해 주세요.'; });
  }

  /* ── 관리자 원가 계산기 (저장 안 함, 계산만) ── */
  function renderMarketAdmin() {
    const note = document.getElementById('ma-server-note');
    if (note) note.textContent = serverReady()
      ? '관리자 인증 연결 전에는 상품 등록·재고 저장을 할 수 없어요.'
      : '계산 결과는 저장되지 않습니다.';
  }
  function marketCalc(e) {
    e.preventDefault();
    const f = e.target, out = document.getElementById('ma-out');
    const v = function (n) { return f[n].value === '' ? undefined : Number(f[n].value); };
    const r = M.landedCost({
      purchasePriceJPY: v('jpy'), exchangeRate: v('rate'), jpDomesticShipJPY: v('jpship'), intlShipKRW: v('intl'),
      dutyRate: f.duty.value === '' ? undefined : Number(f.duty.value) / 100, agencyFeeRate: f.agency.value === '' ? undefined : Number(f.agency.value) / 100,
      inspectionRepairKRW: v('inspect')
    });
    if (!r.ok) { out.innerHTML = '<p class="mk-note">계산하려면 다음 값을 입력해 주세요: <b>' + r.missing.map(esc).join(', ') + '</b> (관세율은 품목 기준으로 확인한 값을 넣어 주세요)</p>'; return; }
    const sale = v('sale');
    const mg = sale ? M.margin(sale, r.landedCostKRW) : null;
    out.innerHTML = '<dl class="mk-spec">' +
      '<div><dt>과세가격</dt><dd>' + won(r.cifKRW) + '</dd></div>' +
      '<div><dt>관세</dt><dd>' + won(r.dutyKRW) + '</dd></div>' +
      '<div><dt>부가세</dt><dd>' + won(r.vatKRW) + '</dd></div>' +
      '<div><dt>구매대행 수수료</dt><dd>' + won(r.agencyFeeKRW) + '</dd></div>' +
      '<div><dt>검수·수리비</dt><dd>' + won(r.inspectionRepairKRW) + '</dd></div>' +
      '<div><dt><b>국내 도착원가</b></dt><dd><b>' + won(r.landedCostKRW) + '</b></dd></div>' +
      (mg ? '<div><dt>예상 판매 마진</dt><dd><b>' + won(mg.amountKRW) + ' (' + mg.rate + '%)</b></dd></div>' : '') +
      '</dl>';
  }

  /* 상품 링크(?product=코드)로 들어오면 상세로 바로 연다 */
  window.addEventListener('load', function () {
    const code = new URLSearchParams(location.search).get('product');
    if (code && M.CODE_RE.test(code)) mkOpen(code,{replace:true});
  });

  Object.assign(window, {
    renderMarket: renderMarket, renderMarketList: renderMarketList, mkPickCategory: mkPickCategory, mkPriceChip: mkPriceChip,
    mkReset: mkReset, mkSearch: mkSearch, mkSearchGo: mkSearchGo, mkOpen: mkOpen, renderProduct: renderProduct, mkShare: mkShare,
    mkInquiry: mkInquiry, renderTradein: renderTradein, tradeinPhotos: tradeinPhotos, tradeinSubmit: tradeinSubmit,
    renderMarketAdmin: renderMarketAdmin, marketCalc: marketCalc, renderHomeMarket: renderHomeMarket
  });
})();
