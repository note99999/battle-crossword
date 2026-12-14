#!/usr/bin/env python3
"""android/ 프로젝트에 앱 전용 설정을 넣는다 (npx cap add android 뒤, cap sync 때마다 돌려도 된다).

android/ 는 .gitignore 라서 저장소에 없고, `npx cap add android` 가 매번 기본 틀로 새로 만든다.
그래서 우리가 손대야 하는 부분은 이 스크립트가 넣는다. 이미 들어가 있으면 아무것도 바꾸지 않는다.

넣는 것
  - AndroidManifest.xml: 카카오·Google 로그인 딥링크
      io.github.note99999.battlecrossword://auth-callback
    외부 브라우저(Custom Tab)에서 로그인이 끝나면 이 주소로 앱이 다시 열린다 (js/sb.js NATIVE_AUTH_URL).
  - AndroidManifest.xml: 세로 고정 (android:screenOrientation="portrait")
  - res/values/strings.xml: 앱 이름(app_name)과 홈 화면 아이콘 이름(title_activity_main)을
    capacitor.config.json 의 appName 과 맞춘다
    (앱 이름을 바꾸면 android/ 를 새로 만들었을 때 예전 이름이 남는다)
    판·뜻풀이·입력칸이 세로로 쌓이는 화면이라, 폰을 눕히면 퍼즐판이 화면 아래로 밀려 안 보인다.
  - app/build.gradle: 릴리스 서명 설정 (스토어 업로드용 AAB)
      키 파일 경로·별칭은 android/keystore.properties(git 에 안 올라감)의 storeFile·keyAlias,
      비밀번호는 파일에 적지 않고 빌드할 때 환경 변수 BCW_KEYSTORE_PASSWORD 로 받는다.
      keystore.properties 가 없으면 서명 설정을 건너뛴다 (디버그 빌드는 그대로).

실행
  python3 tools/patch_android.py            android/ 를 고친다 (없으면 건너뜀)
  python3 tools/patch_android.py --check    고칠 게 남았으면 종료 코드 1
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
STRINGS = ROOT / "android" / "app" / "src" / "main" / "res" / "values" / "strings.xml"
CAP = ROOT / "capacitor.config.json"

SCHEME = "io.github.note99999.battlecrossword"
HOST = "auth-callback"
MARK = f'android:scheme="{SCHEME}"'
DEEPLINK_FILTER = f"""            <!-- 로그인 딥링크 (tools/patch_android.py) -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="{SCHEME}" android:host="{HOST}" />
            </intent-filter>
