// ============================================================
//  GA4(Google Analytics 4) 연결 헬퍼 — 선택 사항
//
//  js/config.js 의 GA4_ID 에 측정 ID("G-XXXXXXXXXX")를 넣으면 그때만
//  구글 애널리틱스 스크립트를 불러오고 게임 이벤트를 보낸다.
//  비어 있으면 스크립트도 받지 않고, 쿠키도 굽지 않고, 아무것도 보내지 않는다.
//
//  쓰는 법 (게임 코드에서):
//    window.BCWAnalytics && window.BCWAnalytics.track("game_start", { mode: "single" });
//
//  보내는 이벤트
//    game_start   게임 시작 (mode, theme, level)
//    round_clear  한 판을 다 풀어 CLEAR (mode, round)
//    share_kakao  공유 버튼 (channel, method)
//
//  측정 ID는 브라우저에 그대로 보이는 값이라 저장소에 올라가도 된다.
// ============================================================
(function () {
  "use strict";

  const cfg = window.BCW_CONFIG || {};
  const ID = String(cfg.GA4_ID || "").trim();
  const VALID = /^G-[A-Z0-9]{4,20}$/i.test(ID); // 측정 ID 모양
  const HTTP = /^https?:$/.test(location.protocol); // 파일로 직접 열었을 때(file:)는 끈다

  // 다른 코드는 항상 이 객체만 본다. 꺼져 있으면 track이 조용히 아무 일도 하지 않는다
  const api = {
    id: ID,
    enabled: VALID && HTTP,
    track: track,
  };
  window.BCWAnalytics = api;

  if (!api.enabled) {
    if (ID && !VALID) console.warn("[GA4] 측정 ID 모양이 아니어서 분석을 켜지 않았습니다:", ID);
    return;
  }

  // gtag 표준 큐. 스크립트가 늦게 도착해도 그전 이벤트가 유실되지 않는다
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = window.gtag || gtag;

  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(ID);
  script.onerror = () => {
    // 광고 차단기 등으로 못 받아 와도 게임은 그대로 돈다
    api.enabled = false;
  };
  document.head.appendChild(script);

  gtag("js", new Date());
  // IP 익명화 + 광고 신호 끔: 맞춤 광고·리마케팅 없이 이용 현황만 센다
  gtag("config", ID, {
    // 초대 링크(?room=방코드)의 방 코드가 구글로 가지 않게 주소는 물음표 앞까지만 보낸다
    page_location: location.origin + location.pathname,
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  function track(name, params) {
    if (!api.enabled || !name) return;
    try {
      gtag("event", String(name), params || {});
    } catch (e) {
      /* 분석 실패가 게임을 막지 않게 */
    }
  }
})();
