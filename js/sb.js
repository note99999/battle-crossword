// ============================================================
//  Supabase 연결 — 익명 로그인 · 프로필/전적 저장 · 랭킹 조회
//                     + 선택 로그인(카카오 · Google) 기록 저장/복원
//
//  · 앱을 열면 저장된 세션을 먼저 보고, 없으면 익명 계정을 새로 만든다.
//    (닉네임·이메일 없이 기기마다 하나의 익명 uuid. Supabase Auth의
//     "Allow anonymous sign-ins"가 켜져 있어야 한다)
//  · localStorage(bcw_profile · bcw_record)가 이 기기의 원본이고,
//    DB profiles/matches는 그 사본이자 모두가 함께 보는 랭킹판이다.
//  · 로그인은 선택이다. 익명 계정에 카카오나 Google을 연결하면(linkIdentity)
//    지금 기기의 RP·전적이 그대로 그 계정에 남고, 다른 기기에서 저장해 둔
//    같은 계정으로 로그인하면(signInWithOAuth) 그 기록을 불러온다.
//    두 provider는 provider 이름만 다르고 흐름이 같아 한 함수(linkOrSignInWith)로 처리한다.
//  · config.js의 SUPABASE_URL / SUPABASE_ANON_KEY가 비었거나 SDK·네트워크가
//    없으면 조용히 꺼진 채로 게임은 그대로 돈다(SB.enabled = false).
// ============================================================
(function () {
  "use strict";

  const cfg = window.BCW_CONFIG || {};
  const SB_URL = String(cfg.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const KEY = String(cfg.SUPABASE_ANON_KEY || "").trim();
  const T_PROFILE = "profiles";
  const PROFILE_COLS = "id,nickname,avatar_id,rp,wins,losses,draws,best_score";

  // 로그인 왕복은 같은 탭에서 이어지므로, 떠나기 전에 "무엇을 하려 했는지"를 남겨 둔다
  const INTENT_KEY = "bcw_auth_intent";
  const LEGACY_INTENT_KEY = "bcw_kakao_intent"; // 카카오 전용이던 시절의 이름 (읽기만 한다)
  const INTENT_TTL = 10 * 60 * 1000; // 10분 안에 돌아오지 않으면 예전 시도로 본다

  // 로그인 provider 두 가지 — sb.js 안에서는 이름만 다르고 흐름은 같다
  const PROVIDERS = ["kakao", "google"];
  const PROVIDER_LABEL = { kakao: "카카오", google: "Google" };
  const asProvider = (p) => (String(p || "").toLowerCase() === "google" ? "google" : "kakao");
  const providerLabel = (p) => PROVIDER_LABEL[asProvider(p)];

  const toInt = (v) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const lsGet = (k) => {
    try {
      return window.localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  };
  const lsSet = (k, v) => {
    try {
      window.localStorage.setItem(k, v);
    } catch (e) {}
  };
  const lsDel = (k) => {
    try {
      window.localStorage.removeItem(k);
    } catch (e) {}
  };

  // provider 회원번호(provider_id)와 그 계정이 준 이름(닉네임/이메일)만 쓴다
  const hasProvider = (user, provider) =>
    !!(user && Array.isArray(user.identities) && user.identities.some((i) => i && i.provider === provider));
  const linkedProvidersOf = (user) => PROVIDERS.filter((p) => hasProvider(user, p));
  const isAnon = (user) => !!user && user.is_anonymous === true;
  const metaName = (user) => {
    const m = (user && user.user_metadata) || {};
    return String(m.name || m.nickname || m.user_name || m.preferred_username || m.full_name || "").trim();
  };
  const metaEmail = (user) => {
    const m = (user && user.user_metadata) || {};
    return String(m.email || (user && user.email) || "").trim();
  };

  // ---------- 이름 정리 (이메일은 공개 닉네임으로 쓰지 않는다) ----------
  // 소셜 로그인 뒤 닉네임을 자동으로 채우면 Google은 이메일 주소가 들어오기 쉽다.
  // 이메일·이메일 앞부분(@ 앞)은 공개 닉네임(점수판·대기실·랭킹)에 절대 쓰지 않는다.
  const EMAIL_RE = /[^\s@]+@[^\s@]+/;
  const cleanName = (v) =>
    String(v == null ? "" : v)
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const emailLocalOf = (user) => {
    const mail = cleanName(metaEmail(user));
    const at = mail.indexOf("@");
    return at > 0 ? mail.slice(0, at) : "";
  };
  // 이메일 자체이거나, 이 계정 이메일의 @ 앞부분과 같은 값인가
  const isEmailLike = (v, user) => {
    const s = cleanName(v);
    if (!s) return false;
    if (s.indexOf("@") >= 0 || EMAIL_RE.test(s)) return true;
    const local = emailLocalOf(user);
    return !!local && s.toLowerCase() === local.toLowerCase();
  };
  // 본인 화면에만 보이는 이메일은 앞 두 글자만 남기고 가린다 (예: sa***@gmail.com)
  const maskEmail = (mail) => {
    const m = cleanName(mail);
    const at = m.indexOf("@");
    if (at <= 0) return "";
    const local = m.slice(0, at);
    return local.slice(0, Math.min(2, local.length)) + "***" + m.slice(at);
  };
  // 화면에 보여 줄 계정 이름: 카카오는 닉네임, Google은 가린 이메일 (본인 화면 전용)
  const displayName = (user) => {
    const name = cleanName(metaName(user));
    if (name && !isEmailLike(name, user)) return name.slice(0, 12);
    const masked = maskEmail(metaEmail(user));
    if (masked) return masked.slice(0, 40);
    return cleanName(metaName(user)).slice(0, 12);
  };
  // 자동으로 채울 공개 닉네임 후보.
  //  · 카카오 닉네임처럼 공개용으로 스스로 정해 둔 이름만 쓴다 (카카오 닉네임은 원래 공개되는 이름이다)
  //  · Google 이름은 계정 주인의 실명일 수 있어 공개 점수판·랭킹에 자동으로 올리지 않는다
  //  · 이메일·이메일 앞부분은 절대 쓰지 않고, 쓸 이름이 없으면 기본 랜덤 닉네임(도전자123)
  //  6자 제한(2~6자)에 맞춰 "도전자" + 숫자 3자리 = 6자 (예: 도전자123)
  const randomNickname = () => "도전자" + String(100 + Math.floor(Math.random() * 900));
  const suggestNicknameFor = (user) => {
    if (hasProvider(user, "kakao")) {
      // 카카오 닉네임의 띄어쓰기·이모지·기호는 빼고(김 상훈 → 김상훈) 닉네임 규칙에 맞을 때만 쓴다
      const name = cleanName(metaName(user));
      if (name && !isEmailLike(name, user)) {
        const fit = name.replace(/[^가-힣a-zA-Z0-9]/g, "").slice(0, NICK_MAX);
        if (validateNickname(fit, false).ok) return fit;
      }
    }
    return randomNickname();
  };

  // 인증 에러에서 코드만 뽑는다 (supabase-js는 error.code / error.details.code 둘 다 쓴다)
  const errCode = (e) => {
    if (!e) return "";
    const d = e.details && typeof e.details === "object" ? e.details : {};
    return String(e.code || e.error_code || d.code || d.error_code || "").trim();
  };
  const errText = (e) => String((e && (e.message || e.error_description || e.msg)) || "").trim();

  // 돌아온 주소에서 OAuth 결과를 읽고 지운다 (?code=... / #access_token=... / ?error=...)
  function readCallback() {
    const out = { code: "", error: "", errorCode: "", errorDescription: "", accessToken: "", refreshToken: "" };
    try {
      const q = new URLSearchParams(location.search);
      const h = new URLSearchParams(String(location.hash || "").replace(/^#/, ""));
      out.code = q.get("code") || "";
      out.error = q.get("error") || h.get("error") || "";
      out.errorCode = q.get("error_code") || h.get("error_code") || "";
      out.errorDescription = q.get("error_description") || h.get("error_description") || "";
      out.accessToken = h.get("access_token") || "";
      out.refreshToken = h.get("refresh_token") || "";
    } catch (e) {}
    return out;
  }
  function clearCallback() {
    try {
      const url = new URL(location.href);
      ["code", "error", "error_code", "error_description", "state"].forEach((k) => url.searchParams.delete(k));
      url.hash = "";
      const next = url.pathname + (url.search ? url.search : "");
      history.replaceState(history.state, "", next);
    } catch (e) {}
  }

  const readIntent = () => {
    const raw = lsGet(INTENT_KEY) || lsGet(LEGACY_INTENT_KEY);
    if (!raw) return null;
    try {
      const v = JSON.parse(raw);
      if (!v || typeof v !== "object" || !v.at) return null;
      if (Date.now() - Number(v.at) > INTENT_TTL) return null;
      v.provider = asProvider(v.provider);
      return v;
    } catch (e) {
      return null;
    }
  };
  const clearIntent = () => {
    lsDel(INTENT_KEY);
    lsDel(LEGACY_INTENT_KEY);
  };

  const SB = {
    enabled: false,
    client: null,
    userId: null,
    error: "",
    ready: null, // Promise<boolean> — 준비되면 true, 못 붙으면 false (reject 하지 않는다)
    // 로그인 상태 (카카오 · Google)
    authUser: null, // 지금 세션의 user 객체
    linkedProviders: [], // 연결된 provider 목록 — [] / ["kakao"] / ["google"] / ["kakao","google"]
    linkedName: "", // 연결된 계정의 닉네임 또는 이메일 (화면 표시용)
    kakaoLinked: false, // (예전 이름) 카카오가 연결돼 있나
    kakaoNickname: "", // (예전 이름) 카카오 닉네임
    authEvent: null, // 돌아온 뒤 한 번만 소비하는 결과 { type: ... }
  };
  window.SB = SB;

  // ---------- 안드로이드 앱(Capacitor) 로그인: 외부 브라우저 + 딥링크 ----------
  // 앱 화면 주소는 https://localhost 라서 웹처럼 돌아올 주소로 쓸 수 없고, Google은 앱 속 웹 화면 로그인을 막는다.
  // 그래서 앱에서는 로그인 페이지를 Custom Tab(@capacitor/browser)으로 열고, 끝나면 이 주소로 앱이 다시 열리게 한다.
  //   · Supabase 대시보드 → Authentication → URL Configuration → Redirect URLs 에 이 주소가 있어야 한다
  //   · android/app/src/main/AndroidManifest.xml 의 intent-filter 는 tools/patch_android.py 가 넣는다
  const NATIVE_AUTH_URL = "io.github.note99999.battlecrossword://auth-callback";
  const NATIVE_CB_KEY = "bcw_native_auth_cb";
  const capPlugins = () => (window.Capacitor && window.Capacitor.Plugins) || {};
  const isNativeApp = () =>
    !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
  // 딥링크 주소 → 앱 화면에서 다시 열 주소. 돌아온 결과(?code= / #access_token= / ?error=)만 붙여서
  // 웹과 똑같이 readCallback() 이 처리하게 한다. 우리 딥링크가 아니거나 붙일 게 없으면 ""
  const nativeCallbackTarget = (url, origin) => {
    const s = String(url || "");
    if (s.toLowerCase().indexOf(NATIVE_AUTH_URL) !== 0) return "";
    let rest = s.slice(NATIVE_AUTH_URL.length);
    if (rest.charAt(0) === "/") rest = rest.slice(1);
    if (!rest || (rest.charAt(0) !== "?" && rest.charAt(0) !== "#")) return "";
    if (!/(^|[?#&])(code|error|access_token)=/.test(rest)) return "";
    return String(origin || "") + "/" + rest;
  };
  SB.NATIVE_AUTH_URL = NATIVE_AUTH_URL;
  SB.nativeCallbackTarget = nativeCallbackTarget;
  SB.isNativeApp = isNativeApp;
  // 로그인 페이지 열기: 앱이면 Custom Tab, 웹이면 이 창에서 이동
  async function openAuthUrl(url) {
    const Browser = capPlugins().Browser;
    if (isNativeApp() && Browser && typeof Browser.open === "function") {
      try {
        await Browser.open({ url });
        return;
      } catch (e) {}
    }
    location.assign(url);
  }
  // 딥링크로 앱이 열리면: Custom Tab 을 닫고, 결과를 붙인 주소로 앱 화면을 다시 연다.
  // 같은 딥링크를 두 번 처리하지 않게(앱 재시작·이벤트 중복) 마지막으로 처리한 주소를 기억한다
  function handleNativeAuthUrl(url) {
    const target = nativeCallbackTarget(url, location.origin);
    if (!target) return;
    if (lsGet(NATIVE_CB_KEY) === String(url)) return;
    lsSet(NATIVE_CB_KEY, String(url));
    const Browser = capPlugins().Browser;
    if (Browser && typeof Browser.close === "function") {
      try {
        Browser.close().catch(() => {});
      } catch (e) {}
    }
    location.replace(target);
  }
  if (isNativeApp()) {
    const App = capPlugins().App;
    if (App && typeof App.addListener === "function") {
      App.addListener("appUrlOpen", (ev) => handleNativeAuthUrl(ev && ev.url));
      // 브라우저에 가 있는 동안 앱이 꺼졌다가 딥링크로 새로 켜진 경우
      if (typeof App.getLaunchUrl === "function") {
        App.getLaunchUrl()
          .then((r) => handleNativeAuthUrl(r && r.url))
          .catch(() => {});
      }
    }
  }


  // ---------- 로그인 상태 헬퍼 ----------
  SB.getAuthUser = () => SB.authUser;
  SB.isAnonymous = () => isAnon(SB.authUser);
  SB.isLinked = () => SB.linkedProviders.length > 0;
  SB.isLinkedWith = (provider) => SB.linkedProviders.indexOf(asProvider(provider)) >= 0;
  SB.getLinkedProviders = () => SB.linkedProviders.slice();
  // "카카오" / "Google" / "카카오 · Google"
  SB.getLinkedProviderLabel = () => SB.linkedProviders.map(providerLabel).join(" · ");
  SB.getLinkedName = () => SB.linkedName || "";
  SB.isKakaoLinked = () => !!SB.kakaoLinked;
  SB.getKakaoNickname = () => SB.kakaoNickname || "";
  // 이름 도우미 (js/app.js 가 닉네임 입력·자동 설정에 함께 쓴다)
  // 닉네임 정책: 2~6자(4인 점수판에서도 안 잘리는 길이), 완성형 한글·영문·숫자만 허용 + 마약·음란·욕설·혐오·사칭·도박 금칙어 차단
  const NICK_MIN = 2;
  const NICK_MAX = 6;
  const NICK_ALLOWED_RE = /^[가-힣a-zA-Z0-9]+$/;
  // 금칙어는 두 종류로 나눈다.
  //  · BAD_NICK_PARTS : 다른 낱말 안에 거의 안 나오는 말 → 닉네임 어디에 들어 있어도 막는다
  //  · BAD_NICK_WHOLE : 짧아서 멀쩡한 낱말 안에도 나오는 말(시바견·대마왕·토토로·졸라맨·method…)
  //                     → 숫자를 뺀 닉네임 전체가 그 말일 때만 막는다 ("시바", "대마12", "sex" 는 막힘)
  const BAD_NICK_PARTS = [
    // 마약·불법약물
    "마약", "필로폰", "히로뽕", "대마초", "대마흡연", "코카인", "헤로인", "엑스터시", "펜타닐", "케타민",
    "메스암페타민", "뽕쟁이", "마리화나", "졸피뎀", "프로포폴", "cocaine", "heroin",
    // 음란·성적
    "야동", "포르노", "섹스", "음란", "보지", "자지", "꼬추", "성폭행", "강간", "몰카", "섹파", "원나잇",
    "조건만남", "창녀", "창남", "매춘", "성매매", "19금", "porn", "fuck", "pussy", "hentai",
    // 욕설·혐오·범죄
    "시발", "씨발", "씨팔", "시팔", "씨바", "개새끼", "씹새끼", "미친새끼", "병신", "빙신", "지랄", "미친놈",
    "미친년", "존나", "좆", "엿먹어", "자살", "살인", "느금마", "니애미", "김치녀", "틀딱", "정신병자",
    "후레자식", "개년", "개놈", "썅", "쌍년", "쌍놈", "bitch", "asshole", "bastard", "nigger", "faggot",
    "retard", "whore",
    // 사칭·도박
    "운영자", "관리자", "어드민", "운영진", "개발자", "카지노", "바카라", "도박", "홀덤",
  ];
  const BAD_NICK_WHOLE = [
    "대마", "야바", "작대기", "아편", "자위", "야사", "걸레", "유두", "새끼", "시바", "졸라", "꺼져", "죽어",
    "애미", "애비", "한남", "장애인", "호로", "토토", "슬롯",
    "drug", "meth", "weed", "sex", "dick", "cock", "boob", "nude", "slut", "shit", "admin",
  ];
  function isBadNickname(v) {
    const raw = cleanName(v).toLowerCase();
    if (!raw) return false;
    // 공백·특수문자 제거본 + 한글만·영문만 남긴 것("마1약", "시.발", "s3x" 같은 우회 차단)
    const compact = raw.replace(/[^가-힣a-z0-9]/g, "");
    const koOnly = raw.replace(/[^가-힣]/g, "");
    const enOnly = raw.replace(/[^a-z]/g, "");
    const forms = [compact, koOnly, enOnly].filter(Boolean);
    if (BAD_NICK_PARTS.some((w) => forms.some((f) => f.indexOf(w) >= 0))) return true;
    const whole = [compact.replace(/[0-9]/g, ""), koOnly, enOnly].filter(Boolean);
    return BAD_NICK_WHOLE.some((w) => whole.indexOf(w) >= 0);
  }
  function validateNickname(v, allowEmpty = false) {
    const s = cleanName(v);
    if (!s) return allowEmpty ? { ok: true, name: "" } : { ok: false, code: "empty", reason: "닉네임을 적어 주세요" };
    if (isEmailLike(s, SB.authUser)) return { ok: false, code: "email", reason: "닉네임에는 이메일 주소를 쓸 수 없어요" };
    if (s.length < NICK_MIN || s.length > NICK_MAX) {
      return { ok: false, code: "length", reason: `닉네임은 ${NICK_MIN}~${NICK_MAX}자로 입력해 주세요` };
    }
    if (!NICK_ALLOWED_RE.test(s)) {
      return { ok: false, code: "chars", reason: "닉네임은 한글·영문·숫자만 사용할 수 있어요" };
    }
    if (isBadNickname(s)) {
      return { ok: false, code: "profanity", reason: "사용할 수 없는 단어가 포함된 닉네임이에요" };
    }
    return { ok: true, name: s };
  }

  SB.isEmailLike = (v) => isEmailLike(v, SB.authUser);
  SB.isBadNickname = isBadNickname;
  // 예전에 저장된 닉네임을 새 규칙에 맞게 다듬는다: 띄어쓰기·기호 빼고 6자까지. 그래도 안 맞으면 "" (금칙어는 다듬지 않는다)
  SB.fitNickname = (v) => {
    // 이메일은 6자로 잘라도 이메일 앞부분이 닉네임으로 남으므로 다듬지 않는다
    if (isEmailLike(cleanName(v), SB.authUser)) return "";
    const fit = cleanName(v).replace(/[^가-힣a-zA-Z0-9]/g, "").slice(0, NICK_MAX);
    return validateNickname(fit, false).ok ? fit : "";
  };
  SB.validateNickname = validateNickname;
  SB.randomNickname = () => randomNickname();
  SB.suggestNickname = () => suggestNicknameFor(SB.authUser);
  // 서버에 저장해도 되는 닉네임인가 — 이메일·금칙어·규칙 위반이면 '플레이어'로 바꿔 공개판에 남기지 않는다
  SB.cleanNickname = (v) => {
    // 자르기 전에 이메일인지 본다 ("sanghuk7@…"을 6자로 자르면 "sanghu"가 되어 검사를 빠져나간다)
    const full = cleanName(v);
    if (isEmailLike(full, SB.authUser)) return "플레이어";
    const s = full.slice(0, NICK_MAX);
    const res = validateNickname(s, false);
    return res.ok ? res.name : "플레이어";
  };
  // 돌아온 결과는 한 번만 꺼내 쓴다 (새로고침해도 다시 뜨지 않게)
  SB.takeAuthEvent = () => {
    const ev = SB.authEvent;
    SB.authEvent = null;
    return ev || null;
  };

  function applyUser(user) {
    SB.authUser = user || null;
    SB.userId = (user && user.id) || null;
    SB.linkedProviders = linkedProvidersOf(user);
    SB.linkedName = SB.linkedProviders.length ? displayName(user) : "";
    SB.kakaoLinked = SB.linkedProviders.indexOf("kakao") >= 0;
    SB.kakaoNickname = SB.kakaoLinked ? metaName(user).slice(0, 12) : "";
  }

  async function connect() {
    if (!SB_URL || !KEY) {
      SB.error = "no-config";
      return false;
    }
    const lib = window.supabase;
    if (!lib || typeof lib.createClient !== "function") {
      SB.error = "no-sdk";
      return false;
    }
    const client = lib.createClient(SB_URL, KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // 콜백(?code=)은 아래에서 직접 처리한다. SDK가 몰래 처리하면 실패 이유를 못 보여 준다
        detectSessionInUrl: false,
        flowType: "pkce",
      },
    });
    SB.client = client;

    // 1) 카카오에서 돌아온 주소면 세션을 먼저 만든다
    const cb = readCallback();
    let cbError = null;
    const returned = !!(cb.code || cb.error || cb.accessToken);
    if (returned) {
      try {
        if (cb.code) {
          const res = await client.auth.exchangeCodeForSession(cb.code);
          if (res && res.error) cbError = res.error;
        } else if (cb.accessToken && cb.refreshToken) {
          const res = await client.auth.setSession({ access_token: cb.accessToken, refresh_token: cb.refreshToken });
          if (res && res.error) cbError = res.error;
        } else if (cb.error) {
          cbError = { code: cb.errorCode || cb.error, message: cb.errorDescription || cb.error };
        }
      } catch (e) {
        cbError = e;
      }
      clearCallback();
    }

    // 2) 세션이 있으면 그대로, 없으면 익명 계정으로 (로그인 없이도 게임은 늘 돈다)
    let session = null;
    try {
      const got = await client.auth.getSession();
      session = (got && got.data && got.data.session) || null;
    } catch (e) {
      session = null;
    }
    if (!session) {
      try {
        const { data, error } = await client.auth.signInAnonymously();
        if (error) throw error;
        session = (data && data.session) || null;
      } catch (e) {
        SB.error = "anon-failed: " + String((e && e.message) || e);
        SB.client = null;
        return false;
      }
    }
    const user = session && session.user;
    if (!user || !user.id) {
      SB.error = "no-user";
      SB.client = null;
      return false;
    }
    applyUser(user);
    SB.enabled = true;

    // 3) 떠나기 전에 남긴 의도와 맞춰 무슨 일이 있었는지 정리
    const intent = readIntent();
    if (returned) {
      SB.authEvent = describeEvent(intent, cbError, user);
      clearIntent();
    } else if (intent) {
      // ?code= 없이 그냥 돌아왔다 = 로그인 창을 닫은 것. 실패로 알리지 않고 의도만 지운다
      clearIntent();
    }
    return true;
  }

  function describeEvent(intent, error, user) {
    // 어느 provider로 돌아왔는지: 남겨 둔 의도가 우선, 없으면 지금 계정에 붙은 것
    const provider = intent && intent.provider ? asProvider(intent.provider) : linkedProvidersOf(user)[0] || "kakao";
    const label = providerLabel(provider);
    if (error) {
      const code = errCode(error);
      if (code === "identity_already_exists") return { type: "link_conflict", code, provider };
      return { type: "error", code, provider, message: errText(error) };
    }
    if (!hasProvider(user, provider)) {
      return { type: "error", code: "no-" + provider, provider, message: label + " 연결을 확인하지 못했어요" };
    }
    // 연결(link)은 같은 계정에 붙으므로 uuid가 그대로다. uuid가 바뀌었으면 다른 계정으로 로그인된 것
    // nickname = 계정 표시용(가린 이메일·카카오 닉네임), suggestNickname = 공개 닉네임 후보(이메일 제외)
    const nickname = displayName(user).slice(0, 40);
    const suggested = suggestNicknameFor(user);
    if (intent && intent.fromId && user.id === intent.fromId) {
      return { type: "linked", provider, nickname, suggestNickname: suggested };
    }
    return { type: "switched", provider, fromId: (intent && intent.fromId) || null, nickname, suggestNickname: suggested };
  }

  SB.ready = connect().catch((e) => {
    SB.error = "connect: " + String((e && e.message) || e);
    SB.client = null;
    SB.enabled = false;
    return false;
  });

  // 준비된 뒤에 할 일 (이미 준비됐으면 바로)
  SB.whenReady = (fn) => {
    const run = () => {
      if (!SB.enabled || !SB.client) return null;
      try {
        return fn(SB);
      } catch (e) {
        return null;
      }
    };
    return SB.ready.then(run);
  };

  // ---------- 선택 로그인 (카카오 · Google) ----------
  //  mode "link"    : 지금 익명 계정에 그 provider를 붙인다 (이 기기의 RP·전적이 그대로 저장됨)
  //  mode "restore" : 이미 저장해 둔 그 계정으로 로그인해 그 기록을 불러온다
  SB.linkOrSignInWith = async (opts) => {
    const provider = asProvider(opts && opts.provider);
    const mode = opts && opts.mode === "restore" ? "restore" : "link";
    // 앱이면 딥링크로 돌아오고, 웹이면 지금 페이지로 돌아온다
    const redirectTo = (opts && opts.redirectTo) || (isNativeApp() ? NATIVE_AUTH_URL : location.origin + location.pathname);
    const client = SB.client;
    if (!client || !SB.enabled) return { ok: false, provider, error: "not-ready", message: "온라인 연결을 준비하지 못했어요" };
    if (SB.isLinkedWith(provider)) return { ok: true, provider, already: true };

    lsSet(INTENT_KEY, JSON.stringify({ provider, mode, fromId: SB.userId || null, at: Date.now() }));

    if (mode === "link" && SB.userId) {
      try {
        const { data, error } = await client.auth.linkIdentity({
          provider,
          options: { redirectTo, skipBrowserRedirect: true },
        });
        if (!error && data && data.url) {
          await openAuthUrl(data.url);
          return { ok: true, provider, redirecting: true };
        }
        const code = errCode(error);
        if (code === "identity_already_exists") return { ok: false, provider, error: code, needRestore: true };
        // 연결이 막혀 있으면(수동 연결 꺼짐 등) 로그인 방식으로 한 번 더 시도할 수 있게 알린다
        return { ok: false, provider, error: code || "link-failed", message: errText(error), needRestore: true };
      } catch (e) {
        return { ok: false, provider, error: errCode(e) || "link-failed", message: errText(e), needRestore: true };
      }
    }

    try {
      const { data, error } = await client.auth.signInWithOAuth({
        provider,
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (!error && data && data.url) {
        await openAuthUrl(data.url);
        return { ok: true, provider, redirecting: true };
      }
      clearIntent();
      return { ok: false, provider, error: errCode(error) || "oauth-failed", message: errText(error) };
    } catch (e) {
      clearIntent();
      return { ok: false, provider, error: errCode(e) || "oauth-failed", message: errText(e) };
    }
  };
  // 부르는 쪽이 읽기 쉬운 이름 (둘 다 같은 함수)
  SB.linkOrSignInWithKakao = (opts) => SB.linkOrSignInWith(Object.assign({}, opts, { provider: "kakao" }));
  SB.linkOrSignInWithGoogle = (opts) => SB.linkOrSignInWith(Object.assign({}, opts, { provider: "google" }));

  // 로그아웃: 그 계정의 기록은 서버에 그대로 두고, 이 기기는 새 익명 계정으로 돌아간다
  // (카카오·Google 중 하나만 연결돼 있어도 세션은 하나이므로 로그아웃도 하나다)
  SB.authSignOut = async () => {
    const client = SB.client;
    if (!client) return { ok: false };
    try {
      await client.auth.signOut();
    } catch (e) {
      try {
        await client.auth.signOut({ scope: "local" });
      } catch (e2) {}
    }
    let session = null;
    try {
      const { data, error } = await client.auth.signInAnonymously();
      if (error) throw error;
      session = (data && data.session) || null;
    } catch (e) {
      session = null;
    }
    applyUser((session && session.user) || null);
    SB.enabled = !!SB.userId;
    return { ok: !!SB.userId };
  };
  SB.kakaoSignOut = SB.authSignOut; // (예전 이름)

  // 네트워크가 잠깐 끊긴 경우를 한 번 더 시도하기 위한 도우미 (submit_match 재시도와 같은 규칙)
  const RETRY_MS = 500;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const transientError = (e) => {
    if (!e) return false;
    const code = String(e.code || "");
    if (!code) return true; // fetch 실패·타임아웃은 code가 없다
    return code.startsWith("5") || code === "PGRST000" || /fetch|network|timeout|abort/i.test(String(e.message || ""));
  };

  // 내 프로필 조회 — 성공/실패를 구분해서 돌려준다.
  //   { ok: true,  row }     서버가 답했다 (row 가 null 이면 이 계정은 아직 기록이 없다)
  //   { ok: false, error }   서버가 답하지 못했다 (네트워크·권한·SDK)
  // 실패를 "기록 없음"으로 뭉뚱그리면 이 기기 전적을 지우고 새 계정으로 덮어쓰게 되므로,
  // 부르는 쪽(js/app.js)이 둘을 구분해 판단할 수 있게 한다.
  SB.fetchProfileResult = async (opts) => {
    if (!SB.enabled || !SB.client) return { ok: false, error: { code: "not-ready", message: "not-ready" } };
    const tries = opts && opts.retry === false ? 1 : 2;
    let lastError = null;
    for (let attempt = 0; attempt < tries; attempt++) {
      try {
        const { data, error } = await SB.client.from(T_PROFILE).select(PROFILE_COLS).eq("id", SB.userId).maybeSingle();
        if (!error) return { ok: true, row: data || null };
        lastError = error;
        if (!transientError(error)) return { ok: false, error };
      } catch (e) {
        lastError = e;
      }
      if (attempt + 1 < tries) await sleep(RETRY_MS);
    }
    return { ok: false, error: lastError };
  };
  // 내 프로필 한 줄 (없거나 못 읽으면 null) — 랭킹 조회처럼 "없으면 없는 대로" 쓰는 곳용
  SB.fetchProfile = async () => {
    const res = await SB.fetchProfileResult({ retry: false });
    return res.ok ? res.row : null;
  };

  // 서버 조회 결과로 이 기기 기록을 어떻게 할지 정한다 (js/app.js bootCloud 가 쓴다)
  //  "error"  서버 조회 실패 — 로컬 기록을 그대로 두고 "복원 성공" 안내도 하지 않는다
  //  "reset"  다른 계정으로 바뀌었고 그 계정에 기록이 없다 — 앞 계정 기록을 비우고 이 기기 기록을 올린다
  //  "switch" 다른 계정으로 바뀌었고 그 계정에 기록이 있다 — 그 기록으로 바꾼다
  //  "adopt"  이 기기가 새 기기(로컬이 비어 있음) — 서버에 쌓인 기록을 받아 온다
  //  "upload" 이 기기 기록을 그대로 올린다
  SB.syncPlan = (state) => {
    const s = state || {};
    if (!s.ok) return "error";
    if (!s.row) return s.switched ? "reset" : "upload";
    if (s.switched) return "switch";
    if (s.localEmpty && (Number(s.row.rp) > 0 || Number(s.row.wins) > 0)) return "adopt";
    return "upload";
  };

  // 서버(supabase/server_rp.sql)가 RP를 계산하는지. 함수가 아직 없으면 예전 방식으로 쓴다
  SB.serverRp = null; // null = 아직 모름, true/false
  const noFunction = (error) => !!error && (error.code === "PGRST202" || error.code === "42883");

  // 내 프로필 저장 (없으면 만들고, 있으면 갱신).
  // 서버 RP 방식에서는 닉네임·캐릭터만 쓸 수 있다 (RP·승패는 submit_match만 바꾼다)
  SB.saveProfile = async (p) => {
    if (!SB.enabled) return false;
    const row = {
      id: SB.userId,
      // 이메일은 공개 닉네임으로 올리지 않는다 (SB.cleanNickname → '플레이어')
      nickname: SB.cleanNickname((p && p.nickname) || ""),
      avatar_id: String((p && p.avatarId) || "").slice(0, 24) || "baechu",
      updated_at: new Date().toISOString(),
    };
    // RP·승패·최고 점수는 쓰지 않는다 — 서버 submit_match 만 바꾼다 (열 단위 권한으로도 막혀 있다)
    try {
      const { error } = await SB.client.from(T_PROFILE).upsert(row, { onConflict: "id" });
      return !error;
    } catch (e) {
      return false;
    }
  };

  // 경기 한 판 제출 → 서버가 RP를 계산해 profiles·matches에 쓴다.
  // 돌려주는 값
  //   성공  { ok: true,  row: { rp, rp_delta, wins, losses, draws, best_score, flag } }
  //   실패  { ok: false, reason: 'offline' | 'error' | 'no_function', row: null }
  //          offline = 로그인 전, error = 서버 오류(재시도까지 실패), no_function = 서버 함수가 없는 DB(기록하지 않음 — supabase/server_rp.sql 을 실행해야 함)
  // 한 판을 구분하는 고유 식별자(uuid). 같은 판을 다시 보내도 서버가 두 번 적립하지 않게 한다.
  // 재시도·중복 호출에서도 같은 값을 쓰도록 submitMatch 안에서 한 번만 만든다.
  const newMatchId = () => {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    } catch (e) {}
    // 폴백(구형 WebView): uuid v4 모양
    const hex = "0123456789abcdef";
    let s = "";
    for (let i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) s += "-";
      else if (i === 14) s += "4";
      else if (i === 19) s += hex[(Math.floor(Math.random() * 4) + 8) & 15];
      else s += hex[Math.floor(Math.random() * 16)];
    }
    return s;
  };
  SB.newMatchId = newMatchId;
  // 서버(matches.client_match_id)에 넣을 수 있는 모양으로만 남긴다 (uuid·짧은 영숫자)
  const cleanMatchId = (v) => String(v == null ? "" : v).replace(/[^0-9a-zA-Z-]/g, "").slice(0, 64);

  // 네트워크가 잠깐 끊겨 응답을 못 받는 경우가 있어 한 번은 500ms 쉬었다가 다시 보낸다.
  // 같은 판이 두 번 들어가도 client_match_id로 서버가 한 번만 적립한다.
  SB.submitMatch = async (m) => {
    if (!SB.enabled) return { ok: false, reason: "offline", row: null };
    const clientMatchId = cleanMatchId(m && (m.clientMatchId || m.client_match_id)) || newMatchId();
    const args = {
      p_mode: String((m && m.mode) || "duel").slice(0, 24),
      p_topic: String((m && m.topic) || "random").slice(0, 32),
      p_score: toInt(m && m.score),
      p_clears: toInt(m && m.clears),
      p_result: String((m && m.result) || "").slice(0, 12),
      p_game_id: m && m.gameId ? String(m.gameId).slice(0, 40) : null,
      p_client_match_id: clientMatchId,
    };
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { data, error } = await SB.client.rpc("submit_match", args);
        if (noFunction(error)) {
          // 서버 함수가 없는 DB: 예전처럼 앱이 직접 쓰지 않는다 (RP를 앱이 정하면 조작할 수 있다)
          SB.serverRp = false;
          return { ok: false, reason: "no_function", row: null };
        }
        if (!error) {
          SB.serverRp = true;
          return { ok: true, row: (Array.isArray(data) ? data[0] : data) || null };
        }
        lastError = error;
        if (!transientError(error)) break; // 잘못된 인자 같은 오류는 다시 보내도 같다
      } catch (e) {
        lastError = e;
      }
      if (attempt === 0) await sleep(RETRY_MS);
    }
    return { ok: false, reason: "error", error: lastError, row: null };
  };

  // 지금 세션의 실제 계정 id. 다른 탭에서 로그인·로그아웃하면 SB.userId(이 탭이 기억하는 값)와 달라질 수 있어
  // 계정 삭제처럼 되돌릴 수 없는 일 직전에 다시 확인한다.
  SB.sessionUserId = async () => {
    if (!SB.client) return "";
    try {
      const got = await SB.client.auth.getSession();
      const user = got && got.data && got.data.session && got.data.session.user;
      return (user && user.id) || "";
    } catch (e) {
      return "";
    }
  };

  // 계정이 서버에서 지워진 뒤: 이 기기에 남은 세션(토큰)을 버리고 새 익명 계정으로 다시 시작한다.
  // 남은 토큰은 만료 전까지 예전 uuid로 통하므로, 그대로 두면 지운 계정의 줄이 다시 생길 수 있다.
  async function freshAnonymous() {
    const client = SB.client;
    try {
      await client.auth.signOut({ scope: "local" });
    } catch (e) {}
    let session = null;
    try {
      const { data, error } = await client.auth.signInAnonymously();
      if (error) throw error;
      session = (data && data.session) || null;
    } catch (e) {
      session = null;
    }
    applyUser((session && session.user) || null);
    // 새 계정을 못 받았으면 이번 실행에서는 서버에 아무것도 쓰지 않는다 (다음에 열 때 새로 받는다)
    SB.enabled = !!SB.userId;
    return !!SB.userId;
  }

  // 계정 삭제(탈퇴) — supabase/server_rp.sql 의 delete_my_data()
  //   서버의 내 프로필·경기 기록과 계정(auth.users)을 지우고, 이 기기는 새 익명 계정으로 다시 시작한다.
  //   opts.expectUserId : 확인 창을 열 때의 계정 id. 지금 세션과 다르면 지우지 않는다 (account_changed)
  //   성공 { ok: true, matches, profile, account, fresh }
  //     account: 계정까지 지워졌는가 (예전 서버 함수면 false = 기록만 지워짐)
  //     fresh:   새 익명 계정을 받았는가
  //   실패 { ok: false, reason: 'offline' | 'account_changed' | 'no_function' | 'error' }
  SB.deleteMyData = async (opts) => {
    if (!SB.enabled || !SB.client) return { ok: false, reason: "offline" };
    const expect = String((opts && opts.expectUserId) || "");
    if (expect) {
      const now = await SB.sessionUserId();
      if (!now || now !== expect) return { ok: false, reason: "account_changed" };
    }
    try {
      const { data, error } = await SB.client.rpc("delete_my_data");
      if (noFunction(error)) return { ok: false, reason: "no_function", error };
      if (error) return { ok: false, reason: "error", error };
      const row = (Array.isArray(data) ? data[0] : data) || {};
      const account = toInt(row.deleted_account) > 0;
      const fresh = account ? await freshAnonymous() : false;
      return { ok: true, matches: toInt(row.deleted_matches), profile: toInt(row.deleted_profile), account, fresh };
    } catch (e) {
      return { ok: false, reason: "error", error: e };
    }
  };

  // 랭킹: RP 높은 순 상위 n명 + 내 기록 + 내 순위 + 참가자 수
  SB.leaderboard = async (n = 20) => {
    if (!SB.enabled) return null;
    try {
      const top = await SB.client
        .from(T_PROFILE)
        .select(PROFILE_COLS)
        .order("rp", { ascending: false })
        .order("id", { ascending: true }) // RP가 같으면 id 순 (아래 내 순위 계산과 같은 기준)
        .limit(n);
      if (top.error) return null;
      const mine = await SB.fetchProfile();
      let rank = null;
      if (mine) {
        // 내 앞에 있는 사람 수 + 1 = 목록과 같은 순서의 내 순위 (RP가 더 높거나, 같은데 id가 앞)
        const rp = toInt(mine.rp);
        const c = await SB.client
          .from(T_PROFILE)
          .select("id", { count: "exact", head: true })
          .or(`rp.gt.${rp},and(rp.eq.${rp},id.lt.${mine.id})`);
        if (!c.error) rank = (c.count || 0) + 1;
      }
      const total = await SB.client.from(T_PROFILE).select("id", { count: "exact", head: true });
      return { top: top.data || [], me: mine, rank, total: total.error ? null : total.count };
    } catch (e) {
      return null;
    }
  };
})();
