// 결과 자랑 복사 — 워들(Wordle)처럼 판을 7×7 이모지 그리드로 그려 글자로 공유한다.
// 화면·DOM과 상관없는 순수 함수만 둔다. app.js는 window.BCWShare로 쓰고,
// tests/test_share_result.py가 이 파일을 그대로 불러 시험한다.
//
// 칸 이모지
//   ⬛ 막힌 칸(글자 없음)   ⬜ 아직 안 열린 칸   🟦 내가(우리 팀이) 맞힌 칸
//   🟥 상대 1   🟨 상대 2   🟩 상대 3   (1:1·2:2·4인전 모두 같은 규칙)
(function (global) {
  "use strict";

  const SHARE_URL = "https://battle-crossword.pages.dev/";
  const EMOJI = { block: "⬛", open: "⬜", mine: "🟦", p1: "🟥", p2: "🟨", p3: "🟩" };

  // 1,120 처럼 세 자리마다 쉼표
  function num(n) {
    const v = Math.max(0, Math.round(Number(n) || 0));
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  // 칸 주인 → 이모지 종류. 나와 같은 팀(팀전)은 내 색, 나머지는 명단 순서대로 p1·p2·p3
  function ownerCode(players, meId, teamMode, ownerId) {
    if (!ownerId) return "open";
    if (ownerId === meId) return "mine";
    const list = Array.isArray(players) ? players : [];
    const me = list.find((p) => p && p.id === meId);
    const owner = list.find((p) => p && p.id === ownerId);
    if (teamMode) {
      // 팀전은 팀 단위 색: 우리 팀(동료 포함) 🟦, 상대 팀 전원 🟥
      return me && owner && owner.team === me.team ? "mine" : "p1";
    }
    const others = list.filter((p) => p && p.id !== meId).map((p) => p.id);
    const i = others.indexOf(ownerId);
    if (i === 1) return "p2";
    if (i === 2) return "p3";
    return "p1"; // 첫 상대, 그리고 명단에 없는 사람(나간 사람 등)도 상대 색
  }

  // cells: size×size 배열. 칸 하나 = { letter: 글자가 있는 칸인가, owner: 맞힌 사람 id | null }
  // 돌려주는 값: size×size 의 이모지 종류("block" | "open" | "mine" | "p1" | "p2" | "p3")
  function buildRows(cells, size, players, meId, teamMode) {
    const n = Math.max(1, Math.floor(Number(size) || 7));
    const rows = [];
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let c = 0; c < n; c++) {
        const cell = (cells[r] && cells[r][c]) || null;
        if (!cell || !cell.letter) row.push("block");
        else row.push(ownerCode(players, meId, teamMode, cell.owner));
      }
      rows.push(row);
    }
    return rows;
  }

  // 이모지 그리드 줄 (판 한 줄에 글자 한 줄)
  function gridLines(rows) {
    return (rows || []).map((row) => (row || []).map((code) => EMOJI[code] || EMOJI.open).join(""));
  }

  // 결과 자랑 글: 모드·결과 → 점수 요약 → 7×7 이모지 판 → 주소
  function shareText(opts) {
    const o = opts || {};
    const lines = [];
    if (o.title) lines.push(String(o.title));
    if (o.summary) lines.push(String(o.summary));
    gridLines(o.rows).forEach((line) => lines.push(line));
    lines.push(o.url || SHARE_URL);
    return lines.join("\n");
  }

  // 첫 줄(제목) 끝에 서버가 확인해 준 RP를 붙인다. rp가 0·null이면 그대로 둔다
  // (기기가 계산한 값은 서버의 너무 빠른 제출·하루 상한을 모르니 쓰지 않는다)
  function withRp(text, rp) {
    const v = Math.max(0, Math.round(Number(rp) || 0));
    const s = String(text || "");
    if (!v || !s) return s;
    const i = s.indexOf("\n");
    const head = i < 0 ? s : s.slice(0, i);
    return head + ` (+${num(v)} RP)` + (i < 0 ? "" : s.slice(i));
  }

  const API = { SHARE_URL, EMOJI, num, ownerCode, buildRows, gridLines, shareText, withRp };
  global.BCWShare = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
