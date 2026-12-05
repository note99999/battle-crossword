// 퍼즐판 상태와 규칙 (화면과 무관한 순수 로직)
// 나중에 온라인 배틀을 붙일 때도 이 파일은 그대로 쓰고, 통신 부분만 따로 붙이면 된다.
//
// 규칙
// - 1번 칸(첫 단어의 첫 글자) 하나만 처음부터 공개(given)
// - 단어를 통째로 입력해서 맞히면 그 단어가 공개되고 주인이 정해진다
// - 힌트로 연 글자(hinted)는 나에게만 보인다
const key = (r, c) => `${r}_${c}`;
const parseKey = (k) => k.split("_").map(Number);

// 단어 하나를 가리키는 이름표 (방향 + 시작 칸 + 단어). 저장할 때 순번 대신 이것을 쓴다.
// puzzles.js에서 단어 순서를 바꾸거나 단어를 갈아 끼워도 옛 저장값이 엉뚱한 단어에 붙지 않는다.
const wordSig = (w) => `${w.dir}${w.r}_${w.c}:${w.word}`;
// 퍼즐 배치 전체의 이름표. 단어나 위치가 하나라도 바뀌면 달라진다.
const puzzleSig = (puzzle) => puzzle.words.map(wordSig).sort().join("|");

class Board {
  constructor(puzzle) {
    this.puzzle = puzzle;
    this.size = puzzle.size;
    this.solution = {}; // 칸 → 정답 글자
    this.cellWords = {}; // 칸 → 그 칸을 지나는 단어들
    this.numbers = {}; // 칸 → 번호
    this.owner = {}; // 단어 id → 맞힌 사람 id (null = 저절로 다 드러난 단어)
    this.cellOwners = {}; // 칸 → 그 칸을 처음 연 사람 (겹치는 칸의 색은 먼저 맞힌 사람 것)
    this.given = new Set(); // 처음부터 공개된 칸 (1번 칸 하나)
    this.hinted = new Set(); // 내가 힌트로 연 칸

    this.words = puzzle.words.map((w, id) => {
      const cells = [];
      for (let i = 0; i < w.word.length; i++) {
        cells.push(key(w.r + (w.dir === "v" ? i : 0), w.c + (w.dir === "h" ? i : 0)));
      }
      return { ...w, id, sig: wordSig(w), cells, len: w.word.length };
    });

    for (const w of this.words) {
      w.cells.forEach((k, i) => {
        const ch = w.word[i];
        if (this.solution[k] !== undefined && this.solution[k] !== ch) {
          console.warn(`[퍼즐 오류] ${puzzle.id} ${k}: '${this.solution[k]}' vs '${ch}' (${w.word})`);
        }
        this.solution[k] = ch;
        (this.cellWords[k] = this.cellWords[k] || []).push(w);
      });
    }

    // 번호 자동 부여: 위→아래, 왼→오른쪽 순
    const starts = [...new Set(this.words.map((w) => w.cells[0]))].sort((a, b) => {
      const [ar, ac] = parseKey(a);
      const [br, bc] = parseKey(b);
      return ar - br || ac - bc;
    });
    starts.forEach((k, i) => (this.numbers[k] = i + 1));
    this.words.forEach((w) => (w.num = this.numbers[w.cells[0]]));

    // 1번 칸 글자 하나만 처음부터 공개
    if (starts.length) this.given.add(starts[0]);

    // 목록 표시 순서: 가로 먼저, 번호 순
    this.ordered = [...this.words].sort((a, b) =>
      a.dir === b.dir ? a.num - b.num : a.dir === "h" ? -1 : 1
    );
  }

  isLetter(k) {
    return this.solution[k] !== undefined;
  }
  wordsAt(k) {
    return this.cellWords[k] || [];
  }
  isSolved(w) {
    return w.id in this.owner;
  }
  // 맞힌 단어에 속한 칸
  isLocked(k) {
    return this.wordsAt(k).some((w) => this.isSolved(w));
  }
  // 모두에게 보이는 칸
  isPublic(k) {
    return this.given.has(k) || this.isLocked(k);
  }
  // 나에게 보이는 칸
  isKnown(k) {
    return this.isPublic(k) || this.hinted.has(k);
  }
  letterAt(k) {
    return this.isKnown(k) ? this.solution[k] : "";
  }
  cellOwner(k) {
    return this.cellOwners[k];
  }
  // 단어의 주인을 정하고, 아직 주인이 없는 칸만 그 사람 색으로 칠한다
  setOwner(w, ownerId) {
    this.owner[w.id] = ownerId;
    for (const k of w.cells) {
      if (!(k in this.cellOwners)) this.cellOwners[k] = ownerId;
    }
  }
  remaining() {
    return this.words.filter((w) => !this.isSolved(w));
  }
  allSolved() {
    return this.words.every((w) => this.isSolved(w));
  }

  claim(w, ownerId) {
    if (this.isSolved(w)) return false;
    this.setOwner(w, ownerId);
    return true;
  }

  // 공개된 글자만으로 모든 칸이 다 드러난 단어는 자동으로 풀린 것으로 처리한다.
  // 배틀에서는 아무에게도 점수를 주지 않고(null), 싱글에서는 내 것으로 친다.
  revealCovered(ownerId) {
    const newly = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (const w of this.words) {
        if (this.isSolved(w) || !w.cells.every((k) => this.isPublic(k))) continue;
        this.setOwner(w, ownerId);
        newly.push(w);
        changed = true;
      }
    }
    return newly;
  }
}
