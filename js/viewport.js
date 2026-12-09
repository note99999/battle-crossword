/* 가상 키보드가 올라와도 화면(판·UI)은 예전 풀사이즈 그대로 두고, 가린 데는 스크롤해서 본다.
 *
 * 왜 이렇게 하나
 * - iOS Safari(인스타·카톡 인앱 브라우저 포함)는 키보드가 올라와도 레이아웃 높이를 줄이지 않고
 *   화면 아래를 덮기만 한다. 키보드 위에 다 밀어 넣으려고 화면을 줄이면 7×7 판이 쪼그라들어
 *   보기 싫어진다. 그래서 판 크기·상단 HUD·점수판·미니보드·아이템·뜻풀이·입력창을 그대로 두고,
 *   키보드가 가린 아래쪽은 페이지를 위아래로 스크롤해서 본다.
 * - window.visualViewport 는 키보드를 뺀 "정말 보이는 영역"의 높이(height)와 위치(offsetTop)를 알려준다.
 *   키보드 높이(innerHeight - height)를 --kb-h 로 넘기면 style.css 가 body 아래에 그만큼 여백을 준다.
 *   iOS 는 문서 끝을 넘어 스크롤하지 못해서, 이 여백이 없으면 판 아랫줄·입력창을 키보드 위로
 *   끌어올릴 수 없다. (안드로이드 크롬처럼 레이아웃 자체가 줄어드는 경우엔 차이가 0이라 여백도 0)
 *
 * 판단 기준
 * - 입력창에 포커스가 있고(editing) 보이는 높이가 평소보다 110px 넘게 줄었을 때만 '키보드 열림'으로 본다.
 *   주소창이 접히는 정도(50~70px)나 데스크톱 창 크기 변경으로는 켜지지 않는다.
 * - 평소 높이(maxH)는 입력창에 포커스가 없을 때 본 가장 큰 값이라, 안드로이드 크롬처럼
 *   키보드가 innerHeight 자체를 줄이는 경우에도 같은 기준으로 잡힌다.
 *
 * 스크롤
 * - 키보드가 막 열렸을 때 한 번만 "뜻풀이 + 입력창 + 판"이 보이도록 위치를 잡아 준다.
 *   (게임 시작 때 입력창이 preventScroll 로 포커스를 잡아 화면이 맨 위에 머물면, 판 아래 절반이
 *   키보드 뒤에 그대로 가려진다.) 그 뒤로는 사용자가 손가락으로 스크롤한 위치를 건드리지 않는다.
 * - 키보드를 내리면 우리가 옮겨 둔 스크롤이었을 때만 원래 위치로 돌려놓는다.
 */
