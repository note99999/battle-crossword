#!/usr/bin/env python3
"""온라인 대전 메뉴 시험 (2026-12-10).

홈의 진입 버튼이 `온라인 대전` 하나로 바뀌고, 그 화면 안에서
  ⚡ 빠른 대전(랜덤 매칭)  /  🤝 친구와 대전(방 만들기 · 코드 입장)
두 갈래가 한눈에 구분되게 놓였는지, 그리고 기존 빠른 대전·방 만들기·코드 입장 기능이
그대로 살아 있는지 글자로 확인한다. (기능 자체는 브라우저에서 따로 확인한다)

실행
  python3 tests/test_online_menu.py
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")
WWW = (ROOT / "www" / "index.html").read_text(encoding="utf-8") if (ROOT / "www" / "index.html").exists() else ""
APP = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
CSS = (ROOT / "css" / "style.css").read_text(encoding="utf-8")
GUIDE = (ROOT / "guide.html").read_text(encoding="utf-8")
PRIVACY = (ROOT / "privacy.html").read_text(encoding="utf-8")

FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def main():
    # ---------- 홈 ----------
    home_card = INDEX[INDEX.index('data-home="online"') - 200 : INDEX.index('data-home="online"') + 400]
    check("홈 온라인 카드 이름 = 온라인 대전", '<span class="mode-name">온라인 대전</span>' in home_card)
    check(
        "홈 카드 설명에 두 갈래가 다 보인다",
        "빠른 대전" in home_card and "랜덤 매칭" in home_card and "친구와" in home_card and "코드 입장" in home_card,
        home_card[:400],
    )
    check("홈에서 예전 이름(친구와 대결)이 사라졌다", "친구와 대결" not in INDEX)
    check("홈 카드는 그대로 두 개짜리 큰 카드", 'class="mode-grid home-2btn"' in INDEX)

    # ---------- 온라인 대전 화면 ----------
    check("온라인 화면 제목", "<h2>🌐 온라인 대전</h2>" in INDEX)
    check("두 갈래 카드 묶음", 'id="onlineModeTabs"' in INDEX and INDEX.count('data-omode="') == 2)
    check(
        "갈래 이름·설명",
        'data-omode="quick"' in INDEX
        and "빠른 대전" in INDEX
        and "랜덤 매칭" in INDEX
        and 'data-omode="friend"' in INDEX
        and "친구와 대전" in INDEX
        and "방 만들기 · 코드 입장" in INDEX,
    )
    check("두 패널이 따로 있고 친구 패널은 처음에 숨김", 'id="panelQuick"' in INDEX and 'class="stack hidden" id="panelFriend"' in INDEX)
    check(
        "Tossface 이모지 그대로 (⚡ · 🤝)",
        '<span class="omode-icon">⚡</span>' in INDEX and '<span class="omode-icon">🤝</span>' in INDEX,
    )

    # ---------- 기존 기능이 그대로 있는지 ----------
    for name, frag in [
        ("빠른 대전 버튼", 'id="quickMatchBtn"'),
        ("열린 방 목록", 'id="openRooms"'),
        ("방 만들기 방식", 'id="createModeSeg"'),
        ("방 만들기 버튼", 'id="createRoomBtn"'),
        ("방 코드로 입장", 'id="joinForm"'),
        ("대기실", 'id="onlineRoom"'),
        ("닉네임", 'id="onlineName"'),
    ]:
        check(name + " 그대로", frag in INDEX)
    check("빠른 대전·방 만들기·입장이 패널 안으로 들어갔다", INDEX.index('id="panelQuick"') < INDEX.index('id="quickMatchBtn"') < INDEX.index('id="panelFriend"') < INDEX.index('id="createRoomBtn"') < INDEX.index('id="joinForm"'))

    # ---------- app.js ----------
    check("setOnlineTab 정의", "function setOnlineTab(tab) {" in APP)
    check(
        "두 패널을 hidden 으로 바꾼다",
        '$("panelQuick").classList.toggle("hidden", onlineTab !== "quick")' in APP
        and '$("panelFriend").classList.toggle("hidden", onlineTab !== "friend")' in APP,
    )
    check("기본은 빠른 대전", re.search(r'let onlineTab = "quick";', APP) is not None)
    check("초대 링크(?room=)로 들어오면 친구와 대전 쪽", 'setOnlineTab(prefillCode ? "friend" : "quick")' in APP)
    check("renderOnline 이 들어가기 전 화면에서 갈래를 다시 그린다", "setOnlineTab(onlineTab);" in APP)
    check("갈래 카드 클릭 결선", 'document.querySelectorAll("#onlineModeTabs [data-omode]")' in APP)
    check("게임 제목도 온라인 대전", "return `온라인 대전 ${shape}" in APP and "친구와 대결 ${shape}" not in APP)

    # ---------- css ----------
    check(".omode 두 칸 그리드", ".omode {" in CSS and "grid-template-columns: 1fr 1fr;" in CSS)
    check("고른 쪽은 푸른 테두리·연한 푸른 바탕·푸른 이름", ".omode-card.active {" in CSS and "border-color: var(--primary);" in CSS and "color-mix(in srgb, var(--primary) 12%" in CSS and ".omode-card.active .omode-name {" in CSS)
    check("두꺼운 색 띠·군더더기 점 없이", "linear-gradient" not in CSS[CSS.index(".omode {"):CSS.index(".stack {")] and "::after" not in CSS[CSS.index(".omode {"):CSS.index(".stack {")])

    # ---------- 캐시 버스터 · 앱 사본 ----------
    check("style.css 캐시 버스터", "css/style.css?v=20261210d" in INDEX and "css/style.css?v=20261210d" in WWW)
    check("app.js 캐시 버스터", "js/app.js?v=20261210f" in INDEX and "js/app.js?v=20261210f" in WWW)
    check("www 사본에도 새 메뉴", 'id="onlineModeTabs"' in WWW and "온라인 대전" in WWW)

    # ---------- 문서 ----------
    check("가이드: 두 갈래 설명", "🌐 온라인 대전" in GUIDE and "⚡ 빠른 대전</b>(랜덤 매칭)" in GUIDE and "🤝 친구와 대전</b>(방 만들기 · 코드 입장)" in GUIDE)
    check("가이드: 예전 경로(홈 → 친구와 대결) 안내가 없다", "친구와 대결</b>" not in GUIDE)
    check("개인정보: 화면 이름", "온라인 대전 화면을 연 누구나" in PRIVACY)

    print()
    if FAILED:
        print(f"실패 {len(FAILED)}개 / {COUNT[0]}개")
        sys.exit(1)
    print(f"전체 통과 ({COUNT[0]}개 항목)")


if __name__ == "__main__":
    main()
