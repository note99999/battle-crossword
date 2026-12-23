(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // ---------- 설정 ----------
  const BATTLE_SECONDS = 180;
  const BATTLE_HINTS = 2;
  const POINTS_PER_LETTER = 10;
  const NEUTRAL_COLOR = "#64748b";
  const SINGLE_COLOR = "#3182f6";

  // ---- 배틀 아이템 ----
  // 단어를 2개 맞힐 때마다 아이템 1개, 3·6·9콤보마다 1개 더. 아이템은 배틀에서만 쓴다
  // (예전엔 1단어마다 + 2콤보마다 줘서 3단어 만에 4칸이 다 찼다)
  const ITEM_SLOTS = 4;
  const ITEMS = {
    hint: { icon: "💡", label: "힌트", desc: "누르면 글자 하나를 바로 열어요", color: "#f59e0b", self: true },
    x2: { icon: "⚡", label: "점수 2배", desc: "다음에 맞히는 단어 점수가 2배", color: "#fbbf24", self: true },
    ink: { icon: "🦑", label: "먹물", desc: "상대 판을 4초 동안 먹물로 가려요", color: "#a78bfa", self: false, ms: 4000 },
    freeze: { icon: "❄️", label: "얼리기", desc: "상대가 3.5초 동안 정답을 못 내요", color: "#38bdf8", self: false, ms: 3500 },
  };
  const ITEM_KINDS = Object.keys(ITEMS);

  // ---------- 도트 아이콘 (이모지 대신 8비트 그림) ----------
  // 한 글자 = 한 칸. "." 은 빈칸, 나머지 글자는 팔레트 색
  const PIX_PAL = {
    K: "#1a1030", Y: "#ffd23f", W: "#fff7c2", G: "#9aa3b5", O: "#ff8a1f", R: "#ef3b3b",
    P: "#8b5cf6", L: "#c4b5fd", C: "#7dd3fc", B: "#2563eb", S: "#ffffff", D: "#3c1e1e",
  };
  const PIX_ART = {
    hint: ["..KKKK..", ".KWWYYK.", "KWYYYYYK", "KYYYYYYK", ".KYYYYK.", "..KGGK..", "..KGGK..", "...KK..."],
    x2: ["....KKK.", "...KYYK.", "..KYYK..", ".KYYYYK.", ".KKKYYK.", "...KYK..", "..KYK...", "..KK...."],
    ink: ["..KKKK..", ".KPLLPK.", "KPPPPPPK", "KPSKPSKK", "KPPPPPPK", "KPKPPKPK", "KP.KK.PK", "K......K"],
    freeze: ["...C....", ".C.C.C..", "..CSC...", "CCSSSCC.", "..CSC...", ".C.C.C..", "...C....", "........"],
    fire: ["...R....", "..RR....", ".RROR...", ".ROORR..", "RROYORR.", "ROYYYOR.", ".RYYYR..", "..RRR..."],
    pencil: ["......KK", ".....KRK", "....KOK.", "...KOK..", "..KOK...", ".KWK....", ".KK.....", "K......."],
    talk: ["........", ".DDDDDD.", "DDDDDDDD", "DDDDDDDD", "DDDDDDDD", ".DDDDDD.", ".DD.....", "D......."],
  };
  function pixIcon(name, cls = "") {
    const rows = PIX_ART[name];
    if (!rows) return "";
    let rects = "";
    rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        if (ch !== ".") rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${PIX_PAL[ch]}"/>`;
      });
    });
    return `<svg class="px-ico ${cls}" viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
  }
  const BOT_ITEM_CHANCE = { easy: 0.12, normal: 0.26, hard: 0.45 };

  const MODES = {
    single: { title: "싱글" },
    duel: { title: "1:1 배틀", teams: [0, 1] },
    ffa4: { title: "1:1:1:1 개인전", teams: [0, 1, 2, 3] },
    team22: { title: "2:2 팀전", teams: [0, 0, 1, 1], teamMode: true },
  };
  const FFA_COLORS = ["#3182f6", "#f04452", "#10b981", "#a855f7"];
  const TEAM_INFO = [
    { name: "블루팀", colors: ["#3182f6", "#06b6d4"] },
    { name: "레드팀", colors: ["#f04452", "#f97316"] },
  ];
  // CPU 상대: 픽셀 캐릭터(AVATARS id)를 하나씩 쓴다
  const BOT_PROFILES = [
    { name: "개굴", avatar: "frog" },
    { name: "삐약", avatar: "chick" },
    { name: "깡총", avatar: "rabbit" },
    { name: "냥냥", avatar: "cat" },
    { name: "판다", avatar: "panda" },
    { name: "여우", avatar: "fox" },
    { name: "배추", avatar: "baechu" },
    { name: "무무", avatar: "mu" },
  ];

  // ---------- 캐릭터 아바타 & 계급 ----------
  // 원조 배틀가로세로+의 배추·무·개구리·병아리 감성. 외부 이미지 없이 SVG로 그린다.
  const AVATARS = [
    {
      id: "baechu",
      name: "배추",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="31" rx="12" ry="14" fill="#ecfdf5"/><path d="M24 7c-8 0-13 7-13 15 0 3 .7 5.4 2 7.3 1.6-6.2 5.9-9.6 11-9.6s9.4 3.4 11 9.6c1.3-1.9 2-4.3 2-7.3 0-8-5-15-13-15z" fill="#22c55e"/><path d="M24 13c-5.4 0-8.8 5-8.8 10.6 0 2 .5 3.7 1.4 5.2 1.5-4.4 4.1-6.6 7.4-6.6s5.9 2.2 7.4 6.6c.9-1.5 1.4-3.2 1.4-5.2C32.8 18 29.4 13 24 13z" fill="#86efac"/><circle cx="19.5" cy="28" r="1.6" fill="#14532d"/><circle cx="28.5" cy="28" r="1.6" fill="#14532d"/><path d="M21 32.5q3 2.4 6 0" stroke="#14532d" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>',
    },
    {
      id: "mu",
      name: "무",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="19" cy="11" rx="3.6" ry="8" fill="#22c55e" transform="rotate(-24 19 11)"/><ellipse cx="29" cy="11" rx="3.6" ry="8" fill="#22c55e" transform="rotate(24 29 11)"/><ellipse cx="24" cy="9" rx="3.2" ry="8" fill="#86efac"/><path d="M24 15c6.5 0 11 5.4 11 12 0 7.7-5 13-11 13s-11-5.3-11-13c0-6.6 4.5-12 11-12z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.3"/><path d="M24 40c0 3-3 5-5 5" stroke="#e2e8f0" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="20" cy="27" r="1.6" fill="#334155"/><circle cx="28" cy="27" r="1.6" fill="#334155"/><path d="M21.5 31.5q2.5 2 5 0" stroke="#334155" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="16" cy="31" r="2.2" fill="#fda4af" opacity=".55"/><circle cx="32" cy="31" r="2.2" fill="#fda4af" opacity=".55"/></svg>',
    },
    {
      id: "frog",
      name: "개구리",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="29" r="14" fill="#4ade80"/><circle cx="15" cy="15" r="7" fill="#4ade80"/><circle cx="33" cy="15" r="7" fill="#4ade80"/><circle cx="15" cy="15" r="4" fill="#ffffff"/><circle cx="33" cy="15" r="4" fill="#ffffff"/><circle cx="15.5" cy="15.5" r="2" fill="#14532d"/><circle cx="32.5" cy="15.5" r="2" fill="#14532d"/><circle cx="16" cy="28" r="2" fill="#86efac" opacity=".8"/><circle cx="32" cy="28" r="2" fill="#86efac" opacity=".8"/><path d="M18 33q6 4.5 12 0" stroke="#14532d" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    },
    {
      id: "chick",
      name: "병아리",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="28" r="14" fill="#fde047"/><path d="M20 14l1-5 4 3 3-4 1 6" stroke="#facc15" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19" cy="26" r="1.7" fill="#713f12"/><circle cx="29" cy="26" r="1.7" fill="#713f12"/><path d="M21 31l3 3 3-3z" fill="#f97316"/><circle cx="15" cy="31" r="2" fill="#fca5a5" opacity=".6"/><circle cx="33" cy="31" r="2" fill="#fca5a5" opacity=".6"/></svg>',
    },
    {
      id: "rabbit",
      name: "토끼",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="17" cy="12" rx="3.6" ry="9.5" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.2"/><ellipse cx="31" cy="12" rx="3.6" ry="9.5" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.2"/><ellipse cx="17" cy="12" rx="1.7" ry="6" fill="#fbcfe8"/><ellipse cx="31" cy="12" rx="1.7" ry="6" fill="#fbcfe8"/><circle cx="24" cy="30" r="13" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.2"/><circle cx="19" cy="28" r="1.7" fill="#334155"/><circle cx="29" cy="28" r="1.7" fill="#334155"/><path d="M22.5 32.5h3l-1.5 2z" fill="#f472b6"/><path d="M24 34.5q-2 2-4 0M24 34.5q2 2 4 0" stroke="#334155" stroke-width="1.3" fill="none" stroke-linecap="round"/><circle cx="14.5" cy="32" r="2.2" fill="#fda4af" opacity=".55"/><circle cx="33.5" cy="32" r="2.2" fill="#fda4af" opacity=".55"/></svg>',
    },
    {
      id: "cat",
      name: "고양이",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M13 20l2-11 10 6z" fill="#fb923c"/><path d="M35 20l-2-11-10 6z" fill="#fb923c"/><circle cx="24" cy="29" r="14" fill="#fb923c"/><path d="M18 17h12M16 20h6M26 20h6" stroke="#fdba74" stroke-width="1.6" stroke-linecap="round"/><circle cx="19" cy="27" r="1.7" fill="#431407"/><circle cx="29" cy="27" r="1.7" fill="#431407"/><path d="M22 32h4l-2 2z" fill="#fda4af"/><path d="M24 34q-2.5 2-4.5 0M24 34q2.5 2 4.5 0" stroke="#431407" stroke-width="1.3" fill="none" stroke-linecap="round"/><path d="M11 30h6M31 30h6" stroke="#fdba74" stroke-width="1.2" stroke-linecap="round"/></svg>',
    },
    {
      id: "panda",
      name: "판다",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="14" cy="16" r="6.5" fill="#1f2937"/><circle cx="34" cy="16" r="6.5" fill="#1f2937"/><circle cx="24" cy="28" r="14" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.2"/><ellipse cx="18" cy="26" rx="4.5" ry="5" fill="#1f2937" transform="rotate(-18 18 26)"/><ellipse cx="30" cy="26" rx="4.5" ry="5" fill="#1f2937" transform="rotate(18 30 26)"/><circle cx="18" cy="26" r="1.9" fill="#ffffff"/><circle cx="30" cy="26" r="1.9" fill="#ffffff"/><circle cx="18.4" cy="26.4" r=".9" fill="#1f2937"/><circle cx="29.6" cy="26.4" r=".9" fill="#1f2937"/><ellipse cx="24" cy="33" rx="2" ry="1.4" fill="#1f2937"/><path d="M22 35q2 1.6 4 0" stroke="#1f2937" stroke-width="1.2" fill="none" stroke-linecap="round"/></svg>',
    },
    {
      id: "fox",
      name: "여우",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M11 22l2-12 10 6z" fill="#f97316"/><path d="M37 22l-2-12-10 6z" fill="#f97316"/><path d="M13 21l1.5-8 7 4z" fill="#fde68a"/><path d="M35 21l-1.5-8-7 4z" fill="#fde68a"/><circle cx="24" cy="29" r="13.5" fill="#fb923c"/><path d="M24 24c-5 0-9 3.6-9 8.5 0 5.3 4 8.5 9 8.5s9-3.2 9-8.5c0-4.9-4-8.5-9-8.5z" fill="#fff7ed"/><circle cx="19" cy="27" r="1.7" fill="#431407"/><circle cx="29" cy="27" r="1.7" fill="#431407"/><path d="M22.5 33h3l-1.5 2z" fill="#431407"/><path d="M24 34.5q-2 1.6-3.5 0M24 34.5q2 1.6 3.5 0" stroke="#431407" stroke-width="1.2" fill="none" stroke-linecap="round"/></svg>',
    },
  ];

  // 캐릭터 그림: js/avatars.js (tools/gen_avatars.py 가 만든 24×24 픽셀 · 동물 후드 꼬마)가 있으면 그걸로 바꿔 그린다.
  // id 는 그대로라 예전에 고른 캐릭터가 이어진다. 파일이 없으면 위의 옛 SVG 를 쓴다
  (function usePixelAvatars() {
    const pix = window.BCW_AVATAR_PIX || {};
    AVATARS.forEach((a) => {
      const d = pix[a.id];
      if (!d || !Array.isArray(d.rows) || !d.rows.length) return;
      let rects = "";
      d.rows.forEach((row, y) => {
        // 같은 색이 가로로 이어지면 한 칸으로 묶어 <rect> 수를 줄인다
        let x = 0;
        while (x < row.length) {
          const ch = row[x];
          let w = 1;
          while (x + w < row.length && row[x + w] === ch) w++;
          if (ch !== "." && d.pal[ch]) rects += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${d.pal[ch]}"/>`;
          x += w;
        }
      });
      a.svg = `<svg class="px-av" viewBox="0 0 ${d.rows[0].length} ${d.rows.length}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
    });
  })();

  // 계급: 누적 점수 + 클리어×100 + 배틀 승×300 (명성) 기준
  const RANKS = ["새싹", "입문", "초보I", "초보II", "중수I", "중수II", "고수I", "고수II", "달인", "영웅", "전설"];
  const RANK_MIN = [0, 1000, 3000, 6000, 10000, 15000, 22000, 30000, 40000, 52000, 70000];
  const PROFILE_KEY = "bcw_profile";
  const RACE_BONUS = 200; // 라운드 클리어 보너스
  const CLEAR_PAUSE = 2200; // CLEAR! 연출을 보여 주는 시간
  const SINGLE_RACE_SECONDS = 180; // 싱글 타임어택 3분
  // 오늘의 퍼즐: 한국 날짜마다 모두에게 같은 판 하나 (날짜로 시드를 만들어 기기마다 똑같이 짠다)
  const DAILY_EPOCH = "2026-12-10"; // 오늘의 퍼즐 #1 날짜
  const DAILY_PROGRESS = "bcw_daily"; // 오늘 풀던 판: { key, ms, solved, hints }
  const DAILY_LOG = "bcw_daily_log"; // 푼 날: { "2026-12-10": { ms, hints, words, rows } }
  const DAILY_LOG_KEEP = 400; // 기록은 최근 이만큼 날만 남긴다

  // ---------- 상태 ----------
  const S = {
    mode: null,
    board: null,
    daily: null, // 오늘의 퍼즐을 푸는 중이면 { key, no, ms, last, savedAt, timerId, done }
    players: [],
    me: null,
    sel: { r: 0, c: 0 },
    dir: "h",
    running: false,
    timeLeft: 0,
    timerId: null,
    countdownId: null,
    toastId: null,
    hintsLeft: 0,
    bots: [],
    singleTheme: Store.get("bcw_theme", RANDOM_THEME), // 싱글에서 고른 주제 ("random" = 매번 아무 주제나)
    battleTheme: Store.get("bcw_battle_theme", RANDOM_THEME), // 배틀에서 고른 주제
    liveId: null,
    bump: new Set(),
    modalOpen: false,
    lastSubmit: { at: 0, text: "" },
    pendingSubmit: false,
    level: Store.get("bcw_level", "normal"),
    race: null, // CPU 배틀 연속 CLEAR { round, clears }
    singleRace: null, // 싱글 타임어택 { active, round, clears, base, endsAt, timerId }
    clearing: false, // CLEAR! 연출 중에는 입력을 잠근다
    roundTimer: null,
  };
  if (!BOT_LEVELS[S.level]) S.level = "normal";
  if (S.singleTheme !== RANDOM_THEME && !themeById(S.singleTheme)) S.singleTheme = RANDOM_THEME;
  if (S.battleTheme !== RANDOM_THEME && !themeById(S.battleTheme)) S.battleTheme = RANDOM_THEME;

  // ---------- 도우미 ----------
  const input = $("answerInput");
  const isBattle = () => !!S.mode && S.mode !== "single";
  const isOnline = () => S.mode === "online";
  // 지금 모드의 설정 (온라인은 참가 인원에 따라 그때그때 정해진다)
  const modeCfg = () => (isOnline() ? S.onlineCfg : MODES[S.mode]);
  const selKey = () => key(S.sel.r, S.sel.c);
  const setSel = (k) => ([S.sel.r, S.sel.c] = parseKey(k));
  const playerById = (id) => S.players.find((p) => p.id === id);
  const ownerColor = (id) => (id === null ? NEUTRAL_COLOR : (playerById(id) || {}).color || NEUTRAL_COLOR);
  // 진동은 sound.js 도우미를 그대로 쓴다 (웹 navigator.vibrate + 앱은 Capacitor Haptics, 음소거와 무관)
  // sound.js를 못 받은 상황에도 게임이 멈추지 않게 감싸 둔다
  const vibrate = (pattern) => {
    try {
      Sound.vibrate(pattern);
    } catch (e) {}
  };

  // GA4 이벤트 (js/analytics.js). config.js의 GA4_ID가 비어 있으면 아무 일도 하지 않는다
  const track = (name, params) => {
    try {
      window.BCWAnalytics && window.BCWAnalytics.track(name, params);
    } catch (e) {}
  };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
  // 내 이름 옆에는 (나) 표시. 닉네임이 기본값 "나"면 그대로
  const isMe = (p) => p.id === "me" || (!!S.me && p.id === S.me.id);
  const displayName = (p) => esc(p.name) + (isMe(p) && p.name !== "나" ? " (나)" : "");

  function nickname() {
    return (Store.get("bcw_name", "") || "").trim() || "나";
  }
  // 공개 닉네임(점수판·대기실·랭킹)에는 이메일을 쓰지 않는다.
  //  · 입력칸에 이메일이 들어오면 저장하지 않고 이전 이름으로 되돌린다
  //  · 자동으로 채울 때는 SB가 정리한 표시 이름 또는 기본 랜덤 닉네임(도전자123)을 쓴다
  let emailNameWarned = false;
  // 닉네임 길이: 4인 점수판에서도 잘리지 않는 최대 6자 (js/sb.js 의 NICK_MAX 와 같은 값)
  const NICK_LEN_MIN = 2;
  const NICK_LEN_MAX = 6;
  function nameIsEmail(v) {
    const s = String(v || "").trim();
    if (!s) return false;
    if (window.SB && window.SB.isEmailLike) return window.SB.isEmailLike(s);
    return s.indexOf("@") >= 0;
  }
  function validateNameValue(raw, allowEmpty = false) {
    if (window.SB && typeof window.SB.validateNickname === "function") {
      return window.SB.validateNickname(raw, allowEmpty);
    }
    const s = String(raw || "").replace(/\s+/g, " ").trim();
    if (!s) return allowEmpty ? { ok: true, name: "" } : { ok: false, code: "empty", reason: "닉네임을 적어 주세요" };
    if (nameIsEmail(s)) return { ok: false, code: "email", reason: "닉네임에는 이메일 주소를 쓸 수 없어요" };
    if (s.length < NICK_LEN_MIN || s.length > NICK_LEN_MAX) return { ok: false, code: "length", reason: `닉네임은 ${NICK_LEN_MIN}~${NICK_LEN_MAX}자로 입력해 주세요` };
    if (!/^[가-힣a-zA-Z0-9]+$/.test(s)) return { ok: false, code: "chars", reason: "닉네임은 한글·영문·숫자만 사용할 수 있어요" };
    return { ok: true, name: s };
  }
  function ensureValidNickname(el, allowEmpty = false) {
    const raw = el ? el.value : Store.get("bcw_name", "");
    const res = validateNameValue(raw, allowEmpty);
    if (!res.ok) {
      toast(res.reason, "var(--danger)");
      if (el && el.id === "nickname") openProfileSheet();
      if (el) el.focus();
      return null;
    }
    return res.name;
  }
  // 온라인 대전: 닉네임이 없거나 규칙에 안 맞으면 큰 창에서 바로 적게 하고, 정하면 하려던 일(next)을 이어서 한다
  // (예전에는 맨 위에 작은 알림만 잠깐 떠서 왜 안 들어가지는지 알기 어려웠다)
  function onlineNickname(next) {
    const el = $("onlineName");
    const res = validateNameValue(el.value, false);
    if (res.ok) return res.name;
    openModal({
      icon: "",
      nameAsk: true, // 키보드가 창을 가리지 않게 위쪽에 띄운다
      title: "닉네임을 정해 주세요",
      desc: "대전할 때 친구에게 보이는 이름이에요.",
      bodyHtml:
        `<input class="name-ask-input" id="nameAskInput" maxlength="${NICK_LEN_MAX}" placeholder="${NICK_LEN_MIN}~${NICK_LEN_MAX}자" autocomplete="off" enterkeyhint="done" aria-label="닉네임" aria-describedby="nameAskError">` +
        `<p class="name-ask-error" id="nameAskError" role="alert"></p>`,
      primary: {
        label: "이 이름으로 시작",
        onClick: () => {
          const now = validateNameValue(ask.value, false);
          if (!now.ok) {
            $("nameAskError").textContent = now.reason;
            ask.focus();
            return;
          }
          el.value = now.name;
          applyNameInput(el, now.name);
          closeModal();
          next();
        },
      },
      secondary: { label: "닫기", onClick: closeModal },
    });
    const ask = $("nameAskInput");
    ask.value = String(el.value || "").trim().slice(0, NICK_LEN_MAX);
    if (ask.value) $("nameAskError").textContent = res.reason;
    // 이메일을 붙이면 maxlength 로 잘리기 전에 막는다 (guardNameInput 과 같은 이유)
    ask.addEventListener("beforeinput", (e) => {
      if (typeof e.data !== "string" || e.data.indexOf("@") < 0) return;
      e.preventDefault();
      $("nameAskError").textContent = "닉네임에는 이메일 주소를 쓸 수 없어요";
    });
    ask.addEventListener("input", () => ($("nameAskError").textContent = ""));
    ask.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      $("modalPrimary").click();
    });
    ask.focus();
    return null;
  }
  function applyNameInput(el, raw) {
    const v = String(raw || "").trim();
    if (nameIsEmail(v)) {
      // 입력하던 값을 되돌리고 이전 닉네임을 그대로 둔다 (저장도 서버 전송도 하지 않는다)
      const keep = Store.get("bcw_name", "") || "";
      el.value = keep;
      if (el.id === "nickname") $("profileName").textContent = keep || "나";
      if (!emailNameWarned) {
        emailNameWarned = true;
        toast("닉네임에는 이메일 주소를 쓸 수 없어요 · 다른 이름으로 정해 주세요", "var(--danger)");
      }
      return;
    }
    const name = v.slice(0, NICK_LEN_MAX);
    const check = validateNameValue(name, true);
    if (!check.ok) {
      // 치는 중에는 입력창을 되돌리지 않고 저장·서버 반영만 보류한다.
      // ("대마왕"을 치다 "대마"에서, 한글 조합 중 자모에서 입력이 끊기지 않게) 안내는 입력을 마칠 때(change) 한다
      if (el.id === "nickname") $("profileName").textContent = name || "나";
      return;
    }
    Store.set("bcw_name", name);
    if (el.id === "nickname") $("profileName").textContent = name || "나";
    if (name) pushCloud(1200);
  }
  // 입력을 마쳤는데(포커스가 빠짐) 규칙에 안 맞으면 이유를 알려 주고 저장된 이름으로 되돌린다
  function finishNameInput(el) {
    const raw = String(el.value || "").trim();
    if (!raw || nameIsEmail(raw)) return;
    const check = validateNameValue(raw.slice(0, NICK_LEN_MAX), true);
    if (check.ok) return;
    const keep = Store.get("bcw_name", "") || "";
    el.value = keep;
    if (el.id === "nickname") $("profileName").textContent = keep || "나";
    toast(check.reason, "var(--danger)");
  }
  // 입력칸은 maxlength=6 이라 "sanghuk7@gmail.com"을 붙이면 브라우저가 먼저
  // "sanghuk7"(이메일 앞부분)로 잘라 버린다. 그 전에 막아야 해서 beforeinput 에서 본다.
  function guardNameInput(e) {
    const data = e && typeof e.data === "string" ? e.data : "";
    if (data.indexOf("@") < 0) return;
    e.preventDefault();
    if (!emailNameWarned) {
      emailNameWarned = true;
      toast("닉네임에는 이메일 주소를 쓸 수 없어요 · 다른 이름으로 정해 주세요", "var(--danger)");
    }
  }
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ---- 최근에 나온 단어 ----
  // 판마다 같은 단어가 또 나오지 않도록 주제별로 최근 단어를 기억해 두고, 새 판을 짤 때 피한다
  const RECENT_KEY = "bcw_recent_words"; // { 주제 id: [최근 단어, ...] }
  const RECENT_LIMIT = 60; // 주제마다 기억할 최근 단어 수 (한 판 11단어 × 5~6판)
  function recentWordsFor(themeId) {
    const all = Store.getJSON(RECENT_KEY, null);
    const list = all && Array.isArray(all[themeId]) ? all[themeId] : [];
    return list.filter((w) => typeof w === "string");
  }
  // 새로 나온 단어를 최근 목록 뒤에 붙이고, 오래된 것부터 버린다
  function rememberPuzzleWords(puzzle) {
    if (!puzzle || !puzzle.themeId || !Array.isArray(puzzle.words)) return;
    const all = Store.getJSON(RECENT_KEY, null);
    const store = all && typeof all === "object" ? all : {};
    const list = Array.isArray(store[puzzle.themeId]) ? store[puzzle.themeId].filter((w) => typeof w === "string") : [];
    for (const w of puzzle.words) if (w && typeof w.word === "string") list.push(w.word);
    store[puzzle.themeId] = list.slice(-RECENT_LIMIT);
    Store.setJSON(RECENT_KEY, store);
  }
  // 최근 단어를 피해서 새 판을 짜고, 나온 단어를 최근 목록에 기록한다
  // 다음 판을 CLEAR! 연출이 떠 있는 동안 미리 짜 둔다.
  // 판 짜기가 폰에서 0.5초쯤 걸려서, 연출이 끝나는 순간 짜면 화면이 멈칫한다
  let preparedPuzzle = null;
  function preparePuzzle(themeId) {
    preparedPuzzle = null;
    setTimeout(() => {
      preparedPuzzle = { themeId, puzzle: freshPuzzle(themeId) };
    }, 120); // 연출이 먼저 화면에 그려지게 잠깐 뒤에
  }
  function takePuzzle(themeId) {
    const p = preparedPuzzle;
    preparedPuzzle = null;
    return p && p.themeId === themeId ? p.puzzle : freshPuzzle(themeId);
  }
  function freshPuzzle(themeId) {
    const puzzle = generatePuzzle(themeId, newSeed(), (tid) => recentWordsFor(tid));
    rememberPuzzleWords(puzzle);
    return puzzle;
  }
  function frozenNow(player) {
    return !!player && Date.now() < (player.freezeUntil || 0);
  }
  function canPlay() {
    if (S.modalOpen || !S.board || S.clearing) return false;
    if (S.singleRace && S.singleRace.active && Date.now() >= S.singleRace.endsAt) return false;
    return isBattle() ? S.running : true;
  }
  // 얼리기 아이템에 맞은 동안은 정답 제출·힌트·넘기기만 막는다.
  // 입력창 자체를 끄면 폰 키보드가 내려가 버려서, 입력창은 켜 둔다 (미리 타이핑은 된다)
  function blockedByFreeze() {
    if (!isBattle() || !frozenNow(S.me)) return false;
    const left = Math.max(0.1, (S.me.freezeUntil - Date.now()) / 1000);
    Sound.play("erase");
    shakeInput();
    toast(`얼어 있어요! ${left.toFixed(1)}초 뒤에 낼 수 있어요`, "#38bdf8");
    return true;
  }
  // 아이템으로 공격할 상대: 1:1이면 그 상대, 다인전이면 상대 중 1위(점수가 가장 높은 사람)
  function opponentsOf(player) {
    const cfg = modeCfg();
    return S.players.filter((p) => p.id !== player.id && (cfg.teamMode ? p.team !== player.team : true));
  }
  function pickAttackTarget(player) {
    // 나간 사람에게는 쓰지 않는다
    return [...opponentsOf(player)].filter((p) => !p.offline).sort((a, b) => b.score - a.score)[0] || null;
  }
  function normalize(text) {
    return (text || "").normalize("NFC").replace(/\s+/g, "");
  }

  // 숨은 화면의 입력창까지 iOS가 ^ v ✓ 폼 액세서리(키보드 위 이동 바) 대상으로 잡으면
  // 그만큼 화면을 더 잡아먹는다. 지금 화면이 아닌 입력창은 inert + 탭 순서 제외로 잠근다 (값은 그대로 남는다).
  function lockScreenInputs(screen, active) {
    if (active) screen.removeAttribute("inert");
    else screen.setAttribute("inert", "");
    screen.querySelectorAll("input, textarea, select").forEach((el) => {
      if (active) {
        if (el.dataset.vpTab === "1") {
          el.removeAttribute("tabindex");
          delete el.dataset.vpTab;
        }
      } else if (!el.hasAttribute("tabindex")) {
        el.setAttribute("tabindex", "-1");
        el.dataset.vpTab = "1";
      }
    });
  }

  function showScreen(name) {
    $("profileSheet").classList.add("hidden");
    $("soundSheet").classList.add("hidden");
    $("clueSheet").classList.add("hidden");
    ["Home", "Single", "Lobby", "Online", "Game"].forEach((n) => {
      const el = $("screen" + n);
      el.classList.toggle("hidden", n !== name);
      lockScreenInputs(el, n === name);
    });
    window.scrollTo(0, 0);
    // 키보드가 올라온 상태로 화면이 바뀌면 새 화면 기준으로 높이·판 크기를 다시 맞춘다
    if (window.BCW_VP) BCW_VP.sync();
    // 배경음악: 게임 화면만 플레이, 나머지(홈·싱글 선택·친구와 대전·대기방)는 로비
    Sound.setBgmScene(name === "Game" ? "play" : "lobby");
  }

  function refreshSoundButtons() {
    const muted = Sound.isMuted();
    document.querySelectorAll(".sound-toggle").forEach((b) => {
      // 아이콘은 그대로 두고 꺼짐은 .off(흐리게 + 사선)로만 보여 준다
      b.classList.toggle("off", muted);
      b.classList.toggle("on", !muted);
      b.setAttribute("aria-pressed", String(!muted));
    });
  }

  function refreshBgmButtons() {
    const on = Sound.isBgmOn() && !Sound.isMuted();
    document.querySelectorAll(".bgm-toggle").forEach((b) => {
      b.classList.toggle("off", !on);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.setAttribute("aria-label", on ? "배경음악 끄기" : "배경음악 켜기");
    });
  }

  // ---------- 소리 설정 창 (배경음악 · 효과음 볼륨) ----------
  //  상단 소리 버튼 옆의 슬라이더 버튼으로 연다. 볼륨은 Sound 가 localStorage 에 저장한다.
  const volPct = (v) => Math.round(v * 100) + "%";
  function renderSoundSheet() {
    const bgm = Sound.getBgmVol();
    const sfx = Sound.getSfxVol();
    const bgmOn = Sound.isBgmOn();
    const sfxOn = !Sound.isMuted();
    $("bgmVolRange").value = String(Math.round(bgm * 100));
    $("sfxVolRange").value = String(Math.round(sfx * 100));
    $("bgmVolValue").textContent = volPct(bgm);
    $("sfxVolValue").textContent = volPct(sfx);
    const bgmSw = $("bgmSwitch");
    bgmSw.textContent = bgmOn ? "켜짐" : "꺼짐";
    bgmSw.classList.toggle("off", !bgmOn);
    bgmSw.setAttribute("aria-pressed", bgmOn ? "true" : "false");
    const sfxSw = $("sfxSwitch");
    sfxSw.textContent = sfxOn ? "켜짐" : "꺼짐";
    sfxSw.classList.toggle("off", !sfxOn);
    sfxSw.setAttribute("aria-pressed", sfxOn ? "true" : "false");
    $("bgmVolRow").classList.toggle("off", !bgmOn);
    $("sfxVolRow").classList.toggle("off", !sfxOn);
  }
  function openSoundSheet() {
    renderSoundSheet();
    $("soundSheet").classList.remove("hidden");
  }
  function closeSoundSheet() {
    $("soundSheet").classList.add("hidden");
  }

  function toast(msg, color) {
    const el = $("toast");
    el.textContent = msg;
    el.style.setProperty("--tc", color || "var(--accent)");
    el.classList.toggle("toast-wrong", /^땡/.test(msg)); // 틀렸다는 알림만 빨간 바탕
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
    clearTimeout(S.toastId);
    S.toastId = setTimeout(() => el.classList.remove("show"), 1900);
  }

  // secondary2 = 보조 버튼 두 개를 한 줄에 나란히 둘 때 (예: 결과 창의 대기실로 · 방 나가기)
  function openModal({ icon, iconHtml, title, desc, bodyHtml = "", primary, secondary, secondary2, nameAsk = false }) {
    input.blur();
    $("modal").classList.toggle("name-ask", nameAsk);
    if (iconHtml) $("modalIcon").innerHTML = iconHtml;
    else $("modalIcon").textContent = icon;
    $("modalIcon").classList.toggle("banner", !!iconHtml);
    $("modalTitle").textContent = title;
    $("modalDesc").innerHTML = desc;
    $("modalBody").innerHTML = bodyHtml;
    const p = $("modalPrimary");
    const s = $("modalSecondary");
    // primary 없이 본문(modalBody)에 선택지를 직접 넣는 확인 창도 있다
    p.classList.toggle("hidden", !primary);
    if (primary) {
      p.textContent = primary.label;
      p.onclick = primary.onClick;
    } else {
      p.onclick = null;
    }
    s.classList.toggle("hidden", !secondary);
    if (secondary) {
      s.textContent = secondary.label;
      s.onclick = secondary.onClick;
    } else {
      s.onclick = null;
    }
    // 두 번째 보조 버튼이 있으면 보조 버튼끼리 50:50으로 나란히 놓는다
    const s2 = $("modalSecondary2");
    s2.classList.toggle("hidden", !secondary2);
    if (secondary2) {
      s2.textContent = secondary2.label;
      s2.onclick = secondary2.onClick;
    } else {
      s2.onclick = null;
    }
    $("modalActions").classList.toggle("split", !!secondary2);
    $("modal").classList.add("open");
    S.modalOpen = true;
    S.modalOpenedAt = Date.now();
    renderAll();
  }
  function closeModal() {
    $("modal").classList.remove("open");
    S.modalOpen = false;
    renderAll();
  }

  // 저장된 전적이 깨져 있어도(null, 문자열 등) 0부터 다시 센다
  function readRecord() {
    const raw = Store.getJSON("bcw_record", null);
    const rec = raw && typeof raw === "object" ? raw : {};
    const count = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
    return { w: count(rec.w), l: count(rec.l), d: count(rec.d) };
  }

  function addRecord(outcome) {
    const rec = readRecord();
    rec[outcome === "win" ? "w" : outcome === "lose" ? "l" : "d"]++;
    Store.setJSON("bcw_record", rec);
  }

  // 싱글에서 다 푼 퍼즐 수 { total, byTheme: { 주제id: 개수 } }
  function readClears() {
    const raw = Store.getJSON("bcw_clears", null);
    const byTheme = raw && typeof raw.byTheme === "object" && raw.byTheme ? raw.byTheme : {};
    return { total: (raw && Number(raw.total)) || 0, byTheme };
  }
  function addClear(themeId) {
    const c = readClears();
    c.total += 1;
    c.byTheme[themeId] = (Number(c.byTheme[themeId]) || 0) + 1;
    Store.setJSON("bcw_clears", c);
    return c;
  }

  // ---------- 내 캐릭터 · 계급 ----------
  // 누적 점수 · 클리어 수 · 배틀 승수를 저장하고, 그것으로 계급(F → S)을 매긴다
  function readProfile() {
    const raw = Store.getJSON(PROFILE_KEY, null);
    const p = raw && typeof raw === "object" ? raw : {};
    const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
    return {
      avatar: AVATARS.some((a) => a.id === p.avatar) ? p.avatar : AVATARS[0].id,
      score: n(p.score),
      clears: n(p.clears),
      wins: n(p.wins),
      // 서버(submit_match)가 계산해 준 RP. 아직 못 받았으면 null (그때는 아래 합산식으로 센다)
      rp: p.rp === null || p.rp === undefined || !Number.isFinite(Number(p.rp)) ? null : Math.max(0, Math.floor(Number(p.rp))),
    };
  }
  function saveProfile(p) {
    Store.setJSON(PROFILE_KEY, p);
  }
  // RP(명성) 숫자 하나로 계급·진행도 계산. 랭킹판에서도 같은 표를 쓴다
  function rankFromPts(pts) {
    const v = Math.max(0, Math.floor(Number(pts) || 0));
    let idx = 0;
    while (idx + 1 < RANKS.length && v >= RANK_MIN[idx + 1]) idx++;
    const next = idx + 1 < RANKS.length ? RANK_MIN[idx + 1] : null;
    const prev = RANK_MIN[idx];
    return {
      rank: RANKS[idx],
      idx,
      pts: v,
      prev,
      next,
      need: next === null ? 0 : Math.max(0, next - v),
      pct: next === null ? 100 : Math.max(0, Math.min(100, Math.round(((v - prev) / (next - prev)) * 100))),
    };
  }
  // 명성 = 서버가 계산한 RP(받아 두었으면 그것) 또는 누적 점수 + 클리어×100 + 배틀 승×300
  function rankInfo(p) {
    const rp = p && p.rp;
    if (rp !== null && rp !== undefined && Number.isFinite(Number(rp))) return rankFromPts(Number(rp));
    return rankFromPts((Number(p && p.score) || 0) + (Number(p && p.clears) || 0) * 100 + (Number(p && p.wins) || 0) * 300);
  }
  function addProfile(delta) {
    const before = readProfile();
    const wasIdx = rankInfo(before).idx;
    const add = (v) => Math.max(0, Math.floor(Number(v) || 0));
    const gain = add(delta && delta.score) + add(delta && delta.clears) * 100 + add(delta && delta.wins) * 300;
    before.score += add(delta && delta.score);
    before.clears += add(delta && delta.clears);
    before.wins += add(delta && delta.wins);
    // 서버 RP 를 이미 받아 둔 기기면 같이 올려 둔다 (결과 제출 전까지 계급 표시가 어긋나지 않게)
    if (before.rp !== null) before.rp += gain;
    saveProfile(before);
    const info = rankInfo(before);
    if (info.idx > wasIdx) {
      setTimeout(() => Sound.play("rankUp"), 700);
      setTimeout(() => toast(`계급 상승! ${info.rank}`, "var(--accent)"), 1200);
    }
    return info;
  }
  const avatarById = (id) => AVATARS.find((a) => a.id === id) || null;

  // ---------- Supabase(js/sb.js) 동기화 ----------
  // 이 기기의 기록(localStorage)이 원본이고 DB profiles·matches는 사본이자 모두가 보는 랭킹판이다.
  // 앱을 열 때 DB에 내 줄이 없으면 지금 기록을 올리고, 이 기기가 새 기기(기록이 텅 빔)면 DB 기록을 받아 온다.
  const BEST_KEY = "bcw_best_score";
  function readBestScore() {
    const a = Number(Store.get(BEST_KEY, "0")) || 0;
    const b = Number(Store.get("bcw_race_best", "0")) || 0;
    return Math.max(a, b, 0);
  }
  function noteBestScore(score) {
    const v = Math.max(0, Math.floor(Number(score) || 0));
    if (v > readBestScore()) Store.set(BEST_KEY, String(v));
  }
  // 지금 이 기기 기록 → DB에 올릴 모양
  function cloudSnapshot() {
    const prof = readProfile();
    const rec = readRecord();
    const localName = (Store.get("bcw_name", "") || "").trim();
    return {
      // 이메일은 공개 닉네임으로 올리지 않는다 (SB.cleanNickname → '플레이어')
      nickname: window.SB && window.SB.cleanNickname ? window.SB.cleanNickname(localName) : localName || "플레이어",
      avatarId: prof.avatar,
      rp: rankInfo(prof).pts,
      wins: rec.w,
      losses: rec.l,
      draws: rec.d,
      bestScore: readBestScore(),
    };
  }
  // 닉네임·아바타 변경처럼 잦은 변화는 잠깐 모아서 한 번만 올린다
  let cloudTimer = null;
  // 계정 삭제가 진행되는 동안에는 서버에 아무것도 쓰지 않는다 (지운 줄이 예약된 저장으로 되살아나지 않게)
  let cloudFrozen = false;
  // 계정이 바뀔 때마다(삭제) 올린다. 그 전에 보낸 요청의 늦은 응답은 이 기기 기록에 반영하지 않는다
  let cloudEpoch = 0;
  function pushCloud(delay = 700) {
    if (!window.SB || cloudFrozen) return;
    clearTimeout(cloudTimer);
    const epoch = cloudEpoch;
    cloudTimer = setTimeout(() => {
      if (cloudFrozen || epoch !== cloudEpoch) return;
      window.SB.whenReady((api) => api.saveProfile(cloudSnapshot()));
    }, delay);
  }
  // 계정 삭제 시작: 예약된 저장을 취소하고, 끝날 때까지 서버 쓰기를 멈춘다
  function freezeCloud() {
    cloudFrozen = true;
    cloudEpoch++;
    clearTimeout(cloudTimer);
    cloudTimer = null;
  }
  function unfreezeCloud() {
    cloudFrozen = false;
  }
  // 경기 한 판 기록: 결과만 서버(submit_match)에 내고, RP·승패는 서버가 계산해 랭킹에 쓴다.
  // 서버가 돌려준 값(rp·승패·최고 점수)으로 이 기기 기록을 맞춰 홈 화면과 랭킹이 어긋나지 않게 한다.
  // 경기 한 판 = client_match_id 하나. 재시도·중복 호출에서도 같은 값을 써서 서버가 두 번 적립하지 않게 한다.
  // (온라인은 판마다 gameId가 새로 생기므로, 같은 판을 다시 보낼 때만 같은 id를 쓴다)
  const matchIds = new Map();
  // 오늘의 퍼즐처럼 판이 정해져 있으면 그 값(info.clientMatchId)을 그대로 쓴다
  //  → 다른 폰·앱 데이터 지운 뒤 같은 날 퍼즐을 또 풀어도 서버는 같은 계정에 한 번만 적립한다
  function clientMatchIdFor(info) {
    if (info && info.clientMatchId) return String(info.clientMatchId);
    const key = info && info.gameId ? "g:" + String(info.gameId) : "";
    if (key && matchIds.has(key)) return matchIds.get(key);
    const id = window.SB && window.SB.newMatchId ? window.SB.newMatchId() : String(Date.now()) + "-" + Math.random().toString(36).slice(2, 10);
    if (key) {
      if (matchIds.size >= 50) matchIds.clear();
      matchIds.set(key, id);
    }
    return id;
  }
  // 돌려주는 ticket.rp = 서버가 이 판에 준 RP (응답 전·실패면 null). 결과 자랑 복사가 이 값만 쓴다
  function recordCloudMatch(info) {
    const ticket = { rp: null };
    if (!window.SB || cloudFrozen) return ticket;
    const clientMatchId = clientMatchIdFor(info);
    const epoch = cloudEpoch;
    window.SB.whenReady(async (api) => {
      const res = await api.submitMatch(Object.assign({}, info, { clientMatchId }));
      // 응답을 기다리는 사이 계정을 지웠다: 지운 계정의 값으로 이 기기 기록을 되살리지 않는다
      if (cloudFrozen || epoch !== cloudEpoch) return;
      if (res && res.ok) {
        const row = res.row || {};
        if (Number.isFinite(Number(row.rp_delta))) ticket.rp = Math.max(0, Math.floor(Number(row.rp_delta)));
        if (row.flag === "too_fast") {
          toast("너무 빨리 끝나 이 판은 랭킹 점수에 안 들어갔어요", "var(--warn)");
        } else if (row.flag === "daily_cap") {
          toast("오늘 랭킹 점수 상한을 다 채웠어요", "var(--warn)");
        }
        applyServerRow(row);
      } else if (res && res.reason === "offline") {
        toast("로그인 전이라 이 판은 랭킹에 못 올렸어요", "var(--warn)");
      } else {
        toast("점수 저장 실패 · 네트워크를 확인해 주세요", "var(--danger)");
      }
      await api.saveProfile(cloudSnapshot());
    });
    return ticket;
  }
  // 서버가 계산한 RP·승패·최고 점수를 이 기기 기록의 정본으로 삼는다.
  // addProfile 로 이미 더해 둔 로컬 값에 다시 더하지 않고 '덮어쓰기'만 한다 (이중 합산 방지)
  function applyServerRow(row) {
    if (!row || !Number.isFinite(Number(row.rp))) return;
    const prof = readProfile();
    const int = (v) => Math.max(0, Math.floor(Number(v) || 0));
    saveProfile({
      avatar: prof.avatar,
      score: prof.score,
      clears: prof.clears,
      wins: int(row.wins),
      rp: int(row.rp),
    });
    Store.setJSON("bcw_record", { w: int(row.wins), l: int(row.losses), d: int(row.draws) });
    noteBestScore(row.best_score);
    renderProfile();
    renderHomeRecord();
  }
  // DB의 내 줄을 이 기기의 기록으로 삼는다 (새 기기 · 카카오 계정 전환)
  function adoptCloudProfile(row) {
    const prof = readProfile();
    const wins = Math.max(0, Math.floor(Number(row.wins) || 0));
    const losses = Math.max(0, Math.floor(Number(row.losses) || 0));
    const draws = Math.max(0, Math.floor(Number(row.draws) || 0));
    saveProfile({ avatar: avatarById(row.avatar_id) ? row.avatar_id : prof.avatar, score: Math.max(0, Math.floor(Number(row.rp) || 0)), clears: 0, wins, rp: Math.max(0, Math.floor(Number(row.rp) || 0)) });
    Store.setJSON("bcw_record", { w: wins, l: losses, d: draws });
    const localName = (Store.get("bcw_name", "") || "").trim();
    // 서버에 남아 있는 예전 닉네임이 이메일이면 그대로 받아 오지 않는다 (공개판에서 곧 '플레이어'로 바뀐다)
    const rowName = nameIsEmail(row.nickname) ? "" : String(row.nickname || "").trim().slice(0, NICK_LEN_MAX);
    if (!localName && rowName) Store.set("bcw_name", rowName);
    noteBestScore(row.best_score);
    $("nickname").value = Store.get("bcw_name", "");
    renderProfile();
    renderHomeRecord();
  }
  // 이 기기에서만 보이던 기록을 0으로 되돌린다 (로그아웃 · 다른 계정으로 전환)
  function resetLocalProgress() {
    saveProfile({ avatar: readProfile().avatar, score: 0, clears: 0, wins: 0, rp: 0 });
    Store.setJSON("bcw_record", { w: 0, l: 0, d: 0 });
    Store.remove(BEST_KEY);
    Store.remove("bcw_race_best");
    $("nickname").value = Store.get("bcw_name", "");
    renderProfile();
    renderHomeRecord();
  }

  // 계정 전환 직후 서버 조회가 실패하면 '전환 대기'를 남겨 두고 다음에 열 때 다시 판단한다.
  // (그냥 두면 다음 실행에서 이 기기의 앞 계정 기록을 새 계정 기록으로 올려 버린다)
  const SWITCH_PENDING_KEY = "bcw_auth_switch_pending";
  const SWITCH_PENDING_TTL = 7 * 24 * 60 * 60 * 1000;
  function markSwitchPending() {
    Store.setJSON(SWITCH_PENDING_KEY, { id: (window.SB && window.SB.userId) || "", at: Date.now() });
  }
  function readSwitchPending() {
    const v = Store.getJSON(SWITCH_PENDING_KEY, null);
    if (!v || typeof v !== "object" || !v.id) return null;
    if (Date.now() - Number(v.at || 0) > SWITCH_PENDING_TTL) return null;
    return v;
  }
  function clearSwitchPending() {
    Store.remove(SWITCH_PENDING_KEY);
  }

  // 앱을 열었을 때 한 번
  // 서버 조회가 실패했을 때는 이 기기 기록을 절대 지우거나 덮어쓰지 않는다 (js/sb.js SB.syncPlan)
  function bootCloud() {
    if (!window.SB) return;
    renderAuth();
    window.SB.whenReady(async (api) => {
      const ev = api.takeAuthEvent ? api.takeAuthEvent() : null;
      const pending = readSwitchPending();
      const switched = (!!ev && ev.type === "switched") || (!!pending && pending.id === (window.SB.userId || ""));
      const got = api.fetchProfileResult
        ? await api.fetchProfileResult()
        : { ok: true, row: await api.fetchProfile() };
      const prof = readProfile();
      const rec = readRecord();
      const localEmpty = !prof.score && !prof.clears && !prof.wins && !rec.w && !rec.l && !rec.d;
      const plan = api.syncPlan
        ? api.syncPlan({ ok: got.ok, row: got.row, switched, localEmpty })
        : got.ok
        ? "upload"
        : "error";
      if (plan === "error") {
        // 서버가 답하지 못했다: 로컬 기록 보존 + 복원 성공 안내 금지
        if (switched) markSwitchPending();
        toast("서버 기록을 확인하지 못했어요 · 이 기기 기록은 그대로예요", "var(--warn)");
        renderAuth();
        if (ev) afterAuthEvent(ev, { cloudOk: false });
        return;
      }
      clearSwitchPending();
      // 다른 계정으로 바뀌었을 때만 앞 계정 기록을 비운다 (조회 실패와는 다르다)
      if (plan === "reset") resetLocalProgress();
      if (plan === "switch" || plan === "adopt") adoptCloudProfile(got.row);
      // 올릴 기록이 아무것도 없으면 빈 프로필 줄을 새로 만들지 않는다
      // (서버 기록을 지운 직후 앱을 다시 열어도 빈 줄이 되살아나지 않게)
      const snap = cloudSnapshot();
      const nothingToSave = !snap.rp && !snap.wins && !snap.losses && !snap.draws && !snap.bestScore;
      if (!nothingToSave) await api.saveProfile(snap);
      renderAuth();
      if (plan === "adopt") toast("저장된 전적을 불러왔어요", "var(--primary)");
      if (ev) afterAuthEvent(ev, { cloudOk: true });
    });
  }

  // ---------- 선택 로그인 (카카오 · Google) ----------
  // 로그인은 선택이다. 안 해도 바로 놀 수 있고, 하면 폰을 바꿔도 기록이 따라온다.
  // 두 provider는 보여 주는 이름만 다르고 흐름이 같아, 같은 함수가 provider를 받아 처리한다.
  const AUTH_LABEL = { kakao: "카카오", google: "Google" };
  const authLabel = (p) => AUTH_LABEL[p === "google" ? "google" : "kakao"];
  // Google 버튼 안의 G 배지 (16px) — 글자로 대신하면 어느 서비스인지 알아보기 어렵다
  const G_MARK =
    '<svg class="g-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
    '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>' +
    '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>' +
    '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>' +
    '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>' +
    "</svg>";

  // 카카오 버튼 안의 노란 말풍선 (15px) — 두 버튼 모두 흰 바탕이라 아이콘으로만 브랜드를 보여 준다
  const K_MARK =
    '<svg class="k-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill="#FEE500" stroke="#3C1E1E" stroke-width="1.4" stroke-linejoin="round" d="M12 3.2c-5.4 0-9.7 3.3-9.7 7.4 0 2.7 1.8 5 4.5 6.4-.2.8-.8 2.7-.9 3.1-.1.5.2.6.5.4.3-.2 2.8-1.9 3.9-2.6.5.1 1.1.1 1.7.1 5.4 0 9.7-3.3 9.7-7.4S17.4 3.2 12 3.2z"/>' +
    "</svg>";

  function authReady() {
    return !!(window.SB && window.SB.enabled && window.SB.userId);
  }
  // provider 한 칸짜리 버튼 — 홈 · 불러오기 선택 창이 같은 마크업을 쓴다 (두 버튼 모두 흰 바탕 + 1px 테두리로 1:1 대칭)
  function authProviderBtn(provider, act, text) {
    if (provider === "google") {
      return `<button class="auth-btn auth-google" type="button" data-auth="${act}:google">${G_MARK}${text}</button>`;
    }
    return `<button class="auth-btn auth-kakao" type="button" data-auth="${act}:kakao">${K_MARK}${text}</button>`;
  }
  // 홈 명성 칸 아래 한 줄: 로그인 전에만 보인다 (로그인하면 사라지고, 계정 표시 · 로그아웃은 내 정보 창에 있다)
  function authRowHtml() {
    if (!authReady()) return "";
    const linked = window.SB.getLinkedProviders ? window.SB.getLinkedProviders() : [];
    if (linked.length) return "";
    return `<span class="auth-row-note">로그인하면 폰을 바꿔도 그대로</span>
      <button class="auth-mini auth-kakao" type="button" data-auth="login:kakao">${K_MARK}카카오</button>
      <button class="auth-mini auth-google" type="button" data-auth="login:google">${G_MARK}Google</button>`;
  }
  // 내 정보 창의 계정 칸: 로그인 전이면 로그인 버튼, 로그인 후면 어느 계정인지 · 로그아웃
  //  (그 계정에 이미 다른 폰 기록이 있으면 로그인 버튼이 "불러올까요?"를 묻는다 → 따로 "기록 불러오기" 링크를 두지 않는다)
  function authAccountHtml() {
    if (!authReady()) return "";
    const linked = window.SB.getLinkedProviders ? window.SB.getLinkedProviders() : [];
    if (linked.length) {
      const badge = window.SB.getLinkedProviderLabel ? window.SB.getLinkedProviderLabel() : "카카오";
      const who = esc(window.SB.getLinkedName() || nickname());
      const onlyGoogle = linked.indexOf("kakao") < 0;
      return `<div class="sheet-label">계정</div>
        <div class="auth-linked">
          <span class="auth-badge${onlyGoogle ? " is-google" : ""}"><i class="auth-dot" aria-hidden="true"></i>${badge} 연동됨</span>
          <span class="auth-who">${who} · 기록 저장 중</span>
          <button class="auth-logout" type="button" data-auth="logout">로그아웃</button>
        </div>`;
    }
    return `<div class="sheet-label">계정</div>
      <div class="auth-btns">
        ${authProviderBtn("kakao", "login", "카카오 로그인")}
        ${authProviderBtn("google", "login", "Google 로그인")}
      </div>
      <p class="auth-note">로그인하면 폰을 바꿔도 내 기록이 그대로예요</p>`;
  }
  function renderAuth() {
    const el = $("kakaoAuthHome");
    if (el) {
      const html = authRowHtml();
      el.innerHTML = html;
      el.classList.toggle("hidden", !html);
    }
    const acc = $("profileSheetAccount");
    if (acc) {
      const html = authAccountHtml();
      acc.innerHTML = html;
      acc.classList.toggle("hidden", !html);
    }
  }
  function authFailText(res) {
    const code = (res && res.error) || "";
    const label = authLabel(res && res.provider);
    if (code === "not-ready") return "온라인 연결이 아직 준비되지 않았어요. 잠시 뒤 다시 시도해 주세요";
    if (code === "manual_linking_disabled") return `지금은 ${label} 연결을 쓸 수 없어요`;
    if (code === "provider_is_not_enabled" || code === "unsupported_provider") return `${label} 로그인이 아직 준비되지 않았어요`;
    return `${label} 로그인을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요`;
  }
  async function startAuthLink(provider) {
    if (!authReady()) return toast("지금은 로그인에 연결할 수 없어요. 인터넷 연결을 확인해 주세요");
    Sound.play("select");
    const res = await window.SB.linkOrSignInWith({ provider, mode: "link" });
    if (res && res.redirecting) return;
    if (res && res.needRestore) return askRestoreConfirm(provider, "conflict");
    toast(authFailText(res));
  }
  async function startAuthRestore(provider) {
    if (!authReady()) return toast("지금은 로그인에 연결할 수 없어요. 인터넷 연결을 확인해 주세요");
    Sound.play("select");
    const res = await window.SB.linkOrSignInWith({ provider, mode: "restore" });
    if (res && res.redirecting) return;
    toast(authFailText(res));
  }
  // "기록 불러오기": 어느 계정으로 저장했는지 먼저 고른다 (이 기기 기록이 바뀌므로)
  function askRestoreChoice() {
    const rp = rankInfo(readProfile()).pts;
    const warn =
      rp > 0
        ? `<p class="auth-warn">지금 이 기기에 쌓인 기록(RP ${rp.toLocaleString()})은 화면에서 사라지고, 불러온 계정의 기록으로 바뀌어요.</p>`
        : "";
    openModal({
      icon: "",
      title: "기록 불러오기",
      desc: "다른 폰에서 <b>어떤 계정으로</b> 로그인했나요?" + warn,
      bodyHtml: `<div class="auth-btns">${authProviderBtn("kakao", "restore", "카카오로 불러오기")}${authProviderBtn(
        "google",
        "restore",
        "Google로 불러오기"
      )}</div>`,
      primary: null,
      secondary: { label: "취소", onClick: closeModal },
    });
  }
  // 이미 그 계정에 다른 폰의 기록이 있을 때(연결 충돌) · 고른 provider로 불러오기 전 확인
  function askRestoreConfirm(provider, reason) {
    const conflict = reason === "conflict";
    const label = authLabel(provider);
    const rp = rankInfo(readProfile()).pts;
    const head = conflict
      ? `이 ${label} 계정은 <b>이미 다른 폰에서 기록을 저장한 계정</b>이에요.`
      : `다른 폰에서 ${label}로 저장해 둔 기록을 이 기기로 불러와요.`;
    const warn =
      rp > 0
        ? `<p class="auth-warn">지금 이 기기에 쌓인 기록(RP ${rp.toLocaleString()})은 화면에서 사라지고, ${label} 계정의 기록으로 바뀌어요.</p>`
        : "";
    openModal({
      icon: "",
      title: `${label} 기록 불러오기`,
      desc: head + warn,
      primary: {
        label: "불러오기",
        onClick: () => {
          closeModal();
          startAuthRestore(provider);
        },
      },
      secondary: { label: "취소", onClick: closeModal },
    });
  }
  function askAuthLogout() {
    const label = (window.SB.getLinkedProviderLabel && window.SB.getLinkedProviderLabel()) || "카카오";
    openModal({
      icon: "",
      title: "로그아웃",
      desc: `<b>${label} 계정의 기록은 서버에 그대로 남아요.</b><br>이 기기는 익명으로 돌아가고, 기기에 보이던 기록은 0부터 시작해요. 다시 로그인하면 불러올 수 있어요.`,
      primary: {
        label: "로그아웃",
        onClick: async () => {
          closeModal();
          const res = await window.SB.authSignOut();
          resetLocalProgress();
          if (res && res.ok) pushCloud(0);
          renderAuth();
          toast(res && res.ok ? "로그아웃했어요 · 다시 로그인하면 기록을 불러와요" : "로그아웃하지 못했어요. 잠시 뒤 다시 시도해 주세요", res && res.ok ? undefined : "var(--warn)");
        },
      },
      secondary: { label: "취소", onClick: closeModal },
    });
  }

  // 계정 삭제(탈퇴) (privacy.html · delete-account.html · supabase/server_rp.sql delete_my_data())
  // 서버의 내 프로필·경기 기록과 계정(익명 식별자·카카오/Google 연결)을 지우고, 이 기기는 새 익명 계정으로 다시 시작한다.
  // 이 기기의 점수·전적도 0부터 시작한다 (닉네임·캐릭터는 이 기기에 그대로 남는다).
  let deletingAccount = false;
  function askDeleteServerData() {
    if (!authReady()) return toast("지금은 서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요");
    Sound.play("select");
    // 확인 창을 연 순간의 계정. 지우기 직전에 지금 세션과 같은지 다시 본다 (다른 탭에서 계정이 바뀐 경우)
    const uid = window.SB.userId;
    const linked = (window.SB.getLinkedProviderLabel && window.SB.getLinkedProviderLabel()) || "";
    const who = linked ? `${linked} 로그인을 연결한 계정` : "이 기기의 익명 계정";
    openModal({
      icon: "",
      title: "계정을 삭제할까요?",
      desc:
        `<b>${esc(who)}</b>을 삭제해요.<br><br>` +
        `서버(Supabase)에 저장된 <b>내 프로필·경기 기록과 계정${linked ? "(로그인 연결 포함)" : ""}</b>이 지워지고 랭킹판에서도 사라져요. ` +
        `이 기기의 점수·전적도 0부터 시작해요 (닉네임과 캐릭터는 이 기기에 그대로).<br><br>` +
        `삭제한 뒤에도 게임은 새 익명 계정으로 계속할 수 있어요. <b>되돌릴 수 없어요.</b>`,
      primary: {
        label: "계정 삭제",
        onClick: async () => {
          closeModal();
          if (deletingAccount) return;
          if (!authReady()) return toast("지금은 서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요");
          deletingAccount = true;
          freezeCloud();
          try {
            const res = await window.SB.deleteMyData({ expectUserId: uid });
            if (res && res.ok) {
              resetLocalProgress();
              Store.remove("bcw_clears");
              Store.remove("bcw_single");
              clearSwitchPending();
              matchIds.clear();
              renderProfile();
              renderHomeRecord();
              renderAll();
              renderAuth();
              if (!res.account) {
                // 서버 함수가 예전 것이거나 계정 줄을 지우지 못했다: 기록만 지워졌다고 정확히 알린다
                toast("서버 기록은 지웠어요 · 계정 삭제는 끝내지 못했으니 개인정보처리방침의 문의처로 알려 주세요", "var(--warn)");
              } else if (!res.fresh) {
                toast("계정과 서버 기록을 지웠어요 · 앱을 다시 열면 새로 시작해요", "var(--primary)");
              } else {
                toast("계정과 서버 기록을 지웠어요 · 새 익명 계정으로 시작해요", "var(--primary)");
              }
              return;
            }
            if (res && res.reason === "account_changed") {
              renderAuth();
              toast("그 사이 로그인 계정이 바뀌어 삭제를 멈췄어요 · 앱을 다시 열고 확인해 주세요", "var(--danger)");
              return;
            }
            if (res && res.reason === "no_function") {
              toast("서버가 아직 삭제 기능을 준비하지 못했어요 · 개인정보처리방침의 문의처로 알려 주세요", "var(--danger)");
              return;
            }
            toast("계정을 삭제하지 못했어요 · 인터넷 연결을 확인하고 다시 시도해 주세요", "var(--danger)");
          } finally {
            deletingAccount = false;
            unfreezeCloud();
          }
        },
      },
      secondary: { label: "취소", onClick: closeModal },
    });
  }

  // 로그인에서 돌아온 결과 처리 (연결됨 · 다른 계정 기록 · 이미 연결된 계정 · 실패)
  // cloud = { cloudOk } : 서버 profiles 조회까지 성공했는지. 실패면 "복원 성공" 안내를 하지 않는다
  function afterAuthEvent(ev, cloud) {
    renderAuth();
    const label = authLabel(ev.provider);
    const cloudOk = !cloud || cloud.cloudOk !== false;
    if (ev.type === "linked") {
      if (!Store.get("bcw_name", "").trim()) {
        // 이메일은 공개 닉네임으로 쓰지 않는다: 정리된 표시 이름 또는 기본 랜덤 닉네임(도전자123)
        let name = String(ev.suggestNickname || (window.SB.suggestNickname && window.SB.suggestNickname()) || "").slice(0, NICK_LEN_MAX);
        // 닉네임 규칙(2~6자·한글/영문/숫자·금칙어)에 안 맞으면 기본 랜덤 닉네임(도전자123)으로
        if (!validateNameValue(name, false).ok) name = (window.SB.randomNickname && window.SB.randomNickname()) || "";
        if (name) {
          Store.set("bcw_name", name);
          $("nickname").value = name;
          $("onlineName").value = name;
          renderProfile();
          pushCloud(200);
        }
      }
      toast(`${label}에 연결했어요 · 폰을 바꿔도 기록이 남아요`, "var(--primary)");
    } else if (ev.type === "switched") {
      toast(
        cloudOk ? `${label} 계정의 기록을 불러왔어요` : `${label} 계정으로 바뀌었지만 서버 기록을 확인하지 못했어요 · 이 기기 기록은 그대로예요`,
        cloudOk ? "var(--primary)" : "var(--warn)"
      );
    } else if (ev.type === "link_conflict") {
      askRestoreConfirm(ev.provider, "conflict");
    } else if (ev.type === "error") {
      toast(`${label} 로그인을 마치지 못했어요 · ` + (ev.message || "다시 시도해 주세요"), "var(--warn)");
    }
  }

  // ---------- 🏆 랭킹 ----------
  // profiles에서 RP 높은 순 100명 + 내 순위를 보여 준다 (js/sb.js)
  // 내 순위는 100등 밖이어도 맨 위 "내 순위" 칸에 항상 나온다.
  const RANK_TOP = 100;
  let rankLoading = false;
  // 오락실 하이스코어 순위 표기: 1ST 2ND 3RD 4TH …
  function ordinal(n) {
    const t = n % 100;
    const suf = t >= 11 && t <= 13 ? "TH" : { 1: "ST", 2: "ND", 3: "RD" }[n % 10] || "TH";
    return n + suf;
  }
  async function openRanking() {
    renderRanking({ loading: true });
    $("rankModal").classList.add("open");
    Sound.play("select");
    if (rankLoading) return;
    if (!window.SB || !window.SB.ready) {
      return renderRanking({ error: "랭킹을 불러올 수 없어요" });
    }
    rankLoading = true;
    const data = await window.SB.whenReady((api) => api.leaderboard(RANK_TOP)).catch(() => null);
    rankLoading = false;
    if (!window.SB.enabled) return renderRanking({ error: "온라인 랭킹에 연결하지 못했어요. 인터넷 연결을 확인해 주세요" });
    renderRanking(data ? { data } : { error: "랭킹을 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요" });
  }
  function closeRanking() {
    $("rankModal").classList.remove("open");
  }
  function rankPlayerHtml(row) {
    const name = String(row.nickname || "플레이어").slice(0, 12);
    const av = avatarById(row.avatar_id);
    const info = rankFromPts(row.rp);
    const w = Number(row.wins) || 0;
    const l = Number(row.losses) || 0;
    const d = Number(row.draws) || 0;
    const best = Number(row.best_score) || 0;
    const isMine = !!window.SB && row.id === window.SB.userId;
    return `<span class="rank-av">${av ? av.svg : "🙂"}</span>
      <div class="rank-info">
        <div class="rank-line"><b class="rank-name">${esc(name)}</b>${isMine ? '<i class="rank-me-tag">나</i>' : ""}${rankBadge(info.rank, "sm")}</div>
        <div class="rank-sub">${w}승 ${l}패${d ? ` ${d}무` : ""} · 최고 ${best.toLocaleString()}점</div>
      </div>
      <span class="rank-rp"><b>${info.pts.toLocaleString()}</b><i>RP</i></span>`;
  }
  function renderRanking(state) {
    const meEl = $("rankMe");
    const listEl = $("rankList");
    const noteEl = $("rankNote");
    if (!meEl || !listEl) return;
    if (state.loading) {
      meEl.innerHTML = `<div class="rank-me-loading">내 기록을 확인하는 중…</div>`;
      listEl.innerHTML = `<div class="rank-loading">랭킹을 불러오는 중…</div>`;
      noteEl.textContent = "";
      return;
    }
    if (state.error) {
      meEl.innerHTML = `<div class="rank-me-loading">랭킹</div>`;
      listEl.innerHTML = `<div class="rank-loading">${esc(state.error)}</div>`;
      noteEl.textContent = "";
      return;
    }
    const { top, me, rank, total } = state.data;
    const myInfo = me ? rankFromPts(me.rp) : rankFromPts(rankInfo(readProfile()).pts);
    const myName = me ? String(me.nickname || nickname()) : nickname();
    const myAv = avatarById(me ? me.avatar_id : readProfile().avatar);
    const myW = me ? Number(me.wins) || 0 : readRecord().w;
    const myL = me ? Number(me.losses) || 0 : readRecord().l;
    const myD = me ? Number(me.draws) || 0 : readRecord().d;
    meEl.innerHTML = `<div class="rank-me-label">내 순위</div>
      <div class="rank-me-row">
        <span class="rank-me-pos">${rank ? rank + "위" : "—"}</span>
        <span class="rank-av">${myAv ? myAv.svg : "🙂"}</span>
        <div class="rank-info">
          <div class="rank-line"><b class="rank-name">${esc(myName)}</b>${rankBadge(myInfo.rank, "sm")}</div>
          <div class="rank-sub">${myW}승 ${myL}패${myD ? ` ${myD}무` : ""} · 최고 ${Number(me ? me.best_score : readBestScore()).toLocaleString()}점</div>
        </div>
        <span class="rank-rp"><b>${myInfo.pts.toLocaleString()}</b><i>RP</i></span>
      </div>`;
    if (!top.length) {
      listEl.innerHTML = `<div class="rank-loading">아직 기록이 없어요. 첫 판을 하면 여기에 올라갑니다!</div>`;
    } else {
      listEl.innerHTML = top
        .map((row, i) => `<div class="rank-row${window.SB && row.id === window.SB.userId ? " me" : ""}">
          <span class="rank-no${i < 3 ? " top" : ""}">${ordinal(i + 1)}</span>
          ${rankPlayerHtml(row)}
        </div>`)
        .join("");
    }
    noteEl.textContent = `RP = 누적 점수 + 클리어×100 + 배틀 승×300${total ? ` · 참가자 ${total.toLocaleString()}명` : ""}`;
  }
  // 캐릭터는 모두 픽셀 그림 (이모지로 온 것도 픽셀 캐릭터로 바꿔 그린다)
  // 예전 버전·다른 기기에서 온 이모지 캐릭터도 픽셀 캐릭터로 바꿔 보여준다
  const EMOJI_AVATAR = { "🐸": "frog", "🐥": "chick", "🐤": "chick", "🐰": "rabbit", "🐱": "cat", "🐼": "panda", "🦊": "fox", "🥬": "baechu" };
  function pixAvatarFor(v) {
    if (!v) return null;
    if (EMOJI_AVATAR[v]) return avatarById(EMOJI_AVATAR[v]);
    // 그 밖의 이모지(🐯 🐻 😎 🤖 …)는 글자 코드로 캐릭터 하나를 고정해 고른다
    let h = 0;
    for (const ch of String(v)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return AVATARS[h % AVATARS.length];
  }
  function avatarHtml(p, cls = "") {
    const a = avatarById(p && p.avatar) || pixAvatarFor(p && p.avatar);
    if (a) return `<span class="avatar-badge ${cls}" title="${esc(a.name)}">${a.svg}</span>`;
    return `<span class="avatar-emoji">${esc((p && p.avatar) || "🙂")}</span>`;
  }
  function rankBadge(rank, cls = "") {
    if (!RANKS.includes(rank)) return "";
    return `<span class="rank-badge ${cls}" data-rank="${esc(rank)}">${esc(rank)}</span>`;
  }
  function renderProfile() {
    const p = readProfile();
    const info = rankInfo(p);
    const av = avatarById(p.avatar);
    $("profileAvatar").innerHTML = av ? av.svg : "";
    const rival = avatarById(p.avatar === "panda" ? "fox" : "panda");
    if ($("homeArtSolo")) $("homeArtSolo").innerHTML = av ? av.svg : "";
    if ($("homeArtDuo")) $("homeArtDuo").innerHTML = (av ? av.svg : "") + '<span class="duo-vs">VS</span>' + (rival ? rival.svg : "");
    $("profileRank").textContent = info.rank;
    $("profileRank").dataset.rank = info.rank;
    $("profileName").textContent = nickname();
    // 맨 위 줄은 이름 · 배틀 전적만 (계급은 아래 계급 카드에 한 번만)
    const rec = readRecord();
    const recText = `${rec.w}승 ${rec.l}패${rec.d ? ` ${rec.d}무` : ""}`;
    $("profileStats").textContent = recText;
    // 계급은 명성으로 정해진다 (누적 점수와 다른 숫자라 단위를 "명성"으로 붙인다)
    $("profileTotal").textContent = `명성 ${info.pts.toLocaleString()}`;
    $("rankBar").style.width = `${info.pct}%`;
    $("profileRankNext").textContent = info.next === null ? "최고 계급 전설 달성!" : `다음 ${RANKS[info.idx + 1]}까지 명성 ${info.need.toLocaleString()}`;
    // 내 정보 창: 누적 기록
    $("profileSheetStats").innerHTML =
      `<span><b>${esc(info.rank)}</b>계급</span>` +
      `<span><b>${info.pts.toLocaleString()}</b>명성</span>` +
      `<span><b>${p.score.toLocaleString()}</b>누적 점수</span>` +
      `<span><b>${esc(recText)}</b>배틀 전적</span>`;
  }
  // ---------- 내 정보 창 (닉네임 · 캐릭터 · 누적 기록) ----------
  function openProfileSheet() {
    renderProfile();
    renderAvatarStrip();
    clearTimeout(savedTimer);
    $("profileSaved").textContent = SAVED_HINT;
    $("profileSaved").classList.remove("on");
    $("profileSheet").classList.remove("hidden");
  }
  function closeProfileSheet() {
    const el = $("nickname");
    // 고치다 만 닉네임은 닫을 때 확정한다 (change 이벤트가 안 날 수도 있어서)
    if (document.activeElement === el) el.blur();
    $("profileSheet").classList.add("hidden");
  }
  // 내 정보 창의 저장 표시: 저장되면 초록 ✓ 로 잠깐 바뀌었다가 안내 문구로 돌아간다
  const SAVED_HINT = "닉네임 · 캐릭터는 바꾸면 바로 저장돼요";
  let savedTimer = 0;
  function flashSaved(text) {
    const el = $("profileSaved");
    if (!el) return;
    clearTimeout(savedTimer);
    el.textContent = text;
    el.classList.add("on");
    savedTimer = setTimeout(() => {
      el.textContent = SAVED_HINT;
      el.classList.remove("on");
    }, 2200);
  }
  function renderAvatarStrip() {
    const cur = readProfile().avatar;
    const el = $("avatarStrip");
    el.innerHTML = "";
    AVATARS.forEach((a) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "avatar-choice" + (a.id === cur ? " active" : "");
      b.title = a.name;
      b.setAttribute("aria-label", `캐릭터 ${a.name}`);
      b.innerHTML = a.svg;
      b.onclick = () => {
        const p = readProfile();
        p.avatar = a.id;
        saveProfile(p);
        Sound.play("select");
        renderProfile();
        renderAvatarStrip();
        updateMyAvatar();
        pushCloud(300);
        flashSaved(`✓ 캐릭터 '${a.name}' 저장됐어요`);
      };
      el.appendChild(b);
    });
  }
  // 캐릭터를 바꾸면 로비·게임·온라인 방에도 바로 반영한다
  function updateMyAvatar() {
    const id = readProfile().avatar;
    if (S.me && S.me.id === "me") S.me.avatar = id;
    if (Array.isArray(S.players) && S.players[0] && S.players[0].id === "me") S.players[0].avatar = id;
    if (ON.room && Array.isArray(ON.players)) {
      const me = ON.players.find((x) => x.id === ON.myId);
      if (me) me.avatar = id;
    }
    if (S.board) renderAll();
    if (ON.room) renderOnline();
  }

  // 주제 고르기 버튼 줄 (싱글 화면, 배틀 대기실에서 같이 쓴다)
  function renderThemeChips(el, selected, onPick) {
    el.innerHTML = "";
    const counts = readClears().byTheme;
    [{ id: RANDOM_THEME, emoji: "🎲", name: "랜덤" }, ...THEMES].forEach((t) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "theme-chip" + (t.id === selected ? " active" : "");
      const n = Number(counts[t.id]) || 0;
      btn.innerHTML = `<span>${esc(t.name)}</span>${n ? `<i>${n}</i>` : ""}`;
      btn.onclick = () => {
        if (t.id === selected) return;
        Sound.play("select");
        onPick(t.id);
      };
      el.appendChild(btn);
    });
    const active = el.querySelector(".active");
    if (active) active.scrollIntoView({ block: "nearest", inline: "center" });
  }

  // ---------- 진행 중인 배틀 표시 ----------
  // 배틀이 시작되면 표시를 남기고, 결과가 나오거나 기권하면 지운다.
  // 새로고침·탭 닫기로 표시가 남아 있으면 다음에 열 때 패배로 기록한다.
  const LIVE_KEY = "bcw_live";
  const live = { chan: null, askedId: null, answered: false };
  try {
    // 같은 게임을 연 다른 탭과 주고받는 통로
    live.chan = new BroadcastChannel("bcw_live");
    live.chan.onmessage = (e) => {
      if (e.data === "ask") {
        if (S.liveId) live.chan.postMessage("alive:" + S.liveId);
      } else if (e.data === "alive:" + live.askedId) {
        live.answered = true;
      }
    };
  } catch (e) {}

  function markLive() {
    S.liveId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    Store.set(LIVE_KEY, S.liveId);
  }
  function clearLive() {
    if (S.liveId && Store.get(LIVE_KEY) === S.liveId) Store.remove(LIVE_KEY);
    S.liveId = null;
  }
  // 끝내지 못한 배틀이 남아 있으면 패배로 기록한다.
  // 다른 탭에서 지금 하고 있는 배틀일 수 있어서, 먼저 물어보고 대답이 없을 때만 처리한다
  function settleAbandoned() {
    const id = Store.get(LIVE_KEY);
    if (!id) return;
    live.askedId = id;
    if (live.chan) live.chan.postMessage("ask");
    setTimeout(
      () => {
        if (live.answered || Store.get(LIVE_KEY) !== id) return;
        Store.remove(LIVE_KEY);
        addRecord("lose");
        renderHomeRecord();
        toast("지난 배틀을 도중에 나가서 패배로 기록됐어요", "var(--danger)");
      },
      live.chan ? 500 : 0
    );
  }

  // ---------- 홈 ----------
  function renderHomeRecord() {
    const rec = readRecord();
    $("homeRecord").textContent = `배틀 전적 ${rec.w}승 ${rec.l}패${rec.d ? ` ${rec.d}무` : ""}`;
  }

  function goHome() {
    quickToken++; // 기다리던 빠른 대전 취소
    lobbyFromSingle = false;
    if (ON.room || ON.phase !== "idle") closeRoom(); // 연결 중이던 것도 취소
    lobbyDisconnect();
    stopBattle();
    stopSingleRace();
    leaveDaily();
    S.singleRace = null;
    S.clearing = false;
    S.race = null;
    hideClearFx();
    $("modal").classList.remove("open");
    S.modalOpen = false;
    S.mode = null;
    S.board = null;
    input.value = "";
    $("nickname").value = Store.get("bcw_name", "");
    renderHomeRecord();
    renderDailyCard();
    renderProfile();
    renderAvatarStrip();
    renderAuth();
    showScreen("Home");
  }

  // ---------- 대기실 ----------
  function buildPlayers(mode) {
    const cfg = MODES[mode];
    // 내 캐릭터와 같은 CPU 는 빼서 누가 누군지 헷갈리지 않게
    const mine = readProfile().avatar;
    const profiles = shuffle(BOT_PROFILES.filter((b) => b.avatar !== mine));
    return cfg.teams.map((team, i) => {
      const idxInTeam = cfg.teams.slice(0, i).filter((t) => t === team).length;
      const color = cfg.teamMode ? TEAM_INFO[team].colors[idxInTeam] : FFA_COLORS[i];
      if (i === 0) return { id: "me", name: nickname(), avatar: readProfile().avatar, team, color, isBot: false, score: 0 };
      const p = profiles[i - 1];
      return { id: "bot" + i, name: "AI " + p.name, avatar: p.avatar, team, color, isBot: true, score: 0 };
    });
  }

  // 홈 → 싱글 모드 선택 화면
  // 싱글 화면 아래: 내 기록 + 팁 한 줄 (열 때마다 다른 팁)
  const SINGLE_TIPS = [
    "단어를 먼저 맞히면 글자당 10점! 짧은 단어부터 노려 보세요",
    "누가 맞힌 단어는 모두의 판에 공개돼요. 겹치는 글자를 단서로 쓰세요",
    "단어 2개를 맞힐 때마다 아이템이 하나 생겨요 (최대 4칸)",
    "먹물은 상대 판을 가리고, 얼리기는 잠깐 답을 못 내게 해요",
    "가로·세로가 겹치는 칸은 '방향 전환'으로 다른 단어를 볼 수 있어요",
    "타임어택은 판을 다 풀 때마다 보너스 점수가 붙어요",
    "오늘의 퍼즐은 모두 같은 문제예요. 카톡으로 기록을 겨뤄 보세요",
  ];
  let singleTipIdx = Math.floor(Math.random() * SINGLE_TIPS.length);
  function renderSingleStats() {
    const best = Number(Store.get("bcw_race_best", "0")) || 0;
    const rec = readRecord();
    const info = rankInfo(readProfile());
    $("singleStats").innerHTML =
      `<span><b>${best.toLocaleString()}점</b>타임어택 최고</span>` +
      `<span><b>${readClears().total.toLocaleString()}판</b>다 푼 퍼즐</span>` +
      `<span><b>${rec.w}승 ${rec.l}패${rec.d ? ` ${rec.d}무` : ""}</b>배틀 전적</span>` +
      `<span><b>${esc(info.rank)}</b>계급</span>`;
    singleTipIdx = (singleTipIdx + 1) % SINGLE_TIPS.length;
    $("singleTip").textContent = SINGLE_TIPS[singleTipIdx];
  }
  function openSingleMenu() {
    showScreen("Single");
    renderSingleStats();
  }

  // 싱글 모드 선택에서 들어온 CPU 대기실은 뒤로가기가 싱글 선택 화면으로 돌아간다
  let lobbyFromSingle = false;
  function openLobby(mode) {
    lobbyFromSingle = true;
    S.mode = mode;
    S.players = buildPlayers(mode);
    $("lobbyTitle").textContent = MODES[mode].title;
    renderLevelSeg();
    renderLobbyThemes();
    renderLobbySlots();
    showScreen("Lobby");
  }

  function renderLevelSeg() {
    document.querySelectorAll("#levelSeg button").forEach((b) => b.classList.toggle("active", b.dataset.level === S.level));
  }

  function renderLobbyThemes() {
    renderThemeChips($("lobbyThemes"), S.battleTheme, (id) => {
      S.battleTheme = id;
      Store.set("bcw_battle_theme", id);
      renderLobbyThemes();
    });
  }

  function renderLobbySlots() {
    const cfg = MODES[S.mode];
    const el = $("lobbySlots");
    el.innerHTML = "";
    S.players.forEach((p, i) => {
      const prev = S.players[i - 1];
      if (i > 0 && (!cfg.teamMode || prev.team !== p.team)) {
        const vs = document.createElement("div");
        vs.className = "vs-divider";
        vs.textContent = "VS";
        el.appendChild(vs);
      }
      const row = document.createElement("div");
      row.className = "slot";
      row.style.setProperty("--pc", p.color);
      const tag = cfg.teamMode ? TEAM_INFO[p.team].name : p.isBot ? "AI" : "나";
      const rank = isMe(p) ? rankInfo(readProfile()).rank : "";
      row.innerHTML = `<span class="slot-avatar">${avatarHtml(p)}</span><span class="slot-name">${displayName(p)}</span>${rank ? rankBadge(rank, "sm slot-rank") : ""}<span class="slot-tag">${tag}</span>`;
      el.appendChild(row);
    });
  }

  // ---------- 배틀 ----------
  const botApi = {
    isRunning: () => S.running,
    board: () => S.board,
    claim: (player, w) => claimByBot(player, w),
  };

  // AI 달리기: CPU 배틀은 내 기기에서, 친구와 대전은 방장 기기에서만 돌린다
  // (손님 화면의 AI는 방장이 보낸 점수·단어만 따라간다)
  function makeBots() {
    if (isOnline() && !ON.isHost) return [];
    return S.players.filter((p) => p.isBot).map((p) => new BotRunner(botApi, p, S.level));
  }

  // CPU 배틀: 판을 새로 짜서 시작
  function startBattle() {
    S.me = S.players[0];
    S.me.name = nickname();
    beginBattle(freshPuzzle(S.battleTheme));
  }

  // 배틀 공통 시작 (CPU 배틀, 온라인 대전). S.players와 S.me는 미리 정해 둔다
  function beginBattle(puzzle) {
    stopBattle();
    S.pendingResult = null;
    // 배틀(CPU·친구와 대전)은 한 판을 다 풀어도 끝나지 않고 CLEAR 후 다음 ROUND로 이어지는 스피드 레이싱.
    // 친구와 대전은 방장이 CLEAR와 다음 판을 정해서 보낸다
    S.race = { round: 1, clears: 0 };
    S.clearing = false;
    track("game_start", {
      mode: S.mode || "battle",
      theme: String(puzzle.themeId || "random"),
      level: isOnline() ? "online" : S.level,
      players: S.players.length,
    });
    S.players.forEach((p) => {
      p.score = 0;
      p.items = [];
      p.combo = 0;
      p.solves = 0;
      p.doubleNext = false;
      p.inkUntil = 0;
      p.freezeUntil = 0;
      p.roundClears = 0;
    });
    $("clueBanner").classList.remove("inked");
    $("answerSection").classList.remove("frozen");
    const gw = $("grid").parentElement;
    if (gw) gw.classList.remove("inked");
    S.board = new Board(puzzle);
    S.board.revealCovered(null);
    S.hintsLeft = BATTLE_HINTS;
    S.timeLeft = BATTLE_SECONDS;
    input.value = "";
    selectWordStart(firstWord());

    $("gameTitle").textContent = `${modeCfg().title} · ${puzzle.name || ""}`;
    $("singleHeader").classList.add("hidden");
    $("battleHeader").classList.remove("hidden");
    $("resetBtn").classList.add("hidden");
    showScreen("Game");
    renderAll();

    runCountdown(() => {
      S.running = true;
      markLive();
      S.bots = makeBots();
      S.bots.forEach((b) => b.start());
      // 남은 시간은 호출 횟수가 아니라 마감 시각으로 잰다 (탭이 쉬어도 3분은 3분)
      S.endsAt = Date.now() + BATTLE_SECONDS * 1000;
      S.waitingEnd = null;
      S.timerId = setInterval(tickTimer, 250);
      renderAll();
      focusAtStart();
    });
  }

  function runCountdown(done) {
    const overlay = $("countdown");
    const num = $("countdownNum");
    let n = 3;
    S.countingDown = true; // 3·2·1 중 (연결이 끊기면 경기를 시작하지 않게 확인한다)
    overlay.classList.remove("hidden");
    const step = () => {
      num.textContent = n > 0 ? n : "GO!";
      overlay.classList.toggle("go", n <= 0);
      num.classList.remove("zoom");
      void num.offsetWidth;
      num.classList.add("zoom");
      Sound.play(n > 0 ? "count" : "go");
      if (n > 0) {
        n--;
        S.countdownId = setTimeout(step, 800);
      } else {
        S.countdownId = setTimeout(() => {
          overlay.classList.add("hidden");
          S.countingDown = false;
          done();
        }, 600);
      }
    };
    step();
  }

  function stopBattle() {
    S.running = false;
    S.clearing = false;
    clearTimeout(S.roundTimer);
    S.roundTimer = null;
    hideClearFx();
    // 아이템 효과(먹물·얼음)가 남아 있으면 지우고 시작한다
    S.players.forEach((p) => {
      p.inkUntil = 0;
      p.freezeUntil = 0;
    });
    $("clueBanner").classList.remove("inked");
    $("answerSection").classList.remove("frozen");
    const gw = $("grid").parentElement;
    if (gw) gw.classList.remove("inked");
    clearLive();
    S.bots.forEach((b) => b.stop());
    S.bots = [];
    clearInterval(S.timerId);
    S.timerId = null;
    clearTimeout(S.countdownId);
    S.countingDown = false;
    clearTimeout(S.waitingEnd);
    S.waitingEnd = null;
    clearTimeout(ON.needTimer);
    $("emotePop").classList.add("hidden");
    $("countdown").classList.add("hidden");
  }

  // ---------- CLEAR! 라운드 진행 ----------
  // last = 남은 시간이 모자라 다음 판 없이 끝나는 경우
  function showClearFx(round, name, bonus, last = false) {
    const el = $("clearFx");
    if (!el) return;
    $("clearRound").textContent = `ROUND ${round}`;
    $("clearName").textContent = name ? `${name} 마지막 단어!` : "퍼즐 올 클리어!";
    $("clearBonus").textContent = `+${bonus} 보너스`;
    $("clearNext").textContent = last ? "시간이 다 됐어요!" : `다음 ROUND ${round + 1} 준비!`;
    el.classList.remove("hidden");
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
  }
  function hideClearFx() {
    const el = $("clearFx");
    if (!el) return;
    el.classList.remove("show");
    el.classList.add("hidden");
  }

  const raceTheme = () => (isOnline() ? ON.theme : S.battleTheme);

  // CPU 배틀: 한 판의 모든 단어를 풀면 마지막 단어를 맞힌 사람에게 보너스를 주고
  // 잠깐 CLEAR! 연출 후 남은 시간 안에서 바로 다음 판을 시작한다
  function finishRound(solverId) {
    if (!S.running || !S.race || S.clearing) return;
    S.clearing = true;
    S.bots.forEach((b) => b.stop());
    const by = playerById(solverId);
    if (by) {
      by.score += RACE_BONUS;
      by.roundClears = (by.roundClears || 0) + 1;
      S.bump.add(by.id);
    }
    S.race.clears += 1;
    const round = S.race.round;
    track("round_clear", { mode: S.mode || "battle", round, by_me: !!(S.me && by && by.id === S.me.id) });
    Sound.play("clear");
    vibrate("clear");
    const left = S.endsAt - Date.now();
    // 친구와 대전 방장: 모두에게 CLEAR를 알린다 (보너스가 들어간 점수표와 함께)
    if (isOnline() && ON.isHost) {
      sendRoom({ t: "clear", g: ON.gameId, r: round, by: solverId, clears: S.race.clears, last: left < 2600, ...scoreSnap() });
    }
    showClearFx(round, by ? by.name : "", RACE_BONUS, left < 2600);
    if (left >= 2600) preparePuzzle(raceTheme());
    renderAll();
    clearTimeout(S.roundTimer);
    if (left < 2600) {
      // 다음 판을 시작하기엔 시간이 너무 적다 → 바로 마무리
      S.roundTimer = setTimeout(() => {
        hideClearFx();
        endBattle("time");
      }, 1200);
      return;
    }
    const pause = Number(S.clearPause) > 0 ? Number(S.clearPause) : CLEAR_PAUSE;
    S.roundTimer = setTimeout(() => {
      hideClearFx();
      if (!S.running) return;
      nextRound();
    }, pause);
  }

  // puzzle·round: 친구와 대전 손님은 방장이 보낸 판과 라운드 번호로 넘어간다
  function nextRound(puzzle = null, round = null) {
    if (!S.running || !S.race) return;
    S.race.round = Number.isInteger(round) ? round : S.race.round + 1;
    if (!puzzle) puzzle = takePuzzle(raceTheme());
    if (isOnline()) {
      // 지난 판 단어를 기다리던 정답은 버린다 (단어 번호가 새 판과 겹친다)
      ON.pending.forEach(clearTimeout);
      ON.pending.clear();
      clearTimeout(ON.needTimer);
      if (ON.isHost) {
        ON.lastRoundMsg = { t: "round", g: ON.gameId, r: S.race.round, puzzle, clears: S.race.clears };
        sendRoom({ ...ON.lastRoundMsg, ...scoreSnap() });
      }
    }
    hideClearFx();
    S.board = new Board(puzzle);
    S.board.revealCovered(null);
    S.hintsLeft = BATTLE_HINTS;
    input.value = "";
    selectWordStart(firstWord());
    $("gameTitle").textContent = `${modeCfg().title} · ${puzzle.name || ""}`;
    S.bots.forEach((b) => b.stop());
    S.bots = makeBots();
    S.clearing = false;
    renderAll();
    S.bots.forEach((b) => b.start());
    focusAtStart();
  }

  function tickTimer() {
    if (!S.running) return;
    const left = Math.max(0, Math.ceil((S.endsAt - Date.now()) / 1000));
    if (left !== S.timeLeft) {
      S.timeLeft = left;
      if (left > 0 && left <= 10) Sound.play("tick");
      renderTimer();
    }
    if (left <= 0) battleExpired();
  }

  // 마감 시각이 지났으면 경기를 끝내고 true. 타이머가 밀린 사이에 득점되는 것을 막는다
  function battleExpired() {
    if (!S.running || Date.now() < S.endsAt) return false;
    S.timeLeft = 0;
    // 온라인에서 방장이 아니면 방장의 종료 신호를 기다린다. 끝내 안 오면 내 판 기준으로 끝낸다
    if (isOnline() && !ON.isHost) {
      // 6초가 지나도 안 오면 일단 결과는 보여 주되 기록은 하지 않는다 (방장 결과가 오면 그때 기록)
      if (!S.waitingEnd) S.waitingEnd = setTimeout(() => endBattle("unconfirmed"), 6000);
      return true;
    }
    endBattle("time");
    return true;
  }

  function addScore(player, words) {
    let pts = words.reduce((s, w) => s + w.len * POINTS_PER_LETTER, 0);
    // ⚡ 점수 2배 아이템: 다음에 맞히는 단어 하나만 두 배
    if (pts > 0 && player.doubleNext) {
      pts *= 2;
      player.doubleNext = false;
    }
    if (pts > 0) {
      player.score += pts;
      S.bump.add(player.id);
    }
    return pts;
  }

  // ---------- 배틀 아이템 ----------
  const randomItemKind = () => ITEM_KINDS[Math.floor(Math.random() * ITEM_KINDS.length)];

  // 아이템 받기 (칸이 4개 차면 더 안 들어간다)
  function gainItems(player, count = 1) {
    if (!isBattle() || !player) return [];
    if (!Array.isArray(player.items)) player.items = [];
    const got = [];
    for (let n = 0; n < count && player.items.length < ITEM_SLOTS; n++) {
      const kind = randomItemKind();
      player.items.push(kind);
      got.push(kind);
    }
    // 지금까지 받은 아이템 수 (온라인 손님은 이 값이 늘었을 때 "획득" 알림을 띄운다)
    player.itemsGot = (player.itemsGot || 0) + got.length;
    notifyItems(player, got);
    return got;
  }

  function notifyItems(player, got) {
    if (got.length && isMe(player)) {
      Sound.play("item");
      const txt = got.map((k) => ITEMS[k].label).join(" · ");
      // 점수 알림을 먼저 보여주고 아이템 알림은 잠깐 뒤에
      setTimeout(() => S.running && toast(`${txt} 획득!`, player.color), 800);
      if (S.board) renderItemBar();
    }
  }

  // 단어를 맞힌 사람의 콤보·아이템. (자동으로 드러난 단어는 부르지 않는다)
  function rewardSolve(player) {
    if (!player) return;
    player.combo = (player.combo || 0) + 1;
    player.solves = (player.solves || 0) + 1;
    // 온라인 손님은 아이템을 스스로 뽑지 않는다. 방장이 뽑은 결과(점수표의 iv)를 그대로 받는다
    if (isOnline() && !ON.isHost) return;
    const n = (player.solves % 2 === 0 ? 1 : 0) + (player.combo % 3 === 0 ? 1 : 0);
    if (n) gainItems(player, n);
  }

  // 아이템으로 모르는 글자 하나 열기. 열 글자가 없으면 false
  function revealOneLetter() {
    const b = S.board;
    const w = activeWord();
    if (!b || !w || b.isSolved(w)) return false;
    const k = w.cells.find((x) => !b.isKnown(x));
    if (!k) return false;
    b.hinted.add(k);
    animateCells([k], "pop");
    return true;
  }

  function delayBot(player, ms) {
    const runner = S.bots.find((r) => r.player.id === player.id);
    if (runner) runner.delay(ms);
  }

  // 아이템 효과 적용. kind, 쓴 사람, 당한 사람(자신용이면 null)
  function applyItem(kind, byId, toId) {
    const item = ITEMS[kind];
    const by = playerById(byId);
    if (!item || !by) return false;

    // 힌트 아이템은 쓴 사람 화면에서만 글자를 연다 (useHintItem). 남이 쓴 것은 내 화면과 상관없다
    if (kind === "hint") return true;
    if (kind === "x2") {
      by.doubleNext = true;
      Sound.play("item");
      if (by.id === S.me.id) {
        vibrate("item");
        toast("다음 단어는 점수 2배!", by.color);
      } else {
        toast(`${by.name} 님이 점수 2배를 켰어요`, by.color);
      }
      renderAll();
      return true;
    }

    const to = playerById(toId);
    if (!to || to.id === by.id) return false;
    to[kind === "ink" ? "inkUntil" : "freezeUntil"] = Date.now() + item.ms;
    if (to.isBot) delayBot(to, kind === "ink" ? 1800 : item.ms);
    if (to.id === S.me.id) {
      Sound.play(kind);
      vibrate(kind);
      toast(
        kind === "ink" ? `${by.name} 님의 먹물! 판이 4초 동안 가려져요` : `${by.name} 님에게 입력이 얼었어요! 3.5초`,
        "var(--danger)"
      );
    } else {
      if (by.id === S.me.id) {
        Sound.play("attack");
        vibrate("attack");
      }
      toast(`${by.name} → ${to.name} ${item.label}!`, by.color);
    }
    renderAll();
    setTimeout(renderAll, item.ms + 80);
    return true;
  }

  // 내 아이템 칸 i 사용
  function useItemAt(i) {
    if (!isBattle() || !S.running || S.modalOpen) return;
    const items = (S.me && S.me.items) || [];
    const kind = items[i];
    if (!kind) return;
    const item = ITEMS[kind];
    // 힌트 아이템도 다른 아이템처럼 누르면 바로 효과가 난다: 글자 하나를 연다 (횟수를 늘리는 것이 아니다, 사용자 확정 2026-12-23)
    if (kind === "hint") {
      useHintItem(i);
      return;
    }
    if (item.self) {
      items.splice(i, 1);
      applyItem(kind, S.me.id, null);
      sendItemMessage(kind, null);
      renderAll();
      return;
    }
    const target = pickAttackTarget(S.me);
    if (!target) return;
    items.splice(i, 1);
    applyItem(kind, S.me.id, target.id);
    sendItemMessage(kind, target.id);
    renderAll();
  }

  // 온라인 대전: 아이템 사용을 모두에게 알린다 (점수 2배도 함께 알려야 점수가 서로 맞는다)
  function sendItemMessage(kind, toId) {
    if (!isOnline() || !ON.room || !ON.gameId) return;
    if (!ON.isHost) ON.itemWait = Date.now() + 3000;
    // by를 같이 보내야 받는 사람 화면에서 "누가 썼는지"를 알 수 있다 (from은 통신용)
    const msg = { t: "item", g: ON.gameId, k: kind, by: ON.myId, ...(ON.isHost ? scoreSnap() : {}) };
    if (toId) msg.to = toId;
    sendRoom(msg);
  }

  // CPU 로봇이 아이템을 쓴다 (주로 먹물·얼리기, 가끔 점수 2배)
  function maybeBotItem(bot) {
    if (!isBattle() || !S.running || !bot.items || !bot.items.length) return;
    let chance = BOT_ITEM_CHANCE[S.level] != null ? BOT_ITEM_CHANCE[S.level] : 0.32;
    // 이미 앞서고 있으면 더 몰아치지 않는다
    const bestOpp = Math.max(0, ...opponentsOf(bot).map((p) => p.score));
    if (bot.score > bestOpp) chance *= 0.5;
    if (Math.random() > chance) return;
    let idx = bot.items.findIndex((k) => !ITEMS[k].self);
    if (idx < 0) idx = bot.items.indexOf("x2");
    if (idx < 0) return;
    setTimeout(() => {
      if (!S.running || !S.board || !bot.items) return;
      const kind = bot.items[idx];
      if (!kind) return;
      const target = ITEMS[kind].self ? null : pickAttackTarget(bot);
      if (!ITEMS[kind].self && !target) return;
      bot.items.splice(idx, 1);
      applyItem(kind, bot.id, target ? target.id : null);
      // 온라인: 방장이 쓴 AI 아이템도 모두에게 알린다 (먹물·얼리기·점수 2배가 같이 보이게)
      if (isOnline() && ON.isHost) {
        const msg = { t: "item", g: ON.gameId, k: kind, by: bot.id, ...scoreSnap() };
        if (target) msg.to = target.id;
        sendRoom(msg);
      }
      renderAll();
    }, 900 + Math.random() * 1500);
  }

  function claimByBot(player, w) {
    const b = S.board;
    if (!S.running || b.isSolved(w)) return;
    if (battleExpired()) return;
    const wasMine = activeWord() === w;
    b.claim(w, player.id);
    const pts = addScore(player, [w]);
    rewardSolve(player);
    if (player.isBot) maybeBotItem(player);
    const covered = b.revealCovered(null);

    // 친구와 대전: 방장이 맞힌 AI의 점수를 손님들에게도 알린다
    if (isOnline() && ON.isHost) {
      sendRoom({ t: "claimed", g: ON.gameId, r: S.race ? S.race.round : undefined, w: w.id, by: player.id, pts, c: player.combo, ...scoreSnap() });
    }

    Sound.play(player.team === S.me.team ? "ally" : "opponent");
    toast(`${player.name} '${w.word}' +${pts}`, player.color);

    // 내가 풀던 단어를 뺏겼으면 다음 단어로
    const aw = activeWord();
    if (!aw || b.isSolved(aw)) {
      if (wasMine && normalize(input.value)) toast(`${player.name}에게 '${w.word}'를 뺏겼어요!`, player.color);
      input.value = "";
      moveToCrossingWord(aw || w);
    }
    renderAll();
    animateCells([...w.cells, ...covered.flatMap((x) => x.cells)], "pop");
    if (b.allSolved()) {
      if (S.race) finishRound(player.id);
      else endBattle("all");
    }
  }

  // ---------- 결과 자랑 복사 (워들식 7×7 이모지 그리드) ----------
  // 판 상태를 그대로 이모지 격자로: 막힌 칸 ⬛ · 빈 칸 ⬜ · 내 칸 🟦 · 상대/AI 🟥🟨🟩
  // (그리는 규칙은 js/share.js, 여기서는 지금 판을 그 모양으로 옮겨 준다)
  const Share = window.BCWShare || null;

  function resultRows() {
    const b = S.board;
    if (!b || !Share) return [];
    const size = b.size || 7;
    const cfg = modeCfg();
    const teamMode = !!(cfg && cfg.teamMode);
    const players = S.players.map((p) => ({ id: p.id, team: p.team }));
    const meId = (S.me && S.me.id) || "me";
    const cells = [];
    for (let r = 0; r < size; r++) {
      const row = [];
      for (let c = 0; c < size; c++) {
        const k = key(r, c);
        const letter = b.isLetter(k);
        row.push({ letter, owner: letter ? b.cellOwner(k) || null : null });
      }
      cells.push(row);
    }
    return Share.buildRows(cells, size, players, meId, teamMode);
  }

  const OUTCOME_KO = { win: "승리", lose: "패배", draw: "무승부" };

  // 어느 판인지: "AI 1:1" · "온라인 대전 2:2 (AI 1명)" 처럼
  function battleModeLabel() {
    if (isOnline()) {
      const n = S.players.length;
      const bots = S.players.filter((p) => p.isBot).length;
      const shape = S.onlineCfg && S.onlineCfg.teamMode ? "2:2" : n === 2 ? "1:1" : `${n}인`;
      return `온라인 대전 ${shape}${bots ? ` (AI ${bots}명)` : ""}`;
    }
    return { duel: "AI 1:1", ffa4: "AI 1:1:1:1", team22: "AI 2:2" }[S.mode] || "AI 대결";
  }

  // 배틀(CPU·AI·친구와 대전) 결과 자랑 글
  // RP는 여기서 넣지 않는다 — 복사 버튼을 누를 때 서버가 확인해 준 값만 Share.withRp 로 붙인다
  function battleShareText(res) {
    if (!Share) return "";
    const score = (S.me && S.me.score) || 0;
    const clears = (S.me && S.me.roundClears) || 0;
    const round = S.race ? S.race.round : 0;
    const title = `가로세로 낱말배틀 · ${battleModeLabel()} ${OUTCOME_KO[res.outcome] || "결과"}`;
    const summary = `${Share.num(score)}점` + (round > 1 ? ` · ROUND ${round}` : "") + (clears ? ` · 클리어 ${clears}번` : "");
    return Share.shareText({ title, summary, rows: resultRows() });
  }

  // 싱글 타임어택 결과 자랑 글
  function raceShareText(total, rounds, round, isBest, best) {
    if (!Share) return "";
    const title = `가로세로 낱말배틀 · 타임어택 ${Share.num(total)}점`;
    const summary = `클리어 ${rounds}번 · ROUND ${round}까지 · ${isBest && total > 0 ? "🎉 최고 기록!" : `최고 ${Share.num(best)}점`}`;
    return Share.shareText({ title, summary, rows: resultRows() });
  }

  // 싱글 자유 모드 퍼즐 완성
  function singleShareText(clearTotal) {
    if (!Share) return "";
    const words = (S.board && S.board.words.length) || 0;
    const title = "가로세로 낱말배틀 · 싱글 자유 퍼즐 완성";
    const summary = `단어 ${words}개 모두 맞힘 · 누적 ${Share.num(clearTotal)}개 클리어`;
    return Share.shareText({ title, summary, rows: resultRows() });
  }

  // 클립보드 복사: 최신 API → 안 되면 execCommand (카톡·인앱 브라우저가 앞의 방법을 막는 경우가 있다)
  async function copyToClipboard(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand && document.execCommand("copy");
      ta.remove();
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  // 버튼 글자를 잠깐 바꿔서 반응을 보여 준다 (원래 글자는 기억해 두었다가 돌려놓는다)
  function flashButtonLabel(btn, label, ms = 1500) {
    if (!btn || !btn.dataset) return;
    if (btn.dataset.origLabel === undefined) btn.dataset.origLabel = btn.textContent;
    clearTimeout(btn._labelTimer);
    btn.textContent = label;
    btn._labelTimer = setTimeout(() => {
      btn.textContent = btn.dataset.origLabel;
      delete btn.dataset.origLabel;
    }, ms);
  }

  // 서버가 확인해 준 RP만 제목 끝에 붙인다 (응답 전·실패·0이면 RP 없이)
  function withServerRp(text, ticket) {
    return Share && ticket ? Share.withRp(text, ticket.rp) : text;
  }

  // 결과 자랑 복사 버튼 → 복사하고 토스트·버튼 글자로 알린다
  async function copyResultShare(text, channel, btn) {
    const ok = await copyToClipboard(text);
    toast(
      ok ? "결과를 복사했어요! 카톡에 붙여넣기 하세요" : "복사하지 못했어요. 화면을 길게 눌러 복사해 주세요",
      ok ? "var(--accent)" : "var(--danger)"
    );
    if (ok) flashButtonLabel(btn, "복사 완료!");
    track("share_copy", { channel: channel || "result", ok });
    return ok;
  }

  function computeResult() {
    const cfg = modeCfg();
    const row = (p, label) =>
      `<div class="res-row${p.id === S.me.id ? " me" : ""}" style="--pc:${p.color}">${label ? `<span class="res-rank">${label}</span>` : ""}${avatarHtml(p, "sm")}<span class="res-name">${esc(p.name)}</span>${p.roundClears ? `<em class="res-clear">🏁${p.roundClears}</em>` : ""}<b class="res-score">${p.score}점</b></div>`;

    if (cfg.teamMode) {
      const totals = [0, 1].map((t) => S.players.filter((p) => p.team === t).reduce((s, p) => s + p.score, 0));
      const mine = totals[S.me.team];
      const other = totals[1 - S.me.team];
      const outcome = mine > other ? "win" : mine < other ? "lose" : "draw";
      const html = [0, 1]
        .sort((a, b) => totals[b] - totals[a])
        .map(
          (t) =>
            `<div class="res-team" style="--pc:${TEAM_INFO[t].colors[0]}"><div class="res-team-head"><span>${TEAM_INFO[t].name}${t === S.me.team ? " (우리팀)" : ""}</span><span>${totals[t]}점</span></div>${S.players
              .filter((p) => p.team === t)
              .map((p) => row(p, ""))
              .join("")}</div>`
        )
        .join("");
      const title = { win: "우리팀 승리!", lose: "우리팀 패배...", draw: "무승부" }[outcome];
      return { outcome, title, html };
    }

    const rankOf = (p) => 1 + S.players.filter((x) => x.score > p.score).length;
    const sorted = [...S.players].sort((a, b) => b.score - a.score);
    const myRank = rankOf(S.me);
    const tiedTop = S.players.filter((p) => p.score === sorted[0].score).length > 1;
    const outcome = myRank === 1 ? (tiedTop ? "draw" : "win") : "lose";
    const html = sorted.map((p) => row(p, `${rankOf(p)}위`)).join("");
    let title;
    if (S.players.length > 2) title = outcome === "win" ? "1위! 우승" : outcome === "draw" ? "공동 1위!" : `${myRank}위`;
    else title = { win: "승리!", lose: "패배...", draw: "무승부" }[outcome];
    return { outcome, title, html };
  }

  function endBattle(reason) {
    if (!S.running) return;
    const online = isOnline();
    // 온라인 방장은 모두에게 끝났다고 알린다 (최종 주인 목록을 같이 보내서 빠진 것이 있어도 맞춘다)
    if (online && ON.isHost) {
      sendRoom({ t: "end", g: ON.gameId, r: S.race ? S.race.round : undefined, reason, owners: ownersMap(), ...scoreSnap() });
      ON.phase = "lobby"; // 판이 끝났으니 새로 들어오는 사람도 다음 판에 낄 수 있다
    }
    stopBattle();
    // 방장과 끊겨서 중단된 판은 승패를 기록하지 않는다
    if (reason === "host") {
      Sound.play("lose");
      Sound.setBgmScene("lobby");
      openModal({
        icon: "",
        title: "게임이 중단됐어요",
        desc: "방장과 연결이 끊겼어요. 기록에는 남지 않아요.",
        bodyHtml: computeResult().html,
        primary: { label: "홈으로", onClick: goHome },
        secondary: { label: "닫기", onClick: () => { closeModal(); goHome(); } },
      });
      return;
    }
    // 손님이 방장 종료 신호를 못 받아 스스로 끝낸 판: 내 화면 점수로는 기록하지 않는다
    if (reason === "unconfirmed") {
      S.pendingResult = { g: ON.gameId, mode: S.mode };
      showBattleResult("time", false);
      return;
    }
    showBattleResult(reason, true);
  }

  // 결과 창. record = false면 승패·계급 기록을 하지 않고 "기록 대기" 안내를 붙인다
  function showBattleResult(reason, record) {
    const online = isOnline();
    const res = computeResult();
    const race = S.race;
    let rpDelta = 0;
    let ticket = null; // 서버가 이 판에 준 RP (복사 글에 쓴다)
    Sound.setBgmScene("lobby"); // 결과 화면부터는 로비 음악
    if (record) {
      const rpBefore = rankInfo(readProfile()).pts;
      addRecord(res.outcome);
      // 계급용 누적 기록 (내 점수·라운드 CLEAR·배틀 승)
      addProfile({ score: (S.me && S.me.score) || 0, wins: res.outcome === "win" ? 1 : 0, clears: (S.me && S.me.roundClears) || 0 });
      const myScore = (S.me && S.me.score) || 0;
      noteBestScore(myScore);
      // AI가 한 명이라도 낀 판(빠른 대전에서 AI로 채운 판 포함)은 AI 대전 모드로 보낸다 — RP 규칙은 같다
      const aiMode = (m) => (QW ? QW.aiMode(m) : m === "team22" ? "ai-team22" : m === "ffa" || m === "ffa4" ? "ai-ffa4" : "ai-duel");
      const hasBot = S.players.some((p) => p.isBot);
      const mode = online ? (hasBot ? aiMode(ON.rmode) : ON.rmode) : aiMode(S.mode);
      rpDelta = rankInfo(readProfile()).pts - rpBefore;
      ticket = recordCloudMatch({
        mode,
        topic: (S.board && S.board.puzzle && S.board.puzzle.themeId) || raceTheme(),
        score: myScore,
        clears: (S.me && S.me.roundClears) || 0,
        result: res.outcome,
        gameId: online ? ON.gameId : null,
        rpDelta,
      });
    }
    Sound.play(res.outcome);
    if (res.outcome === "win") vibrate("win"); // 이겼을 때만 짧게 한 번 더
    openModal({
      icon: { win: "🏆", lose: "😢", draw: "🤝" }[res.outcome],
      // 오락실 결과 글씨 (아이콘 자리에 YOU WIN! · GAME OVER · DRAW)
      iconHtml: `<span class="arcade-banner ${res.outcome}">${{ win: "YOU WIN!", lose: "GAME OVER", draw: "DRAW" }[res.outcome]}</span>`,
      title: res.title,
      desc:
        (reason === "time"
          ? race
            ? `시간 종료! · ROUND ${race.round} · CLEAR ${race.clears}번`
            : "시간 종료!"
          : "모든 단어가 공개됐어요!") +
        (record ? "" : "<br><small>방장 결과를 아직 못 받아서 기록에는 안 남겼어요. 결과가 오면 맞춰서 기록해요.</small>"),
      bodyHtml:
        res.html +
        // 자랑 두 개는 한 줄에 나란히 둔다 (세로로 길어지면 모바일에서 결과가 안 보인다)
        `<div class="res-actions two">
          <button type="button" class="kakao-share-btn small" id="resShareBtn">카톡 자랑</button>
          <button type="button" class="copy-share-btn" id="resCopyBtn">결과 복사</button>
        </div>`,
      // 친구와 대전: 방장은 바로 다음 판, 손님은 "한 판 더 원해요"를 방장에게 알린다
      primary: online
        ? ON.isHost
          ? { label: "한 판 더!", onClick: hostRematch }
          : { label: "한 판 더!", onClick: askRematch }
        : { label: "한 판 더!", onClick: () => { closeModal(); startBattle(); } },
      // 나가는 길 두 개는 한 줄에 (대기실로 · 방 나가기)
      secondary: online
        ? { label: "대기실로", onClick: () => { closeModal(); backToRoom(); } }
        : { label: "홈으로", onClick: goHome },
      secondary2: online ? { label: "방 나가기", onClick: goHome } : null,
    });
    // 글은 지금 판으로 미리 만들어 두고, RP는 누르는 순간 서버 응답이 와 있으면 붙인다
    const copyText = battleShareText(res);
    $("resShareBtn").onclick = () => shareResult(res);
    $("resCopyBtn").onclick = (e) => copyResultShare(withServerRp(copyText, ticket), online ? "battle_online" : "battle_ai", e.currentTarget);
    if (online) ON.againIds = new Set();
  }

  // ---------- 한 판 더 · 결과 자랑 ----------
  // 방장: 지금 방에 있는 사람들로 바로 다음 판
  function hostRematch() {
    if (!ON.room) return goHome();
    closeModal();
    if (participantCount() < 2) {
      toast("같이 할 사람이 없어요. 대기실에서 기다려 볼게요");
      backToRoom();
      return;
    }
    stopBattle();
    ON.phase = "lobby";
    hostStart();
  }
  // 손님: 방장에게 "한 판 더 원해요"를 보내고 기다린다 (방장이 시작하면 결과 창은 저절로 닫힌다)
  function askRematch() {
    if (!ON.room) return goHome();
    sendRoom({ t: "again" });
    const p = $("modalPrimary");
    p.textContent = "방장이 시작하길 기다리는 중…";
    p.onclick = () => toast("방장에게 한 판 더 하자고 알렸어요");
    Sound.play("select");
  }

  // 결과를 카톡 카드로 자랑. 친구와 대전이면 같은 방 초대 링크가 같이 간다
  // 문구는 친구에게 말하듯 짧게: 점수 + 한 줄 권유. (라운드·연속 CLEAR 같은 잔숫자는 카드에서 뺀다)
  function shareResult(res) {
    const me = S.me;
    if (!me) return;
    const score = me.score || 0;
    const n = S.players.length;
    const rank = 1 + S.players.filter((x) => x.score > me.score).length;
    const inRoom = isOnline() && ON.room && ON.code;
    const win = res.outcome === "win";
    const draw = res.outcome === "draw";
    let title, desc;
    if (isOnline() && n > 1) {
      title = win ? `🏆 ${score}점으로 1등 함` : draw ? `🤝 ${score}점 공동 1위` : `😤 ${score}점 · ${rank}위`;
      desc = win
        ? `방금 ${n}명 대결 이겼음 ㅋㅋ 한 판 붙자`
        : draw
        ? "방금 아깝게 비겼음 ㅋㅋ 들어와 봐"
        : "방금 한 판 했는데 이 점수 깰 수 있냐?";
    } else {
      title = win ? `🏆 ${score}점 찍음` : `${draw ? "🤝" : "😤"} ${score}점 나옴`;
      desc = "3분 낱말 대결 한 판 할 사람?";
    }
    shareToKakao({
      url: inRoom ? inviteUrl() : sharePageUrl(),
      channel: "result",
      title,
      description: desc,
      buttonTitle: inRoom ? "지금 바로 붙기" : "나도 해보기",
      text: `${title}\n${desc}`,
    });
  }

  // ---------- 싱글 ----------
  // 저장된 퍼즐이 게임에 쓸 수 있는 모양인지 확인한다 (깨진 저장값으로 앱이 멈추지 않게)
  function validPuzzle(p) {
    return (
      p && Number.isInteger(p.size) && p.size > 0 && p.size <= 12 && Array.isArray(p.words) && p.words.length > 0 &&
      p.words.every((w) => w && typeof w.word === "string" && w.word.length > 0 && typeof w.clue === "string" &&
        (w.dir === "h" || w.dir === "v") && Number.isInteger(w.r) && Number.isInteger(w.c) &&
        w.r >= 0 && w.c >= 0 && (w.dir === "v" ? w.r : w.c) + w.word.length <= p.size && (w.dir === "v" ? w.c : w.r) < p.size)
    );
  }

  // fresh = true면 저장된 퍼즐을 버리고 지금 고른 주제로 새 판을 짠다
  function startSingle(fresh = false) {
    if (ensureValidNickname($("nickname"), true) === null) return;
    stopBattle();
    stopSingleRace();
    leaveDaily();
    S.singleRace = null;
    S.race = null;
    S.clearing = false;
    Store.set("bcw_single_mode", "free");
    S.mode = "single";
    S.me = { id: "me", name: nickname(), avatar: readProfile().avatar, team: 0, color: SINGLE_COLOR, isBot: false, score: 0 };
    S.players = [S.me];

    // 하던 퍼즐이 있으면 이어서 푼다: 판 + 맞힌 단어 + 힌트로 연 칸
    let saved = fresh ? null : Store.getJSON("bcw_single", null);
    if (!saved || !validPuzzle(saved.puzzle) || saved.theme !== S.singleTheme) saved = null;
    const puzzle = saved ? saved.puzzle : freshPuzzle(S.singleTheme);
    S.board = new Board(puzzle);
    if (saved) restoreProgress(saved);
    S.board.revealCovered(S.me.id);
    // 다 푼 퍼즐이 저장돼 있으면 새 판으로
    if (S.board.allSolved()) return startSingle(true);
    saveSingle();

    input.value = "";
    selectWordStart(firstWord());

    $("gameTitle").textContent = `싱글 · ${puzzle.name || ""}`.trim();
    track("game_start", { mode: "single", theme: String(puzzle.themeId || "random"), resumed: !!saved });
    $("singleHeader").classList.remove("hidden");
    $("battleHeader").classList.add("hidden");
    $("resetBtn").classList.remove("hidden");
    showScreen("Game");
    renderAll();
  }

  // 저장해 둔 진행(맞힌 단어 sig 목록 + 힌트로 연 칸 "칸:글자")을 지금 판에 다시 입힌다
  function restoreProgress(saved) {
    const list = (v) => (Array.isArray(v) ? v : []);
    const bySig = new Map(S.board.words.map((w) => [w.sig, w]));
    list(saved.solved).forEach((v) => {
      const w = bySig.get(v);
      if (w) S.board.claim(w, S.me.id);
    });
    list(saved.hints).forEach((v) => {
      if (typeof v !== "string") return;
      const [k, ch] = v.split(":");
      if (S.board.isLetter(k) && S.board.solution[k] === ch) S.board.hinted.add(k);
    });
  }

  function saveSingle() {
    if (S.mode !== "single") return;
    if (S.daily) return saveDaily();
    if (S.singleRace && S.singleRace.active) return; // 타임어택은 이어 풀기가 아니라 매판 새 판
    const b = S.board;
    Store.setJSON("bcw_single", {
      theme: S.singleTheme,
      puzzle: b.puzzle,
      solved: b.words.filter((w) => b.isSolved(w)).map((w) => w.sig),
      hints: [...b.hinted].map((k) => `${k}:${b.solution[k]}`),
    });
  }

  function onSingleClear() {
    // 타임어택은 모달 대신 CLEAR! 연출 후 다음 라운드로
    if (S.singleRace && S.singleRace.active) return finishSingleRound();
    if (S.daily) return finishDaily();
    const puzzle = S.board.puzzle;
    const clears = addClear(puzzle.themeId);
    Store.remove("bcw_single");
    // 자유 모드는 힌트가 무제한이라, 힌트를 많이 쓴 판은 계급 점수에 넣지 않는다 (힌트로 계급 올리기 방지)
    const letters = Object.keys(S.board.solution).length;
    const hintLimit = Math.floor(letters / 4);
    const hintsUsed = S.board.hinted.size;
    const counted = hintsUsed <= hintLimit;
    let rpDelta = 0;
    let ticket = null;
    if (counted) {
      const rpBefore = rankInfo(readProfile()).pts;
      addProfile({ clears: 1 });
      rpDelta = rankInfo(readProfile()).pts - rpBefore;
      ticket = recordCloudMatch({
        mode: "single",
        topic: puzzle.themeId,
        score: 0,
        clears: 1,
        result: "clear",
        rpDelta,
      });
    }
    Sound.play("win");
    vibrate("win");
    openModal({
      icon: "🎉",
      title: "퍼즐 완성!",
      desc:
        `${esc(puzzle.name || "")} 퍼즐의 단어 ${S.board.words.length}개를 모두 맞혔어요.<br>지금까지 푼 퍼즐 <b>${clears.total}개</b>` +
        (counted ? "" : `<br><small>힌트를 ${hintsUsed}번 써서 이번 판은 계급 점수에 안 들어가요 (${hintLimit}번까지 인정)</small>`),
      bodyHtml: `<div class="res-actions">
          <button type="button" class="copy-share-btn" id="resCopyBtn">결과 자랑 복사</button>
        </div>`,
      primary: { label: "새 퍼즐", onClick: () => { closeModal(); startSingle(true); focusAtStart(); } },
      secondary: { label: "닫기", onClick: () => { closeModal(); renderAll(); } },
    });
    const copyText = singleShareText(clears.total);
    $("resCopyBtn").onclick = (e) => copyResultShare(withServerRp(copyText, ticket), "single", e.currentTarget);
  }

  // 지금 퍼즐을 버리고 새로 짤 때, 풀던 게 있으면 먼저 물어본다
  function confirmNewPuzzle(run) {
    const b = S.board;
    const started = b && !b.allSolved() && (b.words.some((w) => b.owner[w.id] === S.me.id) || b.hinted.size > 0);
    if (!started) return run();
    openModal({
      icon: "",
      title: "새 퍼즐을 시작할까요?",
      desc: "지금 풀던 퍼즐은 사라져요.",
      primary: { label: "새 퍼즐", onClick: () => { closeModal(); run(); focusAtStart(); } },
      secondary: { label: "취소", onClick: () => { closeModal(); focusInput(); } },
    });
  }

  function newSinglePuzzle() {
    confirmNewPuzzle(() => startSingle(true));
  }

  function pickSingleTheme(id) {
    confirmNewPuzzle(() => {
      S.singleTheme = id;
      Store.set("bcw_theme", id);
      startSingle(true);
    });
  }

  // ---------- 싱글 3분 타임어택 ----------
  function stopSingleRace() {
    if (S.singleRace && S.singleRace.timerId) clearInterval(S.singleRace.timerId);
    if (S.singleRace) S.singleRace.timerId = null;
  }

  function newSingleBoard() {
    const puzzle = takePuzzle(S.singleTheme);
    S.board = new Board(puzzle);
    S.board.revealCovered(S.me.id);
    S.hintsLeft = BATTLE_HINTS; // 타임어택도 배틀처럼 판마다 힌트 2번 (무제한이면 힌트로 점수·RP를 쉽게 올린다)
    input.value = "";
    selectWordStart(firstWord());
    $("gameTitle").textContent = `타임어택 · ${puzzle.name || ""}`.trim();
  }

  function startSingleRace() {
    if (ensureValidNickname($("nickname"), true) === null) return;
    stopBattle();
    stopSingleRace();
    leaveDaily();
    S.mode = "single";
    S.clearing = false;
    S.me = { id: "me", name: nickname(), avatar: readProfile().avatar, team: 0, color: SINGLE_COLOR, isBot: false, score: 0 };
    S.players = [S.me];
    S.singleRace = { active: true, round: 1, clears: 0, base: 0, endsAt: Date.now() + SINGLE_RACE_SECONDS * 1000, timerId: null };
    S.timeLeft = SINGLE_RACE_SECONDS;
    S.lastRaceTick = 0;
    Store.set("bcw_single_mode", "race");
    newSingleBoard();
    track("game_start", { mode: "single_race", theme: String((S.board && S.board.puzzle && S.board.puzzle.themeId) || S.singleTheme) });
    input.value = "";
    $("singleHeader").classList.remove("hidden");
    $("battleHeader").classList.add("hidden");
    $("resetBtn").classList.add("hidden");
    showScreen("Game");
    renderAll();
    S.singleRace.timerId = setInterval(tickSingleRace, 250);
    focusAtStart();
  }

  function tickSingleRace() {
    const r = S.singleRace;
    if (!r || !r.active) return;
    const left = Math.max(0, Math.ceil((r.endsAt - Date.now()) / 1000));
    if (left !== S.timeLeft) {
      S.timeLeft = left;
      if (left > 0 && left <= 10 && left !== S.lastRaceTick) {
        S.lastRaceTick = left;
        Sound.play("tick");
      }
      renderSingleRaceHud();
    }
    if (left <= 0) endSingleRace();
  }

  function finishSingleRound() {
    const r = S.singleRace;
    if (!r || !r.active || S.clearing) return;
    S.clearing = true;
    r.clears += 1;
    S.me.score += RACE_BONUS; // 클리어 보너스
    track("round_clear", { mode: "single_race", round: r.round });
    r.base += S.me.score;
    S.me.score = 0;
    Sound.play("clear");
    vibrate("clear");
    const left = r.endsAt - Date.now();
    showClearFx(r.round, "", RACE_BONUS, left < 2600);
    if (left >= 2600) preparePuzzle(S.singleTheme);
    renderAll();
    clearTimeout(S.roundTimer);
    if (left < 2600) {
      S.roundTimer = setTimeout(() => {
        hideClearFx();
        endSingleRace();
      }, 1200);
      return;
    }
    const pause = Number(S.clearPause) > 0 ? Number(S.clearPause) : CLEAR_PAUSE;
    S.roundTimer = setTimeout(() => {
      hideClearFx();
      if (!r.active) return;
      r.round += 1;
      newSingleBoard();
      S.clearing = false;
      renderAll();
      focusAtStart();
    }, pause);
  }

  function endSingleRace() {
    const r = S.singleRace;
    if (!r || !r.active) return;
    r.active = false;
    stopSingleRace();
    const total = r.base + ((S.me && S.me.score) || 0);
    const rounds = r.clears;
    S.clearing = false;
    hideClearFx();
    const prevBest = Number(Store.get("bcw_race_best", "0")) || 0;
    const isBest = total > prevBest;
    const best = Math.max(prevBest, total);
    Store.set("bcw_race_best", best);
    const rpBefore = rankInfo(readProfile()).pts;
    const info = addProfile({ score: total, clears: rounds });
    noteBestScore(total);
    recordCloudMatch({
      mode: "race",
      topic: (S.board && S.board.puzzle && S.board.puzzle.themeId) || S.singleTheme,
      score: total,
      clears: rounds,
      result: total > 0 ? "clear" : "time",
      rpDelta: rankInfo(readProfile()).pts - rpBefore,
    });
    // 싱글 타임어택: 최고 기록이면 승리 팡파레, 아니면 "잘 달렸다"는 CLEAR 팡파레
    // (혼자 하는 판에 "Draw!" 보이스는 어울리지 않는다)
    Sound.play(isBest && total > 0 ? "win" : total > 0 ? "clear" : "draw");
    Sound.setBgmScene("lobby"); // 결과 화면은 로비 음악
    renderProfile();
    renderAll();
    openModal({
      icon: "",
      title: "타임어택 종료!",
      desc: `${r.round}라운드까지 달렸어요.<br>클리어 <b>${rounds}번</b> · 총점 <b>${total.toLocaleString()}점</b><br>${
        isBest && total > 0 ? "최고 기록!" : `최고 기록 ${best.toLocaleString()}점`
      }`,
      bodyHtml: `<div class="race-result">${rankBadge(info.rank, "sm")}<span>${info.rank} 계급 · ${
        info.next === null ? "최고 계급" : `다음 ${RANKS[info.idx + 1]}까지 ${info.need.toLocaleString()}점`
      }</span></div>
        <div class="res-actions">
          <button type="button" class="copy-share-btn" id="resCopyBtn">결과 자랑 복사</button>
        </div>`,
      primary: { label: "한 번 더", onClick: () => { closeModal(); startSingleRace(); } },
      secondary: { label: "홈으로", onClick: () => { closeModal(); goHome(); } },
    });
    const copyText = raceShareText(total, rounds, r.round, isBest, best);
    $("resCopyBtn").onclick = (e) => copyResultShare(copyText, "race", e.currentTarget);
  }


  // ---------- 오늘의 퍼즐 ----------
  // 한국 날짜(UTC+9) "YYYY-MM-DD"
  function dailyKey(now = Date.now()) {
    return new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }
  function shiftDay(key, days) {
    return new Date(Date.parse(key + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
  }
  // 오늘의 퍼즐 번호 (#1 = DAILY_EPOCH). 화면·공유 글에는 쓰지 않고 통계(track)에만 남긴다
  function dailyNo(key) {
    return Math.round((Date.parse(key + "T00:00:00Z") - Date.parse(DAILY_EPOCH + "T00:00:00Z")) / 86400000) + 1;
  }
  // 날짜 → 시드 (FNV-1a). 같은 날이면 누구나 같은 판이 나온다
  function dailySeed(key) {
    let h = 2166136261;
    const str = "bcw-daily-" + key;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 2147483646) + 1;
  }
  // 주제 돌리기: DAILY_ROTATE_FROM 부터 주제 수(N)일마다 한 바퀴, 바퀴 안에서는 모든 주제가 한 번씩.
  // 바퀴마다 순서를 섞고(날짜 시드), 바퀴가 바뀌는 날 어제와 같은 주제면 첫째·둘째를 바꾼다.
  // 그 전(#1 = 2026-12-10)은 이미 나간 판이라 예전처럼 시드로 아무 주제나 (= 여행·지리).
  // ※ THEMES 순서·개수가 바뀌면 그날 이후 주제 순서도 바뀐다.
  const DAILY_ROTATE_FROM = "2026-12-11";
  const DAILY_ROTATE_PREV = "travel"; // DAILY_ROTATE_FROM 전날 주제 (첫 바퀴 첫날이 겹치지 않게)
  function dailyCycleRaw(cycle) {
    const ids = THEMES.map((t) => t.id);
    const rng = makeRng(dailySeed("cycle-" + cycle));
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids;
  }
  function dailyCycle(cycle) {
    const ids = dailyCycleRaw(cycle);
    const prev = cycle === 0 ? DAILY_ROTATE_PREV : dailyCycleRaw(cycle - 1)[ids.length - 1];
    if (ids[0] === prev) [ids[0], ids[1]] = [ids[1], ids[0]];
    return ids;
  }
  // 그날 주제 id (DAILY_ROTATE_FROM 전이면 null = 예전처럼 아무 주제나)
  function dailyThemeId(key) {
    if (key < DAILY_ROTATE_FROM) return null;
    const d = Math.round((Date.parse(key + "T00:00:00Z") - Date.parse(DAILY_ROTATE_FROM + "T00:00:00Z")) / 86400000);
    const n = THEMES.length;
    return dailyCycle(Math.floor(d / n))[d % n];
  }
  // 최근 단어 피하기 없이 짠다 (기기마다 최근 목록이 달라 판이 달라지면 안 된다)
  function dailyPuzzle(key) {
    return generatePuzzle(dailyThemeId(key) || RANDOM_THEME, dailySeed(key), null);
  }

  function readDailyLog() {
    const log = Store.getJSON(DAILY_LOG, {});
    return log && typeof log === "object" && !Array.isArray(log) ? log : {};
  }
  function saveDailyLog(log) {
    const keys = Object.keys(log).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
    const keep = {};
    keys.slice(-DAILY_LOG_KEEP).forEach((k) => (keep[k] = log[k]));
    Store.setJSON(DAILY_LOG, keep);
  }
  // 연속 기록: 오늘 풀었으면 오늘부터, 아직이면 어제부터 거꾸로 센다 (오늘 안 풀었다고 바로 끊기지 않게)
  function dailyStreak(log = readDailyLog(), today = dailyKey()) {
    let day = log[today] ? today : shiftDay(today, -1);
    let n = 0;
    while (log[day] && n < 10000) {
      n++;
      day = shiftDay(day, -1);
    }
    return n;
  }
  function fmtClock(ms) {
    const t = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const sec = String(t % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  }
  // 다음 퍼즐(한국 자정)까지 남은 시간 "3시간 12분"
  function untilNextDaily(now = Date.now()) {
    const next = Date.parse(shiftDay(dailyKey(now), 1) + "T00:00:00+09:00");
    const min = Math.max(1, Math.ceil((next - now) / 60000));
    const h = Math.floor(min / 60);
    return h ? `${h}시간 ${min % 60}분` : `${min}분`;
  }
  // 결과 판 그림: 칸마다 b(막힌 칸) · s(내가 맞힌 칸) · h(힌트로 연 칸)
  function dailyRowsFromBoard(b) {
    const rows = [];
    for (let r = 0; r < b.size; r++) {
      let line = "";
      for (let c = 0; c < b.size; c++) {
        const k = `${r}_${c}`;
        line += !b.isLetter(k) ? "b" : b.hinted.has(k) ? "h" : "s";
      }
      rows.push(line);
    }
    return rows;
  }

  function dailyShareText(key, entry, streak) {
    if (!Share) return "";
    const CODE = { b: "block", s: "p3", h: "p2" };
    const rows = (Array.isArray(entry.rows) ? entry.rows : []).map((line) => [...String(line)].map((ch) => CODE[ch] || "open"));
    return Share.shareText({
      title: "가로세로 낱말배틀 📅 오늘의 퍼즐",
      summary: `⏱ ${fmtClock(entry.ms)} · 💡 힌트 ${entry.hints || 0} · 🔥 ${streak}일 연속`,
      rows,
      url: Share.SHARE_URL + "?daily",
    });
  }

  function saveDaily() {
    const d = S.daily;
    if (!d || d.done || !S.board) return;
    const b = S.board;
    d.savedAt = Date.now();
    Store.setJSON(DAILY_PROGRESS, {
      key: d.key,
      ms: Math.round(d.ms),
      solved: b.words.filter((w) => b.isSolved(w)).map((w) => w.sig),
      hints: [...b.hinted].map((k) => `${k}:${b.solution[k]}`),
    });
  }

  // 오늘의 퍼즐 화면에서 나간다: 시간을 멈추고 진행을 저장
  function leaveDaily() {
    const d = S.daily;
    if (!d) return;
    if (d.timerId) clearInterval(d.timerId);
    d.timerId = null;
    if (!d.done) {
      tickDaily(false);
      saveDaily();
    }
    S.daily = null;
  }

  // 화면을 보고 있을 때만 시간이 간다 (앱을 내려 두거나 폰이 잠든 동안은 세지 않는다)
  function tickDaily(render = true) {
    const d = S.daily;
    if (!d || d.done) return;
    const now = Date.now();
    const dt = now - d.last;
    d.last = now;
    if (dt > 0 && dt < 2000 && document.visibilityState !== "hidden") d.ms += dt;
    if (render) renderDailyHud();
    if (now - (d.savedAt || 0) > 5000) saveDaily();
  }

  function startDaily() {
    if (ensureValidNickname($("nickname"), true) === null) return;
    const key = dailyKey();
    if (readDailyLog()[key]) {
      showDailyResult(key, false);
      return;
    }
    stopBattle();
    stopSingleRace();
    leaveDaily();
    S.singleRace = null;
    S.race = null;
    S.clearing = false;
    S.mode = "single";
    S.me = { id: "me", name: nickname(), avatar: readProfile().avatar, team: 0, color: SINGLE_COLOR, isBot: false, score: 0 };
    S.players = [S.me];
    let saved = Store.getJSON(DAILY_PROGRESS, null);
    if (!saved || saved.key !== key) saved = null;
    const puzzle = dailyPuzzle(key);
    S.board = new Board(puzzle);
    if (saved) restoreProgress(saved);
    S.board.revealCovered(S.me.id);
    const ms = saved && Number.isFinite(Number(saved.ms)) ? Math.max(0, Number(saved.ms)) : 0;
    S.daily = { key, no: dailyNo(key), ms, last: Date.now(), savedAt: 0, timerId: null, done: false };
    saveDaily();

    input.value = "";
    selectWordStart(firstWord());
    $("gameTitle").textContent = `오늘의 퍼즐 · ${puzzle.name || ""}`.trim();
    track("game_start", { mode: "daily", theme: String(puzzle.themeId || "random"), resumed: !!saved, no: S.daily.no });
    $("singleHeader").classList.remove("hidden");
    $("battleHeader").classList.add("hidden");
    $("resetBtn").classList.add("hidden");
    showScreen("Game");
    renderAll();
    S.daily.timerId = setInterval(tickDaily, 500);
    // 이어 푸는 중에 다 풀린 판이었다면(다른 탭에서 마저 푼 경우 등) 바로 끝낸다
    if (S.board.allSolved()) finishDaily();
  }

  function finishDaily() {
    const d = S.daily;
    if (!d || d.done) return;
    tickDaily(false);
    d.done = true;
    if (d.timerId) clearInterval(d.timerId);
    d.timerId = null;
    const b = S.board;
    const puzzle = b.puzzle;
    const hints = b.hinted.size;
    const log = readDailyLog();
    const entry = { ms: Math.round(d.ms), hints, words: b.words.length, rows: dailyRowsFromBoard(b) };
    log[d.key] = entry;
    saveDailyLog(log);
    Store.remove(DAILY_PROGRESS);
    addClear(puzzle.themeId);
    // 계급 점수는 자유 퍼즐과 같은 규칙: 힌트를 글자 수의 1/4 넘게 쓰면 넣지 않는다
    const hintLimit = Math.floor(Object.keys(b.solution).length / 4);
    let ticket = null;
    if (hints <= hintLimit) {
      const rpBefore = rankInfo(readProfile()).pts;
      addProfile({ clears: 1 });
      ticket = recordCloudMatch({
        mode: "single",
        topic: "daily",
        clientMatchId: "daily-" + d.key, // 하루 한 번만 적립 (계정마다, 기기가 달라도)
        score: 0,
        clears: 1,
        result: "clear",
        rpDelta: rankInfo(readProfile()).pts - rpBefore,
      });
    }
    track("daily_clear", { no: d.no, sec: Math.round(entry.ms / 1000), hints });
    Sound.play("win");
    vibrate("win");
    renderProfile();
    renderAll();
    showDailyResult(d.key, true, ticket, hints > hintLimit ? hintLimit : null);
  }

  // 결과 창: 방금 풀었거나(justDone) 홈에서 이미 푼 오늘의 퍼즐을 다시 눌렀을 때
  function showDailyResult(key, justDone, ticket = null, overHintLimit = null) {
    const log = readDailyLog();
    const entry = log[key];
    if (!entry) return;
    const streak = dailyStreak(log, key);
    openModal({
      icon: "",
      title: justDone ? "오늘의 퍼즐 완성!" : "오늘의 퍼즐은 이미 풀었어요",
      desc:
        `기록 <b>${fmtClock(entry.ms)}</b> · 힌트 <b>${entry.hints || 0}번</b><br><b>${streak}일 연속</b>` +
        `<br><small>다음 퍼즐까지 ${untilNextDaily()}</small>` +
        (overHintLimit !== null ? `<br><small>힌트를 ${entry.hints}번 써서 계급 점수에는 안 들어가요 (${overHintLimit}번까지 인정)</small>` : ""),
      bodyHtml: `<div class="res-actions two">
          <button type="button" class="kakao-share-btn small" id="resKakaoBtn">카톡 도전장</button>
          <button type="button" class="copy-share-btn" id="resCopyBtn">결과 복사</button>
        </div>`,
      primary: { label: "홈으로", onClick: () => { closeModal(); goHome(); } },
      secondary: justDone ? { label: "판 다시 보기", onClick: () => { closeModal(); renderAll(); } } : { label: "닫기", onClick: closeModal },
    });
    const text = withServerRp(dailyShareText(key, entry, streak), ticket);
    $("resCopyBtn").onclick = (e) => copyResultShare(text, "daily", e.currentTarget);
    $("resKakaoBtn").onclick = () =>
      shareToKakao({
        url: sharePageUrl() + "?daily",
        channel: "daily",
        title: `📅 오늘의 퍼즐 — 나는 ${fmtClock(entry.ms)}!`,
        description: `힌트 ${entry.hints || 0}번 · ${streak}일 연속. 같은 판으로 붙어 보자`,
        buttonTitle: "오늘의 퍼즐 풀기",
        text: `📅 가로세로 낱말배틀 오늘의 퍼즐 — 나는 ${fmtClock(entry.ms)}! 같은 판으로 붙어 보자`,
      });
  }

  // 홈 카드의 오늘 판 미리보기: 판 모양만 (글자 없음), 푼 단어 칸은 노랗게. 판은 날짜마다 한 번만 짠다
  let dailyMiniCache = null;
  function dailyMini(key, solvedSigs) {
    if (!dailyMiniCache || dailyMiniCache.key !== key) {
      const b = new Board(dailyPuzzle(key));
      dailyMiniCache = { key, size: b.size, words: b.words, theme: b.puzzle.name || "랜덤" };
    }
    const { size, words, theme } = dailyMiniCache;
    const solvedSet = new Set(Array.isArray(solvedSigs) ? solvedSigs : []);
    const open = new Set();
    const done = new Set();
    let solved = 0;
    words.forEach((w) => {
      w.cells.forEach((c) => open.add(c));
      if (solvedSet.has(w.sig)) {
        solved++;
        w.cells.forEach((c) => done.add(c));
      }
    });
    let html = "";
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const k = `${r}_${c}`; // board.js 의 칸 이름과 같은 꼴
        html += `<i class="${done.has(k) ? "on" : open.has(k) ? "open" : ""}"></i>`;
      }
    }
    return { html, theme, words: words.length, solved };
  }

  // 홈 카드: 아직 안 풀었음 / 풀던 중 / 오늘 완료 + 연속 기록
  function renderDailyCard() {
    const card = $("dailyCard");
    if (!card) return;
    const key = dailyKey();
    const log = readDailyLog();
    const entry = log[key];
    const streak = dailyStreak(log, key);
    const prog = Store.getJSON(DAILY_PROGRESS, null);
    const started = prog && prog.key === key && (Number(prog.ms) > 0 || (Array.isArray(prog.solved) && prog.solved.length > 0));
    const mini = dailyMini(key, started ? prog.solved : []);
    $("dailyMini").innerHTML = mini.html;
    $("dailyTheme").textContent = `주제 ${mini.theme} · 단어 ${mini.words}개`;
    $("dailyDesc").textContent = entry
      ? `${fmtClock(entry.ms)} · 결과 보기 ›`
      : started
        ? `풀던 판 · ${fmtClock(prog.ms)} · ${mini.solved}/${mini.words}`
        : "하루 한 판 · 모두 같은 문제";
    $("dailyCta").textContent = started ? "이어 풀기 ▶" : "오늘 문제 풀기 ▶";
    $("dailyName").textContent = entry ? "✓ 오늘 퍼즐 완료" : "오늘의 퍼즐";
    card.classList.toggle("done", !!entry);
    // 홈에서는 "혼자 하기" 버튼 안 한 줄로만 알린다: 안 풀었으면 노란 테두리 딱지, 풀었으면 글자만
    const tag = $("homeDailyTag");
    if (tag) {
      tag.textContent = entry ? (streak > 1 ? `오늘의 퍼즐 완료 · ${streak}일 연속` : "오늘의 퍼즐 완료") : started ? "오늘의 퍼즐 이어 풀기 ▶" : "오늘의 퍼즐 도전 ▶";
      tag.classList.toggle("done", !!entry);
    }
    const badge = $("dailyStreak");
    badge.textContent = `${streak}일 연속`;
    badge.classList.toggle("hidden", streak < 1);
  }

  function renderDailyHud() {
    const d = S.daily;
    if (!d || !S.board) return;
    $("dailyTimer").textContent = fmtClock(d.ms);
    $("dailySolved").textContent = `${S.board.words.filter((w) => S.board.isSolved(w)).length}/${S.board.words.length}`;
    $("dailyHints").textContent = S.board.hinted.size;
  }

  // ---------- 단어 선택 ----------
  function activeWord() {
    if (!S.board) return null;
    const ws = S.board.wordsAt(selKey());
    return ws.find((w) => w.dir === S.dir) || ws[0] || null;
  }

  // 단어를 고르고 커서를 아직 안 보이는 첫 칸에 둔다
  // 처음 고를 단어: 첫 글자가 공개된 1번 칸에서 시작하는 단어 (가로가 있으면 가로).
  // 이미 풀었으면 아직 안 푼 단어 중 첫 번째
  function firstWord() {
    const b = S.board;
    const open = b.ordered.filter((w) => !b.isSolved(w));
    return open.find((w) => b.given.has(w.cells[0])) || open[0] || b.ordered[0];
  }

  function selectWordStart(w) {
    if (!w) return;
    const k = w.cells.find((x) => !S.board.isKnown(x)) || w.cells[0];
    setSel(k);
    S.dir = w.dir;
  }

  // step 1 = 다음 낱말, -1 = 이전 낱말 (안 푼 낱말만 돈다)
  function moveToNextOpenWord(fromWord, step = 1) {
    const list = S.board.ordered;
    const found = fromWord ? list.indexOf(fromWord) : -1;
    const start = found < 0 && step < 0 ? 0 : found;
    for (let n = 1; n <= list.length; n++) {
      const w = list[(((start + n * step) % list.length) + list.length) % list.length];
      if (!S.board.isSolved(w)) {
        selectWordStart(w);
        return true;
      }
    }
    return false;
  }

  // 방금 풀린 단어의 글자를 앞에서부터 보면서, 그 글자에서 가로지르는 안 푼 단어로 넘어간다.
  // 예) 자취생을 맞히면 '자'에 걸친 단어 → 없으면 '취'에 걸친 단어 → ... 하나도 없으면 번호 순서대로
  function moveToCrossingWord(w) {
    const b = S.board;
    for (const k of w.cells) {
      const x = b.wordsAt(k).find((o) => o !== w && !b.isSolved(o));
      if (x) {
        selectWordStart(x);
        return true;
      }
    }
    return moveToNextOpenWord(w);
  }

  function changeWord(fn) {
    const before = activeWord();
    fn();
    if (activeWord() !== before) input.value = "";
    Sound.play("select");
    renderAll();
    focusInput();
  }

  function onCellClick(r, c) {
    if (S.modalOpen) return;
    const k = key(r, c);
    const ws = S.board.wordsAt(k);
    if (!ws.length) return;
    changeWord(() => {
      if (r === S.sel.r && c === S.sel.c) {
        // 폰에서 키보드가 내려가 있을 때 고른 칸을 누르면 방향은 그대로 두고 키보드만 올린다
        const other = TOUCH_DEVICE && document.activeElement !== input ? null : ws.find((w) => w.dir !== S.dir);
        if (other) S.dir = other.dir;
      } else {
        setSel(k);
        // 같은 방향 → 안 푼 단어 → 아무거나 순으로 고른다
        const pick =
          ws.find((w) => w.dir === S.dir && !S.board.isSolved(w)) ||
          ws.find((w) => !S.board.isSolved(w)) ||
          ws.find((w) => w.dir === S.dir) ||
          ws[0];
        S.dir = pick.dir;
      }
    });
  }

  function toggleDirection() {
    if (!S.board || S.modalOpen) return;
    const other = S.board.wordsAt(selKey()).find((w) => w.dir !== S.dir);
    if (!other) return;
    changeWord(() => (S.dir = other.dir));
  }

  function skipWord() {
    if (!canPlay()) return;
    if (blockedByFreeze()) return;
    changeWord(() => moveToNextOpenWord(activeWord()));
  }

  function focusInput() {
    if (canPlay()) input.focus({ preventScroll: true });
  }

  // 판이 새로 열릴 때(게임 시작 · 다음 판): 폰에서는 키보드를 저절로 올리지 않는다.
  // 낱말 칸을 눌러야 칠 때 화면으로 넘어간다 (이미 치고 있었다면 포커스는 그대로 남는다). PC 는 바로 칠 수 있게 포커스를 준다
  const TOUCH_DEVICE = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  function focusAtStart() {
    if (!TOUCH_DEVICE) focusInput();
  }

  // ---------- 치는 글자를 판의 어느 칸에 쓸지 ----------
  const JAMO_L = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  // 조합 중인 글자 ch 가 target 이 되어 가는 중인가 (예: ㄷ → 다 → 단)
  function composingInto(ch, target) {
    if (ch === target) return true;
    const t = target.charCodeAt(0) - 0xac00;
    if (t < 0 || t > 11171) return false;
    const L = Math.floor(t / 588);
    if (ch === JAMO_L[L]) return true;
    const c = ch.charCodeAt(0) - 0xac00;
    if (c < 0 || c > 11171 || c % 28 || Math.floor(c / 588) !== L) return false;
    const cv = Math.floor((c % 588) / 28);
    const tv = Math.floor((t % 588) / 28);
    // ㅗ → ㅘㅙㅚ, ㅜ → ㅝㅞㅟ, ㅡ → ㅢ
    return cv === tv || (cv === 8 && tv >= 9 && tv <= 11) || (cv === 13 && tv >= 14 && tv <= 16) || (cv === 18 && tv === 19);
  }

  // 글자가 자라는 길. 키보드마다 다르다:
  //  두벌식: ㅗ → ㅘ, 달 → 닭 / 단모음: 같은 글쇠를 두 번 (아 → 야, 잇 → 있)
  //  천지인: ㅣ → ㅏ → ㅑ, ㅡ → ㅜ → ㅠ → ㅝ, 받침도 ㄱ → ㅋ → ㄲ 처럼 돌아간다
  // 번호는 한글 유니코드의 가운뎃소리 · 받침 순서
  const GROW_V = { 20: [0], 0: [1, 2], 2: [3], 1: [3], 4: [5, 6], 6: [7], 5: [7], 8: [9, 10, 11, 12], 11: [9], 9: [10], 18: [13, 19], 13: [14, 15, 16, 17], 17: [14], 14: [15] };
  const GROW_F = { 1: [2, 3, 24], 24: [2], 4: [5, 6, 8], 7: [25], 8: [9, 10, 11, 12, 13, 14, 15], 11: [14], 12: [15], 17: [18, 26], 19: [20, 27], 27: [20], 22: [23], 21: [16] };
  function growsTo(map, from, to) {
    return (map[from] || []).some((x) => x === to || growsTo(map, x, to));
  }
  function syllableParts(ch) {
    const c = (ch || "").charCodeAt(0) - 0xac00;
    return ch && ch.length === 1 && c >= 0 && c <= 11171 ? { i: Math.floor(c / 588), v: Math.floor((c % 588) / 28), f: c % 28 } : null;
  }

  // 친 글자 ch 가 더 치면 target 이 될 수 있는가 (어느 키보드로 치든). 아니라고 할 수 있을 때만 곧바로 "땡"을 준다
  function growingInto(ch, target) {
    if (composingInto(ch, target)) return true;
    const c = syllableParts(ch);
    const t = syllableParts(target);
    if (!c || !t || c.i !== t.i) return false;
    if (!c.f) return c.v === t.v ? t.f > 0 : growsTo(GROW_V, c.v, t.v);
    return c.v === t.v && growsTo(GROW_F, c.f, t.f);
  }

  // ch 가 target 에 다음 글자의 첫소리를 받침으로 달고 있는가 (여과를 치는 중의 "역", 달걀을 치는 중의 "닭")
  const FINAL_HEAD = { 3: 1, 5: 4, 6: 4, 9: 8, 10: 8, 11: 8, 12: 8, 13: 8, 14: 8, 15: 8, 18: 17 };
  function carriesNext(ch, target) {
    const c = syllableParts(ch);
    const t = syllableParts(target);
    if (!c || !t || c.i !== t.i || c.v !== t.v || !c.f) return false;
    return t.f ? FINAL_HEAD[c.f] === t.f : true;
  }

  // 친 것을 칸 단위로 나눈다. 끝에 붙은 낱자 · 천지인 점(ㅅㆍ)은 아직 한 글자를 만드는 중이라 한 칸으로 친다
  function typedUnits(text) {
    const m = /[^가-힣]+$/.exec(text);
    return m && m[0].length > 1 ? [...text.slice(0, m.index), m[0]] : [...text];
  }

  // 친 글자는 하나도 빠짐없이 판에 보여 준다. 이미 공개된 글자는 쳐도 되고 건너뛰어도 된다 (환○ 에서 "환불"·"불" 모두 됨)
  // 돌려주는 값: at = 칸별로 친 글자, next = 다음에 쓸 빈칸
  function placeTyped(w, chars) {
    const b = S.board;
    let at = {};
    let i = 0;
    let over = false;
    chars.forEach((ch, n) => {
      while (i < w.len) {
        const known = b.letterAt(w.cells[i]);
        if (!known || known === ch || (n === chars.length - 1 && composingInto(ch, known))) break;
        i++;
      }
      if (i < w.len) at[w.cells[i++]] = ch;
      else over = true;
    });
    // 공개된 글자와 어긋나게 쳤으면 앞 칸부터 그대로 쓴다 (틀리게 친 것도 보여야 고친다)
    if (over) {
      at = {};
      w.cells.forEach((k, n) => chars[n] && (at[k] = chars[n]));
    }
    const next = over ? undefined : w.cells.find((k) => !at[k] && !b.isKnown(k));
    return { at, next };
  }

  // 빈칸만 채워 친 답을 단어 전체로 만든다. 길이가 안 맞으면 친 그대로 돌려준다
  function fullAnswer(w, text) {
    const chars = typedUnits(text);
    if (chars.length >= w.len) return text;
    const b = S.board;
    const blanks = w.cells.filter((k) => !b.isKnown(k));
    if (chars.length === blanks.length) return w.cells.map((k) => b.letterAt(k) || chars[blanks.indexOf(k)]).join("");
    const { at, next } = placeTyped(w, chars);
    return next ? text : w.cells.map((k) => at[k] || b.letterAt(k)).join("");
  }

  // 지금까지 친 것을 어떻게 볼까: "" 아직 치는 중 / "right" 정답 / "wait" 틀렸지만 더 치면 정답이 될 수 있다 / "wrong" 더 쳐도 틀렸다
  function typedVerdict(w, typed) {
    if (fullAnswer(w, typed) === w.word) return "right";
    const units = typedUnits(typed);
    // 마지막이 온전한 글자일 때만 다 채운 것으로 본다 (낱자 · 천지인 점으로 끝나면 아직 치는 중)
    if (placeTyped(w, units).next || units.length > w.len || !/[가-힣]$/.test(typed)) return "";
    const full = [...fullAnswer(w, typed)];
    const ans = [...w.word];
    const bad = ans.map((ch, i) => (full[i] === ch ? -1 : i)).filter((i) => i >= 0);
    const last = units[units.length - 1];
    // 틀린 칸이 마지막에 친 글자 하나뿐이고 그 글자가 정답 글자로 자라는 중이다 (겨 → 경, 아 → 야, 기 → 가)
    if (full.length === ans.length && bad.length === 1 && full[bad[0]] === last && growingInto(last, ans[bad[0]])) return "wait";
    // 공개된 글자까지 처음부터 다시 치는 중이다 (여○ 에서 "여과"를 치면 "역"을 지난다):
    // 친 것이 정답의 앞부분이고 마지막 글자만 아직 자라는 중
    const n = units.length;
    if (n < ans.length && units.slice(0, -1).every((ch, i) => ch === ans[i]) && (growingInto(last, ans[n - 1]) || carriesNext(last, ans[n - 1]))) return "wait";
    return "wrong";
  }

  // ---------- 다 채우면 저절로 제출 ----------
  // 아이폰은 키보드 위 ✓(키보드 내리기)와 키보드의 ✓(제출)가 둘 다 보여서 어디를 눌러야 할지 헷갈린다.
  // 그래서 누를 것 없이: 맞으면 바로 정답, 칸을 다 채웠는데 틀렸으면 잠깐(AUTO_WRONG_MS) 멈췄을 때 "땡".
  const AUTO_WRONG_MS = 1000; // 마지막 글자가 정답 글자로 자라는 중일 수 있을 때 (겨 → 경, 아 → 야, 기 → 가) 기다리는 시간
  const AUTO_WRONG_FAST_MS = 120; // 더 쳐도 정답이 될 수 없을 때: 거의 곧바로 "땡"
  let autoTimer = 0;
  let autoAt = 0; // 저절로 정답이 된 때 (버릇처럼 누른 ✓ 를 흘려보내려고)
  function autoSubmit(composing) {
    clearTimeout(autoTimer);
    if (!canPlay()) return;
    const w = activeWord();
    const typed = normalize(input.value);
    if (!w || !typed || S.board.isSolved(w)) return;
    const verdict = typedVerdict(w, typed);
    if (!verdict) return;
    const right = verdict === "right";
    if (isBattle() && frozenNow(S.me)) {
      // 얼어 있으면 풀리자마자 다시 본다 (미리 쳐 둔 답)
      autoTimer = setTimeout(() => autoSubmit(false), Math.max(50, S.me.freezeUntil - Date.now() + 30));
      return;
    }
    if (right) {
      // 조합 중인 글자가 비운 입력칸에 다시 들어오지 않게 조합을 먼저 끝낸다 (안드로이드 · PC)
      if (composing) input.blur();
      submitAnswer();
      autoAt = Date.now();
      if (composing) focusInput();
      return;
    }
    autoTimer = setTimeout(() => {
      if (activeWord() === w && normalize(input.value) === typed) submitAnswer();
    }, verdict === "wait" ? AUTO_WRONG_MS : AUTO_WRONG_FAST_MS);
  }

  // ---------- 정답 입력 ----------
  function submitAnswer() {
    clearTimeout(autoTimer);
    if (!canPlay()) return;
    if (!normalize(input.value) && Date.now() - autoAt < 1500) return;
    if (blockedByFreeze()) return;
    if (isBattle() && battleExpired()) return;
    let text = normalize(input.value);
    // 한글 입력기 때문에 Enter가 두 번 들어오는 경우를 막는다
    const now = Date.now();
    if (now - S.lastSubmit.at < 300 && (text === S.lastSubmit.text || !text)) return;
    S.lastSubmit = { at: now, text };

    const b = S.board;
    const w = activeWord();
    if (!w) return;
    if (b.isSolved(w)) {
      changeWord(() => moveToCrossingWord(w));
      return;
    }
    if (!text) {
      toast("정답을 입력해 주세요");
      return;
    }
    text = fullAnswer(w, text);
    if (typedUnits(text).length !== w.len) {
      Sound.play("erase");
      shakeInput();
      toast(`${w.len}글자 단어예요`);
      return;
    }
    if (text !== w.word) {
      if (isBattle()) S.me.combo = 0; // 틀리면 콤보가 끊긴다
      Sound.play("wrong");
      vibrate("wrong");
      shakeInput();
      animateCells(w.cells, "shake");
      animateCells(w.cells, "wrong-flash"); // 정답 때 칸이 튀듯, 틀리면 칸이 빨갛게 번쩍인다
      toast("땡! 틀렸어요", "var(--danger)");
      input.select();
      return;
    }

    // 정답. 온라인은 방장이 먼저 맞힌 사람을 정해 줄 때까지 기다린다
    if (isOnline()) {
      onlineClaim(w);
      return;
    }
    b.claim(w, S.me.id);
    const covered = b.revealCovered(isBattle() ? null : S.me.id);
    const pts = addScore(S.me, [w]);
    if (isBattle()) rewardSolve(S.me);
    Sound.play("correct");
    vibrate("correct");
    if (isBattle() && S.me.combo >= 2) {
      setTimeout(() => {
        if (!S.running) return;
        Sound.play("combo");
        vibrate("combo");
      }, 90);
    }
    toast(isBattle() ? `'${w.word}' 획득! +${pts}점` : `'${w.word}' 정답!`, S.me.color);
    input.value = "";
    moveToCrossingWord(w);
    saveSingle();
    renderAll();
    animateCells([...w.cells, ...covered.flatMap((x) => x.cells)], "pop");

    if (isBattle()) {
      if (b.allSolved()) {
        if (S.race) finishRound(S.me.id);
        else endBattle("all");
      }
    } else if (b.allSolved()) {
      onSingleClear();
    }
  }

  function shakeInput() {
    input.classList.remove("shake");
    void input.offsetWidth;
    input.classList.add("shake");
  }

  // 힌트 횟수 제한이 있는 판: 배틀과 싱글 3분 타임어택 (자유 모드만 무제한)
  function hintsLimited() {
    return isBattle() || !!(S.singleRace && S.singleRace.active);
  }

  // 들고 있는 힌트 아이템 수. 칠 때 화면에서는 따로 보여 주지 않고 힌트 개수에 합친다
  function heldHintItems() {
    if (!isBattle() || !S.me || !Array.isArray(S.me.items)) return 0;
    return S.me.items.filter((k) => k === "hint").length;
  }

  // 힌트로 열 칸을 고른다. 못 쓰는 상황이면 이유를 알리고 null
  function hintTarget() {
    if (!canPlay()) return null;
    if (blockedByFreeze()) return null;
    const b = S.board;
    const w = activeWord();
    if (!w || b.isSolved(w)) {
      toast("힌트를 쓸 단어를 먼저 골라 주세요");
      return null;
    }
    const target = w.cells.find((k) => !b.isKnown(k));
    if (!target) {
      toast("글자가 모두 보여요. 입력해 보세요!");
      focusInput();
      return null;
    }
    return target;
  }

  function revealHint(target) {
    S.board.hinted.add(target);
    Sound.play("hint");
    saveSingle();
    renderAll();
    animateCells([target], "pop");
    focusInput();
  }

  // 힌트 버튼: 남은 힌트를 하나 쓴다. 0개인데 힌트 아이템이 있으면 그 아이템을 쓴다
  function useHint() {
    const target = hintTarget();
    if (!target) return;
    if (hintsLimited() && S.hintsLeft <= 0) {
      if (heldHintItems()) {
        useHintItem();
        return;
      }
      Sound.play("wrong");
      toast("힌트를 모두 사용했어요");
      focusInput();
      return;
    }
    if (hintsLimited()) S.hintsLeft--;
    revealHint(target);
  }

  // 힌트 아이템: 누르면 바로 글자 하나를 연다 (남은 힌트 횟수는 그대로). 열 글자가 없으면 아이템을 쓰지 않는다
  function useHintItem(i) {
    if (!isBattle() || !S.running || S.modalOpen) return;
    const items = (S.me && S.me.items) || [];
    const at = Number.isInteger(i) && items[i] === "hint" ? i : items.indexOf("hint");
    if (at < 0) return;
    const target = hintTarget();
    if (!target) return;
    items.splice(at, 1);
    sendItemMessage("hint", null);
    revealHint(target);
  }

  // ---------- 그리기 ----------
  function renderAll() {
    if (!S.board) return;
    // 칠 때 화면: 배틀에서 들고 있는 아이템을 설명 오른쪽에 그림 버튼으로 보여 준다 (힌트 버튼 왼쪽)
    const holding = !!(isBattle() && S.me && Array.isArray(S.me.items) && S.me.items.some((k) => k !== "hint"));
    $("kbItems").classList.toggle("hidden", !holding);
    if (isBattle()) {
      renderScoreboard();
      $("emoteToggle").classList.toggle("hidden", !isOnline());
      if (!isOnline()) $("emotePop").classList.add("hidden");
      renderItemBar();
      renderBattleEffects();
      renderTimer();
      renderBattleRoundHud();
      if ($("hintsLeft")) $("hintsLeft").textContent = S.hintsLeft;
      $("hintBtn").textContent = `힌트 (${S.hintsLeft})`;
      // 칠 때 화면: 힌트 버튼은 하나뿐이다. 들고 있는 힌트 아이템까지 합친 개수를 쓴다 (사용자 확정 2026-12-23)
      $("kbHintLeft").textContent = `x${S.hintsLeft + heldHintItems()}`;
      $("kbHintBtn").classList.toggle("empty", S.hintsLeft + heldHintItems() <= 0);
    } else {
      renderSingleHeader();
      $("hintBtn").textContent = hintsLimited() ? `힌트 (${S.hintsLeft})` : "힌트";
      $("kbHintLeft").textContent = hintsLimited() ? `x${S.hintsLeft}` : "∞";
      $("kbHintBtn").classList.toggle("empty", hintsLimited() && S.hintsLeft <= 0);
    }
    renderClue();
    renderGrid();
    renderClueList();
    const playable = canPlay();
    if (!playable) closeClueSheet(false);
    renderClueSheet();
    $("answerSection").classList.toggle("disabled", !playable);
    input.disabled = !playable;
  }

  function renderSingleHeader() {
    const racing = !!(S.singleRace && S.singleRace.active);
    const daily = !!S.daily;
    $("singleModeSeg").classList.toggle("hidden", daily);
    $("dailyHud").classList.toggle("hidden", !daily);
    $("singleStatsRow").classList.toggle("hidden", racing || daily);
    $("stageTabs").classList.toggle("hidden", racing || daily);
    $("raceHud").classList.toggle("hidden", !racing);
    if (daily) {
      renderDailyHud();
      return;
    }
    document.querySelectorAll("#singleModeSeg button").forEach((b) => b.classList.toggle("active", (b.dataset.smode === "race") === racing));
    if (racing) {
      renderSingleRaceHud();
      return;
    }
    renderThemeChips($("stageTabs"), S.singleTheme, pickSingleTheme);
    const solved = S.board.words.filter((w) => S.board.isSolved(w)).length;
    $("solvedCount").textContent = `${solved}/${S.board.words.length}`;
    $("clearedCount").textContent = `${readClears().total}개`;
  }

  // 싱글 타임어택 상단: 남은 시간 · ROUND · CLEAR · 누적 점수
  function renderSingleRaceHud() {
    const r = S.singleRace;
    if (!r || !r.active) return;
    const t = Math.max(0, S.timeLeft);
    const el = $("raceTimer");
    el.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    el.classList.toggle("urgent", t <= 30);
    el.classList.toggle("final", t > 0 && t <= 10);
    // 타임어택도 막판 30초는 피버 트랙
    Sound.setBgmScene(t <= 30 ? "fever" : "play");
    $("raceRound").textContent = r.round;
    $("raceClear").textContent = r.clears;
    $("raceScore").textContent = (r.base + ((S.me && S.me.score) || 0)).toLocaleString();
  }

  // CPU 배틀 상단: ROUND · CLEAR (온라인 단판 대전에서는 숨긴다)
  function renderBattleRoundHud() {
    $("battleRoundHud").classList.toggle("hidden", !S.race);
    if (!S.race) return;
    $("battleRound").textContent = S.race.round;
    $("battleClears").textContent = S.race.clears;
  }

  function renderTimer() {
    const t = Math.max(0, S.timeLeft);
    const el = $("timer");
    el.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    el.classList.toggle("urgent", S.running && t <= 30);
    // 마지막 10초는 전광판처럼 깜빡인다 (30초부터는 색만 주황)
    el.classList.toggle("final", S.running && t > 0 && t <= 10);
    // 막판 30초는 피버 트랙으로 긴장을 올린다. 경기 중일 때만 바꾼다
    // (끝난 뒤 결과 화면에서 다시 그릴 때 로비 음악을 플레이 음악으로 되돌리지 않게)
    if (S.running) Sound.setBgmScene(t <= 30 ? "fever" : "play");
  }

  // 참가자별 7×7 미니보드 (그 사람이 연 칸은 그 사람 색으로 채운다)
  function miniBoardHtml(p) {
    const b = S.board;
    const cells = [];
    for (let r = 0; r < b.size; r++) {
      for (let c = 0; c < b.size; c++) {
        const k = key(r, c);
        let cls = "mmc";
        if (!b.isLetter(k)) cls += " blank";
        else if (b.cellOwner(k) === p.id) cls += " own";
        else if (b.cellOwner(k) !== undefined) cls += " taken";
        else if (b.given.has(k)) cls += " given";
        cells.push(`<i class="${cls}"></i>`);
      }
    }
    return `<div class="mm" style="--pc:${p.color};--cols:${b.size}" aria-hidden="true">${cells.join("")}</div>`;
  }

  function playerChipHtml(p) {
    const now = Date.now();
    const inked = now < (p.inkUntil || 0);
    const frozen = now < (p.freezeUntil || 0);
    const cls = [
      "score-chip",
      isMe(p) ? "me" : "",
      p.offline ? "offline" : "",
      S.bump.has(p.id) ? "bump" : "",
      inked ? "inked" : "",
      frozen ? "frozen" : "",
    ]
      .filter(Boolean)
      .join(" ");
    const rank = isMe(p) ? rankInfo(readProfile()).rank : "";
    return `<div class="${cls}" style="--pc:${p.color}">
      <div class="sc-mid">${miniBoardHtml(p)}${inked ? `<span class="mm-fx">${pixIcon("ink")}</span>` : ""}${frozen ? `<span class="mm-fx">${pixIcon("freeze")}</span>` : ""}</div>
      <span class="sc-name">${avatarHtml(p, "sm")} <span class="sc-nm">${esc(p.isBot ? p.name.replace(/^(?:AI|CPU) /, "") : p.name)}</span>${rank ? rankBadge(rank, "sm") : ""}</span>
      <span class="sc-score"><span class="sc-num">${p.score}</span>${badgesHtml(p)}</span>
    </div>`;
  }

  // 점수 옆 배지: 점수 2배 · 라운드 클리어 · 콤보
  function badgesHtml(p) {
    return `<span class="sc-badges">${p.doubleNext ? '<em class="x2">×2</em>' : ""}${p.roundClears ? `<b class="pclear">클리어 ${p.roundClears}</b>` : ""}${
      p.combo >= 2 ? `<b class="combo">${pixIcon("fire")}${p.combo}</b>` : ""
    }</span>`;
  }
  // 오락실 점수: 앞자리를 0으로 채우고 채운 0은 흐리게 (예: 0120)
  function padScore(n) {
    const t = String(Math.max(0, n | 0));
    const z = t.length < 4 ? "0".repeat(4 - t.length) : "";
    return `<span class="sc-num">${z ? `<i class="z">${z}</i>` : ""}${t}</span>`;
  }
  // 1:1 대결 점수판 한쪽 (캐릭터 + 미니 판 · 이름 · 점수). 타이머는 가운데
  function vsSideHtml(p, side) {
    const now = Date.now();
    const inked = now < (p.inkUntil || 0);
    const frozen = now < (p.freezeUntil || 0);
    const cls = ["vs-side", side, isMe(p) ? "me" : "", p.offline ? "offline" : "", S.bump.has(p.id) ? "bump" : "", inked ? "inked" : "", frozen ? "frozen" : ""]
      .filter(Boolean)
      .join(" ");
    const rank = isMe(p) ? rankInfo(readProfile()).rank : "";
    const name = esc(p.isBot ? p.name.replace(/^(?:AI|CPU) /, "") : p.name);
    const fx = inked ? `<span class="mm-fx">${pixIcon("ink")}</span>` : frozen ? `<span class="mm-fx">${pixIcon("freeze")}</span>` : "";
    return `<div class="${cls}" style="--pc:${p.color}">
      <span class="vs-top"><span class="vs-av">${avatarHtml(p, "sm")}</span><span class="vs-mm">${miniBoardHtml(p)}${fx}</span></span>
      <span class="vs-info"><span class="vs-name"><b class="vs-tag">${side === "left" ? "1P" : "2P"}</b>${name}${rank ? ` · ${rank}` : ""}</span><span class="vs-score">${padScore(p.score)}</span>${badgesHtml(p)}</span>
    </div>`;
  }
  // 타이머·라운드는 평소 battle-top 에 있고, 1:1 대결일 때만 점수판 가운데(.vs-mid)로 옮긴다 (같은 요소를 옮기므로 id 그대로).
  // 다시 그리면 옮겨 둔 요소가 문서에서 떨어져 $()로 못 찾으므로 요소를 직접 받는다
  function homeBattleClock(timer, rounds) {
    const top = document.querySelector("#battleHeader .battle-top");
    if (top && timer && rounds && timer.parentElement !== top) top.prepend(timer, rounds);
  }

  function renderScoreboard() {
    const cfg = modeCfg();
    const el = $("scoreboard");
    // innerHTML 로 다시 그리면 가운데에 옮겨 둔 타이머도 같이 떨어져 나가므로 먼저 잡아 둔다
    const timer = $("timer");
    const rounds = $("battleRoundHud");
    if (cfg.teamMode) {
      const totals = [0, 1].map((t) => S.players.filter((p) => p.team === t).reduce((s, p) => s + p.score, 0));
      const head = [0, 1]
        .map(
          (t) =>
            `<div class="team-total-box${t === S.me.team ? " mine" : ""}" style="--pc:${TEAM_INFO[t].colors[0]}"><span>${TEAM_INFO[t].name}</span><b>${totals[t]}</b></div>`
        )
        .join("");
      el.className = "scoreboard team-mode" + (S.players.length >= 4 ? " many" : "");
      el.style.gridTemplateColumns = "1fr";
      el.innerHTML = `<div class="team-totals">${head}</div><div class="team-players" style="grid-template-columns:repeat(${S.players.length}, 1fr)">${S.players
        .map((p) => playerChipHtml(p))
        .join("")}</div>`;
    } else if (S.players.length === 2) {
      // 1:1 대결: 나 | 타이머 | 상대
      const me = S.players.find((p) => isMe(p)) || S.players[0];
      const op = S.players.find((p) => p !== me);
      el.className = "scoreboard vs";
      el.style.gridTemplateColumns = "";
      el.innerHTML = vsSideHtml(me, "left") + '<div class="vs-mid"></div>' + vsSideHtml(op, "right");
      const mid = el.querySelector(".vs-mid");
      if (timer && rounds) mid.append(timer, rounds);
      S.bump.clear();
      return;
    } else {
      el.className = "scoreboard" + (S.players.length >= 4 ? " many" : "");
      el.style.gridTemplateColumns = `repeat(${S.players.length}, 1fr)`;
      el.innerHTML = S.players.map((p) => playerChipHtml(p)).join("");
    }
    homeBattleClock(timer, rounds);
    S.bump.clear();
  }

  // 내 아이템 칸 (4개). 누르면 바로 사용.
  // 평소 화면(#itemBar)과 칠 때 화면(#kbItems) 두 곳에 똑같이 그린다: 칠 때는 키보드를 내리지 않고 쓴다 (그림만 보이게 하는 것은 CSS)
  // 칠 때 화면: 설명은 두 줄 자리(36px)에 맞춘다. 판을 줄이지 않기 위해서다 (사용자 확정).
  // 아이템을 여러 개 들어 설명 자리가 좁아지면 글씨를 14px → 11px 까지 줄이고, 그래도 넘치면 줄 간격을 좁혀 세 줄을 같은 자리에 넣는다.
  let clueFitKey = "";
  function clueLines(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const tops = new Set();
    for (const r of range.getClientRects()) tops.add(Math.round(r.top));
    return tops.size;
  }
  function fitClueText() {
    const el = $("clueText");
    const fit = document.body.classList.contains("kb-fit");
    const key = fit ? `${el.clientWidth}|${el.textContent}` : "";
    if (key === clueFitKey) return;
    clueFitKey = key;
    el.style.fontSize = "";
    el.style.lineHeight = "";
    if (!fit || clueLines(el) <= 2) return;
    let size = parseFloat(getComputedStyle(el).fontSize) || 14;
    while (size > 11 && clueLines(el) > 2) {
      size -= 0.5;
      el.style.fontSize = size + "px";
    }
    if (clueLines(el) > 2) el.style.lineHeight = "12px"; // 세 줄 × 12px = 두 줄 자리
  }

  function renderItemBar() {
    const mine = (S.me && Array.isArray(S.me.items) && S.me.items) || [];
    // 같은 아이템이면 다시 그리지 않는다 (누르는 순간 버튼이 바뀌어 클릭이 빗나가는 것 방지)
    const sig = mine.join("|");
    // 평소 화면(#itemBar): 네 칸을 그대로 보여 준다
    const bar = $("itemBar");
    const barFilled = mine.length === 0 ? bar.querySelector(".item-bar-empty-hint") : bar.childElementCount === ITEM_SLOTS;
    if (bar.dataset.sig !== sig || !barFilled) {
      bar.dataset.sig = sig;
      bar.innerHTML = "";
      if (!mine.length) {
        const hint = document.createElement("div");
        hint.className = "item-bar-empty-hint";
        hint.textContent = "연속 정답 시 아이템 획득 (최대 4칸)";
        bar.appendChild(hint);
      } else {
        for (let i = 0; i < ITEM_SLOTS; i++) bar.appendChild(itemButton(mine[i], i, 0));
      }
    }
    // 칠 때 화면(#kbItems): 같은 아이템은 한 칸에 모으고 개수를 x2 처럼 쓴다 (칸을 늘리지 않는다, 사용자 확정 2026-12-23).
    // 누르면 그 종류 중 맨 앞 것을 쓴다. 키보드는 그대로다 (그림만 보이게 하는 것은 CSS)
    // 힌트 아이템은 여기에 그리지 않는다: 힌트 버튼의 개수에 합쳐져 있다 (힌트 칸이 둘로 보이지 않게)
    const kb = $("kbItems");
    const groups = [];
    mine.forEach((kind, i) => {
      if (kind === "hint") return;
      const g = groups.find((x) => x.kind === kind);
      if (g) g.count += 1;
      else groups.push({ kind, index: i, count: 1 });
    });
    if (kb.dataset.sig !== sig || kb.childElementCount !== groups.length) {
      kb.dataset.sig = sig;
      kb.innerHTML = "";
      groups.forEach((g) => kb.appendChild(itemButton(g.kind, g.index, g.count)));
    }
  }

  // 아이템 버튼 하나. count 가 있으면 (칠 때 화면) 개수를 같이 쓴다
  function itemButton(kind, index, count) {
    const btn = document.createElement("button");
    btn.type = "button";
    if (!kind) {
      btn.className = "item-slot empty";
      btn.disabled = true;
      btn.setAttribute("aria-label", "빈 아이템 칸");
      btn.innerHTML = '<span class="it-icon">·</span>';
      return btn;
    }
    const item = ITEMS[kind];
    btn.className = "item-slot";
    btn.style.setProperty("--ic", item.color);
    btn.title = `${item.label} — ${item.desc}`;
    btn.setAttribute("aria-label", count ? `${item.label} ${count}개. ${item.desc}` : `${item.label}. ${item.desc}`);
    btn.dataset.kind = kind;
    if (count) btn.dataset.count = count;
    btn.innerHTML =
      `<span class="it-icon">${pixIcon(kind) || item.icon}</span><span class="it-name">${item.label}</span>` +
      (count ? `<span class="it-count">x${count}</span>` : "");
    // 눌러도 입력창 포커스가 유지되게 (모바일 키보드가 내려가지 않게)
    btn.addEventListener("pointerdown", (e) => e.preventDefault());
    btn.addEventListener("click", () => useItemAt(index));
    return btn;
  }

  // 내 화면의 아이템 효과 (먹물 가림, 입력 얼음)
  function renderBattleEffects() {
    const now = Date.now();
    const inked = now < ((S.me && S.me.inkUntil) || 0);
    const frozen = now < ((S.me && S.me.freezeUntil) || 0);
    $("clueBanner").classList.toggle("inked", inked);
    $("clueSheet").classList.toggle("inked", inked);
    const wrap = $("grid").parentElement;
    if (wrap) wrap.classList.toggle("inked", inked);
    $("answerSection").classList.toggle("frozen", frozen);
  }

  function renderClue() {
    const w = activeWord();
    const status = $("clueStatus");
    if (!w) {
      $("clueDirectionLabel").textContent = "낱말";
      $("clueWordLen").textContent = "";
      $("clueText").textContent = "칸을 눌러 뜻풀이를 확인하세요.";
      status.classList.add("hidden");
      return;
    }
    const b = S.board;
    // 고른 주제 단어만으로 판을 못 채워 빌려 온 단어는 숨기지 않고 표시한다
    $("clueDirectionLabel").innerHTML =
      `<span class="dir-arrow" aria-hidden="true">${w.dir === "h" ? "→" : "↓"}</span>${w.dir === "h" ? "가로" : "세로"} ${w.num}번` +
      (w.extra ? ` <span class="tag-extra" title="${esc(w.fromTheme || "")} 주제 단어">다른 주제</span>` : "");
    $("clueWordLen").textContent = `${w.len}글자`;
    $("clueText").textContent = w.clue;
    fitClueText();
    const hasOther = b.wordsAt(selKey()).some((x) => x.dir !== w.dir);
    
    $("dirText").textContent = hasOther ? "방향 전환" : w.dir === "h" ? "가로" : "세로";
    $("dirBtn").disabled = !hasOther;

    if (b.isSolved(w)) {
      const o = b.owner[w.id];
      status.textContent = o === null ? "공개됨" : o === S.me.id ? "✓ 맞힘" : `${playerById(o).name} 획득`;
      status.style.setProperty("--own", ownerColor(o));
      status.classList.remove("hidden");
      input.placeholder = "이미 풀린 단어예요 · Enter로 다음 단어";
    } else {
      status.classList.add("hidden");
      // 아는 글자는 보여주고 모르는 칸은 ○ 로: 예) 자○○
      const pattern = w.cells.map((k) => b.letterAt(k) || "○").join("");
      input.placeholder = `${pattern} (${w.len}글자) 입력`;
    }
  }

  function renderGrid() {
    const b = S.board;
    const el = $("grid");
    // 가로·세로 모두 같은 크기로 고정한다 (글자가 있는 줄만 커지고 빈 줄이 납작해지지 않게)
    el.style.gridTemplateColumns = `repeat(${b.size}, minmax(0, 1fr))`;
    el.style.gridTemplateRows = `repeat(${b.size}, minmax(0, 1fr))`;
    el.innerHTML = "";
    const aw = activeWord();
    const awCells = aw ? aw.cells : [];
    const sk = selKey();
    // 입력 중인 글자를 판에 미리 보여준다
    const typed = aw && !b.isSolved(aw) ? placeTyped(aw, typedUnits(normalize(input.value))) : { at: {} };

    for (let r = 0; r < b.size; r++) {
      for (let c = 0; c < b.size; c++) {
        const k = key(r, c);
        const cell = document.createElement("div");
        cell.className = "grid-cell";
        if (!b.isLetter(k)) {
          cell.classList.add("block");
          el.appendChild(cell);
          continue;
        }
        cell.dataset.k = k;
        if (b.numbers[k]) {
          const num = document.createElement("span");
          num.className = "cell-number";
          num.textContent = b.numbers[k];
          cell.appendChild(num);
        }
        let letter = b.letterAt(k);
        const idx = awCells.indexOf(k);
        if (typed.at[k]) {
          letter = typed.at[k];
          cell.classList.add("preview");
        }
        if (k === typed.next) cell.classList.add("caret"); // 다음에 써질 칸 (키보드가 올라와 있을 때만 깜빡인다)
        const text = document.createElement("span");
        text.textContent = letter;
        cell.appendChild(text);

        const owner = b.cellOwner(k);
        if (owner !== undefined) {
          cell.classList.add("owned");
          cell.style.setProperty("--own", ownerColor(owner));
        } else if (b.given.has(k)) {
          cell.classList.add("given");
        } else if (b.hinted.has(k)) {
          cell.classList.add("hinted");
        }
        if (idx >= 0) cell.classList.add("highlight");
        if (k === sk) cell.classList.add("active");
        cell.addEventListener("click", () => onCellClick(r, c));
        el.appendChild(cell);
      }
    }
  }

  function animateCells(cells, cls) {
    new Set(cells).forEach((k) => {
      const c = document.querySelector(`#grid [data-k="${k}"]`);
      if (!c) return;
      c.classList.remove(cls);
      void c.offsetWidth;
      c.classList.add(cls);
    });
  }

  function renderClueList() {
    const b = S.board;
    const across = $("acrossClues");
    const down = $("downClues");
    across.innerHTML = "";
    down.innerHTML = "";
    const aw = activeWord();
    b.ordered.forEach((w) => {
      const item = document.createElement("div");
      item.className = "clue-item";
      if (aw === w) item.classList.add("active");
      let dot = "";
      if (b.isSolved(w)) {
        item.classList.add("solved");
        if (isBattle()) {
          item.style.setProperty("--own", ownerColor(b.owner[w.id]));
          dot = '<i class="clue-dot"></i>';
        }
      }
      item.innerHTML = `<b>${w.num}.</b><span>${esc(w.clue)}${w.extra ? '<em class="tag-extra">다른 주제</em>' : ""}</span>${dot}`;
      item.addEventListener("click", () => {
        if (S.modalOpen) return;
        changeWord(() => selectWordStart(w));
      });
      (w.dir === "h" ? across : down).appendChild(item);
    });
  }

  // ---------- 전체 뜻풀이 크게 보기 ----------
  // 판 아래 목록은 스크롤해야 보이고 칠 때는 아예 가려진다. 그래서 한 줄에 하나씩 크게 보는 창을 따로 둔다.
  // 낱말을 누르면 창이 닫히고 그 칸에서 바로 친다
  let sheetFromTyping = false; // 칠 때 화면에서 열었으면 닫을 때 키보드를 다시 올린다
  function clueSheetOpen() {
    return !$("clueSheet").classList.contains("hidden");
  }

  function openClueSheet() {
    if (!S.board || S.modalOpen || clueSheetOpen()) return;
    sheetFromTyping = document.activeElement === input;
    Sound.play("select");
    $("clueSheet").classList.remove("hidden");
    renderClueSheet();
    input.blur(); // 키보드를 내려 목록에 자리를 준다
    if (window.BCW_VP) BCW_VP.sync();
    const now = $("clueSheetBody").querySelector(".active");
    if (now) now.scrollIntoView({ block: "center" });
  }

  function closeClueSheet(back) {
    if (!clueSheetOpen()) return;
    $("clueSheet").classList.add("hidden");
    if (back && sheetFromTyping) focusInput();
  }

  // 낱말의 지금 모습: 아는 글자는 그대로, 모르는 칸은 ○ (예: 전○○○)
  function wordPattern(w) {
    return w.cells.map((k) => (S.board.isKnown(k) ? S.board.letterAt(k) : "○")).join("");
  }

  function renderClueSheet() {
    if (!clueSheetOpen()) return;
    const b = S.board;
    const aw = activeWord();
    const body = $("clueSheetBody");
    const keep = body.scrollTop;
    body.innerHTML = "";
    const left = b.ordered.filter((w) => !b.isSolved(w)).length;
    $("clueSheetLeft").textContent = left ? `남은 낱말 ${left}개` : "모두 풀었어요";
    [["h", "가로"], ["v", "세로"]].forEach(([dir, label]) => {
      const words = b.ordered.filter((w) => w.dir === dir);
      if (!words.length) return;
      const head = document.createElement("h3");
      head.className = "clue-sheet-dir";
      head.textContent = `${dir === "h" ? "→" : "↓"} ${label}`;
      body.appendChild(head);
      words.forEach((w) => {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "clue-sheet-row";
        if (aw === w) row.classList.add("active");
        if (b.isSolved(w)) row.classList.add("solved");
        row.innerHTML =
          `<b class="cs-num">${w.num}</b>` +
          `<span class="cs-clue">${esc(w.clue)}</span>` +
          `<span class="cs-meta"><i class="cs-pat">${esc(wordPattern(w))}</i>${w.len}글자</span>`;
        row.addEventListener("click", () => {
          if (S.modalOpen) return;
          closeClueSheet(false);
          changeWord(() => selectWordStart(w));
        });
        body.appendChild(row);
      });
    });
    body.scrollTop = keep;
  }

  let drawerOpen = true;
  function toggleDrawer() {
    drawerOpen = !drawerOpen;
    $("cluesList").classList.toggle("hidden", !drawerOpen);
    $("drawerArrow").textContent = drawerOpen ? "▼" : "▲";
  }

  // ---------- 친구와 대전 (온라인) ----------
  // 방장 한 명이 판을 짜고 채점한다. 다른 사람은 정답을 방장에게 보내고, 방장이 "누가 먼저 맞혔는지" 정해서 모두에게 알린다.
  // 메시지 종류
  //   손님 → 방장: hello(입장), ping(살아 있음), claim(정답), bye(나감)
  //   방장 → 모두: lobby(대기실 상태 + 살아 있음, 3초마다), start(판 시작), claimed(누가 맞힘), end(종료), reject(입장 거절)
  const ONLINE_MAX = 4;
  const PRESENCE_GRACE_MS = 8000; // 연결이 끊긴 사람을 자리에서 빼기 전에 다시 붙기를 기다리는 시간
  function netId() {
    const fresh = () => Math.random().toString(36).slice(2, 10);
    try {
      let id = sessionStorage.getItem("bcw_net_id");
      if (!/^[a-z0-9]{6,12}$/.test(id || "")) {
        id = fresh();
        sessionStorage.setItem("bcw_net_id", id);
      }
      return id;
    } catch (e) {
      return fresh();
    }
  }
  const ONLINE_AVATARS = ["😎", "🐯", "🐰", "🐻"];
  const SHARE_BASE = "https://note99999.github.io/battle-crossword/";
  const ON = {
    connSeq: 0, // 방 연결 시도 번호. 나가면 올려서, 늦게 끝난 연결을 버린다
    itemWait: 0, // 손님: 내가 쓴 아이템을 방장이 확인해 줄 때까지(시각) 내 아이템 칸을 방장 값으로 덮지 않는다
    room: null,
    code: null,
    myId: netId(), // 새로고침해도 같은 탭이면 같은 id (방장이 같은 사람으로 알아보고 자리를 지켜 준다)
    isHost: false,
    hostId: null,
    phase: "idle", // idle | connecting | joining | lobby | game
    players: [], // 사람 참가자 (ON.seats에서 뽑아 유지한다)
    seats: [null, null, null, null], // 자리 0·1 = 블루팀, 2·3 = 레드팀 (개인전은 4자리)
    rmode: "duel", // 대전 방식: duel(1:1) | ffa(1:1:1:1) | team22(2:2)
    createMode: Store.get("bcw_online_mode", "duel"),
    theme: Store.get("bcw_online_theme", RANDOM_THEME),
    gameId: null,
    hostSeen: 0,
    pending: new Map(), // 방장 확인을 기다리는 내 정답: 단어 id → 타이머
    timers: [],
    joinTimer: null,
    hostPhase: "lobby", // 손님이 보는 방장 쪽 상태 (판 진행 중인지)
    lastRoundMsg: null, // 방장: 마지막으로 보낸 다음 판 (놓친 손님에게 다시 보낸다)
    isPublic: false, // 공개 방 (빠른 대전 목록에 보인다)
    needTimer: null,
    quickWaitAt: 0, // 빠른 대전으로 공개 방을 만들고 기다리기 시작한 시각 (15초 뒤 AI 채우기 버튼)
    quickWaitTimer: null,
  };
  if (ON.theme !== RANDOM_THEME && !themeById(ON.theme)) ON.theme = RANDOM_THEME;

  // ---------- 방 자리(seat) 도우미 ----------
  // 4자리를 늘 들고 다니고, 모드에 따라 1:1은 앞 2자리만 쓴다.
  const ROOM_MODES = ["duel", "ffa", "team22"];
  const ROOM_MODE_LABEL = { duel: "1:1 맞대결", ffa: "1:1:1:1 개인전", team22: "2:2 팀전" };
  const ROOM_MODE_SHORT = { duel: "1:1", ffa: "4인", team22: "2:2" };
  if (!ROOM_MODES.includes(ON.createMode)) ON.createMode = "duel";
  const roomModeLabel = (m) => ROOM_MODE_LABEL[m] || ROOM_MODE_LABEL.duel;
  const roomCapacity = () => (ON.rmode === "duel" ? 2 : 4);
  const seatTeamOf = (seat) => (ON.rmode === "team22" ? (seat < 2 ? 0 : 1) : seat);
  const participantCount = () => ON.seats.filter(Boolean).length;
  const botCount = () => ON.seats.filter((s) => s && s.bot).length;
  function syncPlayers() {
    ON.players = ON.seats.filter((s) => s && !s.bot);
  }
  // 자리 색: 팀전은 팀 색, 개인전·1:1은 자리별 색
  function seatColor(seat) {
    if (ON.rmode === "team22") return TEAM_INFO[seat < 2 ? 0 : 1].colors[seat % 2];
    return FFA_COLORS[seat % FFA_COLORS.length];
  }
  function seatIndexById(id) {
    return ON.seats.findIndex((s) => s && s.id === id);
  }

  const sendRoom = (msg) => ON.room && ON.room.send(msg);
  // 맞힌 단어 목록을 방장이 맞힌 순서 그대로 보낸다: [[단어 id, 맞힌 사람(null = 저절로 드러남)], ...]
  // (예전에는 { id: 주인 } 객체였는데, 객체는 숫자 순으로 돌아서 겹치는 칸 색이 방장과 달라졌다)
  const ownersMap = () => (S.board ? S.board.order.map((id) => [id, S.board.owner[id]]) : []);
  function setOnlineStatus(text) {
    $("onlineStatus").textContent = text || "Supabase 실시간 서버로 연결돼요. 닉네임과 게임 진행만 오가요.";
  }
  // 앱(Capacitor) 안에서 도는지. 앱 안의 화면 주소는 https://localhost 라서 그대로 공유하면 친구가 못 연다
  const isNativeApp = () =>
    !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
  // 공유·초대 링크의 바탕 주소: 웹에서 열었으면 지금 주소, 앱이나 파일로 열었으면 배포 주소
  function shareBaseUrl() {
    return /^https?:$/.test(location.protocol) && !isNativeApp() ? location.origin + location.pathname : SHARE_BASE;
  }
  function inviteUrl() {
    return `${shareBaseUrl()}?room=${ON.code}`;
  }

  // 온라인 대전 화면의 두 갈래: "quick"(⚡ 빠른 대전 · 랜덤 매칭) / "friend"(🤝 친구와 대전 · 방 만들기·코드 입장)
  // 화면에 들어올 때는 항상 친구와 대전부터 보여 준다 (빠른 대전 패널은 내용이 적어 첫 화면이 휑하다). 빠른 대전은 카드를 눌러 연다.
  let onlineTab = "friend";

  function setOnlineTab(tab) {
    onlineTab = tab === "friend" ? "friend" : "quick";
    document.querySelectorAll("#onlineModeTabs [data-omode]").forEach((b) => {
      const on = b.dataset.omode === onlineTab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $("panelQuick").classList.toggle("hidden", onlineTab !== "quick");
    $("panelFriend").classList.toggle("hidden", onlineTab !== "friend");
  }

  function openOnline(prefillCode) {
    // 친구와 대전에 들어올 때마다 방 만들기 방식은 항상 1:1로 시작한다
    // (지난번에 2:2·1:1:1:1을 골랐어도 새로 들어오면 1:1이 선택돼 있다)
    ON.createMode = "duel";
    Store.set("bcw_online_mode", "duel");
    showScreen("Online");
    $("onlineName").value = Store.get("bcw_name", "");
    if (prefillCode) $("joinCode").value = prefillCode;
    // 들어올 때는 항상 "친구와 대전"부터 (초대 링크 코드도 이쪽에 들어 있다)
    setOnlineTab("friend");
    renderCreateModeSeg();
    renderOnline();
    // 열린 방 목록을 듣기 시작한다
    lobbyConnect().then(renderOpenRooms);
  }

  // 방 만들기 방식 버튼(1:1 / 1:1:1:1 / 2:2) 표시
  function renderCreateModeSeg() {
    document.querySelectorAll("#createModeSeg button").forEach((b) =>
      b.classList.toggle("active", b.dataset.rmode === ON.createMode)
    );
  }

  function onlineName() {
    const v = $("onlineName").value.trim().slice(0, 8);
    if (v) Store.set("bcw_name", v);
    return v;
  }

  async function connectRoom(code) {
    const seq = ++ON.connSeq;
    ON.code = code;
    ON.phase = "connecting";
    renderOnline();
    setOnlineStatus("연결하는 중…");
    const room = new OnlineRoom(code, ON.myId);
    room.onMessage = onRoomMessage;
    room.onStatus = (st) => {
      if (ON.room !== room) return;
      if (st === "lost") onConnectionLost();
      else if (st === "reconnecting") toast("연결이 잠깐 끊겼어요. 다시 연결하는 중…", "var(--danger)");
      else if (st === "reconnected") onReconnected();
    };
    // Presence: 같이 있던 사람이 끊기면 방장이 그 자리를 비운다 (30초 기다리지 않는다).
    // 다만 폰에서 잠깐 다른 앱에 다녀오는 것처럼 금방 다시 붙는 경우가 많아서, 몇 초 기다렸다가
    // 그때도 없을 때만 뺀다 (제대로 나가는 사람은 bye를 보내므로 바로 빠진다)
    room.onLeave = (id) => {
      if (ON.room !== room || !ON.isHost) return;
      setTimeout(() => {
        if (ON.room !== room || !ON.isHost) return;
        if (room.presence()[id]) return; // 다시 붙었다
        hostReceive({ t: "bye", from: id });
      }, PRESENCE_GRACE_MS);
    };
    try {
      await room.open();
    } catch (e) {
      if (seq !== ON.connSeq) return false; // 기다리는 동안 나갔다
      ON.phase = "idle";
      renderOnline();
      setOnlineStatus("실시간 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.");
      return false;
    }
    // 연결을 기다리는 동안 홈으로 나갔거나 다른 방으로 갔으면 이 연결은 버린다 (뒤에서 방이 생기지 않게)
    if (seq !== ON.connSeq || ON.phase !== "connecting") {
      room.close();
      return false;
    }
    ON.room = room;
    setOnlineStatus();
    return true;
  }

  // opts.public = true면 빠른 대전 목록에 보이는 공개 방 (버튼 클릭으로 부르면 opts는 클릭 이벤트라 비공개)
  async function createRoom(opts) {
    const isPublic = !!(opts && opts.public === true);
    const name = onlineNickname(() => createRoom(opts));
    if (!name) return;
    if (!(await connectRoom(makeRoomCode()))) return;
    ON.isHost = true;
    ON.hostId = ON.myId;
    const prof = readProfile();
    // 방을 만들 때 고른 방식으로 자리를 준비한다 (사람은 첫 자리에)
    ON.rmode = ROOM_MODES.includes(ON.createMode) ? ON.createMode : "duel";
    ON.seats = [{ id: ON.myId, name, seen: Date.now(), avatar: prof.avatar, rank: rankInfo(prof).rank }, null, null, null];
    syncPlayers();
    ON.phase = "lobby";
    ON.isPublic = isPublic;
    if (isPublic) lobbyAnnounce();
    ON.timers.push(setInterval(hostTick, 3000));
    history.replaceState(null, "", "?room=" + ON.code);
    Sound.play("select");
    renderOnline();
  }

  async function joinRoom(code) {
    code = (code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 5) {
      toast("방 코드 5자리를 넣어 주세요", "var(--danger)");
      $("joinCode").focus();
      return;
    }
    const name = onlineNickname(() => joinRoom(code));
    if (!name) return;
    if (!(await connectRoom(code))) return;
    ON.isHost = false;
    ON.hostId = null;
    ON.phase = "joining";
    setOnlineStatus("방을 찾는 중…");
    renderOnline();
    const hello = () => {
      const prof = readProfile();
      sendRoom({ t: "hello", name, avatar: prof.avatar, rank: rankInfo(prof).rank });
    };
    hello();
    let tries = 0;
    ON.joinTimer = setInterval(() => {
      if (ON.phase !== "joining") return clearInterval(ON.joinTimer);
      if (++tries >= 6) {
        clearInterval(ON.joinTimer);
        closeRoom();
        renderOnline();
        setOnlineStatus("방을 찾을 수 없어요. 코드를 확인하거나, 방장이 화면을 켜 두었는지 물어보세요.");
        return;
      }
      hello();
    }, 1500);
    ON.timers.push(setInterval(() => sendRoom({ t: "ping" }), 4000));
    ON.timers.push(setInterval(clientWatch, 2000));
    history.replaceState(null, "", "?room=" + code);
  }

  // 방에서 나간다 (화면은 그대로)
  function closeRoom() {
    ON.connSeq++; // 아직 연결 중인 시도가 있으면 끝나도 버리게 한다
    if (ON.isHost && ON.isPublic && ON.code) lobbySend({ t: "room_closed", code: ON.code });
    ON.isPublic = false;
    if (ON.room) {
      sendRoom({ t: "bye" });
      ON.room.close();
    }
    ON.room = null;
    ON.timers.forEach(clearInterval);
    ON.timers = [];
    clearInterval(ON.joinTimer);
    ON.pending.forEach(clearTimeout);
    ON.pending.clear();
    stopQuickWait();
    ON.phase = "idle";
    ON.isHost = false;
    ON.hostId = null;
    ON.players = [];
    ON.seats = [null, null, null, null];
    ON.code = null;
    if (/[?&]room=/.test(location.search)) history.replaceState(null, "", location.pathname);
  }

  // 3·2·1 중에 방이 끊기면 경기를 시작하지 않고 친구와 대전 화면으로 돌아간다
  function abortCountdown(msg) {
    stopBattle();
    S.mode = null;
    S.board = null;
    openOnline();
    setOnlineStatus(msg);
    toast(msg, "var(--danger)");
  }

  function onConnectionLost() {
    const inGame = isOnline() && S.running;
    const inCountdown = isOnline() && S.countingDown;
    closeRoom();
    if (inGame) {
      endBattle("host");
    } else if (inCountdown) {
      abortCountdown("시작하는 중에 연결이 끊겼어요. 다시 들어가 주세요.");
    } else {
      toast("연결이 끊겼어요", "var(--danger)");
      if (!$("screenOnline").classList.contains("hidden")) renderOnline();
    }
  }

  // 방장: 3초마다 대기실 상태를 보내고(살아 있다는 신호도 겸함), 오래 조용한 손님은 뺀다
  function hostTick() {
    const now = Date.now();
    let changed = false;
    if (ON.phase === "lobby") {
      ON.seats.forEach((s, i) => {
        if (s && !s.bot && s.id !== ON.myId && now - s.seen >= 30000) {
          ON.seats[i] = null;
          changed = true;
        }
      });
      if (changed) syncPlayers();
    }
    if (changed) renderOnline();
    broadcastLobby();
    if (ON.isPublic) lobbyAnnounce();
  }

  function broadcastLobby() {
    if (!ON.isHost) return;
    sendRoom({
      t: "lobby",
      phase: ON.phase,
      theme: ON.theme,
      rmode: ON.rmode,
      team: ON.rmode === "team22", // 예전 버전 손님 호환
      pub: ON.isPublic,
      seats: ON.seats.map((s) => (s ? { id: s.id, name: s.name, avatar: s.avatar, rank: s.rank, bot: !!s.bot } : null)),
      players: ON.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, rank: p.rank })),
      g: ON.phase === "game" ? ON.gameId : null,
      owners: ON.phase === "game" ? ownersMap() : null,
      r: ON.phase === "game" && S.race ? S.race.round : undefined,
      ...(ON.phase === "game" && S.running ? scoreSnap() : {}),
    });
  }

  // 잠깐 끊겼다가 다시 붙었을 때: 손님은 다시 인사하고(자리에서 빠졌으면 다시 앉는다),
  // 방장은 바로 대기실 상태를 보내서 놓친 득점·점수를 맞춘다
  function onReconnected() {
    toast("다시 연결됐어요");
    if (ON.isHost) {
      broadcastLobby();
      return;
    }
    ON.hostSeen = Date.now();
    if (ON.phase === "lobby" || ON.phase === "game") {
      const prof = readProfile();
      sendRoom({ t: "hello", name: onlineName() || Store.get("bcw_name", "") || "손님", avatar: prof.avatar, rank: rankInfo(prof).rank });
    }
  }

  // 손님: 방장 소식이 25초 넘게 없으면 끊긴 것으로 본다
  // (내 연결이 끊겨 다시 붙는 중이거나 화면이 꺼져 있는 동안은 재지 않는다)
  function clientWatch() {
    if (ON.isHost || ON.phase === "joining" || !ON.hostSeen) return;
    if ((ON.room && ON.room.down) || document.hidden) {
      ON.hostSeen = Date.now();
      return;
    }
    if (Date.now() - ON.hostSeen > 25000) hostGone();
  }

  function hostGone() {
    const inGame = isOnline() && S.running;
    const inCountdown = isOnline() && S.countingDown;
    closeRoom();
    if (inGame) {
      endBattle("host");
    } else if (inCountdown) {
      abortCountdown("방장이 방을 나갔어요.");
    } else if (!$("screenOnline").classList.contains("hidden") || isOnline()) {
      if (isOnline()) goHome();
      openOnline();
      setOnlineStatus("방장이 방을 나갔어요.");
    }
  }

  function onRoomMessage(m) {
    if (!m || typeof m.t !== "string" || typeof m.from !== "string") return;
    if (ON.isHost) return hostReceive(m);
    // 손님은 방장이 보낸 것만 듣는다 (첫 lobby를 보낸 사람이 방장)
    if (ON.hostId && m.from !== ON.hostId) return;
    if (!ON.hostId && m.t !== "lobby" && m.t !== "reject") return;
    ON.hostSeen = Date.now();
    clientReceive(m);
  }

  function hostReceive(m) {
    const p = ON.players.find((x) => x.id === m.from);
    if (m.t === "hello") {
      const name = String(m.name || "").trim().slice(0, 8) || "손님";
      // 새 버전은 캐릭터·계급을 함께 보낸다. 예전 버전은 없으니 그때는 비워 둔다 (하위 호환)
      const avatar = typeof m.avatar === "string" && avatarById(m.avatar) ? m.avatar : "";
      const rank = RANKS.includes(m.rank) ? m.rank : "";
      // 게임 중에 끊겼다가 돌아온 사람은 다시 '접속 중'으로 (공격 대상에 다시 들어간다)
      const back = isOnline() && S.running ? S.players.find((x) => x.id === m.from && x.offline) : null;
      if (back) {
        back.offline = false;
        renderAll();
      }
      if (p) {
        p.seen = Date.now();
        p.name = name;
        if (avatar) p.avatar = avatar;
        if (rank) p.rank = rank;
      } else {
        let seat = ON.seats.findIndex((s, i) => !s && i < roomCapacity());
        if (seat < 0) {
          // 자리가 꽉 찼으면 AI 하나를 빼고 친구를 들인다 (AI는 다시 넣을 수 있다)
          seat = ON.seats.findIndex((s, i) => s && s.bot && i < roomCapacity());
        }
        if (seat < 0) {
          sendRoom({ t: "reject", to: m.from, reason: `방이 가득 찼어요 (${roomModeLabel(ON.rmode)} ${roomCapacity()}명)` });
          return;
        }
        ON.seats[seat] = { id: m.from, name, seen: Date.now(), avatar, rank };
        syncPlayers();
        Sound.play("ally");
        toast(`${name} 님이 들어왔어요`);
      }
      renderOnline();
      broadcastLobby();
    } else if (m.t === "ping") {
      if (p) p.seen = Date.now();
    } else if (m.t === "bye") {
      if (!p) return;
      const seat = seatIndexById(m.from);
      if (seat >= 0) ON.seats[seat] = null;
      ON.players = ON.players.filter((x) => x !== p);
      syncPlayers();
      const gp = isOnline() && S.players.find((x) => x.id === m.from);
      if (gp && S.running) {
        gp.offline = true;
        renderAll();
      }
      toast(`${p.name} 님이 나갔어요`);
      renderOnline();
      broadcastLobby();
    } else if (m.t === "team") {
      // 손님이 자기 팀 이동을 부탁했다 (방장만 실제로 옮긴다)
      if (!p) return;
      p.seen = Date.now();
      moveSeat(m.from);
    } else if (m.t === "emote") {
      // 손님 이모지: 너무 잦으면 버리고, 아니면 모두에게 중계
      if (!p || !isOnline() || !Number.isInteger(m.e) || !EMOTES[m.e]) return;
      const now = Date.now();
      if (now - (p.lastEmote || 0) < EMOTE_GAP - 150) return;
      p.lastEmote = now;
      showEmote(m.from, m.e);
      sendRoom({ t: "emote", by: m.from, e: m.e });
    } else if (m.t === "again") {
      if (!p) return;
      p.seen = Date.now();
      if (!ON.againIds) ON.againIds = new Set();
      ON.againIds.add(m.from);
      Sound.play("ally");
      toast(`${p.name} 님이 한 판 더 원해요!`);
      // 결과 창이 떠 있으면 버튼에 준비한 사람 수를 보여 준다
      if (S.modalOpen && isOnline() && !S.running) $("modalPrimary").textContent = `한 판 더! (${ON.againIds.size}명 대기 중)`;
    } else if (m.t === "need") {
      // 다음 판 소식을 놓친 손님이 다시 달라고 한다
      if (p) p.seen = Date.now();
      if (S.running && ON.lastRoundMsg && m.g === ON.gameId) sendRoom({ ...ON.lastRoundMsg, r: S.race.round, ...scoreSnap() });
    } else if (m.t === "claim") {
      if (p) p.seen = Date.now();
      hostJudge(m.from, m.g, m.w, m.a, m.c, m.r);
    } else if (m.t === "item") {
      // 손님이 쓴 아이템: 방장이 확인하고 모두에게 중계한다 (먹물·얼리기가 서로 실제로 오간다)
      if (p) p.seen = Date.now();
      if (!p || !S.running || m.g !== ON.gameId || !ITEMS[m.k]) return;
      const toP = m.to && m.to !== m.from ? S.players.find((x) => x.id === m.to && !x.offline) : null;
      const to = toP ? toP.id : null;
      if (!ITEMS[m.k].self && !to) {
        sendRoom({ t: "item_no", to: m.from, g: ON.gameId, ...scoreSnap() }); // 대상이 나갔다 → 아이템을 되돌린다
        return;
      }
      // 그 사람이 방장 기록에 실제로 그 아이템을 갖고 있을 때만 인정하고, 하나를 뺀다
      const user = playerById(m.from);
      const idx = user && Array.isArray(user.items) ? user.items.indexOf(m.k) : -1;
      if (idx < 0) {
        sendRoom({ t: "item_no", to: m.from, g: ON.gameId, ...scoreSnap() }); // 그 손님 아이템 칸을 바로잡아 준다
        return;
      }
      user.items.splice(idx, 1);
      applyItem(m.k, m.from, to);
      const msg = { t: "item", g: ON.gameId, k: m.k, by: m.from, ...scoreSnap() };
      if (to) msg.to = to;
      sendRoom(msg);
    }
  }

  function clientReceive(m) {
    if (m.t === "reject") {
      if (m.to !== ON.myId) return;
      closeRoom();
      renderOnline();
      setOnlineStatus(m.reason || "들어갈 수 없는 방이에요");
      return;
    }
    if (m.t === "bye") return hostGone();
    if (m.t === "lobby") {
      if (!ON.hostId) ON.hostId = m.from;
      // 대전 방식과 자리 배치를 방장 화면과 맞춘다 (예전 방장은 seats 없이 players만 보낸다)
      ON.rmode = ROOM_MODES.includes(m.rmode) ? m.rmode : m.team ? "team22" : "ffa";
      const cleanAvatar = (v) => {
        if (typeof v !== "string" || !v) return "";
        if (avatarById(v)) return v;
        return [...v].length <= 2 ? v : "";
      };
      ON.seats = [null, null, null, null];
      const fillSeat = (s, i) => {
        if (!s || typeof s.id !== "string") return;
        ON.seats[i] = {
          id: s.id,
          name: String(s.name || "").slice(0, 8),
          avatar: cleanAvatar(s.avatar),
          rank: RANKS.includes(s.rank) ? s.rank : "",
          bot: !!s.bot,
        };
      };
      if (Array.isArray(m.seats)) m.seats.slice(0, ONLINE_MAX).forEach(fillSeat);
      else if (Array.isArray(m.players)) m.players.filter((x) => x && typeof x.id === "string").slice(0, ONLINE_MAX).forEach(fillSeat);
      syncPlayers();
      ON.theme = typeof m.theme === "string" && (m.theme === RANDOM_THEME || themeById(m.theme)) ? m.theme : RANDOM_THEME;
      ON.isPublicRoom = !!m.pub;
      ON.hostPhase = m.phase === "game" ? "game" : "lobby";
      // 게임 중에 자리에서 빠진 사람은 나간 것으로 표시한다 (공격 대상에서 빠진다)
      if (isOnline() && S.running && Array.isArray(m.seats)) {
        const here = new Set(ON.seats.filter(Boolean).map((x) => x.id));
        S.players.forEach((x) => {
          if (!isMe(x)) x.offline = !here.has(x.id);
        });
      }
      const inList = ON.players.some((x) => x.id === ON.myId);
      if (ON.phase === "joining") {
        if (!inList) return; // 방장이 아직 내 hello를 못 받았다
        clearInterval(ON.joinTimer);
        ON.phase = "lobby";
        setOnlineStatus();
        Sound.play("select");
      } else if (!inList && ON.phase === "lobby") {
        // 잠깐 끊겼다가 명단에서 빠졌으면 다시 들어간다
        sendRoom({ t: "hello", name: Store.get("bcw_name", "") || "손님" });
      }
      // 게임 중이면 빠진 득점 소식을 맞춰 넣는다
      if (isOnline() && S.running && m.g === ON.gameId) {
        const sameRound = !S.race || m.r === undefined || m.r === S.race.round;
        if (sameRound && m.owners) syncOwners(m.owners);
        applyScoreSnap(m);
        // 방장은 벌써 다음 판인데 나는 아직이면 다시 달라고 한다
        if (S.race && Number.isInteger(m.r) && m.r > S.race.round) sendRoom({ t: "need", g: ON.gameId });
        renderAll();
      }
      if (ON.phase === "lobby" && !$("screenOnline").classList.contains("hidden")) renderOnline();
      return;
    }
    if (m.t === "start") return startOnlineBattle(m);
    if (m.t === "emote") {
      if (isOnline() && m.by !== ON.myId && Number.isInteger(m.e)) showEmote(m.by, m.e);
      return;
    }
    if (m.t === "clear") {
      // 방장이 알린 CLEAR: 보너스 반영하고 연출, 다음 판(round)은 방장이 곧 보낸다
      if (!S.running || m.g !== ON.gameId || !S.race || m.r !== S.race.round || S.clearing) return;
      S.clearing = true;
      applyScoreSnap(m);
      S.race.clears = Number(m.clears) || S.race.clears + 1;
      const by = playerById(m.by);
      if (by) S.bump.add(by.id);
      ON.pending.forEach(clearTimeout);
      ON.pending.clear();
      Sound.play("clear");
      vibrate("clear");
      showClearFx(m.r, by ? by.name : "", RACE_BONUS, !!m.last);
      renderAll();
      // 다음 판 소식이 안 오면 다시 달라고 한다 (메시지가 빠졌을 때)
      clearTimeout(ON.needTimer);
      if (!m.last) ON.needTimer = setTimeout(() => S.running && S.clearing && sendRoom({ t: "need", g: ON.gameId }), CLEAR_PAUSE + 2500);
      return;
    }
    if (m.t === "round") {
      if (!S.running || m.g !== ON.gameId || !S.race || !Number.isInteger(m.r) || m.r <= S.race.round || !validPuzzle(m.puzzle)) return;
      S.race.clears = Number(m.clears) || S.race.clears;
      nextRound(m.puzzle, m.r);
      applyScoreSnap(m);
      renderAll();
      return;
    }
    if (m.t === "claimed") {
      if (m.g !== ON.gameId) return;
      if (S.race && m.r !== undefined && m.r !== S.race.round) return applyScoreSnap(m); // 지난 판 소식은 점수만
      if (S.running && S.board && S.board.words[m.w] && S.board.isSolved(S.board.words[m.w])) applyScoreSnap(m); // 이미 반영된 단어면 점수표만 맞춘다
      else applyClaim(m.w, m.by, m);
      renderAll();
      return;
    }
    if (m.t === "item_no") {
      // 방장 기록에 없는 아이템을 썼다 (메시지가 엇갈린 경우) → 방장 아이템 칸으로 되돌린다
      if (m.to !== ON.myId || m.g !== ON.gameId || !S.running) return;
      ON.itemWait = 0;
      applyScoreSnap(m);
      renderAll();
      return;
    }
    if (m.t === "item") {
      // 방장이 중계한 아이템 (내가 쓴 것은 이미 적용했으니 건너뛴다)
      if (!S.running || m.g !== ON.gameId || !ITEMS[m.k]) return;
      if (m.by !== ON.myId) {
        const to = m.to && playerById(m.to) ? m.to : null;
        if (ITEMS[m.k].self || to) applyItem(m.k, m.by, to);
      } else ON.itemWait = 0; // 내가 쓴 아이템을 방장이 확인했다 → 이제 방장 아이템 칸을 따른다
      applyScoreSnap(m); // 점수 2배 같은 상태는 방장 값을 따른다 (내가 쓴 것도)
      renderAll();
      return;
    }
    if (m.t === "end") {
      if (m.g !== ON.gameId) return;
      // 내가 먼저 끝낸(기록 안 한) 판에 방장 결과가 늦게 왔다 → 방장 점수로 맞춰서 기록
      // (결과를 기다리다 "대기실로"를 눌러 게임 화면을 떠났어도 기록한다)
      if (!S.running && S.pendingResult && S.pendingResult.g === m.g) {
        const pend = S.pendingResult;
        S.pendingResult = null;
        applyScoreSnap(m);
        ON.hostPhase = "lobby";
        if (S.modalOpen && isOnline()) {
          showBattleResult(m.reason === "all" ? "all" : "time", true);
        } else {
          // "대기실로"를 눌러 게임 모드가 꺼졌어도 그 판의 모드(팀전 여부 등)로 승패를 계산한다
          const prevMode = S.mode;
          S.mode = pend.mode || "online";
          try {
            const res = computeResult();
            const rpBefore = rankInfo(readProfile()).pts;
            addRecord(res.outcome);
            addProfile({ score: (S.me && S.me.score) || 0, wins: res.outcome === "win" ? 1 : 0, clears: (S.me && S.me.roundClears) || 0 });
            noteBestScore((S.me && S.me.score) || 0);
            recordCloudMatch({
              mode: ON.rmode,
              topic: (S.board && S.board.puzzle && S.board.puzzle.themeId) || "random",
              score: (S.me && S.me.score) || 0,
              clears: (S.me && S.me.roundClears) || 0,
              result: res.outcome,
              gameId: m.g,
              rpDelta: rankInfo(readProfile()).pts - rpBefore,
            });
          } finally {
            S.mode = prevMode;
          }
        }
        toast("방장 결과가 와서 점수를 맞추고 기록했어요");
        return;
      }
      if (!isOnline()) return;
      if (m.owners && (!S.race || m.r === undefined || m.r === S.race.round)) syncOwners(m.owners);
      applyScoreSnap(m); // 최종 점수는 방장 것으로
      ON.hostPhase = "lobby";
      if (S.running) endBattle(m.reason === "all" ? "all" : "time");
      else if (S.countingDown) {
        // 3·2·1 도중에 방장이 판을 끝냈다 → 시작하지 않고 대기실로 (한 문제도 못 풀었으니 기록하지 않는다)
        backToRoom();
        toast("방장이 판을 끝냈어요. 대기실로 돌아왔어요");
      }
    }
  }

  // ----- 방 자리 바꾸기 (방장만 실제로 바꾸고 모두에게 알린다) -----
  // 대전 방식 바꾸기. 1:1은 2명까지만이라 사람이 더 있으면 막는다
  function setRoomMode(mode) {
    if (!ON.isHost || ON.phase === "game" || !ROOM_MODES.includes(mode) || mode === ON.rmode) return;
    const humans = ON.seats.filter((s) => s && !s.bot).length;
    if (mode === "duel" && humans > 2) {
      toast("1:1은 2명까지만 할 수 있어요. 2:2나 1:1:1:1로 해 주세요", "var(--danger)");
      return;
    }
    const cap = mode === "duel" ? 2 : 4;
    const next = [null, null, null, null];
    ON.seats.filter((s) => s && !s.bot).slice(0, cap).forEach((s, i) => (next[i] = s));
    const bots = ON.seats.filter((s) => s && s.bot);
    let bi = 0;
    for (let i = 0; i < cap && bi < bots.length; i++) if (!next[i]) next[i] = bots[bi++];
    ON.seats = next;
    ON.rmode = mode;
    ON.createMode = mode;
    Store.set("bcw_online_mode", mode);
    syncPlayers();
    Sound.play("select");
    renderOnline();
    broadcastLobby();
  }

  // 빈 자리에 AI 넣기 (자리를 정하지 않으면 비어 있는 첫 자리)
  function addBotAt(seat) {
    if (!ON.isHost || ON.phase === "game") return;
    const cap = roomCapacity();
    if (seat === undefined || seat === null || !Number.isInteger(seat) || seat < 0 || seat >= cap || ON.seats[seat]) {
      seat = ON.seats.findIndex((s, i) => !s && i < cap);
    }
    if (seat < 0) return toast("빈 자리가 없어요");
    const used = new Set(ON.seats.filter((s) => s && s.bot).map((s) => s.name));
    const pool = shuffle([...BOT_PROFILES]);
    const pick = pool.find((b) => !used.has("AI " + b.name) && !used.has("CPU " + b.name)) || pool[0];
    ON.seats[seat] = {
      id: "bot" + seat + "_" + Math.random().toString(36).slice(2, 5),
      name: "AI " + pick.name,
      avatar: pick.avatar,
      rank: "",
      bot: true,
    };
    syncPlayers();
    Sound.play("ally");
    renderOnline();
    broadcastLobby();
  }

  // AI 빼기
  function removeBotAt(seat) {
    if (!ON.isHost || ON.phase === "game") return;
    const s = ON.seats[seat];
    if (!s || !s.bot) return;
    ON.seats[seat] = null;
    syncPlayers();
    Sound.play("select");
    renderOnline();
    broadcastLobby();
  }

  // 팀 이동: 반대 팀의 빈 자리로 옮기고, 자리가 없으면 AI·사람과 자리를 바꾼다
  function moveSeat(pid) {
    if (!ON.isHost || ON.rmode !== "team22" || ON.phase === "game") return;
    const from = seatIndexById(pid);
    if (from < 0) return;
    const other = from < 2 ? [2, 3] : [0, 1];
    let to = other.find((i) => !ON.seats[i]);
    if (to === undefined) to = other.find((i) => ON.seats[i].bot);
    if (to === undefined) to = other[0];
    const tmp = ON.seats[to];
    ON.seats[to] = ON.seats[from];
    ON.seats[from] = tmp || null;
    syncPlayers();
    Sound.play("select");
    renderOnline();
    broadcastLobby();
  }

  // ----- 대기실 화면 -----
  function renderOnline() {
    const inRoom = ON.phase === "lobby" || ON.phase === "game";
    $("onlineEntry").classList.toggle("hidden", inRoom);
    $("onlineRoom").classList.toggle("hidden", !inRoom);
    const busy = ON.phase === "connecting" || ON.phase === "joining";
    $("createRoomBtn").disabled = busy;
    $("joinBtn").disabled = busy;
    $("quickMatchBtn").disabled = busy;
    if (!inRoom) {
      setOnlineTab(onlineTab);
      renderCreateModeSeg();
      renderOpenRooms();
      return;
    }

    $("roomCode").textContent = ON.code;
    $("inviteUrl").textContent = inviteUrl();
    $("publicToggleWrap").classList.toggle("hidden", !ON.isHost);
    $("publicToggle").checked = ON.isPublic;
    $("publicTag").classList.toggle("hidden", ON.isHost || !ON.isPublicRoom);
    renderThemeChips($("roomThemes"), ON.theme, (id) => {
      if (!ON.isHost) return toast("주제는 방장이 골라요");
      ON.theme = id;
      Store.set("bcw_online_theme", id);
      renderOnline();
      broadcastLobby();
    });
    $("themeNote").textContent = ON.isHost ? "" : "· 방장이 골라요";

    const cap = roomCapacity();
    $("roomModeCard").classList.remove("hidden");
    $("roomModeNote").textContent = ON.isHost ? "· 방장이 언제든 바꿀 수 있어요" : "· 방장이 골라요";
    document.querySelectorAll("#roomModeSeg button").forEach((b) => {
      b.classList.toggle("active", b.dataset.rmode === ON.rmode);
      b.disabled = !ON.isHost || ON.phase === "game";
    });

    const people = participantCount();
    const bots = botCount();
    $("roomCount").textContent = `${people}/${cap}` + (bots ? ` · AI ${bots}` : "");

    const el = $("roomSlots");
    el.innerHTML = "";
    const mySeat = seatIndexById(ON.myId);
    const myTeam = mySeat >= 0 ? seatTeamOf(mySeat) : 0;

    const seatRow = (seat) => {
      const s = ON.seats[seat];
      const row = document.createElement("div");
      row.className = "room-seat";
      row.style.setProperty("--pc", seatColor(seat));
      if (!s) {
        row.classList.add("empty");
        const canAdd = ON.isHost && ON.phase !== "game";
        row.innerHTML =
          '<span class="slot-avatar">＋</span><span class="slot-name">빈 자리</span>' +
          (canAdd ? `<span class="seat-acts"><button type="button" class="mini-btn ai" data-addbot="${seat}">AI 넣기</button></span>` : "");
        return row;
      }
      const me = s.id === ON.myId;
      const isHostHere = s.id === (ON.isHost ? ON.myId : ON.hostId);
      row.classList.toggle("bot", !!s.bot);
      const tag = [isHostHere ? "방장" : "", s.bot ? "AI" : ""].filter(Boolean).join(" · ");
      const rank = me ? rankInfo(readProfile()).rank : s.rank;
      const acts = [];
      // 팀 이동: 방장은 누구든, 손님은 자기 자리만 (방장이 실제로 옮긴다)
      if (ON.rmode === "team22" && ON.phase !== "game" && !s.bot && (ON.isHost || me)) {
        acts.push(`<button type="button" class="mini-btn move" data-move="${esc(s.id)}">팀 이동</button>`);
      }
      if (ON.isHost && s.bot && ON.phase !== "game") {
        acts.push(`<button type="button" class="mini-btn del" data-delbot="${seat}">제거 ✕</button>`);
      }
      row.innerHTML =
        `<span class="slot-avatar">${avatarHtml({ avatar: s.avatar || (s.bot ? "🤖" : ONLINE_AVATARS[seat % ONLINE_AVATARS.length]) })}</span>` +
        `<span class="slot-name">${esc(s.name)}${me ? " (나)" : ""}</span>` +
        (rank ? rankBadge(rank, "sm slot-rank") : "") +
        (tag ? `<span class="slot-tag">${tag}</span>` : "") +
        (acts.length ? `<span class="seat-acts">${acts.join("")}</span>` : "");
      return row;
    };

    const teamBlock = (team) => {
      const block = document.createElement("div");
      block.className = "team-block";
      const n = ON.seats.filter((s, i) => s && seatTeamOf(i) === team).length;
      const head = document.createElement("div");
      head.className = "team-head " + (team === 0 ? "blue" : "red");
      head.innerHTML = `<span>${TEAM_INFO[team].name}${
        myTeam === team ? " (우리 팀)" : " (상대 팀)"
      }</span><span class="team-n">${n}/2</span>`;
      block.appendChild(head);
      [team * 2, team * 2 + 1].forEach((seat) => block.appendChild(seatRow(seat)));
      return block;
    };

    if (ON.rmode === "team22") {
      el.appendChild(teamBlock(0));
      el.appendChild(teamBlock(1));
    } else {
      for (let i = 0; i < cap; i++) {
        if (ON.rmode === "duel" && i === 1) {
          const vs = document.createElement("div");
          vs.className = "vs-mini";
          vs.textContent = "VS";
          el.appendChild(vs);
        }
        el.appendChild(seatRow(i));
      }
    }
    $("roomAiNote").textContent = ON.isHost && ON.phase !== "game" ? "빈 자리에 AI를 넣으면 친구 1명만으로도 바로 시작할 수 있어요" : "";

    const start = $("roomStart");
    const wait = $("roomWait");
    if (ON.isHost) {
      start.classList.remove("hidden");
      wait.classList.add("hidden");
      const teamsReady = ON.rmode !== "team22" || [0, 1].every((t) => ON.seats.some((s, i) => s && seatTeamOf(i) === t));
      start.disabled = people < 2 || !teamsReady || ON.phase === "game";
      start.textContent =
        ON.phase === "game"
          ? `${people}명 다음 판 준비!`
          : people < 2
          ? "친구를 기다리는 중… (AI 추가 가능)"
          : !teamsReady
          ? "블루·레드 팀에 한 명씩 있어야 시작해요"
          : `${people}명 시작!`;
    } else {
      start.classList.add("hidden");
      wait.classList.remove("hidden");
      wait.textContent = ON.hostPhase === "game" ? "지금 판이 진행 중이에요. 다음 판에 같이 해요!" : "방장이 시작하기를 기다리는 중…";
    }
    // 빠른 대전 대기: 15초 카운트다운과 AI 채우기 버튼
    renderQuickWait();
  }

  // ---------- 공유 (카톡 카드 · 링크) ----------
  const SHARE_TITLE = "가로세로 낱말배틀";
  const SHARE_DESC = "3분 낱말 대결 한 판. 친구랑 붙어보자";
  // 새 파일명(og-card-v6, 도트 카드 · 이름 변경)으로 바꿔 카톡 CDN에 예전 카드가 남는 문제를 피한다
  const SHARE_IMG = SHARE_BASE + "assets/og-card-v6.png?v=20261212";
  const SHARE_IMG_W = 1200;
  const SHARE_IMG_H = 630;

  // 지금 열린 주소 그대로. 앱이나 파일로 열었을 때는 배포 주소를 쓴다
  function sharePageUrl() {
    return shareBaseUrl();
  }

  // js/config.js 에 키를 넣었을 때만 카톡 SDK를 쓴다. 키가 없으면 false
  function kakaoReady() {
    const cfg = window.BCW_CONFIG || {};
    const key = String(cfg.KAKAO_JS_KEY || "").trim();
    if (!key || !window.Kakao) return false;
    try {
      if (!window.Kakao.isInitialized()) window.Kakao.init(key);
      return !!window.Kakao.isInitialized();
    } catch (e) {
      console.warn("[공유] 카카오 초기화 실패", e);
      return false;
    }
  }

  // 주소에 ?share=copy 를 붙이면 시스템 공유창 없이 링크 복사만 해 본다 (동작 확인용)
  const SHARE_FORCE_COPY = /[?&]share=copy(&|$)/.test(location.search);

  // 키가 없거나 SDK를 못 불러왔을 때: 폰 기본 공유창 → 링크 복사. 실제로 쓴 방법을 돌려준다
  async function shareFallback(url, text) {
    if (navigator.share && !SHARE_FORCE_COPY) {
      try {
        await navigator.share({ title: SHARE_TITLE, text, url });
        return "web_share";
      } catch (e) {
        if (e && e.name === "AbortError") return "canceled"; // 사용자가 그냥 닫은 것
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast("초대 링크를 복사했어요! 카톡에 붙여넣기 하세요", "var(--accent)");
      return "copy";
    } catch (e) {
      toast("아래 주소를 길게 눌러 복사해 주세요", "var(--danger)");
      return "failed";
    }
  }

  // 카톡 말풍선(피드 카드)으로 보내기. 버튼은 항상 넘겨받은 링크로 연결된다
  async function shareToKakao(opts) {
    const url = opts.url;
    const channel = opts.channel || "home";
    const link = { mobileWebUrl: url, webUrl: url };
    if (kakaoReady() && window.Kakao.Share && window.Kakao.Share.sendDefault) {
      try {
        window.Kakao.Share.sendDefault({
          objectType: "feed",
          content: {
            title: opts.title || SHARE_TITLE,
            description: opts.description || SHARE_DESC,
            imageUrl: SHARE_IMG,
            imageWidth: SHARE_IMG_W,
            imageHeight: SHARE_IMG_H,
            link,
          },
          buttons: [{ title: opts.buttonTitle || "나도 해보기", link }],
        });
        track("share_kakao", { channel, method: "kakao" });
        return;
      } catch (e) {
        console.warn("[공유] 카카오 공유 실패, 다른 방법으로 보냅니다", e);
      }
    }
    const method = await shareFallback(url, opts.text || SHARE_TITLE + " 같이 하자!");
    track("share_kakao", { channel, method });
  }

  const inviteText = () => `가로세로 낱말배틀 한 판 하자! 방 코드 ${ON.code}`;

  async function invite() {
    await shareFallback(inviteUrl(), inviteText());
  }

  async function inviteKakao() {
    if (!ON.code) return;
    await shareToKakao({
      url: inviteUrl(),
      channel: "invite",
      description: `방 코드 ${ON.code} · 눌러서 바로 들어와`,
      buttonTitle: "지금 바로 붙기",
      text: inviteText(),
    });
  }

  async function shareHome() {
    await shareToKakao({ url: sharePageUrl(), channel: "home", buttonTitle: "나도 해보기" });
  }

  // ----- 대전 -----
  function hostStart() {
    if (!ON.isHost || ON.phase === "game") return;
    const cap = roomCapacity();
    const parts = [];
    ON.seats.forEach((s, seat) => {
      if (s && seat < cap) parts.push({ seat, s });
    });
    if (parts.length < 2) return toast("2명부터 시작할 수 있어요. 빈 자리에 AI를 넣어 보세요", "var(--danger)");
    const teamMode = ON.rmode === "team22";
    if (teamMode && (parts.every((p) => p.seat < 2) || parts.every((p) => p.seat >= 2))) {
      return toast("2:2 팀전은 블루·레드 팀에 한 명씩 있어야 해요", "var(--danger)");
    }
    // 진짜 시작할 때만 빠른 대전 대기(카운트다운·AI 버튼)를 끈다
    stopQuickWait();
    const players = parts.map(({ seat, s }, i) => {
      const team = teamMode ? (seat < 2 ? 0 : 1) : i;
      const teamSeats = teamMode ? parts.filter((p) => (p.seat < 2 ? 0 : 1) === team) : [];
      const idxInTeam = teamMode ? teamSeats.findIndex((p) => p.seat === seat) : 0;
      return {
        id: s.id,
        name: s.name,
        // 새 버전은 고른 캐릭터를, 예전 버전은 기본 이모지를 쓴다
        avatar: s.avatar || ONLINE_AVATARS[i % ONLINE_AVATARS.length],
        rank: s.rank || "",
        team,
        color: teamMode ? TEAM_INFO[team].colors[idxInTeam] : FFA_COLORS[i % FFA_COLORS.length],
        isBot: !!s.bot,
      };
    });
    const msg = {
      t: "start",
      g: Math.random().toString(36).slice(2, 10),
      puzzle: freshPuzzle(ON.theme),
      players,
      rmode: ON.rmode,
      teamMode,
    };
    sendRoom(msg);
    startOnlineBattle(msg);
  }

  function startOnlineBattle(m) {
    if (!m || !validPuzzle(m.puzzle) || !Array.isArray(m.players) || m.players.length < 2) return;
    const players = m.players.slice(0, ONLINE_MAX).map((p, i) => {
      const av = typeof p.avatar === "string" ? p.avatar : "";
      const shownAvatar =
        avatarById(av) || ONLINE_AVATARS.includes(av) || (p.isBot && av && [...av].length <= 2) ? av : ONLINE_AVATARS[i % ONLINE_AVATARS.length];
      return {
        id: String(p.id),
        name: String(p.name || "").slice(0, 8) || "손님",
        avatar: shownAvatar,
        rank: RANKS.includes(p.rank) ? p.rank : "",
        team: Number(p.team) || 0,
        color: typeof p.color === "string" && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : FFA_COLORS[i % FFA_COLORS.length],
        isBot: !!p.isBot,
        score: 0,
      };
    });
    const me = players.find((p) => p.id === ON.myId);
    ON.hostPhase = "game";
    if (!me) {
      // 이번 판 명단에 없으면(늦게 들어옴) 대기실에서 다음 판을 기다린다
      renderOnline();
      return;
    }
    if (S.modalOpen) closeModal();
    ON.phase = "game";
    ON.gameId = m.g;
    ON.pending.forEach(clearTimeout);
    ON.pending.clear();
    const n = players.length;
    S.mode = "online";
    S.onlineCfg = { title: m.teamMode ? "2:2 온라인" : n === 2 ? "1:1 온라인" : `${n}인 온라인`, teams: players.map((p) => p.team), teamMode: !!m.teamMode };
    S.players = players;
    S.me = me;
    beginBattle(m.puzzle);
  }

  // 내가 맞힌 정답을 방장에게 보낸다. 방장이 확인해 주면 applyClaim에서 점수가 들어온다
  function onlineClaim(w) {
    if (ON.pending.has(w.id)) return;
    input.value = "";
    if (ON.isHost) {
      hostJudge(ON.myId, ON.gameId, w.id, w.word, undefined, S.race ? S.race.round : undefined);
    } else {
      sendRoom({ t: "claim", g: ON.gameId, r: S.race ? S.race.round : undefined, w: w.id, a: w.word, c: (S.me.combo || 0) + 1 });
      // 확인이 안 오면 다시 입력할 수 있게 풀어 준다
      ON.pending.set(
        w.id,
        setTimeout(() => {
          ON.pending.delete(w.id);
          if (S.running && !S.board.isSolved(w)) toast("연결이 느려요. 한 번 더 입력해 주세요", "var(--danger)");
        }, 4000)
      );
      toast("확인 중…", S.me.color);
    }
    // 기다리는 동안 다음 단어로 넘어가 있는다
    moveToCrossingWord(w);
    renderAll();
  }

  // 방장: 먼저 도착한 정답만 인정한다
  function hostJudge(pid, g, wid, answer, combo, r) {
    if (!S.running || g !== ON.gameId || !S.board || S.clearing) return;
    // 지난 라운드 판에 낸 정답은 무시한다 (예전 버전은 r이 없으니 그때는 통과)
    if (r !== undefined && S.race && r !== S.race.round) return;
    if (Date.now() > S.endsAt + 1500) return;
    const w = S.board.words[wid];
    if (!w || S.board.isSolved(w) || normalize(answer) !== w.word) return;
    const solverNow = playerById(pid);
    if (!solverNow) return;
    // 얼어 있는 사람의 정답은 받지 않는다. 얼리기 소식이 늦게 도착한 손님을 위해 얼린 직후 0.8초는 봐준다
    const fz = solverNow.freezeUntil || 0;
    if (Date.now() < fz && Date.now() > fz - ITEMS.freeze.ms + 800) return;
    // 방장 화면에서 먼저 점수를 매기고, 그 결과(점수·2배 대기)를 그대로 보낸다.
    // 손님 화면은 이 값을 따르므로 점수 2배가 끼어도 모두의 점수가 같다
    const pts = applyClaim(wid, pid, { c: Number.isInteger(combo) ? combo : undefined });
    const solver = playerById(pid);
    sendRoom({ t: "claimed", g, r: S.race ? S.race.round : undefined, w: wid, by: pid, pts, c: solver ? solver.combo : 0, ...scoreSnap() });
    if (S.running && S.board.allSolved()) {
      if (S.race) finishRound(pid);
      else endBattle("all");
    }
  }

  // 방장이 가진 점수표 (손님은 이것을 그대로 따른다)
  function scoreSnap() {
    const sc = {};
    const rc = {};
    S.players.forEach((p) => {
      sc[p.id] = p.score;
      if (p.roundClears) rc[p.id] = p.roundClears;
    });
    // 아이템도 방장 것이 기준이다 (iv: 지금 가진 아이템, ig: 지금까지 받은 개수)
    const iv = {};
    const ig = {};
    S.players.forEach((p) => {
      iv[p.id] = Array.isArray(p.items) ? p.items.slice() : [];
      ig[p.id] = p.itemsGot || 0;
    });
    return { sc, rc, dx: S.players.filter((p) => p.doubleNext).map((p) => p.id), iv, ig };
  }
  function applyScoreSnap(m) {
    if (!m || !m.sc || typeof m.sc !== "object") return;
    const dx = Array.isArray(m.dx) ? m.dx : [];
    for (const p of S.players) {
      const v = Number(m.sc[p.id]);
      if (Number.isFinite(v) && v >= 0) {
        if (v !== p.score) S.bump.add(p.id);
        p.score = v;
      }
      p.doubleNext = dx.includes(p.id);
      if (m.rc && typeof m.rc === "object") p.roundClears = Number(m.rc[p.id]) || 0;
      if (!ON.isHost) applyItemSnap(p, m);
    }
  }

  // 손님: 방장이 알려 준 아이템 칸으로 맞춘다
  function applyItemSnap(p, m) {
    if (!m.iv || typeof m.iv !== "object" || !Array.isArray(m.iv[p.id])) return;
    // 내가 방금 쓴 아이템을 방장이 아직 확인하기 전이면, 그 전 값으로 되돌리지 않게 기다린다
    if (isMe(p) && Date.now() < ON.itemWait) return;
    const list = m.iv[p.id].filter((k) => ITEMS[k]).slice(0, ITEM_SLOTS);
    const got = Number(m.ig && m.ig[p.id]);
    const before = p.itemsGot || 0;
    p.items = list;
    if (Number.isFinite(got)) {
      p.itemsGot = got;
      // 새로 받은 아이템은 칸 끝에 붙는다
      if (got > before) notifyItems(p, list.slice(-Math.min(got - before, list.length)));
    }
    if (isMe(p) && S.board) renderItemBar();
  }

  // info: 방장이 보낸 claimed 메시지 (pts·점수표·콤보). 방장 자신이 부를 때는 { c: 맞힌 사람 콤보 }
  function applyClaim(wid, by, info = null) {
    const b = S.board;
    if (!S.running || !b) return 0;
    const w = b.words[wid];
    const player = playerById(by);
    if (!w || !player || b.isSolved(w)) return 0;
    const wasActive = activeWord() === w;
    const pendingMine = ON.pending.has(w.id);
    clearTimeout(ON.pending.get(w.id));
    ON.pending.delete(w.id);

    b.claim(w, by);
    let pts = addScore(player, [w]);
    // 남이 맞힌 단어는 그 사람이 보낸 콤보(이번 정답 포함)로 보상을 계산한다.
    // 방장은 손님의 오답을 모르므로, 예전 콤보에 1을 더하면 틀린 뒤에도 3콤보 보상이 나가 버린다
    if (by !== S.me.id && info && Number.isInteger(info.c)) player.combo = Math.max(0, info.c - 1);
    rewardSolve(player);
    // 남의 콤보는 그 사람이 보낸 값으로 (틀린 답은 남에게 안 전해져서 내 화면에서 셀 수 없다)
    if (by !== S.me.id && info && Number.isInteger(info.c)) player.combo = info.c;
    if (info && info.sc) {
      applyScoreSnap(info);
      if (Number.isFinite(Number(info.pts))) pts = Number(info.pts);
    }
    const covered = b.revealCovered(null);
    if (by === S.me.id) {
      Sound.play("correct");
      vibrate("correct");
      // 콤보는 온라인에서도 "내가" 이어서 맞혔을 때만 낸다 (방장이 계산해 보낸 콤보 값)
      const combo = Number(player.combo) || 0;
      if (combo >= 2)
        setTimeout(() => {
          if (!S.running) return;
          Sound.play("combo");
          vibrate("combo");
        }, 90);
      toast(`'${w.word}' 획득! +${pts}점`, S.me.color);
    } else {
      Sound.play(player.team === S.me.team ? "ally" : "opponent");
      if (pendingMine) toast(`한 발 늦었어요! ${player.name} 님이 '${w.word}'를 먼저 맞혔어요`, player.color);
      else toast(`${player.name} '${w.word}' +${pts}`, player.color);
    }
    const aw = activeWord();
    if (!aw || b.isSolved(aw)) {
      if (wasActive) input.value = "";
      moveToCrossingWord(aw || w);
    }
    renderAll();
    animateCells([...w.cells, ...covered.flatMap((x) => x.cells)], "pop");
    return pts;
  }

  // 방장이 보낸 주인 목록과 내 판이 다르면 맞춘다 (메시지가 빠졌을 때)
  function syncOwners(owners) {
    if (!owners || typeof owners !== "object" || !S.board) return;
    // 예전 방장은 { id: 주인 } 객체를 보낸다
    const pairs = (Array.isArray(owners) ? owners : Object.entries(owners)).filter(
      (x) => Array.isArray(x) && Number.isInteger(Number(x[0])) && S.board.words[Number(x[0])]
    ).map(([id, by]) => [Number(id), by]);
    let changed = false;
    for (const [wid, by] of pairs) {
      const w = S.board.words[wid];
      if (S.board.isSolved(w)) continue;
      if (by === null) S.board.setOwner(w, null); // 저절로 드러난 단어
      else applyClaim(wid, by); // 놓친 득점. 점수·아이템은 뒤따르는 방장 점수표(applyScoreSnap)로 맞춘다
      changed = true;
    }
    // 놓친 게 있었으면 칸 색을 방장이 맞힌 순서대로 다시 칠한다
    if (changed && Array.isArray(owners)) S.board.recolor(pairs);
  }

  // 결과 화면에서 "대기실로"
  function backToRoom() {
    stopBattle();
    S.mode = null;
    S.board = null;
    if (!ON.room) {
      goHome();
      return;
    }
    ON.phase = "lobby";
    showScreen("Online");
    renderOnline();
    broadcastLobby();
  }

  // ---------- 빠른 대전 · 열린 방 목록 ----------
  // 공개 방 방장은 대기열 채널(bcw:lobby:quick)의 Presence에 방 정보를 실어 둔다.
  // 친구와 대전 화면을 연 사람은 그 Presence를 읽어 열린 방 목록을 보여 준다.
  const LOBBY = { room: null, connecting: null, rooms: new Map(), timer: null, seq: 0 };

  async function lobbyConnect() {
    if (LOBBY.room) return true;
    if (LOBBY.connecting) return LOBBY.connecting;
    const seq = LOBBY.seq;
    LOBBY.connecting = (async () => {
      const r = new OnlineRoom("_lobby", ON.myId);
      r.onMessage = onLobbyMessage;
      r.onPresence = onLobbyPresence;
      r.onStatus = (st) => {
        if (st === "lost" && LOBBY.room === r) LOBBY.room = null;
      };
      try {
        await r.open();
        // 기다리는 동안 홈으로 나갔으면 목록 연결을 버린다
        if (seq !== LOBBY.seq) {
          r.close();
          LOBBY.connecting = null;
          return false;
        }
        LOBBY.room = r;
      } catch (e) {
        LOBBY.room = null;
      }
      if (seq !== LOBBY.seq) {
        LOBBY.connecting = null;
        return false;
      }
      if (!LOBBY.timer) LOBBY.timer = setInterval(lobbyTick, 2000);
      LOBBY.connecting = null;
      return !!LOBBY.room;
    })();
    return LOBBY.connecting;
  }
  function lobbyDisconnect() {
    LOBBY.seq++;
    LOBBY.connecting = null;
    if (LOBBY.room) LOBBY.room.close();
    LOBBY.room = null;
    clearInterval(LOBBY.timer);
    LOBBY.timer = null;
    LOBBY.rooms.clear();
  }
  function lobbySend(msg) {
    if (!LOBBY.room) return;
    // 방을 닫으면 내 Presence에서 방 정보를 내린다 (목록에서 바로 사라진다)
    if (msg && msg.t === "room_closed") {
      LOBBY.room.setPresence({ room: null });
      return;
    }
    LOBBY.room.send(msg);
  }
  // 공개 방 방장: 내 방을 Presence에 올린다 (연결이 없으면 먼저 붙는다)
  function lobbyAnnounce() {
    if (!ON.isHost || !ON.isPublic || !ON.code) return;
    if (!LOBBY.room) {
      lobbyConnect().then((ok) => ok && lobbyAnnounce());
      return;
    }
    const host = ON.players.find((p) => p.id === ON.myId);
    LOBBY.room.setPresence({
      room: {
        code: ON.code,
        name: host ? host.name : "",
        n: participantCount(),
        max: roomCapacity(),
        rmode: ON.rmode,
        theme: ON.theme,
        phase: ON.phase === "game" ? "game" : "lobby",
      },
    });
  }
  // 대기열 Presence: 방장들이 실어 둔 방 정보가 곧 열린 방 목록이다
  function onLobbyPresence(state) {
    const now = Date.now();
    for (const [code, r] of LOBBY.rooms) if (r.src === "presence") LOBBY.rooms.delete(code);
    Object.keys(state || {}).forEach((key) => {
      (state[key] || []).forEach((meta) => {
        const r = meta && meta.room;
        if (!r || typeof r.code !== "string" || !/^[A-Z0-9]{5}$/.test(r.code)) return;
        LOBBY.rooms.set(r.code, {
          code: r.code,
          from: key,
          host: String(r.name || "").slice(0, 8) || "방장",
          n: Math.max(1, Math.min(ONLINE_MAX, Number(r.n) || 1)),
          max: Number(r.max) === 2 ? 2 : ONLINE_MAX,
          rmode: ROOM_MODES.includes(r.rmode) ? r.rmode : "ffa",
          theme: typeof r.theme === "string" && (r.theme === RANDOM_THEME || themeById(r.theme)) ? r.theme : RANDOM_THEME,
          phase: r.phase === "game" ? "game" : "lobby",
          seen: now,
          src: "presence",
        });
      });
    });
    renderOpenRooms();
  }
  function onLobbyMessage(m) {
    if (!m || m.t !== "room_closed") return;
    for (const [code, r] of LOBBY.rooms) if (r.from === m.from || code === m.code) LOBBY.rooms.delete(code);
    renderOpenRooms();
  }
  // 들어갈 수 있는 방 (최근 12초 안에 소식이 있고, 대기 중이고, 자리가 있는 방). 사람 많은 방 먼저
  function openRoomList() {
    const now = Date.now();
    return [...LOBBY.rooms.values()]
      .filter((r) => now - r.seen < 12000 && r.phase === "lobby" && r.n < r.max && r.code !== ON.code)
      .sort((a, b) => b.n - a.n || b.seen - a.seen);
  }
  function lobbyTick() {
    const now = Date.now();
    for (const [code, r] of LOBBY.rooms) if (now - r.seen > 15000) LOBBY.rooms.delete(code);
    renderOpenRooms();
  }
  function renderOpenRooms() {
    const el = $("openRooms");
    if (!el || $("screenOnline").classList.contains("hidden")) return;
    const list = openRoomList();
    $("openRoomsNote").textContent = LOBBY.room ? `· 열린 방 ${list.length}개` : "";
    el.innerHTML = "";
    list.slice(0, 6).forEach((r) => {
      const t = r.theme === RANDOM_THEME ? { emoji: "🎲", name: "랜덤" } : themeById(r.theme);
      const row = document.createElement("div");
      row.className = "open-room";
      row.innerHTML = `<span class="or-host">${esc(r.host)}</span><span class="or-meta">${r.n}/${r.max} · ${ROOM_MODE_SHORT[r.rmode] || "4인"} · ${esc(t.name)}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "join-btn";
      btn.textContent = "들어가기";
      btn.addEventListener("click", () => joinRoom(r.code));
      row.appendChild(btn);
      el.appendChild(row);
    });
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- 빠른 대전 15초 대기 → AI 난입 ----------
  // 빠른 대전으로 공개 방을 만들면 15초를 세고, 그동안 정원이 안 차면
  // 대기 화면에 "빈자리 AI 채워서 바로 시작" 버튼을 보여 준다. 사람으로 정원이 차면 기다리지 않고 바로 시작한다.
  // (15초·버튼 노출·정원 판단은 js/quickwait.js)
  const QW = window.BCWQuickWait || null;
  const quickWaitState = () =>
    QW
      ? QW.state({
          host: ON.isHost,
          phase: ON.phase,
          startedAt: ON.quickWaitAt,
          now: Date.now(),
          people: participantCount(),
          capacity: roomCapacity(),
        })
      : { waiting: false, show: false, left: 0, ready: false, full: false, empty: 0 };

  function startQuickWait() {
    stopQuickWait();
    ON.quickWaitAt = Date.now();
    ON.quickWaitTimer = setInterval(quickWaitTick, 1000);
    renderQuickWait();
  }
  function stopQuickWait() {
    clearInterval(ON.quickWaitTimer);
    ON.quickWaitTimer = null;
    ON.quickWaitAt = 0;
    const box = $("roomAiFill");
    if (box) box.classList.add("hidden");
    const btn = $("roomAiFillBtn");
    if (btn) btn.classList.add("hidden");
  }
  function quickWaitTick() {
    if (!ON.isHost || ON.phase !== "lobby" || !ON.quickWaitAt || !ON.room) return stopQuickWait();
    // 이미 사람으로 꽉 찼으면 기다리지 않고 바로 시작
    if (quickWaitState().full) {
      stopQuickWait();
      toast("인원이 다 모였어요! 바로 시작할게요");
      hostStart();
      return;
    }
    renderQuickWait();
  }
  // 대기 안내: 15초 전에는 남은 초, 지나면 AI 채우기 버튼
  function renderQuickWait() {
    const box = $("roomAiFill");
    if (!box) return;
    const st = quickWaitState();
    box.classList.toggle("hidden", !st.show);
    if (!st.show) return;
    $("roomAiFillNote").textContent = st.ready
      ? `${st.empty}자리가 비어 있어요. AI로 채우면 지금 바로 시작!`
      : `${st.left}초 뒤에 빈자리를 AI로 채울 수 있어요`;
    $("roomAiFillBtn").classList.toggle("hidden", !st.ready);
  }
  // 버튼: 빈자리를 AI로 채우고 바로 시작 (방장)
  function fillEmptySeatsWithAI() {
    if (!ON.isHost || ON.phase === "game") return;
    const empty = QW ? QW.emptySeats(ON.seats, roomCapacity()) : [];
    if (!empty.length) {
      toast("빈자리가 없어요. 바로 시작할게요");
    }
    empty.forEach((seat) => addBotAt(seat));
    hostStart(); // 시작까지 가면 hostStart가 대기(타이머·버튼)를 끈다
  }
  // 빠른 대전을 기다리는 중에 홈으로 나가거나 직접 방에 들어가면 취소된다
  let quickToken = 0;
  const quickCancelled = (t) => t !== quickToken || $("screenOnline").classList.contains("hidden") || ON.phase !== "idle";
  async function quickMatch() {
    const name = onlineNickname(quickMatch);
    if (!name) return;
    const btn = $("quickMatchBtn");
    btn.disabled = true;
    setOnlineStatus("열린 방을 찾는 중…");
    const token = ++quickToken;
    try {
      await lobbyConnect();
      // 방장들은 3초마다 알리니, 목록이 비어 있으면 잠깐 기다려 본다
      if (!openRoomList().length) await sleep(3200);
      if (quickCancelled(token)) return;
      const r = openRoomList()[0];
      if (r) {
        toast(`${r.host} 님 방으로 들어가요`);
        await joinRoom(r.code);
      } else {
        await createRoom({ public: true });
        if (ON.isHost) {
          toast("열린 방이 없어서 공개 방을 만들었어요. 15초 뒤엔 AI로 채워 바로 시작할 수 있어요!");
          startQuickWait();
        }
      }
    } finally {
      btn.disabled = false;
      if (ON.phase === "idle") setOnlineStatus();
    }
  }

  // ---------- 이모지 반응 (친구와 대전) ----------
  // 누르면 내 점수판 위로 이모지가 떠오르고, 방장을 거쳐 모두의 화면에도 뜬다
  const EMOTES = ["😱", "🔥", "😂", "👍", "😭", "🤯", "😎", "🙏"];
  const EMOTE_GAP = 1000; // 같은 사람이 너무 자주 못 보내게 (ms)
  let lastEmoteAt = 0;

  function renderEmotePop() {
    const pop = $("emotePop");
    if (pop.childElementCount) return;
    EMOTES.forEach((e, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = e;
      b.setAttribute("aria-label", "이모지 " + e);
      b.addEventListener("pointerdown", (ev) => ev.preventDefault()); // 폰 키보드가 내려가지 않게
      b.addEventListener("click", () => sendEmote(i));
      pop.appendChild(b);
    });
  }
  function toggleEmotePop(force) {
    renderEmotePop();
    const pop = $("emotePop");
    const open = force !== undefined ? force : pop.classList.contains("hidden");
    pop.classList.toggle("hidden", !open);
  }
  function sendEmote(i) {
    if (!isOnline() || !S.board || !EMOTES[i]) return;
    const now = Date.now();
    if (now - lastEmoteAt < EMOTE_GAP) return;
    lastEmoteAt = now;
    showEmote(S.me.id, i);
    sendRoom(ON.isHost ? { t: "emote", by: ON.myId, e: i } : { t: "emote", e: i });
    toggleEmotePop(false);
    focusInput();
  }
  // pid 참가자의 점수판 칸 위로 이모지를 띄운다
  function showEmote(pid, i) {
    const e = EMOTES[i];
    const idx = S.players.findIndex((p) => p.id === pid);
    if (!e || idx < 0) return;
    const chip = $("scoreboard").querySelectorAll(".score-chip")[idx];
    if (!chip) return;
    const r = chip.getBoundingClientRect();
    const el = document.createElement("div");
    el.className = "emote-float";
    el.textContent = e;
    el.style.left = `${r.left + r.width / 2}px`;
    el.style.top = `${r.top + r.height / 2}px`;
    $("emoteLayer").appendChild(el);
    setTimeout(() => el.remove(), 1800);
    if (pid !== S.me.id) Sound.play("tap");
  }

  // ---------- 이벤트 연결 ----------
  // 홈: 큰 버튼 둘 (혼자 하기 → 선택 화면, 같이 하기 → 온라인 대전 화면)
  document.querySelectorAll("#screenHome .mode-card").forEach((card) =>
    card.addEventListener("click", () => {
      Sound.play("select");
      if (card.dataset.home === "single") openSingleMenu();
      else openOnline();
    })
  );

  // 혼자 하기 선택: 오늘의 퍼즐 · 타임어택은 바로, AI 대결은 CPU 배틀 대기실로
  document.querySelectorAll("#screenSingle .mode-card").forEach((card) =>
    card.addEventListener("click", () => {
      Sound.play("select");
      const mode = card.dataset.smode;
      if (card.dataset.home === "daily") {
        startDaily();
        if (S.daily) focusAtStart();
      } else if (mode === "race") {
        startSingleRace();
        focusAtStart();
      } else if (MODES[mode]) {
        openLobby(mode);
      }
    })
  );
  $("singleBack").addEventListener("click", goHome);
  // 홈 명성 칸을 누르면 명성이 무엇인지 알려 준다 (서버 계산식과 같은 설명)
  $("fameBtn").addEventListener("click", () => {
    Sound.play("select");
    const info = rankInfo(readProfile());
    openModal({
      icon: "",
      title: "내 명성",
      desc:
        `지금 <b>${esc(info.rank)}</b> · 명성 <b>${info.pts.toLocaleString()}</b>` +
        (info.next === null ? "" : `<br>다음 ${esc(RANKS[info.idx + 1])}까지 ${info.need.toLocaleString()}`),
      bodyHtml: `<ul class="fame-help">
          <li>게임을 할수록 명성이 쌓이고 계급이 올라요</li>
          <li>한 판 명성 = 점수 + 클리어 × 100 + 이기면 300</li>
          <li>오늘의 퍼즐은 하루 한 번 100</li>
          <li>랭킹은 명성이 높은 순서예요</li>
        </ul>`,
      primary: { label: "닫기", onClick: closeModal },
    });
  });

  $("meBarBtn").addEventListener("click", () => {
    Sound.play("select");
    openProfileSheet();
  });
  $("profileSheetClose").addEventListener("click", closeProfileSheet);
  $("profileSheetDone").addEventListener("click", closeProfileSheet);
  $("profileSheet").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeProfileSheet();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("profileSheet").classList.contains("hidden")) closeProfileSheet();
  });
  document.querySelectorAll(".kakao-ico").forEach((el) => (el.innerHTML = pixIcon("talk")));
  document.querySelector("#meBarBtn .me-edit").innerHTML = pixIcon("pencil");
  $("nickname").addEventListener("beforeinput", guardNameInput);
  $("nickname").addEventListener("input", (e) => applyNameInput(e.target, e.target.value));
  $("nickname").addEventListener("change", (e) => finishNameInput(e.target));
  // 고친 이름이 그대로 저장돼 있으면 저장 표시 (위 확인이 끝난 뒤에 본다)
  $("nickname").addEventListener("change", (e) => {
    const v = String(e.target.value || "").trim();
    if (v && v === (Store.get("bcw_name", "") || "")) flashSaved(`✓ 닉네임 '${v}' 저장됐어요`);
  });

  document.querySelectorAll("#levelSeg button").forEach((btn) =>
    btn.addEventListener("click", () => {
      S.level = btn.dataset.level;
      Store.set("bcw_level", S.level);
      Sound.play("select");
      renderLevelSeg();
    })
  );

  $("lobbyBack").addEventListener("click", () => {
    const fromSingle = lobbyFromSingle;
    goHome();
    if (fromSingle) openSingleMenu();
  });
  $("onlineBack").addEventListener("click", goHome);
  // ⚡ 빠른 대전 / 🤝 친구와 대전 전환
  document.querySelectorAll("#onlineModeTabs [data-omode]").forEach((b) =>
    b.addEventListener("click", () => {
      setOnlineTab(b.dataset.omode);
      Sound.play("select");
    })
  );
  $("createRoomBtn").addEventListener("click", () => createRoom());
  $("quickMatchBtn").addEventListener("click", quickMatch);
  $("roomAiFillBtn").addEventListener("click", fillEmptySeatsWithAI);
  $("publicToggle").addEventListener("change", (e) => {
    if (!ON.isHost) return;
    ON.isPublic = e.target.checked;
    if (ON.isPublic) {
      lobbyAnnounce();
      toast("공개 방이 됐어요. 빠른 대전에서 누구나 들어올 수 있어요");
    } else {
      lobbySend({ t: "room_closed", code: ON.code });
      toast("비공개 방이 됐어요. 초대 링크로만 들어와요");
    }
    broadcastLobby();
  });
  $("joinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    joinRoom($("joinCode").value);
  });
  $("inviteBtn").addEventListener("click", invite);
  $("kakaoInviteBtn").addEventListener("click", inviteKakao);
  // 🏆 랭킹
  $("rankBtn").addEventListener("click", openRanking);
  // 선택 로그인 버튼(카카오 · Google): 홈 · 불러오기 선택 창이 같은 마크업을 쓴다
  //  data-auth = login:kakao / login:google / restore / restore:kakao / restore:google / logout
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-auth]");
    if (!btn) return;
    const parts = String(btn.dataset.auth || "").split(":");
    const act = parts[0] || "";
    const provider = parts[1] || "";
    if (act === "login") startAuthLink(provider === "google" ? "google" : "kakao");
    else if (act === "restore") {
      // 불러오기 선택 창에서 고른 provider면 바로 시작, 처음 "기록 불러오기"를 누른 것이면 provider부터 고른다
      if (!provider) return askRestoreChoice();
      closeModal();
      startAuthRestore(provider);
    } else if (act === "logout") askAuthLogout();
  });
  $("rankClose").addEventListener("click", closeRanking);
  $("rankModal").addEventListener("click", (e) => {
    if (e.target === $("rankModal")) closeRanking();
  });
  $("roomStart").addEventListener("click", hostStart);
  $("onlineName").addEventListener("beforeinput", guardNameInput);
  $("onlineName").addEventListener("input", (e) => applyNameInput(e.target, e.target.value));
  $("onlineName").addEventListener("change", (e) => finishNameInput(e.target));
  // 서버 기록 삭제 (홈 풋터) — 개인정보처리방침 6·7항과 같은 기능
  const deleteServerBtn = $("deleteServerDataBtn");
  if (deleteServerBtn) deleteServerBtn.addEventListener("click", askDeleteServerData);
  document.querySelectorAll("#roomModeSeg button").forEach((btn) =>
    btn.addEventListener("click", () => setRoomMode(btn.dataset.rmode))
  );
  document.querySelectorAll("#createModeSeg button").forEach((btn) =>
    btn.addEventListener("click", () => {
      ON.createMode = btn.dataset.rmode;
      Store.set("bcw_online_mode", ON.createMode);
      Sound.play("select");
      renderCreateModeSeg();
    })
  );
  // 자리 줄의 버튼: AI 넣기 · 제거 · 팀 이동
  $("roomSlots").addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.addbot !== undefined) return addBotAt(Number(btn.dataset.addbot));
    if (btn.dataset.delbot !== undefined) return removeBotAt(Number(btn.dataset.delbot));
    const pid = btn.dataset.move;
    if (!pid) return;
    if (ON.isHost) moveSeat(pid);
    else if (pid === ON.myId) sendRoom({ t: "team" });
  });
  $("lobbyStart").addEventListener("click", startBattle);

  $("gameBack").addEventListener("click", () => {
    if (S.modalOpen) return;
    if (S.mode === "single" && S.singleRace && S.singleRace.active) {
      openModal({
        icon: "",
        title: "타임어택을 그만둘까요?",
        desc: "지금까지 점수는 기록되지 않아요.",
        primary: { label: "계속하기", onClick: () => { closeModal(); focusInput(); } },
        secondary: { label: "그만두기", onClick: () => { closeModal(); goHome(); } },
      });
      return;
    }
    if (isBattle() && S.running) {
      openModal({
        icon: "",
        title: isOnline() ? "방에서 나갈까요?" : "배틀을 그만둘까요?",
        desc: "지금 나가면 패배로 기록돼요.",
        primary: { label: "계속하기", onClick: () => { closeModal(); focusInput(); } },
        secondary: {
          label: "그만두기",
          onClick: () => {
            addRecord("lose");
            goHome();
          },
        },
      });
      return;
    }
    goHome();
  });

  document.querySelectorAll(".sound-toggle").forEach((btn) =>
    btn.addEventListener("click", () => {
      Sound.toggle();
      refreshSoundButtons();
      // 🎵 버튼은 "배경음악 켜짐 + 소리 안 꺼짐"일 때만 켜짐으로 보이므로 소리를 끄고 켤 때도 같이 다시 그린다
      refreshBgmButtons();
    })
  );

  // 🎵 배경음악만 켜고 끄기 (효과음 설정은 그대로)
  document.querySelectorAll(".bgm-toggle").forEach((btn) =>
    btn.addEventListener("click", () => {
      // 소리 전체가 꺼져 있으면 🎵는 눌러도 들리지도 보이지도 않으니, 설정을 몰래 바꾸지 말고 이유를 알려 준다
      if (Sound.isMuted()) {
        toast("소리가 꺼져 있어요 · 소리 버튼을 먼저 켜 주세요");
        return;
      }
      Sound.toggleBgm();
      refreshBgmButtons();
      Sound.play("select");
    })
  );

  // 슬라이더 버튼: 소리 설정 창 (배경음악 · 효과음 볼륨)
  document.querySelectorAll(".sound-set-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      Sound.play("select");
      openSoundSheet();
    })
  );
  $("soundSheetClose").addEventListener("click", closeSoundSheet);
  $("soundSheetDone").addEventListener("click", closeSoundSheet);
  $("soundSheet").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeSoundSheet();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("soundSheet").classList.contains("hidden")) closeSoundSheet();
  });

  // 볼륨 슬라이더: 끌어 옮기는 동안 바로 반영하고, 손을 떼면 그 소리로 한 번 들려준다
  $("bgmVolRange").addEventListener("input", (e) => {
    const v = Math.min(1, Math.max(0, Number(e.target.value) / 100));
    Sound.setBgmVol(v);
    $("bgmVolValue").textContent = volPct(v);
  });
  $("sfxVolRange").addEventListener("input", (e) => {
    const v = Math.min(1, Math.max(0, Number(e.target.value) / 100));
    Sound.setSfxVol(v);
    $("sfxVolValue").textContent = volPct(v);
  });
  $("sfxVolRange").addEventListener("change", () => {
    if (!Sound.isMuted() && Sound.getSfxVol() > 0) Sound.play("correct");
  });
  $("bgmVolRange").addEventListener("change", () => {
    if (!Sound.isBgmOn()) toast("배경음악이 꺼져 있어요 · 켜짐으로 바꾸면 들려요");
  });

  // 켜기/끄기 토글 (효과음 = 소리 전체, 배경음악 = 음악만)
  $("sfxSwitch").addEventListener("click", () => {
    Sound.setMuted(!Sound.isMuted());
    refreshSoundButtons();
    refreshBgmButtons();
    renderSoundSheet();
  });
  $("bgmSwitch").addEventListener("click", () => {
    Sound.setBgmOn(!Sound.isBgmOn());
    refreshBgmButtons();
    renderSoundSheet();
    if (Sound.isMuted()) toast("소리가 꺼져 있어요 · 효과음을 먼저 켜 주세요");
  });

  // 정답 입력창
  $("answerForm").addEventListener("submit", (e) => {
    e.preventDefault();
    submitAnswer();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      // 한글 조합 중 Enter는 조합이 끝난 뒤에 제출한다
      if (e.isComposing || e.keyCode === 229) {
        S.pendingSubmit = true;
        return;
      }
      e.preventDefault();
      submitAnswer();
    } else if (e.key === "Tab" && !e.shiftKey) {
      // Shift+Tab은 막지 않는다 (키보드로 입력창에서 빠져나갈 수 있게)
      e.preventDefault();
      skipWord();
    } else if (e.key === "Escape") {
      input.value = "";
      renderGrid();
    }
  });
  // 처음 몇 번은 무엇을 하면 되는지 알려 준다
  document.addEventListener("bcw:keyboard", (e) => {
    if (!e.detail.open || !canPlay()) return;
    try {
      const n = Number(localStorage.getItem("bcw_type_tip")) || 0;
      if (n >= 3) return;
      localStorage.setItem("bcw_type_tip", n + 1);
    } catch (err) {
      return; // 저장이 막힌 브라우저에서는 매번 뜨지 않게 아예 안 띄운다
    }
    toast("칸을 다 채우면 저절로 정답 처리돼요");
  });
  input.addEventListener("compositionend", () => {
    if (!S.pendingSubmit) return;
    S.pendingSubmit = false;
    setTimeout(submitAnswer, 0);
  });
  input.addEventListener("input", (e) => {
    if (!S.board) return;
    renderGrid();
    const w = activeWord();
    if (w && !S.board.isSolved(w) && typedUnits(normalize(input.value)).length > w.len) toast(`${w.len}글자 단어예요`);
    autoSubmit(e.isComposing);
  });

  // 버튼을 눌러도 입력창 포커스가 유지되게 (모바일 키보드가 내려가지 않게)
  ["submitBtn", "hintBtn", "skipBtn", "kbHintBtn"].forEach((id) =>
    $(id).addEventListener("pointerdown", (e) => e.preventDefault())
  );
  $("hintBtn").addEventListener("click", useHint);
  // 칠 때 화면의 힌트: 키보드는 그대로. 버튼이 설명 칸 안에 있어서, 설명 칸을 누른 것(방향 전환)으로 번지지 않게 막는다
  $("kbHintBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    // 힌트 아이템을 들고 있으면 그것부터 쓴다 (아이템 칸이 먼저 빈다). 없으면 남은 힌트
    if (heldHintItems()) useHintItem();
    else useHint();
  });
  // 칠 때 화면의 아이템 버튼도 설명 칸 안에 있다: 누른 것이 설명 칸(방향 전환)으로 번지지 않게 막는다
  $("kbItems").addEventListener("click", (e) => e.stopPropagation());
  $("kbHintIco").innerHTML = pixIcon("hint");
  // 전체 화면: 포커스를 놓으면 키보드가 내려가고 viewport.js 가 kb-fit 을 푼다 (쳐 둔 글자는 남는다)
  $("fullViewBtn").addEventListener("click", (e) => {
    e.stopPropagation(); // 설명 칸을 누른 것(방향 전환 → 다시 입력)으로 번지지 않게
    Sound.play("select");
    input.blur();
    if (window.BCW_VP) BCW_VP.sync(); // 키보드가 다 내려가기를 기다리지 않고 바로 바꾼다
  });
  // 칠 때 알림은 설명 칸 바로 아래에 얇게 뜬다. 설명이 세 줄이 되어도 가리지 않게 설명 칸 높이를 CSS 에 알려 준다
  if (window.ResizeObserver) {
    const banner = $("clueBanner");
    new ResizeObserver(() => document.documentElement.style.setProperty("--kb-clue-h", banner.offsetHeight + "px")).observe(banner);
    // 아이템이 생기면 설명 자리가 좁아진다 → 글씨를 다시 맞춘다
    new ResizeObserver(() => fitClueText()).observe($("clueText"));
    new MutationObserver(() => fitClueText()).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  $("emoteToggle").addEventListener("pointerdown", (e) => e.preventDefault());
  $("emoteToggle").addEventListener("click", () => toggleEmotePop());
  $("skipBtn").addEventListener("click", skipWord);
  // 전체 뜻풀이 크게 보기: 평소 화면의 버튼으로만 연다 (칠 때 화면에는 두지 않는다, 사용자 확정 2026-12-23)
  $("listBtn").addEventListener("click", openClueSheet);
  $("clueSheetClose").addEventListener("click", () => closeClueSheet(true));
  $("resetBtn").addEventListener("click", newSinglePuzzle);

  // 싱글 자유 모드 ↔ 3분 타임어택
  document.querySelectorAll("#singleModeSeg button").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (S.mode !== "single" || !S.board) return;
      const wantRace = btn.dataset.smode === "race";
      const racing = !!(S.singleRace && S.singleRace.active);
      if (wantRace === racing) return;
      Sound.play("select");
      if (wantRace) {
        confirmNewPuzzle(() => startSingleRace());
        return;
      }
      openModal({
        icon: "",
        title: "자유 모드로 돌아갈까요?",
        desc: "지금 타임어택 점수는 기록되지 않아요.",
        primary: { label: "자유 모드", onClick: () => { closeModal(); startSingle(false); } },
        secondary: { label: "계속 타임어택", onClick: () => { closeModal(); focusInput(); } },
      });
    })
  );
  $("clueBanner").addEventListener("click", toggleDirection);
  $("drawerHeader").addEventListener("click", toggleDrawer);

  // 입력창 밖에서 Enter → 입력창으로
  window.addEventListener("keydown", (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const onButton = tag === "BUTTON" || tag === "A" || tag === "SELECT";
    // 랭킹판은 ESC로 닫는다
    if ($("rankModal").classList.contains("open")) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRanking();
      }
      return;
    }
    if (clueSheetOpen() && e.key === "Escape") {
      e.preventDefault();
      closeClueSheet(true);
      return;
    }
    if (S.modalOpen) {
      // 팝업 안의 버튼(취소 등)에 포커스가 있으면 그 버튼이 눌리게 둔다
      if (onButton && $("modal").contains(e.target)) return;
      // 정답 Enter가 팝업까지 눌러버리지 않도록 잠깐 기다린다
      if (e.key === "Enter" && Date.now() - S.modalOpenedAt > 500) {
        e.preventDefault();
        $("modalPrimary").click();
      }
      return;
    }
    // 다른 버튼에 포커스가 있으면 Enter는 그 버튼의 것
    if (onButton) return;
    if (S.board && e.key === "Enter" && !$("screenGame").classList.contains("hidden")) {
      e.preventDefault();
      focusInput();
    }
  });

  // 다른 탭에 갔다 돌아오면 남은 시간을 바로 다시 계산한다
  document.addEventListener("visibilitychange", tickTimer);

  // Android 하드웨어 뒤로가기 버튼 처리 (모달 닫기 -> 화면 복귀 -> 홈 2회 누르면 종료)
  let lastBackAt = 0;
  function handleAndroidBack() {
    if ($("rankModal").classList.contains("open")) {
      closeRanking();
      return;
    }
    if ($("modal").classList.contains("open")) {
      closeModal();
      return;
    }
    // 내 정보 창·소리 설정 창·이모지 반응 창이 열려 있으면 그것부터 닫는다 (안 그러면 "한 번 더 누르면 종료"로 넘어가 앱이 꺼진다)
    if (!$("profileSheet").classList.contains("hidden")) {
      closeProfileSheet();
      return;
    }
    if (!$("soundSheet").classList.contains("hidden")) {
      closeSoundSheet();
      return;
    }
    if (!$("emotePop").classList.contains("hidden")) {
      $("emotePop").classList.add("hidden");
      return;
    }
    if (clueSheetOpen()) {
      closeClueSheet(true);
      return;
    }
    if (!$("screenGame").classList.contains("hidden")) {
      openModal({
        icon: "",
        title: "대전을 나갈까요?",
        desc: "지금 나가면 진행 중인 판이 종료됩니다.",
        primary: { label: "계속하기", onClick: closeModal },
        secondary: {
          label: "나가기",
          onClick: () => {
            closeModal();
            goHome();
          },
        },
      });
      return;
    }
    if ($("screenHome").classList.contains("hidden")) {
      goHome();
      return;
    }
    const now = Date.now();
    if (now - lastBackAt < 2000) {
      const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (capApp && typeof capApp.exitApp === "function") capApp.exitApp();
      return;
    }
    lastBackAt = now;
    toast("한 번 더 누르면 종료됩니다");
  }

  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App && typeof window.Capacitor.Plugins.App.addListener === "function") {
    window.Capacitor.Plugins.App.addListener("backButton", handleAndroidBack);
  }
  document.addEventListener("backbutton", (e) => {
    e.preventDefault();
    handleAndroidBack();
  });

  // ---------- 시작 ----------
  // 예전 버전(고정 퍼즐 3개)의 저장값은 이제 안 쓰니 지운다
  ["s1", "s2", "s3"].forEach((id) => {
    Store.remove("bcw_prog_" + id);
    Store.remove("bcw_cleared_" + id);
  });
  Store.remove("bcw_stage");
  // 예전 버전에서 이메일이 닉네임으로 저장돼 있으면 지운다 (공개 점수판·랭킹에 이메일이 남지 않게)
  if (nameIsEmail(Store.get("bcw_name", ""))) {
    Store.remove("bcw_name");
    $("nickname").value = "";
  }
  // 닉네임 규칙(2~6자·한글/영문/숫자)이 생기기 전에 저장된 이름은 띄어쓰기·기호를 빼서 맞춰 준다 ("김 상훈" → "김상훈").
  // 그래도 안 맞는 이름(1글자·금칙어)은 그대로 두고, 게임을 시작할 때 이유를 알려 바꾸게 한다
  {
    const saved = Store.get("bcw_name", "") || "";
    if (saved.trim() && !validateNameValue(saved, false).ok && window.SB && typeof window.SB.fitNickname === "function") {
      const fit = window.SB.fitNickname(saved);
      if (fit) {
        Store.set("bcw_name", fit);
        $("nickname").value = fit;
      }
    }
  }
  refreshSoundButtons();
  refreshBgmButtons();
  renderProfile();
  renderAvatarStrip();
  goHome();
  settleAbandoned();
  // 익명 로그인 + 내 기록을 DB와 맞춘다 (js/sb.js) — 실패해도 게임은 그대로 돈다
  bootCloud();
  // 오늘의 퍼즐 링크(?daily)로 들어왔으면 바로 오늘의 퍼즐로 (주소에서는 지운다)
  if (/[?&]daily(=|&|$)/.test(location.search)) {
    history.replaceState(null, "", location.pathname);
    startDaily();
  }
  // 초대 링크(?room=코드)로 들어왔으면 바로 그 방으로
  const linkCode = (new URLSearchParams(location.search).get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (linkCode.length === 5) {
    openOnline(linkCode);
    joinRoom(linkCode); // 닉네임이 없으면 닉네임 창이 먼저 뜨고, 정하면 이어서 들어간다
  }

  // 테스트용: 내 컴퓨터에서 띄운 개발 서버(localhost)에서만 ?debug=1로 내부 상태를 열어 둔다.
  // 배포 사이트·앱에서는 주소에 붙여도 켜지지 않는다 (방장이 점수를 바꾸면 모두에게 퍼지기 때문).
  // 안드로이드 앱(Capacitor) 안도 주소가 https://localhost 라서 앱이면 따로 막는다
  const DEV_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !isNativeApp();
  if (DEV_HOST && new URLSearchParams(location.search).get("debug") === "1") {
    window.__bcw = { S, ON, ITEMS, ITEM_SLOTS, gainItems, applyItem, useItemAt, revealOneLetter, pickAttackTarget, renderAll, RANKS, rankInfo, readProfile, startSingleRace, finishRound, AVATARS, startDaily, dailyKey, dailySeed, dailyPuzzle, dailyStreak, readDailyLog, activeWord, Sound };
  }
})();
