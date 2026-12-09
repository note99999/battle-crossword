#!/usr/bin/env python3
"""Capacitor가 읽을 웹 폴더(www/)를 만든다.

사용법
  python3 tools/sync_www.py            www/ 를 새로 만들어 복사하고 검증
  python3 tools/sync_www.py --check    복사 없이 지금 www/ 상태만 검증

복사 대상 (Capacitor webDir = www)
  index.html, guide.html, privacy.html, delete-account.html, robots.txt, sitemap.xml,
  manifest.json, favicon.ico, css/, js/, assets/

검증
  - index.html·guide.html·privacy.html·delete-account.html이 부르는 css/js/아이콘/매니페스트가 www 안에 실제로 있는지
  - manifest.json의 icons 경로가 실제로 있는지
  - 누락이 하나라도 있으면 종료 코드 1
"""
import json
import pathlib
import re
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
WWW = ROOT / "www"
FILES = ["index.html", "guide.html", "privacy.html", "delete-account.html", "robots.txt", "sitemap.xml", "manifest.json", "favicon.ico"]
HTML_PAGES = ["index.html", "guide.html", "privacy.html", "delete-account.html"]
DIRS = ["css", "js", "assets"]
IGNORE = shutil.ignore_patterns(".DS_Store", "._*", "*.pyc", "__pycache__", "*.map", ".*")

REQUIRED = [
    "index.html",
    "guide.html",
    "privacy.html",
    "delete-account.html",
    "robots.txt",
    "sitemap.xml",
    "manifest.json",
    "favicon.ico",
    "css/style.css",
    "css/pages.css",
    "css/tossface.css",
    "js/app.js",
    "js/config.js",
    "js/sb.js",
    "js/analytics.js",
    "js/store.js",
    "js/wordbank.js",
    "js/sound.js",
    "js/board.js",
    "js/generator.js",
    "js/net.js",
    "js/viewport.js",
    "js/bots.js",
    "js/share.js",
    "js/quickwait.js",
    "assets/icon-192.png",
    "assets/icon-512.png",
    "assets/apple-touch-icon.png",
    "assets/splash.png",
    # 음원: 빠지면 소리만 안 나고 게임은 돌아서 눈치채기 어렵다
    "assets/bgm-lobby.mp3",
    "assets/bgm-play.mp3",
    "assets/bgm-fever.mp3",
    "assets/sfx-win.mp3",
    "assets/sfx-lose.mp3",
    "assets/sfx-draw.mp3",
]


def copy_tree():
    if WWW.exists():
        shutil.rmtree(WWW)
    WWW.mkdir(parents=True)
    for name in FILES:
        src = ROOT / name
        if not src.is_file():
            sys.exit(f"[실패] 원본 파일이 없습니다: {name}")
        shutil.copy2(src, WWW / name)
    for name in DIRS:
        src = ROOT / name
        if not src.is_dir():
            sys.exit(f"[실패] 원본 폴더가 없습니다: {name}/")
        shutil.copytree(src, WWW / name, ignore=IGNORE)


def local_refs(html):
    """HTML이 부르는 로컬 파일 경로(쿼리 제거)."""
    refs = []
    for attr in ("href", "src"):
        for m in re.finditer(rf'{attr}="([^"]+)"', html):
            url = m.group(1).strip()
            if not url or url.startswith(("#", "http://", "https://", "//", "data:", "mailto:", "tel:", "javascript:")):
                continue
            refs.append(url.split("?")[0].split("#")[0])
    return refs


def verify():
    problems = []
    for rel in REQUIRED:
        if not (WWW / rel).is_file():
            problems.append(f"필수 파일 없음: {rel}")

    index = WWW / "index.html"
    if index.is_file():
        html = index.read_text(encoding="utf-8")
        for ref in local_refs(html):
            if not (WWW / ref).is_file():
                problems.append(f"index.html이 부르는 파일 없음: {ref}")
        if 'rel="manifest"' not in html:
            problems.append("index.html에 manifest 연결이 없음")
        if 'rel="icon"' not in html:
            problems.append("index.html에 favicon 연결이 없음")

    # 가이드·개인정보처리방침 페이지가 부르는 css/아이콘도 같이 검사한다
    for name in HTML_PAGES:
        page = WWW / name
        if not page.is_file():
            continue
        for ref in local_refs(page.read_text(encoding="utf-8")):
            if not (WWW / ref).is_file():
                problems.append(f"{name}이 부르는 파일 없음: {ref}")

    manifest = WWW / "manifest.json"
    if manifest.is_file():
        try:
            data = json.loads(manifest.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            problems.append(f"manifest.json 문법 오류: {e}")
            data = {}
        for key in ("name", "short_name", "start_url", "display", "icons", "theme_color", "background_color"):
            if key not in data:
                problems.append(f"manifest.json에 {key} 없음")
        for icon in data.get("icons", []):
            src = icon.get("src", "")
            if src and not (WWW / src).is_file():
                problems.append(f"manifest.json 아이콘 없음: {src}")

    return problems


def main():
    check_only = "--check" in sys.argv[1:]
    if not check_only:
        copy_tree()

    if not WWW.is_dir():
        sys.exit("[실패] www/ 가 없습니다. 먼저 python3 tools/sync_www.py 를 실행하세요.")

    problems = verify()
    files = sorted(p for p in WWW.rglob("*") if p.is_file())
    total = sum(p.stat().st_size for p in files)
    print(f"www/ 파일 {len(files)}개, {total / 1024 / 1024:.2f} MB")
    for p in files:
        print(f"  {p.relative_to(WWW)}  {p.stat().st_size / 1024:.1f} KB")

    if problems:
        print(f"\n[실패] 문제 {len(problems)}건")
        for p in problems:
            print("  -", p)
        sys.exit(1)

    print("\n[OK] 누락 0건 — index.html · guide.html · privacy.html · delete-account.html · robots.txt · sitemap.xml · manifest.json · favicon.ico · css/ · js/ · assets/ 모두 www/에 있음")


if __name__ == "__main__":
    main()
