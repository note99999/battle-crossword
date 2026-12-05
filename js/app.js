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
    singleIdx: 0,
    lastPuzzleId: null,
    liveId: null,
    bump: new Set(),
    modalOpen: false,
    lastSubmit: { at: 0, text: "" },
    pendingSubmit: false,
    level: Store.get("bcw_level", "normal"),
  };
  if (!BOT_LEVELS[S.level]) S.level = "normal";

  // ---------- 도우미 ----------
  const input = $("answerInput");
  const isBattle = () => !!S.mode && S.mode !== "single";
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
  const displayName = (p) => esc(p.name) + (p.isBot || p.name === "나" ? "" : " (나)");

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
    ["Home", "Lobby", "Game"].forEach((n) => $("screen" + n).classList.toggle("hidden", n !== name));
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

  // 완료 표시는 퍼즐 배치의 이름표로 남긴다. 퍼즐을 고치면 완료 표시가 자동으로 풀린다
  const isCleared = (p) => Store.get("bcw_cleared_" + p.id) === puzzleSig(p);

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
    renderLobbySlots();
    showScreen("Lobby");
  }

  function renderLevelSeg() {
    document.querySelectorAll("#levelSeg button").forEach((b) => b.classList.toggle("active", b.dataset.level === S.level));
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

  function startBattle() {
    stopBattle();
    // 직전 퍼즐은 빼고 고른다. 퍼즐이 하나뿐이면 같은 퍼즐을 다시 쓴다
    let pool = PUZZLES.filter((p) => p.id !== S.lastPuzzleId);
    if (!pool.length) pool = PUZZLES;
    if (!pool.length) return;
    const puzzle = pool[Math.floor(Math.random() * pool.length)];
    S.lastPuzzleId = puzzle.id;
    S.players.forEach((p) => (p.score = 0));
    S.me = S.players[0];
    S.me.name = nickname();
    S.board = new Board(puzzle);
    S.board.revealCovered(null);
    S.hintsLeft = BATTLE_HINTS;
    S.timeLeft = BATTLE_SECONDS;
    input.value = "";
    selectWordStart(S.board.ordered.find((w) => !S.board.isSolved(w)));

    $("gameTitle").textContent = `${MODES[S.mode].title} · ${puzzle.name}`;
    $("singleHeader").classList.add("hidden");
    $("battleHeader").classList.remove("hidden");
    $("resetBtn").classList.add("hidden");
    showScreen("Game");
    renderAll();

    runCountdown(() => {
      S.running = true;
      markLive();
      S.bots = S.players.filter((p) => p.isBot).map((p) => new BotRunner(botApi, p, S.level));
      S.bots.forEach((b) => b.start());
      // 남은 시간은 호출 횟수가 아니라 마감 시각으로 잰다 (탭이 쉬어도 3분은 3분)
      S.endsAt = Date.now() + BATTLE_SECONDS * 1000;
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
    if (left <= 0) endBattle("time");
  }

  // 마감 시각이 지났으면 경기를 끝내고 true. 타이머가 밀린 사이에 득점되는 것을 막는다
  function battleExpired() {
    if (!S.running || Date.now() < S.endsAt) return false;
    S.timeLeft = 0;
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
      moveToNextOpenWord(aw);
    }
    renderAll();
    animateCells([...w.cells, ...covered.flatMap((x) => x.cells)], "pop");
    if (b.allSolved()) endBattle("all");
  }

  function computeResult() {
    const cfg = MODES[S.mode];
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
    if (S.mode === "ffa4") title = outcome === "win" ? "1위! 우승" : outcome === "draw" ? "공동 1위!" : `${myRank}위`;
    else title = { win: "승리!", lose: "패배...", draw: "무승부" }[outcome];
    return { outcome, title, html };
  }

  function endBattle(reason) {
    if (!S.running) return;
    stopBattle();
    const res = computeResult();
    addRecord(res.outcome);
    Sound.play(res.outcome);
    openModal({
      icon: { win: "🏆", lose: "😢", draw: "🤝" }[res.outcome],
      title: res.title,
      desc: reason === "time" ? "⏰ 시간 종료!" : "모든 단어가 공개됐어요!",
      bodyHtml: res.html,
      primary: { label: "한 판 더!", onClick: () => { closeModal(); startBattle(); } },
      secondary: { label: "홈으로", onClick: goHome },
    });
  }

  // ---------- 싱글 ----------
  function startSingle(idx) {
    stopBattle();
    S.mode = "single";
    S.singleIdx = idx;
    const puzzle = PUZZLES[idx];
    Store.set("bcw_stage", puzzle.id);
    S.me = { id: "me", name: nickname(), avatar: "😎", team: 0, color: SINGLE_COLOR, isBot: false, score: 0 };
    S.players = [S.me];
    S.board = new Board(puzzle);

    // 저장된 진행 상황 불러오기: 맞힌 단어 + 힌트로 연 칸
    // 지금 퍼즐과 맞지 않거나 깨진 항목은 그 항목만 버린다
    const saved = Store.getJSON("bcw_prog_" + puzzle.id, null) || {};
    const list = (v) => (Array.isArray(v) ? v : []);
    const bySig = new Map(S.board.words.map((w) => [w.sig, w]));
    list(saved.solved).forEach((v) => {
      // 예전 저장값은 단어 순번(숫자)이라 그것도 읽어 준다
      const w = typeof v === "string" ? bySig.get(v) : Number.isInteger(v) ? S.board.words[v] : null;
      if (w) S.board.claim(w, S.me.id);
    });
    list(saved.hints).forEach((v) => {
      if (typeof v !== "string") return;
      // "칸:글자" 형태. 그 칸의 정답이 저장할 때와 같을 때만 되살린다 (예전 저장값은 칸만 있다)
      const [k, ch] = v.split(":");
      if (S.board.isLetter(k) && (ch === undefined || S.board.solution[k] === ch)) S.board.hinted.add(k);
    });
    S.board.revealCovered(S.me.id);

    input.value = "";
    selectWordStart(S.board.ordered.find((w) => !S.board.isSolved(w)) || S.board.ordered[0]);

    $("gameTitle").textContent = "싱글";
    $("singleHeader").classList.remove("hidden");
    $("battleHeader").classList.add("hidden");
    $("resetBtn").classList.remove("hidden");
    showScreen("Game");
    renderAll();
  }

  function saveSingle() {
    if (S.mode !== "single") return;
    const b = S.board;
    Store.setJSON("bcw_prog_" + b.puzzle.id, {
      solved: b.words.filter((w) => b.isSolved(w)).map((w) => w.sig),
      hints: [...b.hinted].map((k) => `${k}:${b.solution[k]}`),
    });
  }

  function onSingleClear() {
    const puzzle = S.board.puzzle;
    Store.set("bcw_cleared_" + puzzle.id, puzzleSig(puzzle));
    Sound.play("win");
    // 아직 클리어하지 않은 단계를 이번 단계 다음부터 차례로 찾는다. 없으면 전부 정복
    let next = null;
    for (let n = 1; n < PUZZLES.length && next === null; n++) {
      const i = (S.singleIdx + n) % PUZZLES.length;
      if (!isCleared(PUZZLES[i])) next = i;
    }
    const after = next !== null && next > S.singleIdx;
    openModal({
      icon: "🎉",
      title: `${S.singleIdx + 1}단계 클리어!`,
      desc:
        next !== null
          ? `${esc(puzzle.name)}의 모든 단어를 맞혔어요.<br>${after ? "다음" : "아직 남은"} <b>${next + 1}단계 ${esc(PUZZLES[next].name)}</b>에 도전해 볼까요?`
          : `${esc(nickname())}님, 모든 단계를 정복했어요!<br>이제 배틀에서 실력을 뽐내 보세요 ⚔️`,
      primary:
        next !== null
          ? { label: after ? "다음 단계로" : `${next + 1}단계로`, onClick: () => { closeModal(); startSingle(next); focusInput(); } }
          : { label: "배틀하러 가기", onClick: goHome },
      secondary: { label: "닫기", onClick: closeModal },
    });
  }

  function resetStage() {
    openModal({
      icon: "↺",
      title: "처음부터 다시 풀까요?",
      desc: "이 단계에서 맞힌 단어와 힌트가 모두 지워져요.",
      primary: {
        label: "처음부터",
        onClick: () => {
          closeModal();
          Store.remove("bcw_prog_" + S.board.puzzle.id);
          startSingle(S.singleIdx);
        },
      },
      secondary: { label: "취소", onClick: () => { closeModal(); focusInput(); } },
    });
  }

  // ---------- 단어 선택 ----------
  function activeWord() {
    if (!S.board) return null;
    const ws = S.board.wordsAt(selKey());
    return ws.find((w) => w.dir === S.dir) || ws[0] || null;
  }

  // 단어를 고르고 커서를 아직 안 보이는 첫 칸에 둔다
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
      changeWord(() => moveToNextOpenWord(w));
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

    // 정답
    b.claim(w, S.me.id);
    const covered = b.revealCovered(isBattle() ? null : S.me.id);
    const pts = addScore(S.me, [w]);
    Sound.play("correct");
    vibrate(30);
    toast(isBattle() ? `🎯 '${w.word}' 획득! +${pts}점` : `🎯 '${w.word}' 정답!`, S.me.color);
    input.value = "";
    moveToNextOpenWord(w);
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
    const tabs = $("stageTabs");
    tabs.style.gridTemplateColumns = `repeat(${PUZZLES.length}, 1fr)`;
    tabs.innerHTML = "";
    PUZZLES.forEach((p, i) => {
      const cleared = isCleared(p);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "stage-btn" + (i === S.singleIdx ? " active" : "") + (cleared ? " cleared" : "");
      btn.innerHTML = `<span>${i + 1}단계 ${esc(p.name)}</span><span class="badge">${cleared ? "완료 ✔️" : i === S.singleIdx ? "진행중" : "도전"}</span>`;
      btn.onclick = () => {
        if (i === S.singleIdx) return;
        Sound.play("select");
        startSingle(i);
      };
      tabs.appendChild(btn);
    });
    const solved = S.board.words.filter((w) => S.board.isSolved(w)).length;
    $("solvedCount").textContent = `${solved}/${S.board.words.length}`;
    const clearedCount = PUZZLES.filter(isCleared).length;
    $("clearedCount").textContent = `${clearedCount}/${PUZZLES.length}`;
  }

  function renderTimer() {
    const t = Math.max(0, S.timeLeft);
    const el = $("timer");
    el.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    el.classList.toggle("urgent", S.running && t <= 30);
  }

  function renderScoreboard() {
    const cfg = MODES[S.mode];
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
        chip.className = "score-chip" + (p.isBot ? "" : " me") + (S.bump.has(p.id) ? " bump" : "");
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
    el.style.gridTemplateColumns = `repeat(${b.size}, 1fr)`;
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

  // ---------- 이벤트 연결 ----------
  document.querySelectorAll(".mode-card").forEach((card) =>
    card.addEventListener("click", () => {
      Sound.play("select");
      const mode = card.dataset.mode;
      if (mode === "single") {
        // 마지막으로 하던 단계는 퍼즐 id로 기억한다 (예전 저장값은 단계 순번)
        const last = Store.get("bcw_stage", "0");
        let i = PUZZLES.findIndex((p) => p.id === last);
        if (i < 0) i = parseInt(last, 10);
        startSingle(PUZZLES[i] ? i : 0);
        focusInput();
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
  $("lobbyStart").addEventListener("click", startBattle);

  $("gameBack").addEventListener("click", () => {
    if (S.modalOpen) return;
    if (isBattle() && S.running) {
      openModal({
        icon: "🏳️",
        title: "배틀을 그만둘까요?",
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
  $("resetBtn").addEventListener("click", resetStage);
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
  // 예전 완료 표시("1")를 지금 퍼즐 배치의 이름표로 바꿔 둔다
  PUZZLES.forEach((p) => {
    if (Store.get("bcw_cleared_" + p.id) === "1") Store.set("bcw_cleared_" + p.id, puzzleSig(p));
  });
  refreshSoundButtons();
  goHome();
  settleAbandoned();
})();
