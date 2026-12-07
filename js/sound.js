// 효과음: 음원 파일 없이 Web Audio API로 직접 합성한다.
const Sound = (() => {
  let ctx = null;
  let muted = Store.get("bcw_muted") === "1";

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function tone(freq, dur, { type = "sine", vol = 0.12, delay = 0, slide = null } = {}) {
    const a = audio();
    if (!a) return;
    const t0 = a.currentTime + delay;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(a.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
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

  // iOS 등은 사용자 터치 안에서 오디오를 깨워야 소리가 난다.
  ["pointerdown", "keydown"].forEach((ev) =>
    document.addEventListener(ev, () => !muted && audio(), { once: true, capture: true })
  );

  return {
    play(name) {
      if (muted || !SFX[name]) return;
      try {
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
