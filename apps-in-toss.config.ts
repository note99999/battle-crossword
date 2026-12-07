import { defineConfig } from '@apps-in-toss/web-framework/config';

/**
 * 앱인토스(Apps in Toss) 웹뷰 미니앱 설정 — SDK 3.x (`ait build`가 이 파일을 읽는다)
 *
 * - appName은 앱인토스 콘솔에 등록한 앱 ID와 글자 하나까지 같아야 한다.
 *   콘솔 등록값: batte-garosaero (주의: battle이 아니라 batte — `l` 없음)
 * - webBundleDir는 Capacitor와 같은 www/ 를 쓴다. `npm run ait:sync`가 원본에서 다시 만든다.
 * - 앱 이름·아이콘·게임 여부는 콘솔에서 관리하므로 여기 넣지 않는다 (SDK 3.x에서 brand는 선택).
 */
export default defineConfig({
  appName: 'batte-garosaero',
  webView: {},
  permissions: [],
  webBundleDir: 'www',
});
