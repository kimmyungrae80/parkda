"""PARKDA MARKET 화면 테스트 (실제 브라우저, 서버 미연결 상태 = 판매 준비 중 동작).
검사: 탭 순서, 홈 진입점, 빈 목록(가짜 재고 없음), 쇼룸 준비 중 표시, 매입 신청 비활성, 상품 링크, 원가 계산기, 도움말, 320px 넘침.
외부 요청 차단. 실행: python3 tests/e2e/test_market.py"""
import os, pathlib, re, subprocess, sys, time, datetime
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
SERVE = pathlib.Path(os.environ.get("PARKDA_SERVE_DIR", ROOT))
PORT = 8784; BASE = f"http://127.0.0.1:{PORT}/index.html"
OUT = ROOT / "tests/results"; OUT.mkdir(parents=True, exist_ok=True)
results = []
def check(name, cond, detail=""):
    results.append((name, bool(cond), detail)); print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))
def on(pg, pid): return pg.evaluate(f"document.getElementById('{pid}').classList.contains('on')")
def wait_on(pg, pid, t=6000): pg.wait_for_function(f"document.getElementById('{pid}').classList.contains('on')", timeout=t)
def overflow(pg): return pg.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")

def run(pg, label, vw):
    pg.goto(BASE); time.sleep(0.5); pg.evaluate("localStorage.clear()"); pg.reload(); time.sleep(0.6)
    tabs = pg.evaluate("Array.from(document.querySelectorAll('#tabbar .tab .tab-lbl')).map(e => e.textContent.trim())")
    check(f"[{label}] 하단 메뉴 홈/용품/구장/모임/MY", tabs == ['홈', '용품', '구장', '모임', 'MY'], str(tabs))
    check(f"[{label}] 경기 탭은 하단 메뉴에서 제거 (홈·MY 로 접근)", pg.locator("#tab-mgmt").count() == 0)
    check(f"[{label}] 홈에 PARKDA MARKET 배너", pg.locator("#pg-home .mk-banner").count() == 1)
    check(f"[{label}] 홈 경기 관리 카드 유지", pg.locator("#pg-home .svc:has-text('경기 관리')").count() == 1)

    pg.click("#pg-home .svc:has-text('경기 관리')"); time.sleep(0.3)
    check(f"[{label}] 비회원 경기 관리 → 로그인 화면", on(pg, 'pg-login'))

    pg.evaluate("go('pg-home')"); time.sleep(0.3)
    pg.click("#tab-market"); time.sleep(0.4)
    check(f"[{label}] 용품 탭 → 판매관", on(pg, 'pg-market'))
    txt = pg.inner_text("#mk-list")
    check(f"[{label}] 서버 미연결: 판매 준비 중 안내", "판매 준비 중" in txt, txt[:80])
    check(f"[{label}] 가짜 상품 카드 없음", pg.locator("#mk-list .mk-card").count() == 0)
    check(f"[{label}] 홈 새 입고 목록도 준비 중", "판매 준비 중" in pg.inner_text("#home-market-new"))

    pg.click("#mk-cat-chips button >> nth=0"); time.sleep(0.2)
    check(f"[{label}] 분류 칩 선택 후 빈 목록 유지", pg.locator("#mk-list .mk-card").count() == 0)
    check(f"[{label}] 분류 6개 칩", pg.locator("#mk-cat-chips button").count() == 6)
    check(f"[{label}] 판매관 가로 넘침 없음", not overflow(pg))

    pg.evaluate("go('pg-showroom')"); time.sleep(0.3)
    st = pg.inner_text("#pg-showroom")
    check(f"[{label}] 쇼룸 준비 중 표시", "쇼룸 개설 준비 중" in st)
    check(f"[{label}] 쇼룸 방문 예약 비활성", pg.locator("#pg-showroom button:has-text('준비 중')").first.is_disabled())
    check(f"[{label}] 쇼룸에 임의 전화번호·주소 없음", not re.search(r"\d{2,4}-\d{3,4}-\d{4}", st))

    pg.evaluate("go('pg-tradein')"); time.sleep(0.3)
    check(f"[{label}] 매입 신청: 확정 아님 안내", "매입이나 판매 확정을 뜻하지 않아요" in pg.inner_text("#pg-tradein"))
    check(f"[{label}] 매입 신청 버튼 서버 연결 전 비활성", pg.locator("#ti-submit").is_disabled())

    pg.evaluate("mkOpen('PD-261130-ABCD')"); time.sleep(0.4)
    check(f"[{label}] 없는 상품 코드 → 찾을 수 없음", "상품을 찾을 수 없어요" in pg.inner_text("#mk-detail"))

    # 상품 링크 (?product=) 로 들어오면 상세 화면으로 간다
    pg.goto(BASE + "?product=PD-261130-ABCD"); time.sleep(0.8)
    check(f"[{label}] 상품 링크 진입 → 상품 상세", on(pg, 'pg-product'))

    # 원가 계산기 (관리자 화면, 저장 없음): 10000엔, 9원/엔, 국내배송 1000엔, 국제 5000원, 관세 8%, 대행 5%, 수리 3000원, 판매 20만원
    pg.evaluate("go('pg-market-admin')"); time.sleep(0.3)
    for name, v in (("jpy", "10000"), ("rate", "9"), ("jpship", "1000"), ("intl", "5000"), ("duty", "8"), ("agency", "5"), ("inspect", "3000"), ("sale", "200000")):
        pg.fill(f"#pg-market-admin input[name='{name}']", v)
    pg.click("#pg-market-admin button[type='submit']"); time.sleep(0.3)
    out = pg.inner_text("#ma-out")
    check(f"[{label}] 원가 계산 도착원가 131,052원", "131,052원" in out, out[:120])
    check(f"[{label}] 원가 계산 마진 표시", "68,948원" in out, out[:160])

    pg.evaluate("go('pg-market')"); time.sleep(0.3)
    pg.click("#pg-market .help-btn"); time.sleep(0.3)
    check(f"[{label}] 판매관 도움말 열림", pg.locator("#help-title").inner_text().startswith("PARKDA MARKET"))
    pg.keyboard.press("Escape"); pg.evaluate("closeHelp && closeHelp()")

    pg.evaluate("go('pg-my')"); time.sleep(0.3)
    check(f"[{label}] MY 에 경기 관리 진입 (로그아웃 상태)", pg.locator("#my-body button:has-text('경기 관리')").count() == 1)

