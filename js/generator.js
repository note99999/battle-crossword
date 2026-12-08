// 랜덤 퍼즐 생성기
// wordbank.js의 주제별 단어장에서 단어를 골라 매번 새로운 가로세로 판을 짠다.
//
// - 같은 주제 + 같은 seed(숫자) + 같은 최근 단어 목록이면 항상 같은 판이 나온다.
//   온라인 대전은 방장이 만든 판(puzzle)을 통째로 보내므로 손님과 판이 어긋나지 않는다.
//   seed만 주고받는 곳에서도 recentWords를 빼면(선택 파라미터) 예전처럼 결정론이 유지된다.
// - 최근에 나온 단어(recentWords)를 넘기면 그 단어들은 무게를 아주 낮추고 점수에서 크게 깎아
//   다음 판에서는 잘 쓰이지 않게 한다 (판마다 단어가 겹치지 않도록).
// - 일반 가로세로 퍼즐 규칙을 지킨다:
//   단어끼리는 같은 글자에서만 겹치고, 겹치지 않는 칸은 옆 칸과 붙지 않는다
//   (붙어 있으면 판에 없는 가짜 단어처럼 보이기 때문).
const PUZZLE_SIZE = 7; // 판 크기 (7×7)
const PUZZLE_TARGET_WORDS = 11; // 한 판에 넣으려고 하는 단어 수
const PUZZLE_MIN_WORDS = 6; // 검사기(tools/check_puzzles.js)가 이보다 적은 판이 나오는지 확인한다
const PUZZLE_ATTEMPTS = 400; // 판을 몇 번 짜 보고 고를지 (최근 단어를 피하면 단어 수가 꽉 찬 판이 드물어서 넉넉히 짠다. 판 하나 0.15~0.2초)
const PUZZLE_MAX_EXTRA = 0; // 평소에는 다른 주제 단어를 섞지 않는다 (고른 주제 단어만으로 판을 짠다)
const PUZZLE_RESCUE_EXTRA = 4; // 그래도 단어가 PUZZLE_MIN_WORDS보다 적으면 그때만 다른 주제 단어를 최대 몇 개 빌릴지 (UI에 [다른 주제] 표시)
const PUZZLE_CANDIDATES = 12; // 마지막에 고를 상위 후보 수 (이 중에서 랜덤으로 하나)
const AVOID_WEIGHT = 0.04; // 최근에 나온 단어를 배치할 때 가중치 배수 (거의 안 놓이게)
const AVOID_PENALTY = 12; // 최근에 나온 단어 하나를 쓸 때마다 판 점수에서 깎는 점수
const RANDOM_THEME = "random";

// 시드를 받는 난수 (mulberry32)
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const newSeed = () => Math.floor(Math.random() * 2147483647);
const rngShuffle = (arr, rng) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};
const themeById = (id) => THEMES.find((t) => t.id === id);

