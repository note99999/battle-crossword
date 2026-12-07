// CPU 상대: 단어 하나를 골라 "푸는 시간"만큼 기다렸다가 맞힌다.
// 이미 공개된 글자가 많은 단어일수록 더 빨리, 더 자주 노린다.
const BOT_LEVELS = {
  easy: { label: "쉬움", secPerLetter: [6.5, 9.5] },
  normal: { label: "보통", secPerLetter: [4.2, 6.2] },
  hard: { label: "어려움", secPerLetter: [2.6, 3.8] },
};

class BotRunner {
  // api: { isRunning(), board(), claim(player, word) }
  constructor(api, player, level) {
    this.api = api;
    this.player = player;
    this.level = BOT_LEVELS[level] || BOT_LEVELS.normal;
    this.timer = null;
    this.target = null;
    this.dueAt = 0; // 이번에 답할 시각 (아이템에 맞으면 뒤로 밀린다)
  }

  start() {
    this.plan(1 + Math.random() * 2);
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  pickTarget() {
    const board = this.api.board();
    const open = board.remaining();
    if (!open.length) return null;
    const weights = open.map((w) => 1 + (3 * w.cells.filter((k) => board.isPublic(k)).length) / w.len);
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < open.length; i++) {
      r -= weights[i];
      if (r <= 0) return open[i];
    }
    return open[open.length - 1];
  }

  plan(extraSec) {
    this.stop();
    if (!this.api.isRunning()) return;
    const target = this.pickTarget();
    if (!target) return;
    const board = this.api.board();
    const [lo, hi] = this.level.secPerLetter;
    const perLetter = lo + Math.random() * (hi - lo);
    const unknown = Math.max(1, target.cells.filter((k) => !board.isPublic(k)).length);
    const sec = extraSec + perLetter * unknown + Math.random() * 1.5;
    this.target = target;
    this.dueAt = Date.now() + sec * 1000;
    this.timer = setTimeout(() => this.act(), sec * 1000);
  }

  // 아이템(얼리기·먹물)에 맞은 만큼 답할 시각을 미룬다
  delay(ms) {
    if (!this.api.isRunning()) return;
    if (!this.timer) {
      if (this.dueAt) this.dueAt += ms;
      return;
    }
    clearTimeout(this.timer);
    this.timer = null;
    const wait = Math.max(400, (this.dueAt || Date.now()) + ms - Date.now());
    this.dueAt = Date.now() + wait;
    this.timer = setTimeout(() => this.act(), wait);
  }

  act() {
    this.timer = null;
    if (!this.api.isRunning()) return;
    const board = this.api.board();
    if (this.target && !board.isSolved(this.target)) {
      this.api.claim(this.player, this.target);
    }
    this.plan(0.6 + Math.random() * 1.2);
  }
}
