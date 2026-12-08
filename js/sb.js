// ============================================================
//  Supabase 연결 — 익명 로그인 · 프로필/전적 저장 · 랭킹 조회
//
//  · 앱을 열면 저장된 세션을 먼저 보고, 없으면 익명 계정을 새로 만든다.
//    (닉네임·이메일 없이 기기마다 하나의 익명 uuid. Supabase Auth의
//     "Allow anonymous sign-ins"가 켜져 있어야 한다)
//  · localStorage(bcw_profile · bcw_record)가 이 기기의 원본이고,
//    DB profiles/matches는 그 사본이자 모두가 함께 보는 랭킹판이다.
//  · config.js의 SUPABASE_URL / SUPABASE_ANON_KEY가 비었거나 SDK·네트워크가
//    없으면 조용히 꺼진 채로 게임은 그대로 돈다(SB.enabled = false).
// ============================================================
(function () {
  "use strict";

  const cfg = window.BCW_CONFIG || {};
  const URL = String(cfg.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const KEY = String(cfg.SUPABASE_ANON_KEY || "").trim();
  const T_PROFILE = "profiles";
  const T_MATCH = "matches";
  const PROFILE_COLS = "id,nickname,avatar_id,rp,wins,losses,draws,best_score";

  const toInt = (v) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const SB = {
    enabled: false,
    client: null,
    userId: null,
    error: "",
    ready: null, // Promise<boolean> — 준비되면 true, 못 붙으면 false (reject 하지 않는다)
  };
  window.SB = SB;

  async function connect() {
    if (!URL || !KEY) {
      SB.error = "no-config";
      return false;
    }
    const lib = window.supabase;
    if (!lib || typeof lib.createClient !== "function") {
      SB.error = "no-sdk";
      return false;
    }
    const client = lib.createClient(URL, KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    SB.client = client;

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
    const uid = session && session.user && session.user.id;
    if (!uid) {
      SB.error = "no-user";
      SB.client = null;
      return false;
    }
    SB.userId = uid;
    SB.enabled = true;
    return true;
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
  // 돌려주는 값: { rp, rp_delta, wins, losses, draws, best_score, flag } 또는 null
  SB.submitMatch = async (m) => {
    if (!SB.enabled) return null;
    const args = {
      p_mode: String((m && m.mode) || "duel").slice(0, 24),
      p_topic: String((m && m.topic) || "random").slice(0, 32),
      p_score: toInt(m && m.score),
      p_clears: toInt(m && m.clears),
      p_result: String((m && m.result) || "").slice(0, 12),
      p_game_id: m && m.gameId ? String(m.gameId).slice(0, 40) : null,
    };
    try {
      const { data, error } = await SB.client.rpc("submit_match", args);
      if (noFunction(error)) {
        SB.serverRp = false;
        await legacyAddMatch(m);
        return null;
      }
      if (error) return null;
      SB.serverRp = true;
      return (Array.isArray(data) ? data[0] : data) || null;
    } catch (e) {
      return null;
    }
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
