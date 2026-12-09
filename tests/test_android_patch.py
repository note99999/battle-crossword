#!/usr/bin/env python3
"""tools/patch_android.py 시험 — android/ 기본 틀에 로그인 딥링크 intent-filter 가 제대로 들어가는지.

android/ 는 저장소에 없어서 Capacitor 기본 AndroidManifest.xml 모양을 그대로 적어 두고 고쳐 본다.
네트워크·안드로이드 SDK 는 쓰지 않는다.

실행
  python3 tests/test_android_patch.py
"""
import importlib.util
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("patch_android", ROOT / "tools" / "patch_android.py")
P = importlib.util.module_from_spec(spec)
spec.loader.exec_module(P)
SB = (ROOT / "js" / "sb.js").read_text(encoding="utf-8")
PKG = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))

TEMPLATE = """<?xml version="1.0" encoding="utf-8" ?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:allowBackup="true"
        android:theme="@style/AppTheme">
        <activity
            android:name=".MainActivity"
            android:launchMode="singleTask"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
        <activity android:name=".Other"></activity>
    </application>
</manifest>
"""

FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def main():
    out = P.patch_manifest(TEMPLATE)
    main_act = out[out.index('android:name=".MainActivity"'):out.index("</activity>")]
    check("딥링크가 MainActivity 안에 들어간다", 'android:scheme="io.github.note99999.battlecrossword"' in main_act)
    check("host = auth-callback", 'android:host="auth-callback"' in main_act)
    check("브라우저에서 열 수 있다(VIEW·DEFAULT·BROWSABLE)",
          all(x in main_act for x in ("android.intent.action.VIEW", "android.intent.category.DEFAULT", "android.intent.category.BROWSABLE")))
    check("런처 intent-filter 는 그대로", "android.intent.category.LAUNCHER" in main_act)
    check("다른 activity 에는 안 넣는다", out.count("auth-callback") == 1)
    check("두 번 돌려도 한 번만", P.patch_manifest(out) == out)
    check("singleTask (딥링크가 같은 화면으로 돌아온다)", 'android:launchMode="singleTask"' in main_act)
    try:
        P.patch_manifest("<manifest></manifest>")
        check("MainActivity 가 없으면 오류", False)
    except ValueError:
        check("MainActivity 가 없으면 오류", True)

    # 릴리스 서명: 비밀번호는 파일이 아니라 환경 변수로
    GRADLE = "apply plugin: 'com.android.application'\n\nandroid {\n    buildTypes { release { minifyEnabled true } }\n}\n"
    g = P.patch_gradle(GRADLE)
    check("서명 설정을 build.gradle 끝에 붙인다", g.startswith(GRADLE.rstrip("\n")) and P.SIGN_MARK in g)
    check("서명 설정도 두 번 돌려도 한 번만", P.patch_gradle(g) == g)
    check("keystore.properties 가 있을 때만 서명", 'if (bcwSignProps["storeFile"])' in g)
    check("비밀번호는 환경 변수 BCW_KEYSTORE_PASSWORD", 'System.getenv("BCW_KEYSTORE_PASSWORD")' in g)
    check("release 빌드에 서명 연결", "signingConfig signingConfigs.release" in g)
    GI = (ROOT / ".gitignore").read_text(encoding="utf-8")
    check("키·keystore.properties 는 git 에 안 올라감", all(x in GI for x in ("*.jks", "keystore.properties", "android/")))

    # js/sb.js 의 딥링크 주소와 같아야 한다
    check("sb.js 와 같은 주소", f'"{P.SCHEME}://{P.HOST}"' in SB)
    scripts = PKG.get("scripts", {})
    for key in ("cap:sync", "android:add", "android:debug", "android:release"):
        check(f"npm run {key} 가 patch_android.py 를 부른다", "tools/patch_android.py" in scripts.get(key, ""), scripts.get(key))
    deps = PKG.get("dependencies", {})
    check("@capacitor/browser (Custom Tab 로그인)", "@capacitor/browser" in deps)
    check("@capacitor/app (딥링크·뒤로가기 이벤트)", "@capacitor/app" in deps)

    if FAILED:
        print(f"\n실패 {len(FAILED)}건: {', '.join(FAILED)}")
        sys.exit(1)
    print(f"\n전체 통과 ({COUNT[0]}개 항목)")


if __name__ == "__main__":
    main()