(function () {
  "use strict";

  const root = document.documentElement;
  const body = document.body;
  const vv = window.visualViewport || null;
  const KB_MIN = 110; // 이만큼 줄면 키보드가 올라온 것으로 본다
  const EDGE = 10; // 스크롤을 맞출 때 화면 가장자리에 남기는 여백
  let maxH = 0; // 입력창에 포커스가 없을 때 본 가장 큰 높이
  let open = false;
  let raf = 0;
  let autoScrolled = 0; // 우리가 옮긴 스크롤 위치 (0이면 우리가 옮기지 않음)
  let beforeScrollY = 0; // 키보드가 열리기 전 스크롤 위치
  let revealTimer = 0;

  function editing() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable === true;
  }

  function gameVisible() {
    const g = document.getElementById("screenGame");
    return !!g && !g.classList.contains("hidden");
  }

  function viewH() {
    return vv ? vv.height : window.innerHeight;
  }

  function viewTop() {
    return vv ? vv.offsetTop : 0;
  }

  // 키보드가 덮은 높이. iOS Safari/인앱 브라우저는 innerHeight가 같이 줄어들기도 해서 maxH 기준으로 계산한다.
  function keyboardH() {
    const base = Math.max(maxH, window.innerHeight);
    return Math.max(0, Math.round(base - viewH()));
  }

  // 키보드가 가린 만큼 아래 여백(--kb-h)을 잡아 문서 끝까지 스크롤할 수 있게 한다
  function setVars() {
    root.style.setProperty("--kb-h", keyboardH() + "px");
  }

  // 뜻풀이 + 입력창 + 판이 키보드 위로 보이게 한 번만 스크롤을 맞춘다
  function revealGameContent() {
    if (!open) return;
    const grid = document.getElementById("grid");
    if (!grid) return;
    const clue = document.getElementById("clueBanner") || grid;
    const top = viewTop();
    const bottom = top + viewH();
    const g = grid.getBoundingClientRect();
    const c = clue.getBoundingClientRect();

    // 이미 뜻풀이 상단과 판 하단이 다 보이면 움직이지 않는다
    if (c.top >= top + EDGE && g.bottom <= bottom - EDGE) return;

    // 힌트 배너(clueBanner)를 화면 맨 위(+EDGE)에 맞춰 위쪽 헤더·미니맵을 자연스럽게 위로 넘긴다
    const delta = c.top - (top + EDGE);
    if (Math.abs(delta) < 4) return;
    window.scrollTo(0, Math.max(0, window.scrollY + delta));
    autoScrolled = window.scrollY;
  }

  function revealSoon() {
    if (revealTimer) return;
    // 키보드가 올라오고 레이아웃이 확정될 때까지 기다렸다가, 인앱 브라우저에서 늦게 올라오는 것까지 한 번 더
    setTimeout(revealGameContent, 260);
    revealTimer = setTimeout(function () {
      revealTimer = 0;
      revealGameContent();
    }, 700);
  }

  function apply() {
    raf = 0;
    const h = viewH();
    if (maxH === 0) maxH = Math.max(h, window.innerHeight);
    if (!editing() && !open) maxH = Math.max(maxH, h, window.innerHeight);
    const wantKb = editing() && h < Math.max(0, maxH - KB_MIN);
    const want = wantKb && gameVisible();

    if (want === open) {
      if (open) setVars();
      return;
    }

    const yBefore = window.scrollY;
    open = want;
    body.classList.toggle("kb-open", open);

    if (!open) {
      root.style.removeProperty("--kb-h");
      if (revealTimer) {
        clearTimeout(revealTimer);
        revealTimer = 0;
      }
      // 우리가 스크롤을 옮겼고 사용자가 그 뒤로 더 움직이지 않았다면 원래 자리로
      if (autoScrolled && Math.abs(yBefore - autoScrolled) < 48) {
        window.scrollTo(0, beforeScrollY);
      }
      autoScrolled = 0;
      document.dispatchEvent(new CustomEvent("bcw:keyboard", { detail: { open: false } }));
      return;
    }

    beforeScrollY = window.scrollY;
    autoScrolled = 0;
    setVars();
    document.dispatchEvent(new CustomEvent("bcw:keyboard", { detail: { open: true } }));
    revealSoon();
  }

  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(apply);
  }

  // 공개: 화면 전환 뒤에 바로 한 번 맞출 때 쓴다
  window.BCW_VP = {
    sync: function () {
      apply();
    },
    isOpen: function () {
      return open;
    },
    reveal: revealGameContent,
  };

  if (vv) {
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
  }
  window.addEventListener("resize", schedule);
  window.addEventListener("orientationchange", function () {
    maxH = 0;
    setTimeout(schedule, 60);
  });
  document.addEventListener("focusin", schedule);
  document.addEventListener("focusout", schedule);
  window.addEventListener("pageshow", schedule);

  // 키보드가 천천히 올라오는 인앱 브라우저(인스타·카톡)를 위해 몇 번 더 맞춘다
  [0, 80, 180, 320, 520].forEach(function (ms) {
    setTimeout(schedule, ms);
  });
  schedule();
})();
