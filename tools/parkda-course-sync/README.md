# 구장 수집 운영

운영 원본 `/Users/mr.kim/parkda`에서 분리된 개발 브랜치. 기존 381개 공개 ID 및 경기 데이터는 보존한다.

## 먼저 필요한 설정

1. 비공개 사실정보 수집 작업의 승인 범위와 공개 재게시 이용 조건을 구분해 확인한다. 증빙은 비공개 경로에 둔다. `permission.example.json`은 예시이며 허락이 아니다.
2. 별도 Supabase **staging 프로젝트**에서 `supabase/migrations/20261205_course_operations.sql`을 검증·적용한다.
3. 프로젝트 소유자가 `course_sync_admins`에 승인된 `auth.users.id`를 등록한다. 일반 사용자는 스스로 권한을 부여할 수 없다.
4. Vercel preview 환경에 `COURSE_SYNC_SUPABASE_URL`, `COURSE_SYNC_ANON_KEY`를 설정한다. 서비스 역할 키는 프런트엔드나 Vercel API에 필요 없다. CLI staging upload만 `PARKDA_STAGING_SUPABASE_URL`, `PARKDA_STAGING_SERVICE_KEY`를 사용한다.
5. 운영 마이그레이션 및 production 환경 연결은 사용자 승인 후 별도 수행한다.

## 명령

Python 3.10+, Node 20+. CLI 자체는 Python 표준 라이브러리만 사용한다. 브라우저 수집은 `npm install --no-save playwright` 후 `npx playwright install chromium`으로 준비한다.

```sh
python3 tools/parkda-course-sync/cli.py inspect --source A --batch a-20261205
# 이용 허락 확인 뒤에만 실행: 공개 DOM을 직렬로 순회, 1.5초 간격, 실패 시 최대 2회 재시도.
node tools/parkda-course-sync/collect.mjs --source A --permission /private/path/a-rights.json --output /private/path/a-export.json
node tools/parkda-course-sync/collect.mjs --source B --permission /private/path/b-rights.json --output /private/path/b-export.json
python3 tools/parkda-course-sync/cli.py fetch --source A --permission /private/path/a-rights.json --input /private/path/a-export.json --batch a-20261205
python3 tools/parkda-course-sync/cli.py normalize --batch a-20261205
python3 tools/parkda-course-sync/cli.py compare --batch a-20261205
python3 tools/parkda-course-sync/cli.py validate --batch a-20261205
python3 tools/parkda-course-sync/cli.py preview --batch a-20261205
python3 tools/parkda-course-sync/cli.py import --batch a-20261205 --permission /private/path/a-rights.json
# --execute도 staging 업로드만 수행하며 공개 반영은 하지 않는다.
python3 tools/parkda-course-sync/cli.py import --batch a-20261205 --permission /private/path/a-rights.json --execute
python3 tools/parkda-course-sync/cli.py report --batch a-20261205
```

B도 별도 배치에서 같은 순서로 실행한다. A 승인 반영 후 `/api/courses`의 `courses` 배열을 비공개 JSON에 저장하고 B compare의 `--snapshot`으로 지정한다. A/B 신규 후보가 동일 구장인지 확실하지 않다면 관리자 화면에서 기존 ID에 연결한 후 승인한다. 같은 이름만으로 자동 병합하지 않는다.

## 관리자 절차

`/admin/courses.html`에서 관리자 인증 → 배치 선택 → 필드 변경·출처 확인 → 충돌은 기존 ID 선택 또는 별도 구장으로 해결 → 승인 → 반영. 보류/제외는 공개에 영향이 없다. 승인과 반영은 별도 API 동작이다. 승인된 항목을 다시 반영해도 중복 생성하지 않는다.

되돌리기: 화면의 해당 항목에서 실행하거나 `cli.py rollback --api https://PREVIEW/api/course-sync --item ITEM_ID --execute`. 토큰은 `PARKDA_ADMIN_JWT` 환경변수. 이후 다른 변경이 있으면 충돌로 차단한다. 기존 정적 구장에는 overlay를 제거해 원래 데이터로 돌아가며 기존 ID·경기 기록은 그대로다.

## 데이터와 권한

- `course_import_*`: 비공개 원본/비교/검토. 공개 웹에 배포하지 않는다.
- `course_publications`: 승인된 JSON overlay. 기존 정적 ID는 그대로 유지한다.
- `course_sources`, `course_certifications`: 출처별 관계와 인증 이력. 인증 유효기간이 없으면 미확인.
- `course_change_history`: 적용 전후 snapshot 및 관계 backup. 트랜잭션 안에서 복원한다.
- 인증은 Supabase `/auth/v1/user` 검증 + 서버 관리자 테이블 + DB RPC 권한 검사로 통제한다. 기존 로컬 관리자 코드와 별도다.
- 검색·지도는 승인된 catalogue만 사용한다. 좌표 없는 구장은 지도에 점을 만들지 않고 주소 검색을 제공한다. 추가 지오코딩은 API 재이용 조건 검토 후 별도로 실행한다.
- 재수집은 외부 스케줄러에서 위 CLI를 실행할 수 있다. 자동 운영 반영 명령은 없다. 본 작업에서는 정기 작업을 등록하지 않았다.
- 삭제/폐장 자동 판정 없음. 완전한 수집 배치에서 이전 source key가 없어진 경우만 확인 대상으로 보고한다.

로컬 실제 검토: `node tools/parkda-course-sync/serve-local.mjs` 실행 후 `http://127.0.0.1:4174/admin/courses.html`을 연다. 127.0.0.1 전용이며 서버에 저장된 실제 675건을 PostgreSQL로 검토한다. 외부 공개 서버용 인증은 Supabase 경로를 사용한다.

## 검증

`npm run test:course-sync` — Python 정규화/매칭, Node API, 실제 PostgreSQL 엔진(PGlite) migration·RPC·RLS·승인·rollback 검증. 테스트는 합성 fixture만 사용하며 운영 DB에 연결하지 않는다.

한계: 사용자 후속 지시에 따라 연결된 브라우저에서 공개 DOM 전체 순회를 실행해 A 575건/B 88건을 수집했다. 별도 Node collector 실행 자체는 미검증이며, 실제 카드·인증 컬럼 형식에 맞춰 파서를 보정했다. 페이지 구조가 바뀌면 count mismatch로 중단한다. checkpoint 파일을 남겨 페이지 단위 재개하며, 중단 기간 중 목록이 변경되었다면 checkpoint를 새 경로로 다시 시작한다. source A의 단순 지도 마커 선택에는 고유 상세 URL/ID가 공개되지 않아 synthetic key로 명시한다. 인증일은 인증번호의 연도에서 추측하지 않는다.

## 현재 정적 서비스 데이터 반영

실제 서비스가 정적 JSON을 사용하는 환경에서는 운영자 명시 승인 후 `python3 tools/parkda-course-sync/publish-static.py --execute --approval-note '사용자 승인 기록'`으로 검증된 항목을 통합할 수 있다. 원본 381개 ID 및 값이 있는 필드를 보존하며 모호한 항목을 보류한다. source C에서 별도 증거로 확인한 운영 변경만 명시적으로 갱신한다. 백업 및 적용 해시/승인 이력을 남기고 같은 입력을 다시 실행해도 중복 추가하지 않는다. 이 경로는 Supabase 서비스 역할 키를 사용하지 않는다. 승인되지 않은 정기 수집에서 실행하지 않는다.
