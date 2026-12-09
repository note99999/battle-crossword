# 안드로이드 앱으로 내기 — 맥북 에어에서 .aab/.apk 만들기

이 저장소는 웹 게임(`index.html` + `css/` + `js/`)이고, **Capacitor**로 감싸서 안드로이드 앱으로 만든다.
앱 설정·아이콘·스플래시·빌드 스크립트는 이미 들어 있으니, 맥북에서 아래 순서만 따라 하면 된다.

- 패키지명(앱 ID): `io.github.note99999.battlecrossword`
- 앱 이름: `배틀 가로세로`
- Capacitor 9 기준 (Node 24 이상, Android Studio 2026.1.4 이상)

---

## 0. 준비물 (한 번만)

| 항목 | 확인 방법 |
| --- | --- |
| Node.js 24 이상 | `node -v` → v24.x |
| Android Studio 2026.1.4 이상 | Android Studio → About |
| Android SDK (Studio 설치 시 함께 설치) | SDK Manager에서 Android SDK Platform 최신 + Build-Tools |
| JDK 21 | Android Studio에 포함된 JDK를 쓴다 (따로 설치 불필요) |
| Google Play 개발자 계정 | https://play.google.com/console ($25 1회) |

> npm 12부터는 패키지 설치 스크립트를 자동으로 막는다. 빌드가 이상하면 `npx cap doctor`로 막힌 패키지를 확인하고
> `npm install-scripts approve <패키지>` → `npm rebuild`를 실행한다.

---

## 1. 처음 한 번만 — 안드로이드 프로젝트 만들기

```bash
cd ~/battle-crossword          # 이 저장소를 받은 폴더
npm install                    # Capacitor + 아이콘 도구 설치
npm run prepare:www            # 웹 파일을 www/ 로 복사 (누락 0건 검증까지)
npm run android:add            # android/ 폴더 생성 + 로그인 딥링크(tools/patch_android.py)
npm run icons                  # resources/ 아이콘·스플래시를 안드로이드 리소스로 변환
npm run cap:sync               # www/ + 플러그인 동기화 + 딥링크 확인
```
- `android/local.properties`에 SDK 경로(`sdk.dir=...`)가 없으면 Android Studio로 한 번 열거나 직접 적는다.

### 앱 로그인(카카오·Google) — 딥링크 (한 번만)
앱 안에서는 로그인 페이지를 **Custom Tab**(`@capacitor/browser`)으로 열고, 로그인이 끝나면
`io.github.note99999.battlecrossword://auth-callback` 주소로 앱이 다시 열린다 (`js/sb.js`의 `NATIVE_AUTH_URL`).
- **Supabase 대시보드 → Authentication → URL Configuration → Redirect URLs**에 위 주소를 그대로 추가한다.
  빠지면 로그인 뒤 앱으로 안 돌아오고 웹사이트(Site URL)로 간다.
- 카카오·Google 콘솔의 리다이렉트 URI는 바꾸지 않는다 (둘 다 Supabase 콜백 주소 그대로).
- `AndroidManifest.xml`의 intent-filter는 `tools/patch_android.py`가 넣는다 (`android:add`·`cap:sync`·`android:debug`·`android:release`가 자동으로 부른다).

- `www/`, `android/`, `node_modules/`는 `.gitignore`에 있어 저장소에 올라가지 않는다. (맥북에만 있으면 된다)
- `android/`를 지웠다가 다시 만들려면 위 `npx cap add android`부터 다시 하면 된다.

### 웹 코드를 고친 뒤에는 항상

```bash
npm run cap:sync
```

(내부에서 `prepare:www` → `www/` 갱신 → `npx cap sync` 순서로 돈다. 이걸 빼먹으면 앱에 옛 화면이 보인다.)

---

## 2. 폰에서 바로 실행 (디버그)

1. 폰을 USB로 연결하고 **개발자 옵션 → USB 디버깅**을 켠다.
2. `npm run android:open` → Android Studio가 열린다.
3. 위쪽 기기 목록에서 내 폰을 고르고 ▶ Run.

명령줄로 APK만 뽑을 때:

```bash
npm run android:debug
# 결과: android/app/build/outputs/apk/debug/app-debug.apk
```

이 APK는 카톡으로 보내 설치할 수 있다(설정에서 "출처를 알 수 없는 앱" 허용 필요).

---

## 3. 서명 키 만들기 (스토어 업로드용, 한 번만 · 반드시 백업)

서명 키를 잃어버리면 **같은 앱으로 업데이트를 올릴 수 없다.** 비밀번호 관리자와 외장 저장소 두 곳에 보관한다.

