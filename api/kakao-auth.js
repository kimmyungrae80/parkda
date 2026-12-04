// 카카오 로그인 인가 코드 교환 (리다이렉트 방식). 인가 코드 → 액세스 토큰 → 사용자 기본 정보.
// REST 키는 환경변수 KAKAO_REST_KEY 에만 둔다. 토큰은 저장하지 않고 응답에 포함하지 않는다.
// 웹 로그인은 인가(authorize)에 쓴 JavaScript 키와 같은 키로 토큰을 받아야 한다 (REST 키로 보내면 KOE010).
// JavaScript 키는 웹에 공개되는 키라 코드에 둬도 된다.
const KAKAO_JS_KEY = '1f61ed2143bb0567405d3c00a520cfce';
const ALLOWED_REDIRECTS = new Set([
  'https://www.parkda.co.kr/',
  'https://parkda.co.kr/',
]);

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try { return JSON.parse(raw || '{}'); } catch (e) { return null; }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  const key = process.env.KAKAO_REST_KEY;
  if (!key) return send(res, 503, { error: 'not_configured' });

  const body = await readBody(req);
  const code = body && typeof body.code === 'string' ? body.code : '';
  const redirectUri = body && typeof body.redirect_uri === 'string' ? body.redirect_uri : '';
  if (!code || code.length > 300 || !ALLOWED_REDIRECTS.has(redirectUri)) {
    return send(res, 400, { error: 'invalid_request' });
  }

  try {
    const tokenRes = await fetch('https://kauth.kakao.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: KAKAO_JS_KEY, redirect_uri: redirectUri, code }),
    });
    if (!tokenRes.ok) {
      const e = await tokenRes.json().catch(() => ({}));
      console.error('kakao token exchange failed', tokenRes.status, e.error, e.error_code, e.error_description);
      return send(res, 401, { error: 'token_exchange_failed' });
    }
    const token = await tokenRes.json();
    if (!token.access_token) return send(res, 401, { error: 'no_access_token' });

    const meRes = await fetch('https://kapi.kakao.com/v2/user/me', {
      headers: { Authorization: 'Bearer ' + token.access_token },
    });
    if (!meRes.ok) {
      const e = await meRes.json().catch(() => ({}));
      console.error('kakao userinfo failed', meRes.status, e.code, e.msg);
      return send(res, 502, { error: 'userinfo_failed' });
    }
    const me = await meRes.json();
    const nickname = (me.kakao_account && me.kakao_account.profile && me.kakao_account.profile.nickname)
      || (me.properties && me.properties.nickname) || '카카오사용자';
    return send(res, 200, { id: String(me.id), nickname });
  } catch (e) {
    return send(res, 502, { error: 'upstream_error' });
  }
};
