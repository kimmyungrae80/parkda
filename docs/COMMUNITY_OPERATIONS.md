# 구장 정보 제보와 포인트

## 이용 흐름

구장 상세의 ‘정보 추가·수정하고 포인트 받기’에서 이용료·운영시간·휴장일·예약 방법과 링크·구장 전화·주차·화장실·주소·홀 수 중 아는 내용을 작성한다. 확인 날짜와 출처 링크 또는 확인 경위를 함께 접수한다. 카카오 인증 계정으로만 서버에 제보할 수 있다. 기존 이름·전화번호 입력 로그인에는 적립 권한을 부여하지 않는다.

MY에서 대기·반영 완료·반영 보류와 누적 포인트를 확인한다. 승인된 새 정보 1항목당 20P, 제보 1건 최대 200P. 같은 계정·구장·항목은 한국 달력 기준 월 1회 적립된다. 하루 접수는 5건까지다. 중복 내용·기존 내용·거절된 제보는 적립되지 않는다. 포인트는 경기 정산 점수와 별도이며 현재 사용·현금 환전 기능은 없다.

## 운영자 등록

계정 소유자가 파크다에서 카카오 로그인한 뒤 MY → 내 회원번호의 `kakao:숫자`를 확인한다. 프로젝트 소유자만 아래 명령을 실행해 검수 권한을 등록한다. 첫 가입자를 자동으로 관리자로 만들지 않는다.

```sh
npx vercel env pull .vercel/.env.production.local --environment production --yes
node --env-file=.vercel/.env.production.local tools/community-admin.cjs grant-admin kakao:회원번호
```

등록된 운영자는 MY → 구장 제보 검수에서 출처와 제보 항목을 대조하고 의견과 함께 승인·보류한다. 본인 제보는 승인할 수 없다. 출처로 확인한 변경 항목만 승인한다. 원본보다 후행한 제보가 모두 이미 반영됐다면 새로운 정보가 없으므로 보류한다.

프로젝트 소유자는 CLI에서도 검수할 수 있다.

```sh
node --env-file=.vercel/.env.production.local tools/community-admin.cjs list
node --env-file=.vercel/.env.production.local tools/community-admin.cjs approve 제보UUID '출처 대조 완료'
node --env-file=.vercel/.env.production.local tools/community-admin.cjs reject 제보UUID '보류 사유'
```

## 저장과 권한

Vercel에 연결된 Neon `parkda-community`, Free 플랜, 싱가포르 리전. 기존 경기·점수 데이터베이스를 변경하지 않는다. DB 비밀번호는 서버 환경변수에만 보관한다. 카카오에서 검증한 ID로 서명된 HttpOnly·Secure·SameSite=Lax 쿠키를 발급한다. OAuth state 검증, 요청 Origin 검증, 필드 허용 목록, 항목 길이와 날짜 검증을 적용했다. 사용자 이름이나 브라우저 저장값으로 계정·적립액·검수 권한을 정하지 않는다.

검수 승인·변경 정보 공개·적립 원장은 하나의 PostgreSQL 트랜잭션이다. 승인 재시도, 같은 정보 재접수, 같은 구장 항목 반복 적립을 차단한다. 원본 카탈로그 전체를 덮지 않고 승인된 항목만 공개한다. 주소가 바뀌면 기존 좌표를 재사용하지 않는다. 접수 내용과 확인 경위는 당사자·운영자만 볼 수 있고 공개 API는 승인된 구장 항목만 반환한다.

`db/community.sql`은 신규 커뮤니티 DB 전용이다. `tools/community-admin.cjs migrate`로 멱등 적용하고 구장 ID를 등록한다. 632개 초기 구장의 미등록 정보는 임의 생성하지 않았다.

## 확인

- 27개 화면 × 320·390·768·1280px: 가로 넘침 및 비활성 화면 중복 표시 검사.
- 브라우저의 격리된 PGlite 테스트 DB에서 제보 → 대기 0P → 운영자 승인 → 2항목 40P → 구장 정보 공개까지 확인. 운영 DB에 테스트 제보·포인트를 넣지 않았다.
- `node --test tests/unit/community.test.js`: 필드·출처·날짜·중복·세션 위조·Origin·카카오 state와 검증된 계정 확인.
- `node tests/db/community.mjs`: 승인 원자성·자기 승인 차단·반복 적립 차단·거절 및 stale 제보·일일 접수 한도.
- 기존 `npm run test:course-sync`와 helper 검사 통과.

서버 지표: `community.requests`, `community.duration_ms`, `community.auth_requests`, `community.auth_duration_ms`. 계정 ID·출처 URL 등은 지표 태그로 보내지 않는다.
