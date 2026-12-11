#!/usr/bin/env python3
"""js/sb.js 의 선택 로그인(카카오 · Google) 상태 전이 시험.

실제 Supabase 대신 가짜 클라이언트를 끼워서, 돌아온 주소(?code= / ?error=)와
세션 상태에 따라 SB 가 무엇을 보고하는지만 검사한다. 브라우저·네트워크는 쓰지 않는다.

준비
  pip install quickjs        (python3 -m pip install quickjs)

실행
  python3 tests/test_sb_auth.py
"""
import json
import pathlib
import re
import sys

try:
    import quickjs
except ImportError:  # pragma: no cover - 개발 환경 안내용
    sys.exit("quickjs 가 필요합니다: python3 -m pip install quickjs")

ROOT = pathlib.Path(__file__).resolve().parent.parent
SB = (ROOT / "js/sb.js").read_text(encoding="utf-8")

POLYFILL = r"""
function URLSearchParams(init){
  this._ = {};
  var s = init == null ? "" : String(init);
  if (s.charAt(0) === "?") s = s.slice(1);
  if (s) {
    s.split("&").forEach(function(pair){
      if (!pair) return;
      var i = pair.indexOf("=");
      var k = i < 0 ? pair : pair.slice(0, i);
      var v = i < 0 ? "" : pair.slice(i + 1);
      try { k = decodeURIComponent(k.replace(/\+/g, " ")); v = decodeURIComponent(v.replace(/\+/g, " ")); } catch (e) {}
      this._[k] = v;
    }, this);
  }
}
URLSearchParams.prototype.get = function(k){ return Object.prototype.hasOwnProperty.call(this._, k) ? this._[k] : null; };
URLSearchParams.prototype.set = function(k, v){ this._[k] = String(v); this._changed(); };
URLSearchParams.prototype.delete = function(k){ delete this._[k]; this._changed(); };
URLSearchParams.prototype.toString = function(){
  var self = this;
  return Object.keys(this._).map(function(k){ return encodeURIComponent(k) + "=" + encodeURIComponent(self._[k]); }).join("&");
};
URLSearchParams.prototype._changed = function(){ if (this._onchange) this._onchange(); };

function URL(u, base){
  if (base && !/^https?:/i.test(u)) {
    var m0 = String(base).match(/^(https?:\/\/[^\/?#]+)/);
    if (u.charAt(0) === "/") u = m0[1] + u;
    else u = String(base).replace(/[^\/]*$/, "") + u;
  }
  var m = String(u).match(/^(https?:\/\/[^\/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/);
  this.host = m ? m[1] : "";
  this.pathname = (m && m[2]) || "/";
  this._search = (m && m[3]) || "";
  this._hash = (m && m[4]) || "";
  var self = this;
  this.searchParams = new URLSearchParams(this._search);
  this.searchParams._onchange = function(){ self._search = this.toString() ? "?" + this.toString() : ""; };
}
Object.defineProperty(URL.prototype, "search", { get: function(){ return this._search; } });
Object.defineProperty(URL.prototype, "hash", { get: function(){ return this._hash; }, set: function(v){ this._hash = v || ""; } });
Object.defineProperty(URL.prototype, "href", { get: function(){ return this.host + this.pathname + this._search + this._hash; } });
URL.prototype.toString = function(){ return this.href; };
"""

STUBS = r"""
globalThis.window = globalThis;
globalThis.location = {
  origin: "https://battle-crossword.pages.dev",
  pathname: "/",
  get search(){ return __url.search; },
  get hash(){ return __url.hash; },
  get href(){ return __url.href; },
  assign: function(u){ __assigned.push(String(u)); __url = new URL(String(u)); },
  replace: function(u){ __replaced.push(String(u)); }
};
globalThis.history = { state: null, replaceState: function(s, t, u){ __url = new URL(String(u), __url.href); } };
globalThis.localStorage = {
  getItem: function(k){ return Object.prototype.hasOwnProperty.call(__store, k) ? __store[k] : null; },
  setItem: function(k, v){ __store[k] = String(v); },
  removeItem: function(k){ delete __store[k]; }
};
"""

CONFIG = r"""
window.BCW_CONFIG = { SUPABASE_URL: 'https://eyrkfmrlvcmfwtesszuv.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_test' };
"""