```bash
mkdir -p ~/keystore
keytool -genkey -v \
  -keystore ~/keystore/battle-crossword-release.jks \
  -alias battle-crossword \
  -keyalg RSA -keysize 2048 -validity 10000
```

- 저장소(`android/`) 안에는 넣지 않는다. `.gitignore`에 `*.jks`, `*.keystore`, `keystore.properties`가 이미 막혀 있다.
- Google Play 앱 서명을 쓰면 업로드 키는 Play 콘솔이 보관하는 서명 키로 다시 서명된다. 그래도 업로드 키는 본인이 보관해야 한다.

### Android Studio에서 서명하기 (명령어가 편하면 이쪽)

`Build → Generate Signed Bundle / APK → Android App Bundle` →
키스토어 경로 선택 → `release` 빌드 → 결과 `android/app/build/outputs/bundle/release/app-release.aab`

### 명령줄로 서명하기

`android/keystore.properties` (git에 안 올라감):

```properties
storeFile=/Users/<맥북사용자>/keystore/battle-crossword-release.jks
storePassword=********
keyAlias=battle-crossword
keyPassword=********
```

`android/app/build.gradle`의 `android { ... }` 안에 추가:

```gradle
def keystoreProperties = new Properties()
def keystorePropertiesFile = rootProject.file("keystore.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}

android {
    signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
            minifyEnabled false
        }
    }
}
```

```bash
npm run android:release
# 결과: android/app/build/outputs/bundle/release/app-release.aab  (Play 업로드용)
```

> `versionCode`는 업로드할 때마다 1씩 올려야 한다: `android/app/build.gradle`의 `versionCode 1`, `versionName "1.0.0"`.

---

## 4. Google Play 비공개 테스트 (신규 개인 계정)

1. Play Console → **앱 만들기** — 앱 이름 `배틀 가로세로`, 기본 언어 한국어, 앱(게임), 무료.
2. **패키지명 `io.github.note99999.battlecrossword`** 를 확인한다. 한 번 올리면 바꿀 수 없다.
3. `app-release.aab`를 **테스트 → 비공개 테스트** 트랙에 업로드.
4. 테스터 이메일을 12명 이상 등록하고 **14일 연속** 테스트를 진행한다(신규 개인 계정 요건, 정책이 바뀌면 콘솔 안내를 따른다).
   - 테스터는 Play 스토어의 초대 링크로 설치해야 한다. APK 직접 설치만으로는 요건이 채워지지 않는다.
5. 스토어 등록정보(스크린샷, 설명, 아이콘 512×512)와 **개인정보처리방침 URL**(`https://battle-crossword.pages.dev/privacy`), 콘텐츠 등급 설문을 채운다.
6. 14일 뒤 프로덕션 출시를 신청한다. 심사는 보통 1~7일.

스토어 아이콘은 `assets/icon-512.png`, 그래픽 이미지는 `assets/splash.png`를 쓰면 된다.

---

## 5. 업로드 전 체크리스트

- [ ] `npm run cap:sync` 로 최신 웹 코드가 들어갔는가
- [ ] 앱 이름이 `배틀 가로세로`인가 — `android/app/src/main/res/values/strings.xml`의 `app_name`
- [ ] 아이콘·스플래시가 보이는가 — `npm run icons` 실행 여부, 폰 홈 화면/앱 실행 화면 확인
- [ ] `versionCode` / `versionName` 이 올라갔는가
- [ ] targetSdk 37 / minSdk 26 (Capacitor 9 기본값), 기기 안드로이드 8.0 이상에서 실행되는가
- [ ] 세로 고정이 자연스러운가 (가로 회전 시 화면이 깨지면 `AndroidManifest.xml`의 activity에 `android:screenOrientation="portrait"`)
- [ ] 안드로이드 뒤로가기 버튼: 게임 중이면 홈으로, 홈이면 앱 종료가 자연스러운지 (필요하면 `@capacitor/app`의 `backButton` 사용)
- [ ] 싱글·CPU 배틀은 비행기 모드에서도 되는가 (친구 대전만 인터넷 필요)
- [ ] 친구 대전: 앱에서 만든 방 코드로 웹 브라우저 참가자가 들어와 함께 플레이되는가
- [ ] 키보드가 정답 입력창을 가리지 않는가 (`AndroidManifest.xml`의 `android:windowSoftInputMode="adjustResize"`)
- [ ] 개인정보처리방침(`https://battle-crossword.pages.dev/privacy`)과 게임 가이드(`/guide`)가 열리는가 — 앱 안 풋터 링크도 같이 확인