def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"], cwd=SERVE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    blocked, errors = [], []
    try:
        time.sleep(0.8)
        with sync_playwright() as p:
            b = p.chromium.launch(channel="chrome", headless=True)
            for label, vw, vh in (("모바일 320", 320, 640), ("모바일", 390, 844), ("PC", 1280, 800)):
                ctx = b.new_context(viewport={"width": vw, "height": vh}, locale="ko-KR")
                def route(r):
                    u = r.request.url
                    if u.startswith(f"http://127.0.0.1:{PORT}"): return r.continue_()
                    blocked.append(u.split("?")[0]); return r.abort()
                ctx.route("**/*", route)
                pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
                run(pg, label, vw)
                pg.goto(BASE); time.sleep(0.4)
                pg.evaluate("go('pg-tradein')"); time.sleep(0.3)
                check(f"[{label}] 매입 신청 화면 가로 넘침 없음", not overflow(pg))
                pg.evaluate("go('pg-showroom')"); time.sleep(0.3)
                check(f"[{label}] 쇼룸 화면 가로 넘침 없음", not overflow(pg))
                ctx.close()
            b.close()
    finally:
        srv.terminate()
    other = [u for u in blocked if "fonts.googleapis.com" not in u and "kakao" not in u]
    check("외부 요청 없음", not other, str(other[:3]))
    check("JavaScript 오류 없음", not errors, "; ".join(errors)[:300])
    ok = sum(1 for _, c, _ in results if c)
    summary = f"{datetime.datetime.now().isoformat(timespec='seconds')} MARKET PASS {ok}/{len(results)}"
    (OUT / "market_latest.txt").write_text(summary + "\n" + "\n".join(f"{'PASS' if c else 'FAIL'} {n} {d}" for n, c, d in results) + "\n", encoding="utf-8")
    print(summary); return 0 if ok == len(results) else 1
if __name__ == "__main__":
    sys.exit(main())
