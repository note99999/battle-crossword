// 단어장 + 랜덤 퍼즐 생성기 검사기
// 사용법: node tools/check_puzzles.js   (게임 폴더에서 실행, Node.js 필요)
//         node tools/check_puzzles.js 1000   (주제마다 판을 1000개씩 짜 본다. 기본 100)
//
// 확인하는 것
// - 단어장: 한글만 썼는지, 글자 수(2~5), 같은 주제 안 중복, 단어마다 뜻풀이 3개인지, 뜻풀이에 정답이 들어 있는지,
//           뜻풀이에 정답 글자가 모두 흩어져 들어 있는지 (예: 탈춤 = 탈을 쓰고 추는 춤)
// - 생성기: 판 밖으로 나가는 단어, 겹치는 칸 글자 충돌, 판에 없는 가짜 단어처럼 붙은 칸,
//           단어 수가 너무 적은 판, 같은 seed면 같은 판이 나오는지
// - 주제마다 판 하나를 미리 보여준다
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const runs = Number(process.argv[2]) || 100;
const CLUES_PER_WORD = 3; // 단어장 한 줄 = ["단어", 뜻풀이1, 뜻풀이2, 뜻풀이3]
const warnings = [];
const ctx = { console: { warn: (m) => warnings.push(m), log: console.log }, Math, JSON };
vm.createContext(ctx);
for (const f of ["js/wordbank.js", "js/board.js", "js/generator.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
}
const THEMES = vm.runInContext("THEMES", ctx);
const generatePuzzle = vm.runInContext("generatePuzzle", ctx);
const Board = vm.runInContext("Board", ctx);
const MIN_WORDS = vm.runInContext("PUZZLE_MIN_WORDS", ctx);

const problems = [];
const notes = [];

// ---- 단어장 ----
const themeIds = new Set();
for (const t of THEMES) {
  if (themeIds.has(t.id)) problems.push(`주제 id가 겹침: ${t.id}`);
  themeIds.add(t.id);
  const seen = new Set();
  for (const entry of t.words) {
    const [word, ...clues] = entry;
    const where = `[${t.id}] ${word}`;
    if (!/^[가-힣]{2,5}$/.test(word)) problems.push(`${where}: 한글 2~5글자가 아님`);
    if (seen.has(word)) problems.push(`${where}: 중복`);
    seen.add(word);
    if (clues.length !== CLUES_PER_WORD) problems.push(`${where}: 뜻풀이가 ${clues.length}개 (${CLUES_PER_WORD}개여야 함)`);
    if (new Set(clues).size !== clues.length) problems.push(`${where}: 같은 뜻풀이가 두 번 있음`);
    clues.forEach((clue, i) => {
      const at = clues.length > 1 ? `${where} (뜻풀이 ${i + 1})` : where;
      if (typeof clue !== "string" || clue.length < 6) problems.push(`${at}: 뜻풀이가 없거나 너무 짧음`);
      else if (clue.includes(word)) problems.push(`${at}: 뜻풀이에 정답이 들어 있음`);
      // '탈춤 = 탈을 쓰고 추는 춤'처럼 정답 글자를 하나씩 풀어 쓴 뜻풀이 (같은 글자만 반복되는 단어는 제외)
      else if (new Set(word).size > 1 && [...word].every((ch) => clue.includes(ch))) problems.push(`${at}: 뜻풀이에 정답 글자가 모두 흩어져 들어 있음`);
      else if (word.length >= 3 && clue.includes(word.slice(0, 2))) notes.push(`${at}: 뜻풀이에 앞 두 글자 '${word.slice(0, 2)}'가 들어 있음`);
    });
  }
}

// ---- 생성기 ----
function checkPuzzle(p) {
  const out = [];
  const before = warnings.length;
  const b = new Board(p);
  if (warnings.length > before) out.push(...warnings.splice(before));
  for (const w of b.words) {
    for (const k of w.cells) {
      const [r, c] = k.split("_").map(Number);
      if (r < 0 || c < 0 || r >= p.size || c >= p.size) out.push(`판 밖으로 나감: ${w.word}`);
    }
  }
  // 옆으로 붙은 두 칸은 반드시 같은 단어 안에 있어야 한다
  for (let r = 0; r < p.size; r++) {
    for (let c = 0; c < p.size; c++) {
      const k = `${r}_${c}`;
      if (!b.isLetter(k)) continue;
      for (const [dr, dc, dir] of [[0, 1, "h"], [1, 0, "v"]]) {
        const n = `${r + dr}_${c + dc}`;
        if (b.isLetter(n) && !b.wordsAt(k).some((w) => w.dir === dir && w.cells.includes(n))) {
          out.push(`가짜 단어처럼 붙은 칸: ${k}-${n}`);
        }
      }
    }
  }
  if (b.words.length < MIN_WORDS) out.push(`단어가 ${b.words.length}개뿐`);
  return out;
}

const stats = [];
for (const t of THEMES) {
  let min = Infinity, max = 0, sum = 0;
  const bad = new Map();
  for (let seed = 1; seed <= runs; seed++) {
    const p = generatePuzzle(t.id, seed);
    const n = p.words.length;
    min = Math.min(min, n);
    max = Math.max(max, n);
    sum += n;
    for (const m of checkPuzzle(p)) bad.set(m, (bad.get(m) || 0) + 1);
  }
  const again = JSON.stringify(generatePuzzle(t.id, 42)) === JSON.stringify(generatePuzzle(t.id, 42));
  if (!again) problems.push(`[${t.id}] 같은 seed인데 다른 판이 나옴`);
  for (const [m, cnt] of bad) problems.push(`[${t.id}] ${m} (${cnt}번)`);
  stats.push({ t, min, max, avg: (sum / runs).toFixed(1) });
}

// ---- 출력 ----
for (const { t, min, max, avg } of stats) {
  const p = generatePuzzle(t.id, 7);
  const b = new Board(p);
  console.log(`\n${t.emoji} [${t.id}] ${t.name} · 단어장 ${t.words.length}개 · 한 판 단어 수 평균 ${avg} (최소 ${min}, 최대 ${max})`);
  for (let r = 0; r < b.size; r++) {
    let row = "";
    for (let c = 0; c < b.size; c++) row += b.solution[`${r}_${c}`] || "■";
    console.log("  " + row);
  }
}
if (notes.length) {
  console.log(`\n참고 (실패 아님, 뜻풀이가 정답을 너무 드러내는지 한번 볼 것) ${notes.length}개`);
  notes.forEach((m) => console.log("  · " + m));
}
problems.forEach((m) => console.log("⚠️ " + m));
console.log(problems.length ? `\n문제 ${problems.length}개 발견` : `\n✅ 문제 없음 (주제 ${THEMES.length}개, 주제마다 판 ${runs}개씩 검사)`);
process.exit(problems.length ? 1 : 0);
