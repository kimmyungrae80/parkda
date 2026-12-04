# PARKDA 구장 데이터 운영 결과 — 2026-12-05

## 사용자 승인 후 실제 데이터 반영

사용자의 “반영해주고 푸쉬해줘” 승인에 따라 기존 서비스가 사용하는 정적 JSON에 공개 사실정보를 반영했다. 별도 Supabase 연결 없이 현재 홈페이지의 구장 저장 경로를 갱신했다. 기존 381개 ID 보존, 251개 구장 추가, 기존 28개 구장 보완으로 총 632개다. 인증 이력 16건을 연결했지만 유효기간 미확인 인증을 현재 공인으로 표시하지 않는다. 중복·충돌 및 별칭 가능성이 남은 393개 항목은 보류했다.

적용 명령은 `publish-static.py --execute --approval-note ...`이며, 적용 전 JSON은 비공개 `data/imports/kpga7330/approved-static-20261205/before.json`, 적용 전후 해시와 승인 기록은 `data/verified/kpga-publication.json`에 남긴다. 협회가 별도 재게시 허락을 발급했다고 기록하지 않았다. 사용자·경기 운영 DB에는 쓰지 않았다.

아래 내용은 승인 반영 **이전** 최초 수집·검증 기록이다. 최종 커밋·운영 배포 결과는 전달 기록에서 확인한다.

## 실제 실행 결과

- 원본 프로젝트 브랜치: `design/mobile-responsive`, 시작 HEAD `6d07c40`.
- GitHub main 확인: `6d07c40` (fetch 실행). 원본의 미커밋 화면 수정·테스트 결과물을 보존하고 별도 복제본의 `feat/kpga-course-operations`에서 개발했다.
- 실제 운영 Vercel: `dpl_9c8xmVzFMPUfiiTWGeKYJh2WTnNy`, Ready, production, `https://parkda-nwxlowhar-kimmyungrae80s-projects.vercel.app`, 2026-12-04 23:13:45 KST 생성. `https://www.parkda.co.kr`을 inspect해 확인했다.
- 기존 공개 구장: 381개. 구장 JSON 및 기존 ID 변경 0건.
- A 수집: 575/575, 7권역 전부 대조.
- B 수집: 88/88, 9페이지 및 88개 고유 인증번호 대조.
- 최신 개장·확장·운영변경 조사: 12건. 상세 출처와 상태는 `KPGA_RECENT_COURSE_RESEARCH.md`.
- 비공개 로컬 PostgreSQL staging: **675개 실제 항목 저장**, UI 집계·배치 필터·상세 비교 확인.
- 신규 후보 321, 기존 일치 28, 중복 의심 91, 충돌 8, 추가 수동 검토 227. 서로 다른 신규 구장 수로 해석하지 않는다.
- 승인 대기 675. 인증 A/B 연결 확실 후보 7, 실제 관계 연결 0. 유효기간 확인 인증 0.
- 주소 누락 0. 좌표 미확인 675. 원본 수정일 미확인. 추정 좌표를 만들지 않았다.
- **운영 DB 실제 반영 0건. 공식 홈페이지 배포·변경 0건.** 수집 완료와 운영 반영 완료를 구분한다.

## 구현

`tools/parkda-course-sync/`: inspect/fetch/normalize/compare/validate/preview/import/report/rollback, 공개 DOM collector, 체크포인트/직렬 순회/제한 재시도, CLI 증빙 확인, source A/B/C 분리. `import`는 staging upload만 하며 공개 반영하지 않는다.

`admin/courses.html`: 서버 인증 및 관리자 권한, 전체 집계, 배치·상태·검색 필터, 변경 비교, 개별 승인/보류/제외, 충돌 대상 선택, 적용·rollback. 배치 100행을 넘어도 DB 전체 집계는 정확하고 목록 pagination이 있다.

