#!/usr/bin/env python3
"""android/ 프로젝트에 앱 전용 설정을 넣는다 (npx cap add android 뒤, cap sync 때마다 돌려도 된다).

android/ 는 .gitignore 라서 저장소에 없고, `npx cap add android` 가 매번 기본 틀로 새로 만든다.
그래서 우리가 손대야 하는 부분은 이 스크립트가 넣는다. 이미 들어가 있으면 아무것도 바꾸지 않는다.

넣는 것
  - AndroidManifest.xml: 카카오·Google 로그인 딥링크
      io.github.note99999.battlecrossword://auth-callback
    외부 브라우저(Custom Tab)에서 로그인이 끝나면 이 주소로 앱이 다시 열린다 (js/sb.js NATIVE_AUTH_URL).

실행
  python3 tools/patch_android.py            android/ 를 고친다 (없으면 건너뜀)
  python3 tools/patch_android.py --check    고칠 게 남았으면 종료 코드 1
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "android" / "app" / "src" / "main" / "AndroidManifest.xml"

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


def main():
    check = "--check" in sys.argv[1:]
    if not MANIFEST.exists():
        print("[건너뜀] android/ 가 없어요 — 먼저 npx cap add android")
        return 0
    text = MANIFEST.read_text(encoding="utf-8")
    patched = patch_manifest(text)
    if patched == text:
        print("[OK] 로그인 딥링크가 이미 들어 있어요:", f"{SCHEME}://{HOST}")
        return 0
    if check:
        print("[필요] AndroidManifest.xml 에 로그인 딥링크가 없어요 — python3 tools/patch_android.py")
        return 1
    MANIFEST.write_text(patched, encoding="utf-8")
    print("[고침] AndroidManifest.xml 에 로그인 딥링크를 넣었어요:", f"{SCHEME}://{HOST}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
