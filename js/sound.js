// 효과음: 음원 파일 없이 Web Audio API로 직접 합성한다.
// 배경음악: 상황별(lobby·play·fever) 경량 MP3 3트랙을 HTMLAudioElement로 재생한다.
const Sound = (() => {
  let ctx = null;
  let master = null; // 전체 볼륨 + 클리핑 방지 컴프레서
  let muted = Store.get("bcw_muted") === "1";
  let silentPlayed = false; // iOS 잠금 해제용 무음 1샘플을 이미 재생했는지

  // 모바일 스피커에서도 들리도록 전체 게인을 올린다 (컴프레서가 과한 피크를 눌러 준다)
  const VOL_BOOST = 1.9;

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch (e) {
      return null;
    }
    // master(볼륨) → compressor(피크 제한) → 출력
    master = ctx.createGain();
    master.gain.value = VOL_BOOST;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 10;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    master.connect(comp).connect(ctx.destination);
    return ctx;
  }

  // iOS Safari/WebView는 사용자 제스처 안에서 무음을 한 번 재생해야 오디오가 열린다.
  function unlock() {
    const a = ensureCtx();
    if (!a) return;
    if (!silentPlayed) {
      silentPlayed = true;
      try {
        const buf = a.createBuffer(1, 1, 22050); // 1샘플 무음
        const src = a.createBufferSource();
        src.buffer = buf;
        src.connect(master);
        src.start(0);
      } catch (e) {}
    }
    if (a.state !== "running" && typeof a.resume === "function") {
      try {
        a.resume().catch(() => {});
      } catch (e) {}
    }
  }

  // 일시정지(suspended/interrupted) 상태면 resume이 끝난 뒤에 소리를 낸다.
  function withRunningCtx(fn) {
    const a = ensureCtx();
    if (!a || !master) return;
    if (a.state === "running") {
      fn(a);
      return;
    }
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      try {
        fn(a);
      } catch (e) {}
    };
    try {
      // resume이 늦게 끝나도 소리가 사라지지 않게 150ms 뒤 한 번 더 시도한다
      a.resume().then(go, go);
    } catch (e) {
      go();
    }
    setTimeout(go, 150);
  }

  function tone(freq, dur, { type = "sine", vol = 0.12, delay = 0, slide = null } = {}) {
    withRunningCtx((a) => {
      const t0 = a.currentTime + delay;
      const osc = a.createOscillator();
      const gain = a.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    });
  }

  const seq = (notes, gap, opts) => notes.forEach((f, i) => tone(f, opts.dur, { ...opts, delay: i * gap }));

  // 짧고 쫀득한 클릭음: 아주 짧은 노이즈 "딱" + 480→300Hz로 떨어지는 몸통 (총 0.05초)
  let tapNoise = null;
  function tapPop() {
    withRunningCtx((a) => {
      const t0 = a.currentTime;
      // 1) 손끝이 닿는 순간의 마른 클릭 (노이즈 0.012초, 대역 통과로 "톡" 소리만 남긴다)
      if (!tapNoise) {
        const n = Math.floor(a.sampleRate * 0.012);
        tapNoise = a.createBuffer(1, n, a.sampleRate);
        const d = tapNoise.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
      }
      const src = a.createBufferSource();
      src.buffer = tapNoise;
      const bp = a.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2100;
      bp.Q.value = 1.1;
      const ng = a.createGain();
      ng.gain.value = 0.32;
      src.connect(bp).connect(ng).connect(master);
      src.start(t0);
      // 2) 몸통: 살짝 올라갔다 빠르게 떨어지는 톤 (우드블록 느낌)
      const osc = a.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, t0);
      osc.frequency.exponentialRampToValueAtTime(300, t0 + 0.045);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.13, t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
      osc.connect(g).connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.06);
    });
  }

  const SFX = {
    tap: tapPop,
    select: tapPop, // 버튼 선택음도 같은 "톡" — 화면 어디를 눌러도 같은 느낌이 나게 한다

    erase: () => tone(330, 0.08, { type: "triangle", vol: 0.08, slide: 200 }),
    correct: () => seq([523, 659, 784], 0.07, { dur: 0.16, type: "triangle", vol: 0.14 }),
    wrong: () => {
      tone(180, 0.18, { type: "sawtooth", vol: 0.06 });
      tone(140, 0.22, { type: "sawtooth", vol: 0.06, delay: 0.09 });
    },
    hint: () => tone(1046, 0.14, { vol: 0.1, slide: 1568 }),
    item: () => seq([784, 988, 1319], 0.06, { dur: 0.13, type: "triangle", vol: 0.11 }),
    ink: () => {
      tone(240, 0.32, { type: "sawtooth", vol: 0.05, slide: 90 });
      tone(150, 0.26, { type: "sine", vol: 0.05, delay: 0.1, slide: 70 });
    },
    freeze: () => {
      tone(1568, 0.1, { type: "sine", vol: 0.08 });
      tone(2093, 0.16, { type: "sine", vol: 0.06, delay: 0.07 });
      tone(1046, 0.2, { type: "sine", vol: 0.05, delay: 0.16 });
    },
    combo: () => seq([784, 988, 1175, 1568], 0.055, { dur: 0.11, type: "square", vol: 0.055 }),
    clear: () => {
      // CLEAR! 팡파레: 짧게 올라가는 아르페지오 두 번 + 반짝이는 마무리
      seq([523, 659, 784, 1046], 0.09, { dur: 0.17, type: "square", vol: 0.06 });
      seq([784, 988, 1175, 1568], 0.09, { dur: 0.19, type: "triangle", vol: 0.085, delay: 0.36 });
      tone(2093, 0.42, { type: "sine", vol: 0.055, delay: 0.74 });
    },
    rankUp: () => seq([659, 784, 988, 1319, 1568], 0.075, { dur: 0.16, type: "triangle", vol: 0.1 }),
    opponent: () => seq([466, 349], 0.08, { dur: 0.12, type: "square", vol: 0.045 }),
    ally: () => seq([587, 880], 0.07, { dur: 0.12, type: "triangle", vol: 0.1 }),
    count: () => tone(587, 0.14, { type: "square", vol: 0.06 }),
    go: () => tone(1175, 0.35, { type: "square", vol: 0.07 }),
    tick: () => tone(1320, 0.03, { type: "square", vol: 0.035 }),
    win: () => seq([523, 659, 784, 1046, 784, 1046], 0.11, { dur: 0.22, type: "triangle", vol: 0.14 }),
    lose: () => seq([392, 349, 311, 262], 0.16, { dur: 0.26, type: "triangle", vol: 0.12 }),
    draw: () => seq([523, 523, 659], 0.14, { dur: 0.18, type: "triangle", vol: 0.12 }),
  };

  // ---------- 승패 보이스 (mp3) ----------
  //  "You win!" / "You lose." / "Draw!" 아나운서 보이스에 짧은 팡파레를 미리 섞어 둔 초경량 파일
  //  (tools/make_sfx.py 로 만든다). 음원을 못 받으면 위의 합성 팡파레로 대신한다.
  const VOICE_V = "20261208b";
  const VOICE_TRACK = {
    win: `assets/sfx-win.mp3?v=${VOICE_V}`,
    lose: `assets/sfx-lose.mp3?v=${VOICE_V}`,
    draw: `assets/sfx-draw.mp3?v=${VOICE_V}`,
  };
  const VOICE_VOL = 0.9;
  const voicePool = {};
  let voicesPreloaded = false;

  function voiceEl(name) {
    if (!VOICE_TRACK[name]) return null;
    let a = voicePool[name];
    if (a) return a;
    try {
      a = new Audio();
      a.preload = "auto";
      a.volume = VOICE_VOL;
      a.setAttribute("playsinline", "");
      a.addEventListener("error", () => {}); // 404·오프라인: 다음 재생은 합성음으로 넘어간다
      a.src = VOICE_TRACK[name];
      voicePool[name] = a;
    } catch (e) {
      return null;
    }
    return a;
  }

  // 첫 사용자 제스처 뒤 세 파일을 미리 받아 둔다 (합쳐 35KB 수준) — 결과 창에서 바로 울리게
  function preloadVoices() {
    if (voicesPreloaded) return;
    voicesPreloaded = true;
    Object.keys(VOICE_TRACK).forEach(voiceEl);
  }

  function stopVoices() {
    Object.keys(voicePool).forEach((n) => {
      try {
        voicePool[n].pause();
      } catch (e) {}
    });
  }

  // 재생을 걸어 두고, 실패하면 합성 팡파레로 대신한다
  function playVoice(name) {
    const a = voiceEl(name);
    if (!a || a.error) return false;
    try {
      a.currentTime = 0;
    } catch (e) {}
    try {
      const p = a.play();
      if (p && p.catch)
        p.catch(() => {
          if (!muted) {
            try {
              SFX[name]();
            } catch (e) {}
          }
        });
    } catch (e) {
      return false;
    }
    return true;
  }

  // ---------- 배경음악: 상황별 3트랙 (로비 → 플레이 → 막판 피버) ----------
  //  topic 선곡: lobby=bgm_4_chill_lobby / play=bgm_5_quiz_funk / fever=bgm_3_battle_rush
  //  64kbps 경량 루프라 3곡을 다 받아도 1.2MB 수준이다.
  const BGM_V = "20261208a";
  const BGM_TRACK = {
    lobby: `assets/bgm-lobby.mp3?v=${BGM_V}`,
    play: `assets/bgm-play.mp3?v=${BGM_V}`,
    fever: `assets/bgm-fever.mp3?v=${BGM_V}`,
  };
  const BGM_VOL = 0.26; // 효과음이 묻히지 않는 배경음량
  const BGM_FADE = 420; // 장면 전환 페이드(ms)
  const bgmPool = {}; // scene -> HTMLAudioElement (한 번 만든 트랙은 재사용)
  let bgmScene = "none";
  let bgmOn = Store.get("bcw_bgm") !== "0"; // 🎵 로 끄면 기억한다 (기본 켜짐)
  let bgmArmed = false; // 첫 사용자 제스처 뒤에만 소리를 낸다 (iOS·WebView 자동재생 정책)

  function bgmEl(scene) {
    if (!scene || !BGM_TRACK[scene]) return null;
    let a = bgmPool[scene];
    if (a) return a;
    try {
      a = new Audio(BGM_TRACK[scene]);
      a.loop = true;
      a.preload = "auto";
      a.volume = 0;
      a.setAttribute("playsinline", "");
      a.addEventListener("error", () => {}); // 음원을 못 받아도 게임은 그대로 진행
      bgmPool[scene] = a;
    } catch (e) {
      return null;
    }
    return a;
  }

  // 한 엘리먼트의 볼륨을 부드럽게 옮긴다. 그 사이 새 요청이 오면 이전 요청은 스스로 멈춘다.
  function bgmFade(a, to, ms, done) {
    const token = (a._fadeToken = (a._fadeToken || 0) + 1);
    const from = a.volume;
    const now = () => (window.performance && performance.now ? performance.now() : Date.now());
    const t0 = now();
    const step = () => {
      if (a._fadeToken !== token) return;
      const k = ms <= 0 ? 1 : Math.min(1, (now() - t0) / ms);
      try {
        a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      } catch (e) {}
      if (k < 1) {
        if (window.requestAnimationFrame) requestAnimationFrame(step);
        else setTimeout(step, 50);
      } else if (done) done();
    };
    step();
  }

  function bgmCanPlay() {
    return bgmArmed && !muted && bgmOn && bgmScene !== "none" && !document.hidden;
  }

  // 현재 장면에 맞춰 재생/정지 (ms=0 이면 즉시)
  function bgmSync(ms) {
    const fade = ms === undefined ? BGM_FADE : ms;
    Object.keys(bgmPool).forEach((s) => {
      const a = bgmPool[s];
      if (bgmCanPlay() && s === bgmScene) return;
      if (a.paused) {
        try {
          a.pause();
        } catch (e) {}
        return;
      }
      bgmFade(a, 0, fade, () => {
        try {
          if (a.volume <= 0.001) a.pause();
        } catch (e) {}
      });
    });
    if (!bgmCanPlay()) return;
    const a = bgmEl(bgmScene);
    if (!a) return;
    if (a.paused) {
      try {
        a.volume = 0;
      } catch (e) {}
      const p = a.play();
      if (p && p.catch) p.catch(() => {}); // 자동재생 차단은 조용히 넘긴다
    }
    bgmFade(a, BGM_VOL, Math.max(fade, 260), null);
  }

  // scene: "lobby" | "play" | "fever" | "none"
  // 같은 장면이면 아무것도 하지 않고, 바뀔 때만 짧게 페이드하며 트랙을 갈아탄다.
  function setBgmScene(scene) {
    const next = BGM_TRACK[scene] ? scene : "none";
    if (next === bgmScene) return bgmScene;
    const wasNone = bgmScene === "none";
    bgmScene = next;
    // 피버 트랙은 막판에 쓰니 플레이 중에 미리 받아 둔다 (30초에 끊김 없게)
    if (next === "play") bgmEl("fever");
    // 첫 장면은 재생 중인 트랙이 없으니 바로 맞춘다
    bgmSync(wasNone ? 0 : BGM_FADE);
    return bgmScene;
  }

  // iOS·안드로이드 WebView: 첫 터치 계열 이벤트마다 오디오 잠금을 풀어 둔다.
  // (전화 수신 등으로 interrupted가 된 뒤 다시 열리는 경우도 있어 once로 걸지 않는다)
  ["pointerdown", "touchstart", "touchend", "click", "keydown"].forEach((ev) =>
    document.addEventListener(
      ev,
      () => {
        if (muted) return;
        unlock();
        preloadVoices();
        // 첫 제스처에서만 BGM 시동 (이후에는 장면 전환이 알아서 맞춘다)
        if (!bgmArmed) {
          bgmArmed = true;
          bgmSync(700);
        }
      },
      { capture: true, passive: true }
    )
  );

  // ---------- 모든 버튼·선택 요소의 클릭음 ----------
  // 화면마다 일일이 효과음을 달지 않고, 문서 전체에서 한 번만 잡아 "톡"을 울린다.
  // click(캡처)에서 잡고 한 틱 뒤에 재생하는 이유:
  //  같은 클릭으로 정답·오답·아이템·힌트 같은 효과음이 나면 그쪽 소리만 들리게 하려고.
  const TAP_SELECTOR = [
    "button",
    "[role=\"button\"]",
    ".mode-card",
    ".theme-chip",
    ".avatar-choice",
    ".clue-item",
    "#grid .cell",
    "#clueBanner",
    "#drawerHeader",
  ].join(",");
  let lastSfxAt = 0;
  const nowMs = () => (window.performance && performance.now ? performance.now() : Date.now());
  function markSfx() {
    lastSfxAt = nowMs();
  }

  document.addEventListener(
    "click",
    (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      const el = t.closest(TAP_SELECTOR);
      if (!el) return;
      if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
      if (el.dataset && el.dataset.sfx === "none") return; // 소리를 직접 내는 요소는 빼고 싶을 때
      const before = lastSfxAt;
      setTimeout(() => {
        // 이 클릭으로 다른 효과음이 이미 났으면 겹치지 않게 건너뛴다
        if (lastSfxAt !== before) return;
        Sound.play("tap");
      }, 0);
    },
    true
  );

  // 앱/탭이 백그라운드로 가면 BGM 정지, 돌아오면 (음소거·BGM 끔이 아니면) 재개
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) bgmSync(0);
    else bgmSync(500);
  });

  return {
    play(name) {
      if (muted || !SFX[name]) return;
      if (name !== "tap") markSfx();
      try {
        // 재생 직전에도 잠금을 확인한다 (백그라운드에서 돌아온 경우)
        unlock();
        // 승패는 아나운서 보이스 파일이 먼저, 실패하면 합성 팡파레
        if (VOICE_TRACK[name] && playVoice(name)) return;
        SFX[name]();
      } catch (e) {}
    },
    isMuted: () => muted,
    toggle() {
      muted = !muted;
      Store.set("bcw_muted", muted ? "1" : "0");
      if (muted) {
        bgmSync(180);
        stopVoices();
      } else {
        bgmArmed = true;
        bgmSync(400);
        this.play("select");
      }
      return muted;
    },
    // 배경음악만 따로 켜고 끄기 (효과음은 그대로)
    setBgmScene,
    isBgmOn: () => bgmOn,
    bgmScene: () => bgmScene,
    // ?debug=1 에서만 노출되는 상태 확인용
    debugBgm: () =>
      Object.keys(bgmPool).map((s) => ({
        scene: s,
        paused: bgmPool[s].paused,
        volume: Math.round(bgmPool[s].volume * 100) / 100,
        t: Math.round(bgmPool[s].currentTime * 10) / 10,
      })),
    toggleBgm() {
      bgmOn = !bgmOn;
      Store.set("bcw_bgm", bgmOn ? "1" : "0");
      if (bgmOn) bgmArmed = true;
      bgmSync(bgmOn ? 320 : 220);
      return bgmOn;
    },
  };
})();
