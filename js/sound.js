// 효과음: 음원 파일 없이 Web Audio API로 직접 합성한다.
// 배경음악: 상황별(lobby·play·fever) 경량 MP3 3트랙을 HTMLAudioElement로 재생한다.
const Sound = (() => {
  let ctx = null;
  let master = null; // 전체 볼륨 + 클리핑 방지 컴프레서
  let muted = Store.get("bcw_muted") === "1";
  let silentPlayed = false; // iOS 잠금 해제용 무음 1샘플을 이미 재생했는지

  // ---------- 볼륨 (0~1, 기기에 기억) ----------
  //  효과음과 배경음악을 따로 조절한다. 저장값이 없거나 깨졌으면 100%.
  function savedVol(key) {
    const raw = Store.get(key);
    if (raw === null || raw === "") return 1;
    const n = Number(raw);
    if (!isFinite(n)) return 1;
    return Math.min(1, Math.max(0, n));
  }
  let sfxVol = savedVol("bcw_sfx_vol");
  let bgmVol = savedVol("bcw_bgm_vol");

  // 모바일 스피커에서도 들리도록 전체 게인을 올린다 (컴프레서가 과한 피크를 눌러 준다)
  //  폰 스피커는 작은 소리를 거의 못 내서, 1.9로는 정답음·버튼음이 BGM에 묻혔다.
  //  3.1까지 올리고 컴프레서 임계값을 -2dB로 조여 피크만 눌러 둔다.
  const VOL_BOOST = 3.1;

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
    //  임계값을 0dB 가까이 둔다. -12dB로 두면 정답 차임처럼 큰 소리도 뭉개져서
    //  버튼 클릭음·정답음·팡파레가 다 비슷한 크기로 들렸다 (BGM은 이 체인을 거치지 않아 더 묻혔다).
    master = ctx.createGain();
    master.gain.value = VOL_BOOST * sfxVol;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -2;
    comp.knee.value = 4;
    comp.ratio.value = 6;
    comp.attack.value = 0.002;
    comp.release.value = 0.18;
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

  // 맑은 벨 한 음: 사인 기본음 + 2배·3배 배음. 마림바/딩동 벨처럼 톡 튀었다가 지수로 사라진다.
  // 배음을 많이 넣으면 지저분해져서 세 개만 쓰고, 세기는 bright로 조절한다.
  function bell(freq, dur, { vol = 0.2, delay = 0, bright = 1 } = {}) {
    withRunningCtx((a) => {
      const t0 = a.currentTime + delay;
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.006); // 6ms 어택
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); // 지수 감쇠
      g.connect(master);
      [
        [1, "sine", 1],
        [2, "sine", 0.4 * bright],
        [3.01, "triangle", 0.16 * bright],
      ].forEach(([m, type, k]) => {
        const o = a.createOscillator();
        const og = a.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq * m, t0);
        og.gain.value = k;
        o.connect(og).connect(g);
        o.start(t0);
        o.stop(t0 + dur + 0.02);
      });
    });
  }
  const bellSeq = (notes, gap, opts) =>
    notes.forEach((f, i) => bell(f, opts.dur, { ...opts, delay: (opts.delay || 0) + i * gap }));

  // 짧고 쫀득한 클릭음: 아주 짧은 노이즈 "딱" + 680→360Hz로 떨어지는 몸통 (총 0.05초)
  //  버튼음은 화면을 누를 때마다 나지만, 폰 스피커에서 "안 들린다"는 지적이 있어
  //  0.094 → 0.24로 올리고 몸통 대역도 폰 스피커가 잘 내는 600~400Hz 쪽으로 옮겼다.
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
      ng.gain.value = 0.2;
      src.connect(bp).connect(ng).connect(master);
      src.start(t0);
      // 2) 몸통: 살짝 올라갔다 빠르게 떨어지는 톤 (우드블록 느낌) — 680→360Hz
      const osc = a.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(680, t0);
      osc.frequency.exponentialRampToValueAtTime(360, t0 + 0.045);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.24, t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
      osc.connect(g).connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.06);
    });
  }

  const SFX = {
    tap: tapPop,
    select: tapPop, // 버튼 선택음도 같은 "톡" — 화면 어디를 눌러도 같은 느낌이 나게 한다

    erase: () => tone(330, 0.08, { type: "triangle", vol: 0.12, slide: 200 }),
    // 정답: 맞춘 순간 묵직하고 찰진 타격음("퍽-탁!") + 곧바로 맑은 벨(C6-E6-G6)
    correct: () => {
      withRunningCtx((a) => {
        const t0 = a.currentTime;
        // 1) 펀치 임팩트 (260Hz -> 95Hz 급강하)
        //    예전 185→48Hz는 폰 스피커가 재생하지 못하는 저역이라 "퍽" 소리가 사라졌다.
        const osc = a.createOscillator();
        const og = a.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(260, t0);
        osc.frequency.exponentialRampToValueAtTime(95, t0 + 0.095);
        og.gain.setValueAtTime(0.0001, t0);
        og.gain.exponentialRampToValueAtTime(0.36, t0 + 0.004);
        og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
        osc.connect(og).connect(master);
        osc.start(t0);
        osc.stop(t0 + 0.12);

        // 2) 날카로운 타격 어택 스냅 (대역통과 노이즈)
        const nLen = Math.floor(a.sampleRate * 0.032);
        const nBuf = a.createBuffer(1, nLen, a.sampleRate);
        const ch = nBuf.getChannelData(0);
        for (let i = 0; i < nLen; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (nLen * 0.25));
        const ns = a.createBufferSource();
        ns.buffer = nBuf;
        const bp = a.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 1800;
        bp.Q.value = 1.6;
        const ng = a.createGain();
        ng.gain.value = 0.36;
        ns.connect(bp).connect(ng).connect(master);
        ns.start(t0);
      });
      bellSeq([1046.5, 1318.5, 1568], 0.07, { dur: 0.34, vol: 0.38, delay: 0.018 });
      bell(2093, 0.45, { vol: 0.12, delay: 0.2, bright: 0.3 });
    },
    wrong: () => {
      // 낮은 톱니만으로는 폰 스피커에서 웅웅거리기만 해서, 중역 사각파를 살짝 얹어 "삐-뿅"을 또렷하게
      tone(180, 0.18, { type: "sawtooth", vol: 0.09 });
      tone(300, 0.16, { type: "square", vol: 0.035 });
      tone(140, 0.22, { type: "sawtooth", vol: 0.09, delay: 0.09 });
      tone(240, 0.2, { type: "square", vol: 0.03, delay: 0.09 });
    },
    hint: () => tone(1046, 0.14, { vol: 0.16, slide: 1568 }),
    item: () => seq([784, 988, 1319], 0.06, { dur: 0.13, type: "triangle", vol: 0.17 }),
    attack: () => {
      tone(440, 0.12, { type: "triangle", vol: 0.2, slide: 980 });
      tone(980, 0.09, { type: "sine", vol: 0.15, delay: 0.06, slide: 1320 });
    },
    ink: () => {
      tone(240, 0.32, { type: "sawtooth", vol: 0.08, slide: 90 });
      tone(150, 0.26, { type: "sine", vol: 0.08, delay: 0.1, slide: 70 });
    },
    freeze: () => {
      tone(1568, 0.1, { type: "sine", vol: 0.12 });
      tone(2093, 0.16, { type: "sine", vol: 0.1, delay: 0.07 });
      tone(1046, 0.2, { type: "sine", vol: 0.08, delay: 0.16 });
    },
    // 콤보: 정답 벨(90ms 뒤) 위로 얹히는 짧은 고음 반짝임 — 정답음보다 작고 짧게
    combo: () => bellSeq([1568, 1976, 2637], 0.05, { dur: 0.16, vol: 0.2, bright: 0.8 }),
    clear: () => {
      // CLEAR! 팡파레: 정답 벨과 같은 음색으로 한 옥타브씩 올라가고, 마지막에 화음으로 받친다
      bellSeq([784, 1046.5, 1318.5, 1568], 0.085, { dur: 0.3, vol: 0.26 });
      bellSeq([1318.5, 1568, 2093], 0.085, { dur: 0.42, vol: 0.2, delay: 0.36 });
      bell(1046.5, 0.6, { vol: 0.15, delay: 0.36 });
      bell(1318.5, 0.6, { vol: 0.12, delay: 0.36 });
      bell(2093, 0.5, { vol: 0.08, delay: 0.78 });
    },
    rankUp: () => seq([659, 784, 988, 1319, 1568], 0.075, { dur: 0.16, type: "triangle", vol: 0.16 }),
    opponent: () => seq([466, 349], 0.08, { dur: 0.12, type: "square", vol: 0.07 }),
    ally: () => seq([587, 880], 0.07, { dur: 0.12, type: "triangle", vol: 0.16 }),
    count: () => tone(587, 0.14, { type: "square", vol: 0.1 }),
    go: () => tone(1175, 0.35, { type: "square", vol: 0.12 }),
    tick: () => tone(1320, 0.03, { type: "square", vol: 0.06 }),
    win: () => seq([523, 659, 784, 1046, 784, 1046], 0.11, { dur: 0.22, type: "triangle", vol: 0.2 }),
    lose: () => seq([392, 349, 311, 262], 0.16, { dur: 0.26, type: "triangle", vol: 0.18 }),
    draw: () => seq([523, 523, 659], 0.14, { dur: 0.18, type: "triangle", vol: 0.18 }),
  };

  // ---------- 승패 보이스 (mp3) ----------
  //  "You win!" / "You lose." / "Draw!" 아기·미니미 캐릭터 보이스(ffmpeg rubberband +7반음·포먼트 상향)에
  //  짧은 팡파레를 미리 섞어 둔 초경량 파일
  //  (tools/make_sfx.py 로 만든다). 음원을 못 받으면 위의 합성 팡파레로 대신한다.
  const VOICE_V = "20261208i";
  const VOICE_TRACK = {
    win: `assets/sfx-win.mp3?v=${VOICE_V}`,
    lose: `assets/sfx-lose.mp3?v=${VOICE_V}`,
    draw: `assets/sfx-draw.mp3?v=${VOICE_V}`,
  };
  const VOICE_VOL = 0.9;
  const voicePool = {};
  // 보이스 파일도 효과음 볼륨을 따른다 (0이면 들리지 않게)
  const voiceLevel = () => VOICE_VOL * sfxVol;
  function applyVoiceVol() {
    Object.keys(voicePool).forEach((n) => {
      try {
        voicePool[n].volume = voiceLevel();
      } catch (e) {}
    });
  }
  let voicesPreloaded = false;

  function voiceEl(name) {
    if (!VOICE_TRACK[name]) return null;
    let a = voicePool[name];
    if (a) return a;
    try {
      a = new Audio();
      a.preload = "auto";
      a.volume = voiceLevel();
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
  //  원음: OpenGameArt.org CC0 1.0 아케이드 칩튠 — lobby=「Stage 1」, fever=「Boss Fight」
  //        (4 Chiptunes (Adventure)) / play=「Level 1」(5 Chiptunes (Action)) · 모두 Juhani Junkala
  //  tools/make_bgm.py 로 마디 배수 구간 + 1.2초 크로스페이드 루프 + -16.4 LUFS 로 다듬었다.
  //  112kbps 루프라 3곡을 다 받아도 2.0MB 수준이다. 출처·라이선스는 docs/AUDIO_LICENSES.md
  const BGM_V = "20261208h";
  const BGM_TRACK = {
    lobby: `assets/bgm-lobby.mp3?v=${BGM_V}`,
    play: `assets/bgm-play.mp3?v=${BGM_V}`,
    fever: `assets/bgm-fever.mp3?v=${BGM_V}`,
  };
  const BGM_VOL = 0.22; // 효과음이 묻히지 않는 배경음량
  // 실제로 트랙에 거는 음량 = 기본값 × 사용자가 고른 볼륨(0~1)
  const bgmLevel = () => BGM_VOL * bgmVol;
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
    bgmFade(a, bgmLevel(), Math.max(fade, 260), null);
  }

  // ---------- 정답 차임이 울릴 때 BGM 살짝 비켜 주기 ----------
  //  음악이 0.2초만 숨을 죽이면 효과음이 훨씬 또렛하게 들린다 (아케이드 게임들이 쓰는 방식).
  let duckTimer = null;
  function duckBgm(ms, depth) {
    if (!bgmCanPlay()) return;
    const scene = bgmScene;
    const a = bgmEl(scene);
    if (!a || a.paused) return;
    bgmFade(a, bgmLevel() * (depth || 0.5), 40);
    clearTimeout(duckTimer);
    duckTimer = setTimeout(() => {
      // 그 사이 장면이 바뀌었으면 예전 트랙을 다시 올리지 않는다
      if (!bgmCanPlay() || bgmScene !== scene || bgmEl(bgmScene) !== a) return;
      bgmFade(a, bgmLevel(), 320);
    }, ms || 240);
  }

  // ---------- 진동(햅틱) ----------
  //  웹: 안드로이드 크롬의 navigator.vibrate 만 동작한다 (iOS 사파리는 애플 정책상 막혀 있다).
  //  앱(Capacitor): @capacitor/haptics 가 있으면 아이폰 앱에서도 네이티브 햅틱이 온다.
  //  값은 ms. capHaptics가 가장 긴 값을 보고 세기를 정한다 (90ms 이상 = HEAVY).
  //  정답·클리어는 "묵직하게 두 번" — 폰이 주머니에 있어도 느껴지게 110ms까지 올렸다.
  const HAPTIC = {
    correct: [70, 35, 110],
    wrong: 70,
    combo: [18, 20, 32],
    clear: [80, 40, 130],
    hint: 28,
    item: [25, 20, 40],
    attack: [32, 18, 52],
    ink: [30, 20, 55],
    freeze: 110,
    win: [28, 22, 60],
  };

  function capHaptics(pattern) {
    try {
      const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
      if (!H || typeof H.impact !== "function") return false;
      const list = Array.isArray(pattern) ? pattern.filter((n) => typeof n === "number") : [pattern];
      const peak = list.length ? Math.max.apply(null, list) : 0;
      const style = peak >= 90 ? "HEAVY" : peak >= 45 ? "MEDIUM" : "LIGHT";
      let r;
      try {
        r = H.impact({ style });
      } catch (e) {
        return false;
      }
      if (r && r.catch) r.catch(() => {});
      // 여러 번 울리는 패턴(콤보·클리어)은 한 번 더 가볍게 — 너무 잦으면 어지럽다
      if (list.length > 1) {
        setTimeout(() => {
          try {
            const r2 = H.impact({ style: "LIGHT" });
            if (r2 && r2.catch) r2.catch(() => {});
          } catch (e) {}
        }, 110);
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  // 숫자(ms) 또는 HAPTIC 이름("correct" 등)을 받는다. 음소거와는 무관하게 동작한다 (진동은 소리가 아니다)
  function vibrate(pattern) {
    const p = typeof pattern === "string" ? HAPTIC[pattern] : pattern;
    if (p === undefined || p === null) return;
    // 앱에서는 네이티브 햅틱만 쓴다 (안드로이드 WebView에서 두 번 울리지 않게)
    if (capHaptics(p)) return;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(p);
    } catch (e) {}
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
        // 정답·콤보·클리어 순간만 BGM을 짧게 눌러 준다
        if (name === "correct") duckBgm(210, 0.5);
        else if (name === "combo") duckBgm(150, 0.6);
        else if (name === "clear") duckBgm(520, 0.5);
        // 승패는 보이스 파일(아기·미니미 톤)이 먼저, 실패하면 합성 팡파레
        if (VOICE_TRACK[name] && playVoice(name)) return;
        SFX[name]();
      } catch (e) {}
    },
    // 진동: 숫자(ms)·패턴·이름("correct"·"combo"·"clear") 모두 받는다
    vibrate,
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
    // ---------- 볼륨 조절 (0~1) ----------
    getSfxVol: () => sfxVol,
    getBgmVol: () => bgmVol,
    setSfxVol(v) {
      const n = Number(v);
      if (!isFinite(n)) return sfxVol;
      sfxVol = Math.min(1, Math.max(0, n));
      Store.set("bcw_sfx_vol", sfxVol);
      // 이미 만들어진 오디오 그래프·보이스 파일에도 바로 적용
      try {
        if (master) master.gain.value = VOL_BOOST * sfxVol;
      } catch (e) {}
      applyVoiceVol();
      return sfxVol;
    },
    setBgmVol(v) {
      const n = Number(v);
      if (!isFinite(n)) return bgmVol;
      bgmVol = Math.min(1, Math.max(0, n));
      Store.set("bcw_bgm_vol", bgmVol);
      // 재생 중이면 지금 음량을 새 값으로 옮긴다 (0이면 멈춘다)
      const a = bgmEl(bgmScene);
      if (a && !a.paused) bgmFade(a, bgmCanPlay() ? bgmLevel() : 0, 90, null);
      return bgmVol;
    },
    // 소리 전체 켜기/끄기 (볼륨은 그대로 두고 저장)
    setMuted(on) {
      const next = !!on;
      if (next === muted) return muted;
      return this.toggle();
    },
    // 배경음악 켜기/끄기 (효과음은 그대로)
    setBgmOn(on) {
      const next = !!on;
      bgmOn = next;
      Store.set("bcw_bgm", bgmOn ? "1" : "0");
      if (bgmOn) bgmArmed = true;
      bgmSync(bgmOn ? 320 : 220);
      return bgmOn;
    },
    // ?debug=1 에서만 노출되는 상태 확인용
    debugBgm: () =>
      Object.keys(bgmPool).map((s) => ({
        scene: s,
        paused: bgmPool[s].paused,
        volume: Math.round(bgmPool[s].volume * 100) / 100,
        t: Math.round(bgmPool[s].currentTime * 10) / 10,
      })),
    toggleBgm() {
      return this.setBgmOn(!bgmOn);
    },
  };
})();
