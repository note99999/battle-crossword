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
  const T_MATCH = "matches";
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
  // 화면에 보여 줄 계정 이름: Google은 이메일이 가장 알아보기 쉽고, 카카오는 닉네임이다
  const displayName = (user) => {
    const mail = metaEmail(user);
    if (mail && hasProvider(user, "google")) return mail.slice(0, 40);
    return metaName(user).slice(0, 12);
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
    const nickname = displayName(user).slice(0, 40);
    if (intent && intent.fromId && user.id === intent.fromId) {
      return { type: "linked", provider, nickname };
    }
    return { type: "switched", provider, fromId: (intent && intent.fromId) || null, nickname };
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
    const redirectTo = (opts && opts.redirectTo) || location.origin + location.pathname;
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
          location.assign(data.url);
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
        location.assign(data.url);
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

  // 내 프로필 한 줄 (없으면 null)
  SB.fetchProfile = async () => {
    if (!SB.enabled) return null;
    try {
      const { data, error } = await SB.client.from(T_PROFILE).select(PROFILE_COLS).eq("id", SB.userId).maybeSingle();
      if (error) return null;
      return data || null;
    } catch (e) {
      return null;
    }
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
      nickname: String((p && p.nickname) || "").trim().slice(0, 12) || "플레이어",
      avatar_id: String((p && p.avatarId) || "").slice(0, 24) || "baechu",
      updated_at: new Date().toISOString(),
    };
    if (SB.serverRp === false) {
      // 예전 방식 (서버 함수를 아직 안 깔았을 때만)
      Object.assign(row, {
        rp: toInt(p && p.rp),
        wins: toInt(p && p.wins),
        losses: toInt(p && p.losses),
        draws: toInt(p && p.draws),
        best_score: toInt(p && p.bestScore),
      });
    }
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
  //          offline = 로그인 전, error = 서버 오류(재시도까지 실패), no_function = 예전 DB(직접 쓰기로 대신함)
  // 네트워크가 잠깐 끊겨 응답을 못 받는 경우가 있어 한 번은 500ms 쉬었다가 다시 보낸다.
  // (같은 판이 두 번 들어가도 서버 쪽 시간 제한이 두 번째를 RP 0으로 막아 이중 집계되지 않는다)
  const RETRY_MS = 500;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const transientError = (e) => {
    if (!e) return false;
    const code = String(e.code || "");
    if (!code) return true; // fetch 실패·타임아웃은 code가 없다
    return code.startsWith("5") || code === "PGRST000" || /fetch|network|timeout|abort/i.test(String(e.message || ""));
  };
  SB.submitMatch = async (m) => {
    if (!SB.enabled) return { ok: false, reason: "offline", row: null };
    const args = {
      p_mode: String((m && m.mode) || "duel").slice(0, 24),
      p_topic: String((m && m.topic) || "random").slice(0, 32),
      p_score: toInt(m && m.score),
      p_clears: toInt(m && m.clears),
      p_result: String((m && m.result) || "").slice(0, 12),
      p_game_id: m && m.gameId ? String(m.gameId).slice(0, 40) : null,
    };
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { data, error } = await SB.client.rpc("submit_match", args);
        if (noFunction(error)) {
          SB.serverRp = false;
          await legacyAddMatch(m);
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

  // 예전 방식: 경기 한 줄을 직접 넣는다 (서버 함수가 없을 때만)
  async function legacyAddMatch(m) {
    const row = {
      player_id: SB.userId,
      mode: String((m && m.mode) || "duel").slice(0, 24),
      topic: String((m && m.topic) || "random").slice(0, 32),
      score: toInt(m && m.score),
      result: String((m && m.result) || "-").slice(0, 12),
      rp_delta: Math.max(-99999, Math.min(99999, Math.floor(Number((m && m.rpDelta) || 0)))),
    };
    try {
      const { error } = await SB.client.from(T_MATCH).insert(row);
      return !error;
    } catch (e) {
      return false;
    }
  }

  // 랭킹: RP 높은 순 상위 n명 + 내 기록 + 내 순위 + 참가자 수
  SB.leaderboard = async (n = 20) => {
    if (!SB.enabled) return null;
    try {
      const top = await SB.client
        .from(T_PROFILE)
        .select(PROFILE_COLS)
        .order("rp", { ascending: false })
        .order("updated_at", { ascending: false })
        .limit(n);
      if (top.error) return null;
      const mine = await SB.fetchProfile();
      let rank = null;
      if (mine) {
        const c = await SB.client.from(T_PROFILE).select("id", { count: "exact", head: true }).gt("rp", toInt(mine.rp));
        if (!c.error) rank = (c.count || 0) + 1;
      }
      const total = await SB.client.from(T_PROFILE).select("id", { count: "exact", head: true });
      return { top: top.data || [], me: mine, rank, total: total.error ? null : total.count };
    } catch (e) {
      return null;
    }
  };
})();
