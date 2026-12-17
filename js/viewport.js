/* 가상 키보드가 올라오면(정답을 치는 동안만) 뜻풀이 목록 자리를 키보드에 내주고, 7×7 판을 원래 크기로 키보드 위에 꽉 채운다.
 *
 * 왜 이렇게 하나
 * - iOS Safari(인스타·카톡 인앱 브라우저 포함)는 키보드가 올라와도 레이아웃 높이를 줄이지 않고
 *   화면 아래를 덮기만 한다. 그냥 두면 판 아래쪽이 가려져서 칠 때마다 손으로 스크롤해야 했다.
 * - window.visualViewport 는 키보드를 뺀 "정말 보이는 영역"의 높이(height)를 알려준다. 그 값을 --kb-view 로 넘기고
 *   body.kb-fit 을 켜면 arcade.css 가 설명 두 줄만 남기고 다 접어서 판이 줄지 않는다 (판을 줄인 v=20261217a 는 되돌렸다).
 *   키보드를 내리면 kb-fit 이 풀려 평상시 화면 그대로 돌아온다.
 * - 보이는 높이가 FIT_MIN 보다 낮으면(가로 화면 등) 맞추지 않고,
 *   예전처럼 키보드 높이(--kb-h)만큼 아래 여백을 줘서 손으로 스크롤해 보게 한다.
 *
 * 판단 기준
 * - 입력창에 포커스가 있고(editing) 보이는 높이가 평소보다 110px 넘게 줄었을 때만 '키보드 열림'으로 본다.
 *   주소창이 접히는 정도(50~70px)나 데스크톱 창 크기 변경으로는 켜지지 않는다.
 * - 평소 높이(maxH)는 입력창에 포커스가 없을 때 본 가장 큰 값이다. 화면을 돌리면 다시 잰다.
 *   iOS 인앱 브라우저는 키보드가 innerHeight 까지 줄여서 innerHeight 만으로는 차이가 0 이 되므로 maxH 를 기준으로 잡는다.
 *
 * 렉·화면 튐을 막는 규칙 (예전에 이것 때문에 두 번 되돌렸다)
 * - 클래스와 높이 값은 실제로 바뀔 때만 쓴다. 스크롤할 때마다 다시 계산하지 않는다.
 * - 단어를 옮기거나 글자를 칠 때 화면을 움직이지 않는다. 맨 위로 맞추는 것은 kb-fit 이 켜지는 순간뿐이다
 *   (iOS 가 입력창을 보여 주려고 밀어 올린 만큼 되돌린다).
 */
(function () {
  "use strict";

  const root = document.documentElement;
  const body = document.body;
  const vv = window.visualViewport || null;
  const KB_MIN = 110; // 이만큼 줄면 키보드가 올라온 것으로 본다
  const FIT_MIN = 280; // 보이는 높이가 이보다 낮으면 맞추지 않고 손으로 스크롤한다
  let maxH = 0; // 입력창에 포커스가 없을 때 본 가장 큰 높이
  let open = false; // 키보드 열림 (body.kb-open)
  let fit = false; // 한 화면에 맞추는 중 (body.kb-fit)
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

  // 값이 바뀔 때만 쓴다 (같은 값을 다시 써서 화면을 다시 그리지 않게)
  const last = {};
  function setPx(name, px) {
    if (last[name] === px) return;
    last[name] = px;
    if (px === null) root.style.removeProperty(name);
    else root.style.setProperty(name, px + "px");
  }

  // --kb-h: 키보드가 가린 높이 / --kb-view: 키보드 위로 보이는 높이
  function setVars() {
    setPx("--kb-h", keyboardH());
    setPx("--kb-view", Math.floor(viewH()));
  }

  // iOS 가 입력창을 보여 주려고 화면을 밀어 올렸으면 맨 위로 되돌린다 (kb-fit 이 켜지는 순간에만 부른다)
  function toTop() {
    if (fit && (window.scrollY > 0 || (vv && vv.offsetTop > 1))) window.scrollTo(0, 0);
  }

  function setFit(on) {
    if (fit === on) return;
    fit = on;
    body.classList.toggle("kb-fit", fit);
    if (!fit) return;
    toTop();
    setTimeout(toTop, 150); // iOS 는 키보드가 다 올라온 뒤에 한 번 더 밀어 올린다
    setTimeout(toTop, 400);
  }

  function apply() {
    raf = 0;
    const h = viewH();
    if (maxH === 0) maxH = Math.max(h, window.innerHeight);
    if (!editing() && !open) maxH = Math.max(maxH, h, window.innerHeight);
    const want = editing() && h < Math.max(0, maxH - KB_MIN) && gameVisible();

    if (want) setVars();
    if (want !== open) {
      open = want;
      body.classList.toggle("kb-open", open);
      document.dispatchEvent(new CustomEvent("bcw:keyboard", { detail: { open: open } }));
    }
    setFit(open && h >= FIT_MIN);
    if (!open) {
      setPx("--kb-h", null);
      setPx("--kb-view", null);
    }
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