def run(store, url, cfg):
    """가짜 Supabase 클라이언트로 sb.js 를 한 번 실행하고 준비가 끝난 context 를 돌려준다."""
    ctx = quickjs.Context()
    ctx.eval(POLYFILL)
    pre = (
        "globalThis.window = globalThis;\n"
        "var __store = " + json.dumps(store) + ";\n"
        "var __url = new URL(" + json.dumps(url) + ");\n"
        "var __assigned = [];\n"
        "var __cfg = " + json.dumps(cfg) + ";\n"
        "var __saved = __cfg.session || null;\n"
        "var __calls = [];\n"
        "function __sess(user){ return { access_token:'t', refresh_token:'r', user: user }; }\n"
        "var __client = { auth: {\n"
        "  getSession: async function(){ return { data: { session: __saved ? __sess(__saved) : null }, error: null }; },\n"
        "  signInAnonymously: async function(){ __saved = { id: __cfg.anonId || 'anon-1', is_anonymous: true, identities: [] }; return { data: { session: __sess(__saved) }, error: null }; },\n"
        "  exchangeCodeForSession: async function(code){ if (__cfg.exchangeError) return { data: {}, error: __cfg.exchangeError }; __saved = __cfg.exchangeUser; return { data: { session: __sess(__saved) }, error: null }; },\n"
        "  setSession: async function(){ if (__cfg.exchangeUser) __saved = __cfg.exchangeUser; return { data: { session: __saved ? __sess(__saved) : null }, error: null }; },\n"
        "  linkIdentity: async function(o){ __calls.push({ fn: 'linkIdentity', provider: o && o.provider, redirectTo: o && o.options && o.options.redirectTo }); if (__cfg.linkError) return { data: null, error: __cfg.linkError }; return { data: { url: 'https://eyrkfmrlvcmfwtesszuv.supabase.co/auth/v1/authorize?provider=' + (o && o.provider) + '&flow_type=link_identity' }, error: null }; },\n"
        "  signInWithOAuth: async function(o){ __calls.push({ fn: 'signInWithOAuth', provider: o && o.provider, redirectTo: o && o.options && o.options.redirectTo }); if (__cfg.oauthError) return { data: null, error: __cfg.oauthError }; return { data: { url: 'https://eyrkfmrlvcmfwtesszuv.supabase.co/auth/v1/authorize?provider=' + (o && o.provider) }, error: null }; },\n"
        "  signOut: async function(){ __saved = null; return { error: null }; },\n"
        "} };\n"
        "window.supabase = { createClient: function(){ return __client; } };\n"
        "var __replaced = []; var __closed = 0; var __appListeners = {};\n"
        "if (__cfg.native) window.Capacitor = { isNativePlatform: function(){ return true; }, Plugins: {\n"
        "  Browser: { open: async function(o){ __assigned.push('browser:' + o.url); }, close: async function(){ __closed++; } },\n"
        "  App: { addListener: function(n, fn){ __appListeners[n] = fn; }, getLaunchUrl: async function(){ return { url: __cfg.launchUrl || '' }; } }\n"
        "} };\n"
    )
    ctx.eval(pre + STUBS + CONFIG + "\n" + SB)
    ctx.eval("SB.ready.then(function(){ SB.__ready = true; })")
    drain(ctx)
    return ctx


def drain(ctx, n=500):
    for _ in range(n):
        ctx.execute_pending_job()
        if ctx.eval("!!SB.__ready"):
            return


def state(ctx):
    return json.loads(
        ctx.eval(
            "(function(){ return JSON.stringify({"
            "ready: !!SB.__ready, enabled: SB.enabled, userId: SB.userId, error: SB.error,"
            "providers: SB.getLinkedProviders(), label: SB.getLinkedProviderLabel(),"
            "name: SB.getLinkedName(), linked: SB.isLinked(), kakao: SB.isKakaoLinked(),"
            "event: SB.takeAuthEvent(), url: location.href,"
            "store: JSON.parse(JSON.stringify(__store)), assigned: __assigned, calls: __calls"
            "}); })()"
        )
    )


def invoke(ctx, js, n=200):
    ctx.eval(js)
    for _ in range(n):
        ctx.execute_pending_job()
        if ctx.eval("__assigned.length > 0 || !!SB.__callDone"):
            break
    ctx.eval("SB.__callDone = false")
    return state(ctx)


FAILED = []
CHECKS = [0]


