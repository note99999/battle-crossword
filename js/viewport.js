/* 가상 키보드가 올라와도 화면(판·UI)은 예전 풀사이즈 그대로 두고, 가린 데는 손으로 스크롤해서 본다.
 *
 * 왜 이렇게 하나
 * - iOS Safari(인스타·카톡 인앱 브라우저 포함)는 키보드가 올라와도 레이아웃 높이를 줄이지 않고
 *   화면 아래를 덮기만 한다. 키보드 위에 다 밀어 넣으려고 화면을 줄이면 7×7 판이 쪼그라들어
 *   보기 싫어진다. 그래서 판 크기·상단 HUD·점수판·미니보드·아이템·뜻풀이·입력창을 그대로 두고,
 *   키보드가 가린 아래쪽은 페이지를 위아래로 스크롤해서 본다.
 * - window.visualViewport 는 키보드를 뺀 "정말 보이는 영역"의 높이(height)를 알려준다.
 *   평소 높이(maxH와 innerHeight 중 큰 값)와의 차이를 --kb-h 로 넘기면 style.css 가 body 아래에
 *   그만큼 여백을 준다. iOS 는 문서 끝을 넘어 스크롤하지 못해서, 이 여백이 없으면 판 아랫줄·입력창을
 *   키보드 위로 끌어올릴 수 없다. iOS 인앱 브라우저는 키보드가 innerHeight 까지 줄여서
 *   innerHeight 만으로는 차이가 0 이 되므로 maxH 를 기준으로 잡는다.
 *   (앱 화면 자체가 키보드만큼 줄어드는 안드로이드 웹뷰라면 이 여백만큼 아래가 비어 보일 수 있다 — 기기에서 확인할 것)
 *
 * 판단 기준
 * - 입력창에 포커스가 있고(editing) 보이는 높이가 평소보다 110px 넘게 줄었을 때만 '키보드 열림'으로 본다.
 *   주소창이 접히는 정도(50~70px)나 데스크톱 창 크기 변경으로는 켜지지 않는다.
 * - 평소 높이(maxH)는 입력창에 포커스가 없을 때 본 가장 큰 값이다. 화면을 돌리면 다시 잰다.
 *
 * 스크롤
 * - 키보드가 열려도 스크롤 위치는 건드리지 않는다 (자동으로 옮기면 화면이 튀어서 뺐다, v=20261209l).
 *   보고 싶은 곳은 사용자가 손가락으로 스크롤한다.
 */
(function () {
  "use strict";

  const root = document.documentElement;
  const body = document.body;
  const vv = window.visualViewport || null;
  const KB_MIN = 110; // 이만큼 줄면 키보드가 올라온 것으로 본다
  let maxH = 0; // 입력창에 포커스가 없을 때 본 가장 큰 높이
  let open = false;
  let raf = 0;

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

  // 키보드가 덮은 높이. iOS Safari/인앱 브라우저는 innerHeight가 같이 줄어들기도 해서 maxH 기준으로 계산한다.
  function keyboardH() {
    const base = Math.max(maxH, window.innerHeight);
    return Math.max(0, Math.round(base - viewH()));
  }

  // 키보드가 가린 만큼 아래 여백(--kb-h)을 잡아 문서 끝까지 스크롤할 수 있게 한다
  function setVars() {
    root.style.setProperty("--kb-h", keyboardH() + "px");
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

    open = want;
    body.classList.toggle("kb-open", open);

    if (!open) {
      root.style.removeProperty("--kb-h");
      document.dispatchEvent(new CustomEvent("bcw:keyboard", { detail: { open: false } }));
      return;
    }

    setVars();
    document.dispatchEvent(new CustomEvent("bcw:keyboard", { detail: { open: true } }));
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
