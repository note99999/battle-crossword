(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // ---------- 설정 ----------
  const BATTLE_SECONDS = 180;
  const BATTLE_HINTS = 2;
  const POINTS_PER_LETTER = 10;
  const NEUTRAL_COLOR = "#64748b";
  const SINGLE_COLOR = "#10b981";

  const MODES = {
    single: { title: "싱글" },
    duel: { title: "1:1 배틀", teams: [0, 1] },
    ffa4: { title: "1:1:1:1 개인전", teams: [0, 1, 2, 3] },
    team22: { title: "2:2 팀전", teams: [0, 0, 1, 1], teamMode: true },
  };
  const FFA_COLORS = ["#3b82f6", "#ef4444", "#10b981", "#a855f7"];
  const TEAM_INFO = [
    { name: "블루팀", colors: ["#3b82f6", "#06b6d4"] },
    { name: "레드팀", colors: ["#ef4444", "#f97316"] },
  ];
  const BOT_PROFILES = [
    { name: "번개", avatar: "⚡" },
    { name: "거북", avatar: "🐢" },
    { name: "올빼미", avatar: "🦉" },
    { name: "여우", avatar: "🦊" },
    { name: "판다", avatar: "🐼" },
    { name: "호랑이", avatar: "🐯" },
  ];

  // ---------- 상태 ----------
  const S = {
    mode: null,
    board: null,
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
  const vibrate = (ms) => {
    try {
      navigator.vibrate && navigator.vibrate(ms);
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
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  function canPlay() {
    if (S.modalOpen || !S.board) return false;
    return isBattle() ? S.running : true;
  }
  function normalize(text) {
    return (text || "").normalize("NFC").replace(/\s+/g, "");
  }

  function showScreen(name) {
    ["Home", "Lobby", "Online", "Game"].forEach((n) => $("screen" + n).classList.toggle("hidden", n !== name));
    window.scrollTo(0, 0);
  }

  function refreshSoundButtons() {
    document.querySelectorAll(".sound-toggle").forEach((b) => (b.textContent = Sound.isMuted() ? "🔇" : "🔊"));
  }

  function toast(msg, color) {
    const el = $("toast");
    el.textContent = msg;
    el.style.setProperty("--tc", color || "var(--accent)");
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
    clearTimeout(S.toastId);
    S.toastId = setTimeout(() => el.classList.remove("show"), 1900);
  }

  function openModal({ icon, title, desc, bodyHtml = "", primary, secondary }) {
    input.blur();
    $("modalIcon").textContent = icon;
    $("modalTitle").textContent = title;
    $("modalDesc").innerHTML = desc;
    $("modalBody").innerHTML = bodyHtml;
    const p = $("modalPrimary");
    const s = $("modalSecondary");
    p.textContent = primary.label;
    p.onclick = primary.onClick;
    s.classList.toggle("hidden", !secondary);
    if (secondary) {
      s.textContent = secondary.label;
      s.onclick = secondary.onClick;
    }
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

  // 주제 고르기 버튼 줄 (싱글 화면, 배틀 대기실에서 같이 쓴다)
  function renderThemeChips(el, selected, onPick) {
    el.innerHTML = "";
    const counts = readClears().byTheme;
    [{ id: RANDOM_THEME, emoji: "🎲", name: "랜덤" }, ...THEMES].forEach((t) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "theme-chip" + (t.id === selected ? " active" : "");
      const n = Number(counts[t.id]) || 0;
      btn.innerHTML = `<span>${t.emoji} ${esc(t.name)}</span>${n ? `<i>${n}</i>` : ""}`;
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
    $("homeRecord").textContent = `⚔️ 배틀 전적 ${rec.w}승 ${rec.l}패${rec.d ? ` ${rec.d}무` : ""}`;
  }

  function goHome() {
    if (ON.room) closeRoom();
    stopBattle();
    $("modal").classList.remove("open");
    S.modalOpen = false;
    S.mode = null;
    S.board = null;
    input.value = "";
    $("nickname").value = Store.get("bcw_name", "");
    renderHomeRecord();
    showScreen("Home");
  }

  // ---------- 대기실 ----------
  function buildPlayers(mode) {
    const cfg = MODES[mode];
    const profiles = shuffle([...BOT_PROFILES]);
    return cfg.teams.map((team, i) => {
      const idxInTeam = cfg.teams.slice(0, i).filter((t) => t === team).length;
      const color = cfg.teamMode ? TEAM_INFO[team].colors[idxInTeam] : FFA_COLORS[i];
      if (i === 0) return { id: "me", name: nickname(), avatar: "😎", team, color, isBot: false, score: 0 };
      const p = profiles[i - 1];
      return { id: "bot" + i, name: "CPU " + p.name, avatar: p.avatar, team, color, isBot: true, score: 0 };
    });
  }

  function openLobby(mode) {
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
      const tag = cfg.teamMode ? TEAM_INFO[p.team].name : p.isBot ? "CPU" : "나";
      row.innerHTML = `<span class="slot-avatar">${p.avatar}</span><span class="slot-name">${displayName(p)}</span><span class="slot-tag">${tag}</span>`;
      el.appendChild(row);
    });
  }

  // ---------- 배틀 ----------
  const botApi = {
    isRunning: () => S.running,
    board: () => S.board,
    claim: (player, w) => claimByBot(player, w),
  };

  // CPU 배틀: 판을 새로 짜서 시작
  function startBattle() {
    S.me = S.players[0];
    S.me.name = nickname();
    beginBattle(generatePuzzle(S.battleTheme));
  }

  // 배틀 공통 시작 (CPU 배틀, 온라인 대전). S.players와 S.me는 미리 정해 둔다
  function beginBattle(puzzle) {
    stopBattle();
    S.players.forEach((p) => (p.score = 0));
    S.board = new Board(puzzle);
    S.board.revealCovered(null);
    S.hintsLeft = BATTLE_HINTS;
    S.timeLeft = BATTLE_SECONDS;
    input.value = "";
    selectWordStart(firstWord());

    $("gameTitle").textContent = `${modeCfg().title} · ${puzzle.emoji || ""} ${puzzle.name || ""}`;
    $("singleHeader").classList.add("hidden");
    $("battleHeader").classList.remove("hidden");
    $("resetBtn").classList.add("hidden");
    showScreen("Game");
    renderAll();

    runCountdown(() => {
      S.running = true;
      markLive();
      S.bots = isOnline() ? [] : S.players.filter((p) => p.isBot).map((p) => new BotRunner(botApi, p, S.level));
      S.bots.forEach((b) => b.start());
      // 남은 시간은 호출 횟수가 아니라 마감 시각으로 잰다 (탭이 쉬어도 3분은 3분)
      S.endsAt = Date.now() + BATTLE_SECONDS * 1000;
      S.waitingEnd = null;
      S.timerId = setInterval(tickTimer, 250);
      renderAll();
      focusInput();
    });
  }

  function runCountdown(done) {
    const overlay = $("countdown");
    const num = $("countdownNum");
    let n = 3;
    overlay.classList.remove("hidden");
    const step = () => {
      num.textContent = n > 0 ? n : "시작!";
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
          done();
        }, 600);
      }
    };
    step();
  }

  function stopBattle() {
    S.running = false;
    clearLive();
    S.bots.forEach((b) => b.stop());
    S.bots = [];
    clearInterval(S.timerId);
    S.timerId = null;
    clearTimeout(S.countdownId);
    clearTimeout(S.waitingEnd);
    S.waitingEnd = null;
    $("countdown").classList.add("hidden");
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
      if (!S.waitingEnd) S.waitingEnd = setTimeout(() => endBattle("time"), 6000);
      return true;
    }
    endBattle("time");
    return true;
  }

  function addScore(player, words) {
    const pts = words.reduce((s, w) => s + w.len * POINTS_PER_LETTER, 0);
    if (pts > 0) {
      player.score += pts;
      S.bump.add(player.id);
    }
    return pts;
  }

  function claimByBot(player, w) {
    const b = S.board;
    if (!S.running || b.isSolved(w)) return;
    if (battleExpired()) return;
    const wasMine = activeWord() === w;
    b.claim(w, player.id);
    const pts = addScore(player, [w]);
    const covered = b.revealCovered(null);

    Sound.play(player.team === S.me.team ? "ally" : "opponent");
    toast(`${player.avatar} ${player.name} '${w.word}' +${pts}`, player.color);

    // 내가 풀던 단어를 뺏겼으면 다음 단어로
    const aw = activeWord();
    if (!aw || b.isSolved(aw)) {
      if (wasMine && normalize(input.value)) toast(`😱 ${player.name}에게 '${w.word}'를 뺏겼어요!`, player.color);
      input.value = "";
      moveToCrossingWord(aw || w);
    }
    renderAll();
    animateCells([...w.cells, ...covered.flatMap((x) => x.cells)], "pop");
    if (b.allSolved()) endBattle("all");
  }

  function computeResult() {
    const cfg = modeCfg();
    const row = (p, label) =>
      `<div class="res-row${p.id === S.me.id ? " me" : ""}" style="--pc:${p.color}">${label ? `<span class="res-rank">${label}</span>` : ""}<span>${p.avatar}</span><span class="res-name">${esc(p.name)}</span><b class="res-score">${p.score}점</b></div>`;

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
    const medals = ["🥇", "🥈", "🥉"];
    const html = sorted.map((p) => row(p, medals[rankOf(p) - 1] || `${rankOf(p)}위`)).join("");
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
      sendRoom({ t: "end", g: ON.gameId, reason, owners: ownersMap() });
      ON.phase = "lobby"; // 판이 끝났으니 새로 들어오는 사람도 다음 판에 낄 수 있다
    }
    stopBattle();
    // 방장과 끊겨서 중단된 판은 승패를 기록하지 않는다
    if (reason === "host") {
      Sound.play("lose");
      openModal({
        icon: "🔌",
        title: "게임이 중단됐어요",
        desc: "방장과 연결이 끊겼어요. 기록에는 남지 않아요.",
        bodyHtml: computeResult().html,
        primary: { label: "홈으로", onClick: goHome },
        secondary: { label: "닫기", onClick: () => { closeModal(); goHome(); } },
      });
      return;
    }
    const res = computeResult();
    addRecord(res.outcome);
    Sound.play(res.outcome);
    openModal({
      icon: { win: "🏆", lose: "😢", draw: "🤝" }[res.outcome],
      title: res.title,
      desc: reason === "time" ? "⏰ 시간 종료!" : "모든 단어가 공개됐어요!",
      bodyHtml: res.html,
      primary: online
        ? { label: "대기실로", onClick: () => { closeModal(); backToRoom(); } }
        : { label: "한 판 더!", onClick: () => { closeModal(); startBattle(); } },
      secondary: { label: online ? "방 나가기" : "홈으로", onClick: goHome },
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
    stopBattle();
    S.mode = "single";
    S.me = { id: "me", name: nickname(), avatar: "😎", team: 0, color: SINGLE_COLOR, isBot: false, score: 0 };
    S.players = [S.me];

    // 하던 퍼즐이 있으면 이어서 푼다: 판 + 맞힌 단어 + 힌트로 연 칸
    let saved = fresh ? null : Store.getJSON("bcw_single", null);
    if (!saved || !validPuzzle(saved.puzzle) || saved.theme !== S.singleTheme) saved = null;
    const puzzle = saved ? saved.puzzle : generatePuzzle(S.singleTheme);
    S.board = new Board(puzzle);
    if (saved) {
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
    S.board.revealCovered(S.me.id);
    // 다 푼 퍼즐이 저장돼 있으면 새 판으로
    if (S.board.allSolved()) return startSingle(true);
    saveSingle();

    input.value = "";
    selectWordStart(firstWord());

    $("gameTitle").textContent = `싱글 · ${puzzle.emoji || ""} ${puzzle.name || ""}`.trim();
    $("singleHeader").classList.remove("hidden");
    $("battleHeader").classList.add("hidden");
    $("resetBtn").classList.remove("hidden");
    showScreen("Game");
    renderAll();
  }

  function saveSingle() {
    if (S.mode !== "single") return;
    const b = S.board;
    Store.setJSON("bcw_single", {
      theme: S.singleTheme,
      puzzle: b.puzzle,
      solved: b.words.filter((w) => b.isSolved(w)).map((w) => w.sig),
      hints: [...b.hinted].map((k) => `${k}:${b.solution[k]}`),
    });
  }

  function onSingleClear() {
    const puzzle = S.board.puzzle;
    const clears = addClear(puzzle.themeId);
    Store.remove("bcw_single");
    Sound.play("win");
    openModal({
      icon: "🎉",
      title: "퍼즐 완성!",
      desc: `${esc(puzzle.emoji || "")} ${esc(puzzle.name || "")} 퍼즐의 단어 ${S.board.words.length}개를 모두 맞혔어요.<br>지금까지 푼 퍼즐 <b>${clears.total}개</b>`,
      primary: { label: "🎲 새 퍼즐", onClick: () => { closeModal(); startSingle(true); focusInput(); } },
      secondary: { label: "닫기", onClick: () => { closeModal(); renderAll(); } },
    });
  }

  // 지금 퍼즐을 버리고 새로 짤 때, 풀던 게 있으면 먼저 물어본다
  function confirmNewPuzzle(run) {
    const b = S.board;
    const started = b && !b.allSolved() && (b.words.some((w) => b.owner[w.id] === S.me.id) || b.hinted.size > 0);
    if (!started) return run();
    openModal({
      icon: "🎲",
      title: "새 퍼즐을 시작할까요?",
      desc: "지금 풀던 퍼즐은 사라져요.",
      primary: { label: "새 퍼즐", onClick: () => { closeModal(); run(); focusInput(); } },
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

  function moveToNextOpenWord(fromWord) {
    const list = S.board.ordered;
    const start = fromWord ? list.indexOf(fromWord) : -1;
    for (let n = 1; n <= list.length; n++) {
      const w = list[(start + n) % list.length];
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
        const other = ws.find((w) => w.dir !== S.dir);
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
    changeWord(() => moveToNextOpenWord(activeWord()));
  }

  function focusInput() {
    if (canPlay()) input.focus({ preventScroll: true });
  }

  // ---------- 정답 입력 ----------
  function submitAnswer() {
    if (!canPlay()) return;
    if (isBattle() && battleExpired()) return;
    const text = normalize(input.value);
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
    if ([...text].length !== w.len) {
      Sound.play("erase");
      shakeInput();
      toast(`${w.len}글자 단어예요`);
      return;
    }
    if (text !== w.word) {
      Sound.play("wrong");
      vibrate(80);
      shakeInput();
      animateCells(w.cells, "shake");
      toast("땡! 다시 생각해 보세요", "var(--danger)");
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
    Sound.play("correct");
    vibrate(30);
    toast(isBattle() ? `🎯 '${w.word}' 획득! +${pts}점` : `🎯 '${w.word}' 정답!`, S.me.color);
    input.value = "";
    moveToCrossingWord(w);
    saveSingle();
    renderAll();
    animateCells([...w.cells, ...covered.flatMap((x) => x.cells)], "pop");

    if (isBattle()) {
      if (b.allSolved()) endBattle("all");
    } else if (b.allSolved()) {
      onSingleClear();
    }
  }

  function shakeInput() {
    input.classList.remove("shake");
    void input.offsetWidth;
    input.classList.add("shake");
  }

  function useHint() {
    if (!canPlay()) return;
    const b = S.board;
    const w = activeWord();
    if (!w || b.isSolved(w)) {
      toast("힌트를 쓸 단어를 먼저 골라 주세요");
      return;
    }
    const target = w.cells.find((k) => !b.isKnown(k));
    if (!target) {
      toast("글자가 모두 보여요. 입력해 보세요!");
      focusInput();
      return;
    }
    if (isBattle() && S.hintsLeft <= 0) {
      Sound.play("wrong");
      toast("힌트를 모두 사용했어요");
      focusInput();
      return;
    }
    b.hinted.add(target);
    if (isBattle()) S.hintsLeft--;
    Sound.play("hint");
    saveSingle();
    renderAll();
    animateCells([target], "pop");
    focusInput();
  }

  // ---------- 그리기 ----------
  function renderAll() {
    if (!S.board) return;
    if (isBattle()) {
      renderScoreboard();
      renderTimer();
      $("hintsLeft").textContent = S.hintsLeft;
      $("hintBtn").textContent = `💡 힌트 (${S.hintsLeft})`;
    } else {
      renderSingleHeader();
      $("hintBtn").textContent = "💡 힌트";
    }
    renderClue();
    renderGrid();
    renderClueList();
    const playable = canPlay();
    $("answerSection").classList.toggle("disabled", !playable);
    input.disabled = !playable;
  }

  function renderSingleHeader() {
    renderThemeChips($("stageTabs"), S.singleTheme, pickSingleTheme);
    const solved = S.board.words.filter((w) => S.board.isSolved(w)).length;
    $("solvedCount").textContent = `${solved}/${S.board.words.length}`;
    $("clearedCount").textContent = `${readClears().total}개`;
  }

  function renderTimer() {
    const t = Math.max(0, S.timeLeft);
    const el = $("timer");
    el.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    el.classList.toggle("urgent", S.running && t <= 30);
  }

  function renderScoreboard() {
    const cfg = modeCfg();
    const el = $("scoreboard");
    el.innerHTML = "";
    if (cfg.teamMode) {
      el.style.gridTemplateColumns = "1fr 1fr";
      [0, 1].forEach((t) => {
        const members = S.players.filter((p) => p.team === t);
        const total = members.reduce((s, p) => s + p.score, 0);
        const box = document.createElement("div");
        box.className = "team-box" + (t === S.me.team ? " mine" : "") + (members.some((p) => S.bump.has(p.id)) ? " bump" : "");
        box.style.setProperty("--pc", TEAM_INFO[t].colors[0]);
        box.innerHTML =
          `<div class="team-head"><span>${TEAM_INFO[t].name}</span><span class="team-total">${total}</span></div>` +
          `<div class="team-members">${members
            .map((p) => `<span class="mini"><span>${p.avatar} ${displayName(p)}</span><b>${p.score}</b></span>`)
            .join("")}</div>`;
        el.appendChild(box);
      });
    } else {
      el.style.gridTemplateColumns = `repeat(${S.players.length}, 1fr)`;
      S.players.forEach((p) => {
        const chip = document.createElement("div");
        chip.className = "score-chip" + (isMe(p) ? " me" : "") + (p.offline ? " offline" : "") + (S.bump.has(p.id) ? " bump" : "");
        chip.style.setProperty("--pc", p.color);
        chip.innerHTML = `<span class="sc-name">${p.avatar} ${esc(p.name)}</span><span class="sc-score">${p.score}</span>`;
        el.appendChild(chip);
      });
    }
    S.bump.clear();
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
    $("clueDirectionLabel").textContent = `📖 ${w.dir === "h" ? "가로" : "세로"} ${w.num}`;
    $("clueWordLen").textContent = `(${w.len}글자)`;
    $("clueText").textContent = w.clue;
    const hasOther = b.wordsAt(selKey()).some((x) => x.dir !== w.dir);
    $("dirIcon").textContent = w.dir === "h" ? "↔️" : "↕️";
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
    const typed = aw && !b.isSolved(aw) ? [...normalize(input.value)] : [];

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
        if (!letter && idx >= 0 && typed[idx]) {
          letter = typed[idx];
          cell.classList.add("preview");
        }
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
      item.innerHTML = `<b>${w.num}.</b><span>${esc(w.clue)}</span>${dot}`;
      item.addEventListener("click", () => {
        if (S.modalOpen) return;
        changeWord(() => selectWordStart(w));
      });
      (w.dir === "h" ? across : down).appendChild(item);
    });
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
  const ONLINE_AVATARS = ["😎", "🐯", "🐰", "🐻"];
  const SHARE_BASE = "https://note99999.github.io/battle-crossword/";
  const ON = {
    room: null,
    code: null,
    myId: Math.random().toString(36).slice(2, 10),
    isHost: false,
    hostId: null,
    phase: "idle", // idle | connecting | joining | lobby | game
    players: [], // 대기실 명단 { id, name, seen }
    theme: Store.get("bcw_online_theme", RANDOM_THEME),
    team: false,
    gameId: null,
    hostSeen: 0,
    pending: new Map(), // 방장 확인을 기다리는 내 정답: 단어 id → 타이머
    timers: [],
    joinTimer: null,
    hostPhase: "lobby", // 손님이 보는 방장 쪽 상태 (판 진행 중인지)
  };
  if (ON.theme !== RANDOM_THEME && !themeById(ON.theme)) ON.theme = RANDOM_THEME;

  const sendRoom = (msg) => ON.room && ON.room.send(msg);
  const ownersMap = () => {
    const o = {};
    if (S.board) for (const w of S.board.words) if (w.id in S.board.owner) o[w.id] = S.board.owner[w.id];
    return o;
  };
  function setOnlineStatus(text) {
    $("onlineStatus").textContent = text || "무료 공개 중계 서버로 연결돼요. 닉네임과 게임 진행만 오가요.";
  }
  function inviteUrl() {
    const base = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : SHARE_BASE;
    return `${base}?room=${ON.code}`;
  }

  function openOnline(prefillCode) {
    showScreen("Online");
    $("onlineName").value = Store.get("bcw_name", "");
    if (prefillCode) $("joinCode").value = prefillCode;
    renderOnline();
  }

  function onlineName() {
    const v = $("onlineName").value.trim().slice(0, 8);
    if (v) Store.set("bcw_name", v);
    return v;
  }

  async function connectRoom(code) {
    ON.code = code;
    ON.phase = "connecting";
    renderOnline();
    setOnlineStatus("연결하는 중…");
    const room = new OnlineRoom(code, ON.myId);
    room.onMessage = onRoomMessage;
    room.onStatus = (st) => {
      if (st === "lost" && ON.room === room) onConnectionLost();
    };
    try {
      await room.open();
    } catch (e) {
      ON.phase = "idle";
      renderOnline();
      setOnlineStatus("중계 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.");
      return false;
    }
    ON.room = room;
    setOnlineStatus();
    return true;
  }

  async function createRoom() {
    const name = onlineName();
    if (!name) {
      toast("닉네임을 먼저 적어 주세요");
      $("onlineName").focus();
      return;
    }
    if (!(await connectRoom(makeRoomCode()))) return;
    ON.isHost = true;
    ON.hostId = ON.myId;
    ON.players = [{ id: ON.myId, name, seen: Date.now() }];
    ON.phase = "lobby";
    ON.timers.push(setInterval(hostTick, 3000));
    history.replaceState(null, "", "?room=" + ON.code);
    Sound.play("select");
    renderOnline();
  }

  async function joinRoom(code) {
    code = (code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const name = onlineName();
    if (!name) {
      toast("닉네임을 먼저 적어 주세요");
      $("onlineName").focus();
      return;
    }
    if (code.length !== 5) {
      toast("방 코드 5자리를 넣어 주세요");
      return;
    }
    if (!(await connectRoom(code))) return;
    ON.isHost = false;
    ON.hostId = null;
    ON.phase = "joining";
    setOnlineStatus("방을 찾는 중…");
    renderOnline();
    const hello = () => sendRoom({ t: "hello", name });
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
    ON.phase = "idle";
    ON.isHost = false;
    ON.hostId = null;
    ON.players = [];
    ON.code = null;
    if (/[?&]room=/.test(location.search)) history.replaceState(null, "", location.pathname);
  }

  function onConnectionLost() {
    const inGame = isOnline() && S.running;
    closeRoom();
    if (inGame) {
      endBattle("host");
    } else {
      toast("연결이 끊겼어요", "var(--danger)");
      if (!$("screenOnline").classList.contains("hidden")) renderOnline();
    }
  }

  // 방장: 3초마다 대기실 상태를 보내고(살아 있다는 신호도 겸함), 오래 조용한 손님은 뺀다
  function hostTick() {
    const now = Date.now();
    const before = ON.players.length;
    if (ON.phase === "lobby") ON.players = ON.players.filter((p) => p.id === ON.myId || now - p.seen < 30000);
    if (ON.players.length !== before) renderOnline();
    broadcastLobby();
  }

  function broadcastLobby() {
    if (!ON.isHost) return;
    sendRoom({
      t: "lobby",
      phase: ON.phase,
      theme: ON.theme,
      team: ON.team,
      players: ON.players.map((p) => ({ id: p.id, name: p.name })),
      g: ON.phase === "game" ? ON.gameId : null,
      owners: ON.phase === "game" ? ownersMap() : null,
    });
  }

  // 손님: 방장 소식이 25초 넘게 없으면 끊긴 것으로 본다
  function clientWatch() {
    if (ON.isHost || ON.phase === "joining" || !ON.hostSeen) return;
    if (Date.now() - ON.hostSeen > 25000) hostGone();
  }

  function hostGone() {
    const inGame = isOnline() && S.running;
    closeRoom();
    if (inGame) {
      endBattle("host");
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
      if (p) {
        p.seen = Date.now();
        p.name = name;
      } else if (ON.players.length >= ONLINE_MAX) {
        sendRoom({ t: "reject", to: m.from, reason: "방이 가득 찼어요 (최대 4명)" });
        return;
      } else {
        ON.players.push({ id: m.from, name, seen: Date.now() });
        Sound.play("ally");
        toast(`👋 ${name} 님이 들어왔어요`);
      }
      renderOnline();
      broadcastLobby();
    } else if (m.t === "ping") {
      if (p) p.seen = Date.now();
    } else if (m.t === "bye") {
      if (!p) return;
      ON.players = ON.players.filter((x) => x !== p);
      const gp = isOnline() && S.players.find((x) => x.id === m.from);
      if (gp && S.running) {
        gp.offline = true;
        renderAll();
      }
      toast(`🚪 ${p.name} 님이 나갔어요`);
      renderOnline();
      broadcastLobby();
    } else if (m.t === "claim") {
      if (p) p.seen = Date.now();
      hostJudge(m.from, m.g, m.w, m.a);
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
      const list = Array.isArray(m.players) ? m.players.filter((x) => x && typeof x.id === "string").slice(0, ONLINE_MAX) : [];
      ON.players = list.map((x) => ({ id: x.id, name: String(x.name || "").slice(0, 8) }));
      ON.theme = typeof m.theme === "string" && (m.theme === RANDOM_THEME || themeById(m.theme)) ? m.theme : RANDOM_THEME;
      ON.team = !!m.team;
      ON.hostPhase = m.phase === "game" ? "game" : "lobby";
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
      if (isOnline() && S.running && m.g === ON.gameId && m.owners) syncOwners(m.owners);
      if (ON.phase === "lobby" && !$("screenOnline").classList.contains("hidden")) renderOnline();
      return;
    }
    if (m.t === "start") return startOnlineBattle(m);
    if (m.t === "claimed") {
      if (m.g === ON.gameId) applyClaim(m.w, m.by);
      return;
    }
    if (m.t === "end") {
      if (m.g !== ON.gameId || !isOnline()) return;
      if (m.owners) syncOwners(m.owners);
      ON.hostPhase = "lobby";
      if (S.running) endBattle(m.reason === "all" ? "all" : "time");
    }
  }

  // ----- 대기실 화면 -----
  function renderOnline() {
    const inRoom = ON.phase === "lobby" || ON.phase === "game";
    $("onlineEntry").classList.toggle("hidden", inRoom);
    $("onlineRoom").classList.toggle("hidden", !inRoom);
    const busy = ON.phase === "connecting" || ON.phase === "joining";
    $("createRoomBtn").disabled = busy;
    $("joinBtn").disabled = busy;
    if (!inRoom) return;

    $("roomCode").textContent = ON.code;
    $("inviteUrl").textContent = inviteUrl();
    renderThemeChips($("roomThemes"), ON.theme, (id) => {
      if (!ON.isHost) return toast("주제는 방장이 골라요");
      ON.theme = id;
      Store.set("bcw_online_theme", id);
      renderOnline();
      broadcastLobby();
    });
    $("themeNote").textContent = ON.isHost ? "" : "· 방장이 골라요";

    const four = ON.players.length === 4;
    $("roomModeCard").classList.toggle("hidden", !four);
    document.querySelectorAll("#roomModeSeg button").forEach((b) => {
      b.classList.toggle("active", (b.dataset.team === "1") === ON.team);
      b.disabled = !ON.isHost;
    });

    $("roomCount").textContent = `${ON.players.length}/${ONLINE_MAX}`;
    const el = $("roomSlots");
    el.innerHTML = "";
    ON.players.forEach((p, i) => {
      const row = document.createElement("div");
      row.className = "slot";
      const teamMode = ON.team && four;
      const color = teamMode ? TEAM_INFO[i < 2 ? 0 : 1].colors[i % 2] : FFA_COLORS[i];
      row.style.setProperty("--pc", color);
      const me = p.id === ON.myId;
      const host = p.id === (ON.isHost ? ON.myId : ON.hostId);
      const tag = [host ? "👑 방장" : "", teamMode ? TEAM_INFO[i < 2 ? 0 : 1].name : ""].filter(Boolean).join(" · ");
      row.innerHTML = `<span class="slot-avatar">${ONLINE_AVATARS[i]}</span><span class="slot-name">${esc(p.name)}${me ? " (나)" : ""}</span><span class="slot-tag">${tag}</span>`;
      el.appendChild(row);
    });

    const start = $("roomStart");
    const wait = $("roomWait");
    if (ON.isHost) {
      start.classList.remove("hidden");
      wait.classList.add("hidden");
      start.disabled = ON.players.length < 2 || ON.phase === "game";
      start.textContent = ON.players.length < 2 ? "친구를 기다리는 중… (2명부터 시작)" : `${ON.players.length}명 시작!`;
    } else {
      start.classList.add("hidden");
      wait.classList.remove("hidden");
      wait.textContent = ON.hostPhase === "game" ? "지금 판이 진행 중이에요. 다음 판에 같이 해요!" : "방장이 시작하기를 기다리는 중…";
    }
  }

  async function invite() {
    const url = inviteUrl();
    const text = `배틀 가로세로 낱말맞추기 같이 하자! 방 코드 ${ON.code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "배틀 가로세로 낱말맞추기", text, url });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast("초대 링크를 복사했어요. 카톡에 붙여넣기 하세요!");
    } catch (e) {
      toast("아래 주소를 길게 눌러 복사해 주세요");
    }
  }

  // ----- 대전 -----
  function hostStart() {
    if (!ON.isHost || ON.players.length < 2 || ON.phase === "game") return;
    const teamMode = ON.team && ON.players.length === 4;
    const players = ON.players.map((p, i) => ({
      id: p.id,
      name: p.name,
      avatar: ONLINE_AVATARS[i],
      team: teamMode ? (i < 2 ? 0 : 1) : i,
      color: teamMode ? TEAM_INFO[i < 2 ? 0 : 1].colors[i % 2] : FFA_COLORS[i],
    }));
    const msg = {
      t: "start",
      g: Math.random().toString(36).slice(2, 10),
      puzzle: generatePuzzle(ON.theme),
      players,
      teamMode,
    };
    sendRoom(msg);
    startOnlineBattle(msg);
  }

  function startOnlineBattle(m) {
    if (!m || !validPuzzle(m.puzzle) || !Array.isArray(m.players) || m.players.length < 2) return;
    const players = m.players.slice(0, ONLINE_MAX).map((p, i) => ({
      id: String(p.id),
      name: String(p.name || "").slice(0, 8) || "손님",
      avatar: ONLINE_AVATARS[i],
      team: Number(p.team) || 0,
      color: typeof p.color === "string" && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : FFA_COLORS[i],
      isBot: false,
      score: 0,
    }));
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
      hostJudge(ON.myId, ON.gameId, w.id, w.word);
    } else {
      sendRoom({ t: "claim", g: ON.gameId, w: w.id, a: w.word });
      // 확인이 안 오면 다시 입력할 수 있게 풀어 준다
      ON.pending.set(
        w.id,
        setTimeout(() => {
          ON.pending.delete(w.id);
          if (S.running && !S.board.isSolved(w)) toast("연결이 느려요. 한 번 더 입력해 주세요", "var(--danger)");
        }, 4000)
      );
      toast("📨 확인 중…", S.me.color);
    }
    // 기다리는 동안 다음 단어로 넘어가 있는다
    moveToCrossingWord(w);
    renderAll();
  }

  // 방장: 먼저 도착한 정답만 인정한다
  function hostJudge(pid, g, wid, answer) {
    if (!S.running || g !== ON.gameId || !S.board) return;
    if (Date.now() > S.endsAt + 1500) return;
    const w = S.board.words[wid];
    if (!w || S.board.isSolved(w) || normalize(answer) !== w.word) return;
    if (!S.players.some((p) => p.id === pid)) return;
    sendRoom({ t: "claimed", g, w: wid, by: pid });
    applyClaim(wid, pid);
  }

  function applyClaim(wid, by) {
    const b = S.board;
    if (!S.running || !b) return;
    const w = b.words[wid];
    const player = playerById(by);
    if (!w || !player || b.isSolved(w)) return;
    const wasActive = activeWord() === w;
    const pendingMine = ON.pending.has(w.id);
    clearTimeout(ON.pending.get(w.id));
    ON.pending.delete(w.id);

    b.claim(w, by);
    const pts = addScore(player, [w]);
    const covered = b.revealCovered(null);
    if (by === S.me.id) {
      Sound.play("correct");
      vibrate(30);
      toast(`🎯 '${w.word}' 획득! +${pts}점`, S.me.color);
    } else {
      Sound.play(player.team === S.me.team ? "ally" : "opponent");
      if (pendingMine) toast(`😱 한 발 늦었어요! ${player.name} 님이 '${w.word}'를 먼저 맞혔어요`, player.color);
      else toast(`${player.avatar} ${player.name} '${w.word}' +${pts}`, player.color);
    }
    const aw = activeWord();
    if (!aw || b.isSolved(aw)) {
      if (wasActive) input.value = "";
      moveToCrossingWord(aw || w);
    }
    renderAll();
    animateCells([...w.cells, ...covered.flatMap((x) => x.cells)], "pop");
    if (ON.isHost && b.allSolved()) endBattle("all");
  }

  // 방장이 보낸 주인 목록과 내 판이 다르면 맞춘다 (메시지가 빠졌을 때)
  function syncOwners(owners) {
    if (!owners || typeof owners !== "object") return;
    for (const [wid, by] of Object.entries(owners)) {
      const w = S.board && S.board.words[Number(wid)];
      if (w && !S.board.isSolved(w) && by !== null) applyClaim(Number(wid), by);
    }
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

  // ---------- 이벤트 연결 ----------
  document.querySelectorAll(".mode-card").forEach((card) =>
    card.addEventListener("click", () => {
      Sound.play("select");
      const mode = card.dataset.mode;
      if (mode === "single") {
        startSingle();
        focusInput();
      } else if (mode === "online") {
        openOnline();
      } else {
        openLobby(mode);
      }
    })
  );

  $("nickname").addEventListener("input", (e) => Store.set("bcw_name", e.target.value.trim().slice(0, 8)));

  document.querySelectorAll("#levelSeg button").forEach((btn) =>
    btn.addEventListener("click", () => {
      S.level = btn.dataset.level;
      Store.set("bcw_level", S.level);
      Sound.play("select");
      renderLevelSeg();
    })
  );

  $("lobbyBack").addEventListener("click", goHome);
  $("onlineBack").addEventListener("click", goHome);
  $("createRoomBtn").addEventListener("click", createRoom);
  $("joinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    joinRoom($("joinCode").value);
  });
  $("inviteBtn").addEventListener("click", invite);
  $("roomStart").addEventListener("click", hostStart);
  $("onlineName").addEventListener("input", (e) => Store.set("bcw_name", e.target.value.trim().slice(0, 8)));
  document.querySelectorAll("#roomModeSeg button").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (!ON.isHost) return;
      ON.team = btn.dataset.team === "1";
      Sound.play("select");
      renderOnline();
      broadcastLobby();
    })
  );
  $("lobbyStart").addEventListener("click", startBattle);

  $("gameBack").addEventListener("click", () => {
    if (S.modalOpen) return;
    if (isBattle() && S.running) {
      openModal({
        icon: "🏳️",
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
    })
  );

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
  input.addEventListener("compositionend", () => {
    if (!S.pendingSubmit) return;
    S.pendingSubmit = false;
    setTimeout(submitAnswer, 0);
  });
  input.addEventListener("input", () => {
    if (S.board) renderGrid();
  });

  // 버튼을 눌러도 입력창 포커스가 유지되게 (모바일 키보드가 내려가지 않게)
  ["submitBtn", "hintBtn", "skipBtn"].forEach((id) =>
    $(id).addEventListener("pointerdown", (e) => e.preventDefault())
  );
  $("hintBtn").addEventListener("click", useHint);
  $("skipBtn").addEventListener("click", skipWord);
  $("resetBtn").addEventListener("click", newSinglePuzzle);
  $("clueBanner").addEventListener("click", toggleDirection);
  $("drawerHeader").addEventListener("click", toggleDrawer);

  // 입력창 밖에서 Enter → 입력창으로
  window.addEventListener("keydown", (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const onButton = tag === "BUTTON" || tag === "A" || tag === "SELECT";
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

  // ---------- 시작 ----------
  // 예전 버전(고정 퍼즐 3개)의 저장값은 이제 안 쓰니 지운다
  ["s1", "s2", "s3"].forEach((id) => {
    Store.remove("bcw_prog_" + id);
    Store.remove("bcw_cleared_" + id);
  });
  Store.remove("bcw_stage");
  refreshSoundButtons();
  goHome();
  settleAbandoned();
  // 초대 링크(?room=코드)로 들어왔으면 바로 그 방으로
  const linkCode = (new URLSearchParams(location.search).get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (linkCode.length === 5) {
    openOnline(linkCode);
    if (Store.get("bcw_name", "").trim()) joinRoom(linkCode);
    else {
      toast("닉네임을 적고 '입장'을 눌러 주세요");
      $("onlineName").focus();
    }
  }
})();