def check(name, got, want):
    CHECKS[0] += 1
    bad = {k: (v, got.get(k)) for k, v in want.items() if got.get(k) != v}
    print(("PASS " if not bad else "FAIL ") + name)
    if bad:
        FAILED.append(name)
        for k, (exp, act) in bad.items():
            print("    ", k, "expected", repr(exp), "got", repr(act))
    return not bad


def check_true(name, cond, detail=""):
    CHECKS[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def check_event(name, got, want):
    """이벤트는 want 에 적은 항목만 비교한다 (suggestNickname 은 랜덤일 수 있어 따로 본다)."""
    ev = got.get("event") or {}
    bad = {k: (v, ev.get(k)) for k, v in want.items() if ev.get(k) != v}
    CHECKS[0] += 1
    print(("PASS " if not bad else "FAIL ") + name)
    if bad:
        FAILED.append(name)
        for k, (exp, act) in bad.items():
            print("    ", k, "expected", repr(exp), "got", repr(act))
    return not bad


HOME = "https://battle-crossword.pages.dev/"
KAKAO_USER = {
    "id": "anon-1",
    "is_anonymous": False,
    "identities": [{"provider": "kakao"}],
    "user_metadata": {"name": "상훈", "email": "sanghoon@example.com"},
}
GOOGLE_USER = {
    "id": "anon-1",
    "is_anonymous": False,
    "identities": [{"provider": "google"}],
    "user_metadata": {"name": "김상훈", "email": "sanghuk7@gmail.com"},
}
BOTH_USER = {
    "id": "anon-1",
    "is_anonymous": False,
    "identities": [{"provider": "kakao"}, {"provider": "google"}],
    "user_metadata": {"name": "상훈", "email": "sanghuk7@gmail.com"},
}


def main():
    # 1) 처음 방문 — 익명 계정 하나로 그냥 시작
    ctx = run({}, HOME, {"anonId": "anon-1"})
    s = state(ctx)
    check("처음 방문 = 익명 시작", s, {"ready": True, "enabled": True, "userId": "anon-1", "linked": False, "providers": [], "name": "", "event": None})

    # 2) Google로 저장 — linkIdentity(provider: google) + 의도에 provider 저장
    s = invoke(ctx, "SB.linkOrSignInWithGoogle({ mode: 'link' })")
    intent = json.loads(s["store"].get("bcw_auth_intent") or "null")
    check_true("Google 저장 → linkIdentity(google) 로 이동", bool(s["assigned"]) and "provider=google" in s["assigned"][0] and "flow_type=link_identity" in s["assigned"][0], s["assigned"])
    check_true("의도 저장 = provider google · mode link · fromId anon-1", bool(intent) and intent.get("provider") == "google" and intent.get("mode") == "link" and intent.get("fromId") == "anon-1", intent)
    store_link_google = s["store"]

    # 3) Google에서 돌아옴 — 같은 uuid에 Google이 붙으면 linked(provider: google)
    #    이름은 Google 표시 이름(김상훈), 공개 닉네임 후보도 이메일이 아닌 그 이름
    ctx = run(store_link_google, HOME + "?code=GOODCODE", {"exchangeUser": GOOGLE_USER})
    s = state(ctx)
    check("Google 돌아와 연결 완료 = linked(google)", {k: s[k] for k in ("ready", "enabled", "userId", "linked", "providers", "name")}, {"ready": True, "enabled": True, "userId": "anon-1", "linked": True, "providers": ["google"], "name": "김상훈"})
    check_event("Google 연결 이벤트", s, {"type": "linked", "provider": "google", "nickname": "김상훈"})
    check_true("Google 자동 닉네임은 실명이 아니라 도전자XXXX", bool(re.match(r"^도전자\d{3}$", (s["event"] or {}).get("suggestNickname") or "")), s["event"])
    check_true("콜백 주소 정리 + 의도 삭제", "code=" not in s["url"] and "bcw_auth_intent" not in s["store"], (s["url"], list(s["store"].keys())))
    check_true("연결 이벤트에 이메일이 없다", "@" not in json.dumps(s["event"], ensure_ascii=False), s["event"])

    # 4) 이미 Google이 붙은 세션에서 다시 누르면 이동하지 않는다
    ctx_linked = run(store_link_google, HOME, {"session": GOOGLE_USER})
    s = state(ctx_linked)
    check("Google 연결된 세션", s, {"providers": ["google"], "label": "Google", "kakao": False})
    s = invoke(ctx_linked, "SB.linkOrSignInWithGoogle({ mode: 'link' })")
    check_true("이미 연결된 provider 는 already", not s["assigned"] and not s["calls"], (s["assigned"], s["calls"]))

    # 5) 카카오로 저장 — provider 만 다르고 같은 흐름
    ctx = run({}, HOME, {"anonId": "anon-1"})
    s = state(ctx)
    s = invoke(ctx, "SB.linkOrSignInWithKakao({ mode: 'link' })")
    intent = json.loads(s["store"].get("bcw_auth_intent") or "null")
    check_true("카카오 저장 → linkIdentity(kakao) 로 이동", bool(s["assigned"]) and "provider=kakao" in s["assigned"][0], s["assigned"])
    check_true("카카오 의도 provider = kakao", bool(intent) and intent.get("provider") == "kakao", intent)
    store_link_kakao = s["store"]

    # 6) 카카오로 돌아옴
    ctx = run(store_link_kakao, HOME + "?code=GOODCODE", {"exchangeUser": KAKAO_USER})
    s = state(ctx)
    check("카카오 돌아와 연결 완료 = linked(kakao)", s, {"userId": "anon-1", "providers": ["kakao"], "label": "카카오", "name": "상훈", "event": {"type": "linked", "provider": "kakao", "nickname": "상훈", "suggestNickname": "상훈"}})

    # 7) 이미 다른 계정에 붙은 Google — identity_already_exists = link_conflict(google)
    conflict = {"code": "identity_already_exists", "details": {"code": "identity_already_exists"}, "message": "Identity already exists"}
    ctx = run(store_link_google, HOME + "?code=CONFLICT", {"exchangeError": conflict})
    s = state(ctx)
    check("이미 연결된 Google = link_conflict(google)", s, {"enabled": True, "linked": False, "event": {"type": "link_conflict", "code": "identity_already_exists", "provider": "google"}})

    # 8) 카카오 기록 불러오기 — 다른 uuid 로 로그인되면 switched(kakao)
    other_kakao = {"id": "kakao-user-9", "is_anonymous": False, "identities": [{"provider": "kakao"}], "user_metadata": {"name": "상훈카카오"}}
    ctx = run(store_link_kakao, HOME + "?code=RESTORE", {"exchangeUser": other_kakao})
    s = state(ctx)
    check("카카오 기록 불러오기 = switched(kakao)", s, {"enabled": True, "userId": "kakao-user-9", "providers": ["kakao"], "event": {"type": "switched", "provider": "kakao", "fromId": "anon-1", "nickname": "상훈카카오", "suggestNickname": "상훈카카오"}})

    # 9) Google 기록 불러오기 — signInWithOAuth(google) 로 떠난 뒤 switched(google)
    ctx = run({}, HOME, {"anonId": "anon-1"})
    s = invoke(ctx, "SB.linkOrSignInWithGoogle({ mode: 'restore' })")
    check_true("Google 불러오기 → signInWithOAuth(google) 로 이동", bool(s["assigned"]) and "provider=google" in s["assigned"][0] and "flow_type" not in s["assigned"][0], s["assigned"])
    store_restore_google = s["store"]
    other_google = {"id": "google-user-7", "is_anonymous": False, "identities": [{"provider": "google"}], "user_metadata": {"email": "sanghuk7@gmail.com", "name": "김상훈"}}
    ctx = run(store_restore_google, HOME + "?code=RESTORE", {"exchangeUser": other_google})
    s = state(ctx)
    check("Google 기록 불러오기 = switched(google)", {k: s[k] for k in ("userId", "providers", "name")}, {"userId": "google-user-7", "providers": ["google"], "name": "김상훈"})
    check_event("Google 복원 이벤트", s, {"type": "switched", "provider": "google", "fromId": "anon-1", "nickname": "김상훈"})
    check_true("Google 복원 닉네임 후보도 도전자XXXX", bool(re.match(r"^도전자\d{3}$", (s["event"] or {}).get("suggestNickname") or "")), s["event"])

    # 10) 카카오·Google 둘 다 붙은 계정 — 배지에 둘 다
    ctx = run({}, HOME, {"session": BOTH_USER})
    s = state(ctx)
    check("두 provider 연결", s, {"providers": ["kakao", "google"], "label": "카카오 · Google", "kakao": True, "linked": True})

    # 11) 로그아웃 — 새 익명 세션이고 연결은 모두 끊긴다
    ctx = run({}, HOME, {"session": GOOGLE_USER, "anonId": "anon-2"})
    s = state(ctx)
    check("로그아웃 전 = Google 연결된 세션", s, {"userId": "anon-1", "providers": ["google"]})
    ctx.eval("SB.authSignOut()")
    for _ in range(50):
        ctx.execute_pending_job()
    s = state(ctx)
    check("로그아웃 = 새 익명 계정 · 연결 없음", s, {"enabled": True, "userId": "anon-2", "linked": False, "providers": [], "name": ""})

    # 12) 잘못된 콜백 — error 이벤트에 provider 가 실린다
    bad = {"code": "invalid_request", "message": "invalid_request"}
    ctx = run(
        {"bcw_auth_intent": json.dumps({"provider": "google", "mode": "restore", "fromId": "anon-1", "at": 9999999999999})},
        HOME + "?error=invalid_request&error_code=invalid_request",
        {"session": None, "anonId": "anon-3"},
    )
    s = state(ctx)
    check("잘못된 콜백 = error(google)", s, {"enabled": True, "userId": "anon-3", "linked": False, "event": {"type": "error", "code": "invalid_request", "provider": "google", "message": "invalid_request"}})

    # 13) 예전 카카오 전용 키(bcw_kakao_intent)도 읽는다 — 업데이트 직후 돌아온 사람
    ctx = run(
        {"bcw_kakao_intent": json.dumps({"mode": "link", "fromId": "anon-1", "at": 9999999999999})},
        HOME + "?code=GOODCODE",
        {"exchangeUser": KAKAO_USER},
    )
    s = state(ctx)
    check("예전 의도 키도 카카오 연결로 처리", s, {"userId": "anon-1", "providers": ["kakao"], "event": {"type": "linked", "provider": "kakao", "nickname": "상훈", "suggestNickname": "상훈"}})
    check_true("예전 키도 지운다", "bcw_kakao_intent" not in s["store"], list(s["store"].keys()))

    # 14) 연결이 막혀 있으면(수동 연결 꺼짐) 복원 시도로 안내
    ctx = run({}, HOME, {"anonId": "anon-1", "linkError": {"code": "manual_linking_disabled", "message": "Manual linking is disabled"}})
    s = invoke(ctx, "SB.linkOrSignInWithGoogle({ mode: 'link' })")
    check_true("연결 실패 = needRestore 안내", not s["assigned"] and "bcw_auth_intent" in s["store"])

    # 15) 로그인 창을 그냥 닫고 돌아옴 — 실패 토스트 없이 의도만 지운다
    ctx = run(
        {"bcw_auth_intent": json.dumps({"provider": "google", "mode": "link", "fromId": "anon-1", "at": 9999999999999})},
        HOME,
        {"anonId": "anon-1"},
    )
    s = state(ctx)
    check("로그인 창 닫고 돌아옴 = 이벤트 없음", s, {"enabled": True, "userId": "anon-1", "event": None})
    check_true("닫고 돌아와도 의도는 지운다", "bcw_auth_intent" not in s["store"], list(s["store"].keys()))

    # 16) Google에 이름이 없고 이메일만 있는 계정 — 공개 닉네임은 반드시 기본 랜덤
    email_only = {"id": "anon-1", "is_anonymous": False, "identities": [{"provider": "google"}],
                  "user_metadata": {"email": "sanghuk7@gmail.com"}, "email": "sanghuk7@gmail.com"}
    ctx = run(store_link_google, HOME + "?code=GOODCODE", {"exchangeUser": email_only})
    s = state(ctx)
    ev = s["event"] or {}
    check_true("이름 없는 Google = 계정 표시는 가린 이메일", s["name"] == "sa***@gmail.com", s["name"])
    check_true("이름 없는 Google = 닉네임 후보는 도전자XXX(6자)", bool(re.match(r"^도전자\d{3}$", ev.get("suggestNickname") or "")), ev)
    check_true("닉네임 후보에 이메일·앞부분이 없다", "@" not in (ev.get("suggestNickname") or "") and "sanghuk7" not in (ev.get("suggestNickname") or ""), ev)

    # 17) Google 이름이 이메일 앞부분과 같은 계정 — 그것도 공개 닉네임으로 쓰지 않는다
    local_only = {"id": "anon-1", "is_anonymous": False, "identities": [{"provider": "google"}],
                  "user_metadata": {"name": "sanghuk7", "email": "sanghuk7@gmail.com"}, "email": "sanghuk7@gmail.com"}
    ctx = run(store_link_google, HOME + "?code=GOODCODE", {"exchangeUser": local_only})
    s = state(ctx)
    ev = s["event"] or {}
    check_true("이메일 앞부분과 같은 이름 = 랜덤 닉네임", bool(re.match(r"^도전자\d{3}$", ev.get("suggestNickname") or "")), ev)
    check_true("이메일 앞부분과 같은 이름 = 계정 표시도 가림", s["name"] == "sa***@gmail.com", s["name"])

    # 18) SB.cleanNickname — 서버에 올릴 때 이메일이면 '플레이어'
    ctx = run({}, HOME, {"session": email_only})
    check_true(
        "cleanNickname: 이메일·앞부분은 플레이어",
        ctx.eval("[SB.cleanNickname('a@b.com'), SB.cleanNickname('sanghuk7'), SB.cleanNickname('상훈'), SB.cleanNickname('')].join('|')") == "플레이어|플레이어|상훈|플레이어",
        ctx.eval("[SB.cleanNickname('a@b.com'), SB.cleanNickname('sanghuk7'), SB.cleanNickname('상훈'), SB.cleanNickname('')].join('|')"),
    )

    # 18-2) 닉네임 금칙어: 멀쩡한 낱말 속 짧은 말은 통과, 금칙어 자체·변형은 막음
    ok_names = ["토토로", "시바견", "대마왕", "한남자", "새끼고양이", "호로록", "자위대", "대마도", "장애인복지",
                "죽어도좋아", "졸라맨", "method", "peacock", "dickens", "essex", "badminton", "weedle", "상훈", "도전자1234"]
    bad_names = ["씨발", "시1발", "ㅋ씨.발", "병신123", "개새끼", "마약왕", "필로폰", "야동", "porn", "f.u.c.k",
                 "시바", "대마12", "새끼", "sex", "admin", "운영자", "관리자1", "토토", "꺼져"]
    got_ok = json.loads(ctx.eval("JSON.stringify(" + json.dumps(ok_names, ensure_ascii=False) + ".filter(function(n){return SB.isBadNickname(n);}))"))
    got_bad = json.loads(ctx.eval("JSON.stringify(" + json.dumps(bad_names, ensure_ascii=False) + ".filter(function(n){return !SB.isBadNickname(n);}))"))
    check_true("금칙어: 멀쩡한 닉네임은 통과", got_ok == [], got_ok)
    check_true("금칙어: 욕설·마약·음란·사칭은 막음", got_bad == [], got_bad)
    rules = json.loads(ctx.eval(
        "JSON.stringify([SB.validateNickname('나').code, SB.validateNickname('아홉글자닉네임이다').code,"
        " SB.validateNickname('상훈!').code, SB.validateNickname('시바').code, SB.validateNickname('상훈7').ok])"
    ))
    check_true("닉네임 규칙: 길이·글자·금칙어", rules == ["length", "length", "chars", "profanity", True], rules)
    fits = json.loads(ctx.eval(
        "JSON.stringify([SB.fitNickname('김 상훈'), SB.fitNickname('Kim_99'), SB.fitNickname('상훈🙂'), SB.fitNickname('나'), SB.fitNickname('씨 발')])"
    ))
    check_true("예전 닉네임 다듬기", fits == ["김상훈", "Kim99", "상훈", "", ""], fits)

    # 18-3) 안드로이드 앱: 로그인은 Custom Tab + 딥링크로 돌아온다
    NATIVE = "io.github.note99999.battlecrossword://auth-callback"
    targets = json.loads(ctx.eval(
        "JSON.stringify([SB.nativeCallbackTarget('" + NATIVE + "?code=abc', 'https://localhost'),"
        " SB.nativeCallbackTarget('" + NATIVE + "/?code=abc&state=1', 'https://localhost'),"
        " SB.nativeCallbackTarget('" + NATIVE + "#access_token=a&refresh_token=b', 'https://localhost'),"
        " SB.nativeCallbackTarget('" + NATIVE + "?error=access_denied&error_description=x', 'https://localhost'),"
        " SB.nativeCallbackTarget('" + NATIVE + "', 'https://localhost'),"
        " SB.nativeCallbackTarget('https://evil.example/?code=abc', 'https://localhost'),"
        " SB.nativeCallbackTarget('" + NATIVE + "x?code=abc', 'https://localhost'),"
        " SB.nativeCallbackTarget('" + NATIVE + "?foo=1', 'https://localhost')])"
    ))
    check_true(
        "딥링크 → 앱 화면 주소(code·token·error만, 남의 주소는 무시)",
        targets == ["https://localhost/?code=abc", "https://localhost/?code=abc&state=1",
                    "https://localhost/#access_token=a&refresh_token=b",
                    "https://localhost/?error=access_denied&error_description=x", "", "", "", ""],
        targets,
    )
    web = invoke(run({}, HOME, {"anonId": "anon-w"}), "SB.linkOrSignInWithKakao({ mode: 'link' })")
    check_true("웹: 돌아올 주소 = 지금 페이지", web["calls"][-1].get("redirectTo") == "https://battle-crossword.pages.dev/", web["calls"])
    nctx = run({}, "https://localhost/", {"anonId": "anon-n", "native": True})
    ns = invoke(nctx, "SB.linkOrSignInWithKakao({ mode: 'link' })")
    check_true("앱: 돌아올 주소 = 딥링크", ns["calls"][-1].get("redirectTo") == NATIVE, ns["calls"])
    check_true("앱: 로그인 페이지는 Custom Tab(Browser.open)", len(ns["assigned"]) == 1 and ns["assigned"][0].startswith("browser:https://"), ns["assigned"])
    ns = invoke(nctx, "SB.linkOrSignInWithGoogle({ mode: 'restore' })")
    check_true("앱: 기록 불러오기도 딥링크", ns["calls"][-1].get("fn") == "signInWithOAuth" and ns["calls"][-1].get("redirectTo") == NATIVE, ns["calls"])
    nctx.eval("location.origin = 'https://localhost'")
    nctx.eval("__appListeners.appUrlOpen({ url: '" + NATIVE + "?code=xyz' })")
    nctx.eval("__appListeners.appUrlOpen({ url: '" + NATIVE + "?code=xyz' })")
    nctx.eval("__appListeners.appUrlOpen({ url: 'https://other.example/?code=1' })")
    got = json.loads(nctx.eval("JSON.stringify({ replaced: __replaced, closed: __closed })"))
    check_true("앱: 딥링크로 열리면 Custom Tab 닫고 결과 붙여 다시 열기(한 번만)",
               got == {"replaced": ["https://localhost/?code=xyz"], "closed": 1}, got)
    cold = run({}, "https://localhost/", {"anonId": "anon-c", "native": True, "launchUrl": NATIVE + "?code=cold"})
    got = json.loads(cold.eval("JSON.stringify(__replaced)"))
    check_true("앱: 꺼져 있다가 딥링크로 켜져도 처리(getLaunchUrl)", len(got) == 1 and got[0].endswith("/?code=cold"), got)

    # 19) 계정 복원 후 서버 조회 결과에 따른 처리 (js/app.js bootCloud 가 쓰는 표)
    plans = ctx.eval(
        "JSON.stringify(["
        " SB.syncPlan({ok:false, row:null, switched:true, localEmpty:false}),"
        " SB.syncPlan({ok:false, row:null, switched:false, localEmpty:false}),"
        " SB.syncPlan({ok:true, row:null, switched:true, localEmpty:false}),"
        " SB.syncPlan({ok:true, row:{rp:900, wins:2}, switched:true, localEmpty:false}),"
        " SB.syncPlan({ok:true, row:{rp:900, wins:2}, switched:false, localEmpty:true}),"
        " SB.syncPlan({ok:true, row:{rp:900, wins:2}, switched:false, localEmpty:false}),"
        " SB.syncPlan({ok:true, row:{rp:0, wins:0}, switched:false, localEmpty:true})"
        "])"
    )
    got = json.loads(plans)
    check_true(
        "syncPlan: 실패는 error (로컬 보존)",
        got[0] == "error" and got[1] == "error",
        got,
    )
    check_true("syncPlan: 계정 전환 처리", got[2] == "reset" and got[3] == "switch", got)
    check_true("syncPlan: 새 기기·평소", got[4] == "adopt" and got[5] == "upload" and got[6] == "upload", got)

    print("\n" + ("전체 통과 ({}개 항목)".format(CHECKS[0]) if not FAILED else "실패 {}건: {}".format(len(FAILED), ", ".join(FAILED))))
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())