// 판 한 번 짜기 (maxExtra: 이번 판에서 다른 주제 단어를 빌릴 수 있는 최대 개수,
//               avoid: 이번 판에서 피하고 싶은 단어 Set — 최근에 나온 단어)
function layoutOnce(entries, extras, size, rng, maxExtra = 0, avoid = null) {
  const grid = {}; // 칸 → { ch, h, v } (h/v: 그 방향 단어가 지나가는지)
  const at = (r, c) => grid[key(r, c)];
  const placed = [];
  const isAvoid = (w) => !!avoid && avoid.has(w);

  // 놓을 수 있으면 겹치는 칸 수를, 못 놓으면 -1을 돌려준다
  function fit(word, dir, r, c) {
    const dr = dir === "v" ? 1 : 0;
    const dc = dir === "h" ? 1 : 0;
    const er = r + dr * (word.length - 1);
    const ec = c + dc * (word.length - 1);
    if (r < 0 || c < 0 || er >= size || ec >= size) return -1;
    if (at(r - dr, c - dc) || at(er + dr, ec + dc)) return -1; // 앞뒤 칸은 비어 있어야 한다
    let cross = 0;
    for (let i = 0; i < word.length; i++) {
      const rr = r + dr * i;
      const cc = c + dc * i;
      const cell = at(rr, cc);
      if (cell) {
        if (cell.ch !== word[i] || cell[dir]) return -1;
        cross++;
      } else if (at(rr + dc, cc + dr) || at(rr - dc, cc - dr)) {
        return -1; // 겹치지 않는 칸 옆에 다른 글자가 붙으면 안 된다
      }
    }
    return cross;
  }

  function put(entry, dir, r, c) {
    const dr = dir === "v" ? 1 : 0;
    const dc = dir === "h" ? 1 : 0;
    for (let i = 0; i < entry.word.length; i++) {
      const k = key(r + dr * i, c + dc * i);
      grid[k] = grid[k] || { ch: entry.word[i], h: false, v: false };
      grid[k][dir] = true;
    }
    placed.push({ entry, dir, r, c });
  }

  const pool = rngShuffle([...entries], rng);
  // 첫 단어: 3~4글자 중 하나를 판 가운데쯤에 놓는다. 최근에 나온 단어는 되도록 피한다
  const first =
    pool.find((e) => !isAvoid(e.word) && e.word.length >= 3 && e.word.length <= 4) ||
    pool.find((e) => e.word.length >= 3 && e.word.length <= 4) ||
    pool[0];
  const fdir = rng() < 0.5 ? "h" : "v";
  const along = Math.floor(rng() * (size - first.word.length + 1));
  const across = 1 + Math.floor(rng() * (size - 2));
  put(first, fdir, fdir === "h" ? across : along, fdir === "h" ? along : across);

  const clash = (w) => placed.some((p) => p.entry.word.includes(w) || w.includes(p.entry.word));
  // 글자 → 그 글자가 놓인 칸들. 새 단어는 이미 놓인 글자와 겹쳐야 하니 이 칸들만 따져 보면 된다
  const byChar = {};
  const indexCells = () => {
    for (const k in byChar) delete byChar[k];
    for (const k in grid) (byChar[grid[k].ch] = byChar[grid[k].ch] || []).push(parseKey(k));
  };
  function collect(list) {
    indexCells();
    const options = [];
    for (const e of list) {
      if (clash(e.word)) continue; // 같은 단어나, 다른 단어 안에 통째로 들어 있는 단어는 뺀다
      const seen = new Set();
      for (let i = 0; i < e.word.length; i++) {
        for (const [r0, c0] of byChar[e.word[i]] || []) {
          for (const dir of ["h", "v"]) {
            const r = dir === "v" ? r0 - i : r0;
            const c = dir === "h" ? c0 - i : c0;
            const id = dir + r + "_" + c;
            if (seen.has(id)) continue;
            seen.add(id);
            const cross = fit(e.word, dir, r, c);
            if (cross > 0) options.push({ e, dir, r, c, cross });
          }
        }
      }
    }
    return options;
  }

  let extraUsed = 0;
  while (placed.length < PUZZLE_TARGET_WORDS) {
    let options = collect(pool);
    let extra = false;
    // 주제 단어로는 더 이을 데가 없으면 다른 주제 단어를 조금 빌려 온다
    if (!options.length && extraUsed < maxExtra && extras.length) {
      options = collect(extras);
      extra = true;
    }
    if (!options.length) break;
    // 겹치는 칸이 많은 단어를 조금 더 자주 고르되, 예전처럼 겹침에 몰아주지는 않는다.
    // 최근에 나온 단어는 같은 조건이면 거의 뽑히지 않게 무게를 아주 낮춘다
    const weight = (o) => {
      const base = 1 + o.cross * 0.5;
      return isAvoid(o.e.word) ? base * AVOID_WEIGHT : base;
    };
    const total = options.reduce((s, o) => s + weight(o), 0);
    let pick = rng() * total;
    const o = options.find((x) => (pick -= weight(x)) < 0) || options[options.length - 1];
    put(o.e, o.dir, o.r, o.c);
    if (extra) extraUsed++;
  }

  const cells = Object.keys(grid).length;
  const crosses = Object.values(grid).filter((g) => g.h && g.v).length;
  const avoidUsed = placed.filter((p) => isAvoid(p.entry.word)).length;
  // 주제 단어가 많을수록 좋은 판. 최근에 나온 단어를 쓴 판은 크게 깎인다
  return {
    placed,
    avoidUsed,
    score: placed.length * 10 + crosses * 3 + cells - extraUsed * 6 - avoidUsed * AVOID_PENALTY,
  };
}