`api/course-sync*.js`: Supabase PKCE 카카오 로그인, `/auth/v1/user` 검증, 관리자 allowlist 및 DB RPC 이중 검사. 프런트엔드/서버에 서비스 역할 키를 넣지 않았다. `api/courses.js`는 승인 publication만 기존 정적 ID에 병합한다.

`supabase/migrations/20261205_course_operations.sql`: 원본/스테이징/인증 이력/출처 관계/공개 overlay/변경 이력, RLS, 트랜잭션, 멱등 적용, stale snapshot 차단, 후속 변경이 있는 rollback 차단. 운영 DB 미적용.

`serve-local.mjs`: 127.0.0.1에만 바인딩된 비공개 실제 staging 콘솔. Host/Origin/cross-site 요청 검사 및 1시간 메모리 토큰. 로컬 소유자의 검토용이며 배포용 Supabase 인증을 대체하지 않는다. 권한 증빙의 공개 반영 검토가 끝나지 않은 batch는 승인·반영이 거부된다. 비공개 DB 파일은 Git/Vercel 배포에서 제외한다.

고객 화면: 기존 검색·지도·상세보기 유지, 시·군·구 필터 추가, 승인된 구장 overlay 통합, 운영 상태와 인증 이력 표시. 유효기간·출처가 확인되지 않으면 현재 공인 표시 안 함. 정보가 없는 지도 좌표는 생성하지 않는다.

## 검증

- `npm run test:course-sync`: 정규화/매칭 Python 10개, API Node 6개, PGlite PostgreSQL migration/RPC/RLS 시나리오 통과.
- PostgreSQL: 승인 없는 반영 차단, 관리자 아닌 UUID 차단, anon staging 접근 차단, ID/기존 필드 유지, 멱등 처리, A/B 같은 구장 중복 생성 차단과 명시적 연결, 인증 이력·source 관계 rollback, 후속 변경 rollback 거절, 전체 집계 검증.
- 기존 Python 데이터 pipeline 24개 통과. 기존 Node API·로그인·마켓·모임·점수·결제 검사 통과. 인자 필요한 helper/SW 테스트는 각각 `index.html`, `sw.js`를 지정해 재실행하여 8/7개 통과했다. 첫 일괄 호출의 인자 누락은 테스트 호출 오류였으며 제품 오류가 아니었다.
- 실제 브라우저: 675건 집계, C 12건 필터와 상세 확인, 고객 부산 5건→강서구 1건, 기존 구장 상세·주소 길찾기·미확인 인증 표시 확인.
- 모바일 CSS 구현. 현재 브라우저 연결은 viewport 변경 요청 후에도 실제 1280px로 보고되어 **390px 실측 모바일 검증은 완료하지 못했다**.
- Supabase 실서비스 OAuth/DB 연동은 staging 프로젝트 설정이 없어 미검증. 로컬 PostgreSQL 엔진 테스트와 구분한다.

측정 코드: `course_sync.requests`, `course_sync.duration_ms`. 실제 Custom Metrics 수집 여부는 계정 Observability 설정에 따라 별도 확인 필요.

## 남은 외부 조건

현재 Vercel 환경변수 목록에는 Production의 KAKAO_REST_KEY, YOUTUBE_API_KEY만 있으며 구장 staging Supabase 설정은 없다. 별도 staging 프로젝트 URL/anon key, 마이그레이션 적용, 관리자 Auth UUID와 카카오 redirect allowlist 설정이 필요하다. 비밀값을 채팅으로 보내지 말고 환경 설정에 입력한다.

공개 사실정보 수집은 사용자 후속 요청으로 실행했으나 협회가 재게시 라이선스를 확인해 준 것으로 기록하지 않았다. 공개 반영 전 출처 이용 범위 검토와 개별 승인 절차를 완료해야 한다. 공식 운영 배포/DB 마이그레이션은 최초 요청의 사용자 승인 조건을 유지한다.

GitHub 커밋 SHA·preview URL·실행 로그·수집 JSON/CSV는 최종 전달물에 포함한다. 미리보기는 운영 도메인을 변경하지 않는다.
