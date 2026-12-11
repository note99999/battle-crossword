// ============================================================
//  가로세로 낱말배틀 - 공유 설정
//
//  카톡으로 초대 카드를 보내려면 카카오 JavaScript 키 하나만
//  아래 "KAKAO_JS_KEY" 따옴표 안에 붙여넣으면 된다. (한 줄만 고치면 끝)
//
//  키 발급: https://developers.kakao.com  →  내 애플리케이션  →  앱 추가
//    · 앱 설정 > 플랫폼 > Web 플랫폼 등록 : https://note99999.github.io
//    · 앱 키 > JavaScript 키 복사
//
//  키가 비어 있으면 카톡 카드 대신 폰 기본 공유창(또는 링크 복사)로
//  자동으로 넘어가므로, 지금 상태로도 사이트는 정상 동작한다.
//  (JavaScript 키는 브라우저에 공개되는 값이라 저장소에 올라가도 된다.
//   REST API 키·Admin 키는 절대 여기에 넣지 말 것.)
//
//  ── Google Analytics 4 (선택) ──
//  방문·게임 시작·CLEAR·공유 횟수를 보고 싶을 때만 아래 GA4_ID 따옴표 안에
//  측정 ID(G-로 시작)를 붙여넣으면 된다. analytics.google.com → 관리 → 데이터 스트림.
//  비어 있으면 분석 스크립트를 아예 받지 않는다(추적 0).
//  측정 ID도 브라우저에 보이는 값이라 저장소에 올라가도 된다.
// ============================================================
//  ── Supabase (실시간 대전 · 전적 · 랭킹) ──
//  비워 두면 온라인 대전과 랭킹이 꺼지고, 싱글·AI 대전은 그대로 돈다.
//  여기 들어가는 값은 브라우저에 공개되는 Publishable(anon) 키다.
//  service_role 키나 DB 비밀번호는 절대 여기에 넣지 말 것.
window.BCW_CONFIG = {
  KAKAO_JS_KEY: "ed88eef796536433a784fd1d1c2b8814",
  GA4_ID: "",
  SUPABASE_URL: "https://eyrkfmrlvcmfwtesszuv.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_rt_-37jN2KX3xhD61S2J-w_BApSMzdW",
};
