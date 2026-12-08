// 빠른 대전 15초 대기 → AI 난입 — 화면과 상관없는 판단만 모아 둔다.
// app.js는 window.BCWQuickWait로 쓰고, tests/test_ai_fill.py가 이 파일을 그대로 불러 시험한다.
//
// 흐름
//   1) 빠른 대전에서 공개 방을 만들면 대기 시작(startedAt)
//   2) 15초 동안은 남은 초만 보여 준다 (버튼 없음)
//   3) 15초가 지나도 정원이 안 차면 "빈자리 AI 채워서 바로 시작" 버튼이 나타난다
//   4) 그 전에 사람으로 정원이 차면 기다리지 않고 바로 시작한다 (full)
(function (global) {
  "use strict";

  const WAIT_MS = 15000; // 이만큼 기다려도 정원이 안 차면 AI로 채울 수 있다
  const DEFAULT_CAP = 4;

  // 대기 상태
  //   opts = { host, phase, startedAt, now, people, capacity }
  //   → { waiting, show, left, ready, full, empty }
  //     waiting: 방장이 대기실에서 빠른 대전을 기다리는 중인가
  //     left: 남은 초 (올림)   ready: 15초가 지나 AI 버튼을 보여 줄 때
  //     full: 정원이 다 찼다 → 기다리지 말고 바로 시작   empty: 빈자리 수
  function state(opts) {
    const o = opts || {};
    const startedAt = Number(o.startedAt) || 0;
    const now = Number(o.now) || Date.now();
    const people = Math.max(0, Math.floor(Number(o.people) || 0));
    const cap = Math.max(2, Math.floor(Number(o.capacity) || DEFAULT_CAP));
    const full = people >= cap;
    const waiting = !!o.host && o.phase === "lobby" && startedAt > 0;
    if (!waiting) return { waiting: false, show: false, left: 0, ready: false, full: false, empty: 0 };
    // 기기 시계가 튀어도 "75초" 처럼 보이지 않게 0~15초 안으로 자른다
    const left = Math.min(WAIT_MS / 1000, Math.max(0, Math.ceil((startedAt + WAIT_MS - now) / 1000)));
    return { waiting: true, show: !full, left, ready: left === 0, full, empty: Math.max(0, cap - people) };
  }

  // 정원 안에서 비어 있는 자리 번호 (0 … capacity-1)
  function emptySeats(seats, capacity) {
    const cap = Math.max(2, Math.floor(Number(capacity) || DEFAULT_CAP));
    const list = Array.isArray(seats) ? seats : [];
    const out = [];
    for (let i = 0; i < cap; i++) if (!list[i]) out.push(i);
    return out;
  }

  // AI가 한 명이라도 낀 판을 서버에 낼 때의 모드 이름 (RP 규칙은 일반 대전과 같다)
  //   "duel" → "ai-duel" · "ffa"·"ffa4" → "ai-ffa4" · "team22" → "ai-team22"
  function aiMode(mode) {
    const m = String(mode || "");
    if (m === "team22" || m === "ai-team22") return "ai-team22";
    if (m === "ffa" || m === "ffa4" || m === "ai-ffa4") return "ai-ffa4";
    return "ai-duel";
  }

  const API = { WAIT_MS, DEFAULT_CAP, state, emptySeats, aiMode };
  global.BCWQuickWait = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