// 주제 id(또는 "random")와 seed로 퍼즐 하나를 만든다
// recentWords: 최근에 나온 단어들. 배열/Set을 주면 그 판에 바로 쓰고,
//              함수((themeId) => 배열)를 주면 "random"으로 주제가 정해진 뒤 그 주제의 목록을 받아 쓴다.
//              생략하면(null) 예전과 똑같이 최근 목록 없이 짠다.
function generatePuzzle(themeId, seed = newSeed(), recentWords = null) {
  const rng = makeRng(seed);
  const theme = themeId === RANDOM_THEME || !themeById(themeId) ? THEMES[Math.floor(rng() * THEMES.length)] : themeById(themeId);
  const recent = typeof recentWords === "function" ? recentWords(theme.id) : recentWords;
  const avoid = new Set(recent ? [...recent] : []);
  // 단어장 한 줄: ["단어", "뜻풀이1", "뜻풀이2", ...] → 판을 짤 때 뜻풀이 하나를 랜덤으로 고른다
  const entries = theme.words.map(([word, ...clues]) => ({ word, clues }));
  // 빌려 올 수 있는 다른 주제 단어 (주제 단어와 같은 단어는 뺀다).
  // 평소에는 쓰지 않고, 주제 단어만으로 최소 개수를 못 채울 때만 구제용으로 쓴다.
  const own = new Set(theme.words.map(([w]) => w));
  const extras = rngShuffle(
    THEMES.filter((t) => t !== theme).flatMap((t) =>
      t.words.filter(([w]) => !own.has(w)).map(([word, ...clues]) => ({ word, clues, extra: true, fromTheme: t.name }))
    ),
    rng
  ).slice(0, 250);

  const results = [];
  for (let round = 0; round < 2; round++) {
    const maxExtra = round === 0 ? PUZZLE_MAX_EXTRA : PUZZLE_RESCUE_EXTRA;
    // 1차에서 이미 최소 단어 수를 넘겼으면 다른 주제 단어는 쓰지 않는다
    if (round === 1 && (!results.length || results.some((r) => r.placed.length >= PUZZLE_MIN_WORDS) || !PUZZLE_RESCUE_EXTRA)) break;
    let full = 0;
    for (let i = 0; i < PUZZLE_ATTEMPTS; i++) {
      const res = layoutOnce(entries, extras, PUZZLE_SIZE, rng, maxExtra, avoid);
      results.push(res);
      if (res.placed.length >= PUZZLE_TARGET_WORDS) full++;
      // 목표 단어 수를 채운 판이 충분히 모이면 더 짜 보지 않는다 (후보 고르기에는 이만하면 넉넉하다)
      if (full >= 10 && i >= 59) break;
    }
  }

  // 1등 하나만 고르면 매번 판이 비슷해지므로, 단어 수가 가장 많은 판들 중에서
  // 최근 단어를 가장 적게 쓴 것들을 추려 상위 후보를 랜덤으로 고른다
  // (단어 수 1개 차이까지 후보에 넣으면 평균이 10.2개로 떨어져서, 가장 많은 단어 수인 판만 후보로 둔다)
  const bestLen = results.reduce((m, r) => Math.max(m, r.placed.length), 0);
  let candidates = results.filter((r) => r.placed.length === bestLen);
  const minAvoid = candidates.reduce((m, r) => Math.min(m, r.avoidUsed), Infinity);
  candidates = candidates.filter((r) => r.avoidUsed === minAvoid);
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, PUZZLE_CANDIDATES);
  const best = top[Math.floor(rng() * top.length)];

  // 판 가운데로 옮긴다
  let minR = PUZZLE_SIZE, maxR = 0, minC = PUZZLE_SIZE, maxC = 0;
  for (const p of best.placed) {
    const len = p.entry.word.length - 1;
    minR = Math.min(minR, p.r);
    minC = Math.min(minC, p.c);
    maxR = Math.max(maxR, p.r + (p.dir === "v" ? len : 0));
    maxC = Math.max(maxC, p.c + (p.dir === "h" ? len : 0));
  }
  const offR = Math.floor((PUZZLE_SIZE - (maxR - minR + 1)) / 2) - minR;
  const offC = Math.floor((PUZZLE_SIZE - (maxC - minC + 1)) / 2) - minC;

  return {
    id: `${theme.id}-${seed}`,
    themeId: theme.id,
    name: theme.name,
    emoji: theme.emoji,
    seed,
    size: PUZZLE_SIZE,
    mixed: best.placed.some((p) => p.entry.extra),
    words: best.placed.map((p) => ({
      word: p.entry.word,
      dir: p.dir,
      r: p.r + offR,
      c: p.c + offC,
      // 뜻풀이가 여러 개면 하나를 고른다 (같은 seed면 같은 뜻풀이 → 판 결정론 유지)
      clue: p.entry.clues[Math.floor(rng() * p.entry.clues.length)],
      ...(p.entry.extra ? { extra: true, fromTheme: p.entry.fromTheme } : {}),
    })),
  };
}
