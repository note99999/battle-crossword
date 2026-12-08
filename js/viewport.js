/* 가상 키보드가 올라왔을 때 게임 화면을 "키보드 위에 실제로 보이는 높이"에 맞춘다.
 *
 * 왜 필요한가
 * - iOS Safari(인스타·카톡 인앱 브라우저 포함)는 키보드가 올라와도 레이아웃 높이(100vh)를 줄이지 않는다.
 *   그래서 화면 아래 절반을 키보드가 덮는데 판은 그 아래에 그려지고, 페이지는 입력창을 보여주려고
 *   위로 밀려 상단 HUD까지 잘린다.
 * - window.visualViewport 는 키보드를 뺀 "정말 보이는 영역"의 높이(height)와 위치(offsetTop)를 알려준다.
 *   그 값을 --vv-h / --vv-top 으로 넘기고 body.kb-open 을 켜면 style.css 가 화면을 그 높이에 고정한다.
 * - 판(7×7)은 남는 세로 공간에 맞춰 --grid-px 로 줄인다 (한 칸도 가려지지 않게).
 *
 * 판단 기준
 * - 입력창에 포커스가 있고(editing) 보이는 높이가 평소보다 110px 넘게 줄었을 때만 '키보드 열림'으로 본다.
 *   주소창이 접히는 정도(50~70px)나 데스크톱 창 크기 변경으로는 켜지지 않는다.
 * - 평소 높이(maxH)는 입력창에 포커스가 없을 때 본 가장 큰 값이라, 안드로이드 크롬처럼
 *   키보드가 innerHeight 자체를 줄이는 경우에도 같은 기준으로 잡힌다.
 */
(function () {
  "use strict";

  const root = document.documentElement;
  const body = document.body;
  const vv = window.visualViewport || null;
  const KB_MIN = 110; // 이만큼 줄면 키보드가 올라온 것으로 본다
  const TIGHT_H = 500; // 남은 높이가 이보다 작으면 아이템 줄 등 덜 급한 것도 접는다
  const GRID_MIN = 84; // 아주 작은 화면에서도 판은 이만큼은 그린다 (그 아래는 화면 스크롤로 보정)
  let maxH = 0; // 입력창에 포커스가 없을 때 본 가장 큰 높이
  let open = false;
  let raf = 0;
  let refitTimer = 0;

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

  // 남은 공간에 맞는 정사각형 판 크기를 재서 --grid-px 로 넘긴다
  function fitBoard() {
    const wrap = document.querySelector("#screenGame .grid-wrapper");
    const grid = document.getElementById("grid");
    if (!wrap || !grid) return;
    const cs = getComputedStyle(wrap);
    const availW = wrap.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    const availH = wrap.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
    if (availW <= 0 || availH <= 0) return;
    const px = Math.max(GRID_MIN, Math.floor(Math.min(availW, availH)));
    grid.style.setProperty("--grid-px", px + "px");

    // 그래도 화면 밖으로 넘치는 아주 작은 화면이면 지금 고른 칸이 가운데 오게 스크롤한다
    const r = grid.getBoundingClientRect();
    const bottom = viewTop() + viewH();
    if (r.bottom > bottom - 2 || r.top < viewTop() + 2) {
      const active = grid.querySelector(".grid-cell.active") || grid;
      try {
        active.scrollIntoView({ block: "center", inline: "nearest" });
      } catch (e) {
        active.scrollIntoView();
      }
    }
  }

  function setVars() {
    root.style.setProperty("--vv-h", viewH() + "px");
    root.style.setProperty("--vv-top", viewTop() + "px");
  }

  function apply() {
    raf = 0;
    const h = viewH();
    if (maxH === 0) maxH = Math.max(h, window.innerHeight);
    if (!editing() && !open) maxH = Math.max(maxH, h, window.innerHeight);
    const wantKb = editing() && h < Math.max(0, maxH - KB_MIN);
    const want = wantKb && gameVisible();

    if (want) setVars();
    if (want !== open) {
      open = want;
      body.classList.toggle("kb-open", open);
      if (!open) {
        body.classList.remove("kb-tight");
        root.style.removeProperty("--vv-h");
        root.style.removeProperty("--vv-top");
        clearTimeout(refitTimer);
        const grid = document.getElementById("grid");
        if (grid) grid.style.removeProperty("--grid-px");
        return;
      }
      // iOS가 입력창을 보여주려고 페이지를 위로 밀어 상단 HUD를 잘라먹지 않게 기준점을 되돌린다
      if (window.scrollY) window.scrollTo(0, 0);
      document.dispatchEvent(new CustomEvent("bcw:keyboard", { detail: { open: true } }));
    }
    if (!open) return;
    // 많이 줄었으면(예: 3인치대 화면 + 큰 키보드) 아이템 줄처럼 덜 급한 것을 접어 판 자리를 더 준다
    body.classList.toggle("kb-tight", h < TIGHT_H);
    if (window.scrollY) window.scrollTo(0, 0);
    refit();
  }

  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(apply);
  }

  // 키보드가 막 올라와 레이아웃이 바뀐 순간에는 줄 높이가 아직 확정되지 않아
  // fitBoard 가 예전 높이로 판을 잡는다 (그러면 판이 가로로 늘어난다).
  // 다음 프레임과 120ms 뒤에 한 번씩 더 재서 정사각형으로 맞춘다.
  function refit() {
    requestAnimationFrame(fitBoard);
    clearTimeout(refitTimer);
    refitTimer = setTimeout(fitBoard, 120);
  }

  // 공개: 화면 전환·판 다시 그리기 뒤에 바로 한 번 맞출 때 쓴다
  window.BCW_VP = {
    sync: function () {
      apply();
    },
    fitBoard: fitBoard,
    isOpen: function () {
      return open;
    },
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
