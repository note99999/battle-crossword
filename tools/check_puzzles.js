// 퍼즐 데이터 검사기
// 사용법: node tools/check_puzzles.js   (게임 폴더에서 실행, Node.js 필요)
//
// 확인하는 것
// - 겹치는 칸끼리 글자가 맞는지
// - 판 밖으로 나가는 단어가 없는지 (음수 좌표 포함), dir·r·c 값이 올바른지
// - 같은 방향 단어끼리 칸을 같이 쓰지 않는지
// - 시작부터 저절로 다 보이는 단어가 없는지
// - 판 모양과 번호 미리보기
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const warnings = [];
const ctx = { console: { warn: (m) => warnings.push(m), log: console.log } };
vm.createContext(ctx);
for (const f of ["js/puzzles.js", "js/board.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
}

const result = vm.runInContext(`
  const report = [];
  const ids = new Set();
  for (const p of PUZZLES) {
    const problems = [];
    if (ids.has(p.id)) problems.push("id가 겹침: " + p.id);
    ids.add(p.id);
    if (!Number.isInteger(p.size) || p.size < 1) problems.push("size가 1 이상의 정수가 아님: " + p.size);
    // 값이 잘못된 단어는 따로 알리고, 나머지 단어만으로 판을 만들어 검사를 이어 간다
    const usable = [];
    for (const w of p.words) {
      const label = typeof w.word === "string" && w.word ? w.word : JSON.stringify(w);
      if (typeof w.word !== "string" || !w.word) problems.push("word가 비어 있음: " + label);
      else if (w.dir !== "h" && w.dir !== "v") problems.push('dir은 "h" 또는 "v"여야 함: ' + label);
      else if (!Number.isInteger(w.r) || !Number.isInteger(w.c)) problems.push("r, c는 정수여야 함: " + label);
      else usable.push(w);
    }
    const b = new Board({ ...p, words: usable });
    for (const w of b.words) {
      const outside = w.cells.some((k) => {
        const [r, c] = parseKey(k);
        return r < 0 || c < 0 || r >= p.size || c >= p.size;
      });
      if (outside) problems.push("판 밖으로 나감: " + w.word);
    }
    // 같은 방향 단어 둘이 한 칸을 같이 쓰면 게임에서 둘을 구별해 고를 수 없다
    const clash = new Set();
    for (const k of Object.keys(b.cellWords)) {
      for (const dir of ["h", "v"]) {
        const same = b.cellWords[k].filter((w) => w.dir === dir);
        if (same.length > 1) clash.add(same.map((w) => w.word).sort().join(" / "));
      }
    }
    clash.forEach((m) => problems.push("같은 방향으로 겹침: " + m));
    const auto = b.revealCovered(null).map((w) => w.word);
    if (auto.length) problems.push("시작부터 다 보이는 단어: " + auto.join(", "));
    const rows = [];
    for (let r = 0; r < b.size; r++) {
      let row = "";
      for (let c = 0; c < b.size; c++) row += b.solution[key(r, c)] || "■";
      rows.push("  " + row);
    }
    const list = b.ordered.map((w) => (w.dir === "h" ? "가로" : "세로") + w.num + " " + w.word).join(" | ");
    report.push({ id: p.id, name: p.name, rows, list, problems });
  }
  report;
`, ctx);

for (const p of result) {
  console.log(`\n[${p.id}] ${p.name}`);
  console.log(p.rows.join("\n"));
  console.log("  " + p.list);
  p.problems.forEach((m) => console.log("  ⚠️ " + m));
}
warnings.forEach((m) => console.log("⚠️ " + m));
const bad = warnings.length + result.reduce((n, p) => n + p.problems.length, 0);
console.log(bad ? `\n문제 ${bad}개 발견` : "\n✅ 문제 없음");
process.exit(bad ? 1 : 0);