"""


def patch_manifest(text):
    """MainActivity 안(첫 </activity> 바로 앞)에 딥링크 intent-filter 를 넣는다. 이미 있으면 그대로 돌려준다."""
    if MARK in text:
        return text
    if 'android:name=".MainActivity"' not in text:
        raise ValueError("MainActivity 를 찾지 못했어요")
    start = text.index('android:name=".MainActivity"')
    end = text.find("</activity>", start)
    if end < 0:
        raise ValueError("MainActivity 의 </activity> 를 찾지 못했어요")
    line_start = text.rfind("\n", 0, end) + 1
    return text[:line_start] + DEEPLINK_FILTER + text[line_start:]


ORIENT_ATTR = 'android:screenOrientation="portrait"'


def patch_orientation(text):
    """MainActivity 를 세로로 고정한다. 이미 방향이 정해져 있으면 그대로 돌려준다."""
    name = 'android:name=".MainActivity"'
    if name not in text:
        raise ValueError("MainActivity 를 찾지 못했어요")
    start = text.index(name)
    tag_start = text.rfind("<activity", 0, start)
    tag_end = text.find(">", start)
    if "android:screenOrientation=" in text[tag_start:tag_end]:
        return text
    line_start = text.rfind("\n", 0, start) + 1
    indent = text[line_start:start] if text[line_start:start].strip() == "" else " "
    sep = "\n" + indent if indent != " " else " "
    return text[: start + len(name)] + sep + ORIENT_ATTR + text[start + len(name):]


def app_name():
    """capacitor.config.json 의 appName (사용자에게 보이는 앱 이름)."""
    try:
        data = json.loads(CAP.read_text(encoding="utf-8"))
    except Exception:
        return ""
    return str(data.get("appName") or "").strip()


def patch_app_name(text, name):
    """strings.xml 의 app_name 과 title_activity_main 을 name 으로 맞춘다. 같으면 그대로 돌려준다.

    홈 화면 아이콘 밑 이름은 실행 화면(MainActivity)의 label 인 title_activity_main 에서 나온다.
    app_name 만 바꾸면 설정·스토어에는 새 이름, 홈 화면에는 옛 이름이 보인다.
    """
    if not name:
        return text
    if not re.search(r'<string\s+name="app_name"\s*>', text):
        raise ValueError('strings.xml 에 app_name 이 없어요')
    for key in ("app_name", "title_activity_main"):
        m = re.search(r'(<string\s+name="' + key + r'"\s*>)(.*?)(</string>)', text, re.S)
        if m and m.group(2) != name:
            text = text[: m.start(2)] + name + text[m.end(2):]
    return text


GRADLE = ROOT / "android" / "app" / "build.gradle"
SIGN_MARK = "// 릴리스 서명 (tools/patch_android.py)"
SIGNING_BLOCK = SIGN_MARK + """
def bcwSignProps = new Properties()
def bcwSignFile = rootProject.file("keystore.properties")
if (bcwSignFile.exists()) {
    bcwSignFile.withInputStream { bcwSignProps.load(it) }
}
if (bcwSignProps["storeFile"]) {
    android {
        signingConfigs {
            release {
                storeFile file(bcwSignProps["storeFile"])
                keyAlias bcwSignProps["keyAlias"] ?: "battle-crossword"
                // 비밀번호는 파일에 두지 않는다: 빌드하는 터미널에서 BCW_KEYSTORE_PASSWORD 로 넘긴다
                storePassword System.getenv("BCW_KEYSTORE_PASSWORD") ?: bcwSignProps["storePassword"]
                keyPassword System.getenv("BCW_KEYSTORE_PASSWORD") ?: bcwSignProps["keyPassword"]
            }
        }
        buildTypes {
            release {
                signingConfig signingConfigs.release
            }
        }
    }
}
"""


def patch_gradle(text):
    """app/build.gradle 끝에 릴리스 서명 설정을 붙인다. 이미 있으면 그대로 돌려준다."""
    if SIGN_MARK in text:
        return text
    if "com.android.application" not in text:
        raise ValueError("앱 build.gradle 이 아니에요")
    return text.rstrip("\n") + "\n\n" + SIGNING_BLOCK


def main():
    check = "--check" in sys.argv[1:]
    if not MANIFEST.exists():
        print("[건너뜀] android/ 가 없어요 — 먼저 npx cap add android")
        return 0
    need = 0
    for path, fn, label in (
        (MANIFEST, patch_manifest, f"로그인 딥링크 {SCHEME}://{HOST}"),
        (MANIFEST, patch_orientation, "세로 고정"),
        (GRADLE, patch_gradle, "릴리스 서명 설정"),
        (STRINGS, lambda t: patch_app_name(t, app_name()), f"앱 이름 {app_name() or '(capacitor.config.json 없음)'}"),
    ):
        if not path.exists():
            print(f"[건너뜀] {path.relative_to(ROOT)} 가 없어요")
            continue
        text = path.read_text(encoding="utf-8")
        patched = fn(text)
        if patched == text:
            print(f"[OK] {label}: 이미 들어 있어요")
            continue
        if check:
            print(f"[필요] {path.relative_to(ROOT)} 에 {label} 이 없어요 — python3 tools/patch_android.py")
            need = 1
            continue
        path.write_text(patched, encoding="utf-8")
        print(f"[고침] {path.relative_to(ROOT)} 에 {label} 을 넣었어요")
    return need


if __name__ == "__main__":
    sys.exit(main())
