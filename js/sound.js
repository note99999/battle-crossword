// 효과음: 음원 파일 없이 Web Audio API로 직접 합성한다.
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

  const SFX = {
    tap: () => tone(880, 0.06, { type: "triangle", vol: 0.08 }),
    select: () => tone(660, 0.04, { vol: 0.05 }),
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

  // iOS·안드로이드 WebView: 첫 터치 계열 이벤트마다 오디오 잠금을 풀어 둔다.
  // (전화 수신 등으로 interrupted가 된 뒤 다시 열리는 경우도 있어 once로 걸지 않는다)
  ["pointerdown", "touchstart", "touchend", "click", "keydown"].forEach((ev) =>
    document.addEventListener(
      ev,
      () => {
        if (muted) return;
        unlock();
      },
      { capture: true, passive: true }
    )
  );

  return {
    play(name) {
      if (muted || !SFX[name]) return;
      try {
        // 재생 직전에도 잠금을 확인한다 (백그라운드에서 돌아온 경우)
        unlock();
        SFX[name]();
      } catch (e) {}
    },
    isMuted: () => muted,
    toggle() {
      muted = !muted;
      Store.set("bcw_muted", muted ? "1" : "0");
      if (!muted) this.play("select");
      return muted;
    },
  };
})();