---

## 6. 카톡 공유 · 링크 주의사항

- 앱 안의 웹 화면 주소는 `https://localhost` (Capacitor `androidScheme: https`)다.
  카카오 JavaScript SDK로 **앱에서 카톡 카드 공유**를 하려면 카카오 개발자센터 → 내 앱(`배틀 가로세로`, ID 1682827)
  → **플랫폼 > Web > 사이트 도메인**에 `https://localhost`를 추가해야 한다. (웹 도메인 `https://note99999.github.io`는 이미 등록됨)
- 등록 전에는 앱에서 카톡 카드가 실패하고 `js/app.js`의 폴백(기본 공유창 → 링크 복사)로 넘어간다. 웹 버전은 그대로 정상이다.
- 공유되는 링크는 `https://note99999.github.io/battle-crossword/?room=CODE` 이므로, **받은 사람은 앱이 아니라 브라우저 게임으로 들어온다.**
  (앱 안에서는 화면 주소가 `https://localhost`라서, `js/app.js`의 `shareBaseUrl()`이 앱일 때(`Capacitor.isNativePlatform()`)는 배포 주소로 링크를 만든다.)
  같은 방 코드라 앱 사용자와 브라우저 사용자가 같이 플레이된다. 링크를 앱으로 열리게 하려면 Android App Links(`intent-filter` + `assetlinks.json`)를 따로 설정해야 한다.
- 카카오톡이 설치되지 않은 기기/에뮬레이터에서는 카드 공유가 실패할 수 있으니 폰에서 확인한다.

---

## 7. iOS (나중에, 맥 필요)

Capacitor 9는 Xcode 27.0 이상을 요구한다.

```bash
npx cap add ios
npm run icons:ios
npm run cap:sync
npm run ios:open        # Xcode에서 팀(서명) 선택 후 Run
```

- Bundle ID는 `io.github.note99999.battlecrossword`로 맞춘다.
- App Store Connect에 앱을 만들고 TestFlight로 먼저 배포한다. 심사에는 개인정보처리방침 URL이 필요하다.
- iOS는 카톡 공유 시 `LSApplicationQueriesSchemes`(kakaokompassauth, kakaolink)와 URL Scheme 설정이 추가로 필요할 수 있다.

---

## 8. GitHub Actions로 APK 자동 빌드 (선택)

이 저장소의 GitHub App 권한 때문에 `.github/workflows` 파일이 푸시에서 거절될 수 있어, 워크플로우는 **참고용 코드**로 둔다.
필요하면 GitHub 웹 화면에서 직접 파일을 만들거나, 권한이 있는 계정으로 추가한다.

```yaml
name: Android debug APK
on:
  workflow_dispatch:
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 21
      - uses: android-actions/setup-android@v3
      - run: npm install
      - run: npm run prepare:www
      - run: npx cap add android
      - run: npx @capacitor/assets generate --android
      - run: npx cap sync android
      - run: cd android && chmod +x gradlew && ./gradlew assembleDebug
      - uses: actions/upload-artifact@v4
        with:
          name: app-debug
          path: android/app/build/outputs/apk/debug/app-debug.apk
```

릴리스 서명은 키를 GitHub Secrets(`KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`)에 넣고
`keystore.properties`를 만드는 단계를 추가하면 된다. 키를 저장소에 직접 올리지는 않는다.

---

## 9. 자주 막히는 곳

| 증상 | 해결 |
| --- | --- |
| `npx cap` 이 Node 버전 오류 | Node 24 이상으로 (`nvm install 24 && nvm use 24`) |
| `./gradlew` 실행 시 JDK 오류 | Android Studio > Settings > Build > Gradle > Gradle JDK를 21로 |
| SDK license not accepted | `$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager --licenses` |
| 앱에 옛 화면이 보임 | `npm run cap:sync` 후 다시 Run (웹 캐시는 `index.html`의 `?v=`도 함께 올린다) |
| 아이콘이 기본 안드로이드 로봇 | `npx cap add android` → `npm run icons` → `npx cap sync` 순서 확인 |
| `www/` 가 없다는 오류 | `npm run prepare:www` (Python 3 필요, 맥에는 기본 설치) |
| 카톡 카드 공유 실패 | 카카오 도메인에 `https://localhost` 추가, 카톡 설치된 실제 폰에서 테스트 |
| 빌드는 되는데 흰 화면 | `capacitor.config.json`의 `webDir`이 `www`인지, `www/index.html`이 있는지 확인 |
