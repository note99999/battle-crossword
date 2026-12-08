#!/usr/bin/env python3
"""카톡 공유 카드·공유 문구·결과 창 버튼 배치 시험.

확인하는 것
  - 카드 그림: assets/og-card-v3.png 가 1200×630 PNG 로 실제로 있는지, og:image·SHARE_IMG 가 그 파일을 보는지
  - 공유 문구: 친구에게 말하듯 쓴 새 문구가 들어 있고, 번역투·AI 티 나던 예전 문구는 사라졌는지
  - 결과 창: 자랑 버튼 두 개는 한 줄(2열), 나가는 버튼 두 개도 한 줄 → 세로 4단 이하
  - 대기실: 기다리는 중 버튼 문구가 한 줄에 들어가게 짧아졌는지
  - 복사: 버튼 글자가 1.5초 동안 "✅ 복사 완료!" 로 바뀌었다 돌아오는지

네트워크·브라우저는 쓰지 않는다.

실행
  python3 tests/test_share_card_ui.py
"""
import pathlib
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")
GUIDE = (ROOT / "guide.html").read_text(encoding="utf-8")
CSS = (ROOT / "css" / "style.css").read_text(encoding="utf-8")
CARD = ROOT / "assets" / "og-card-v3.png"
THUMB = ROOT / "assets" / "og-thumb.png"

FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def png_size(path):
    """PNG IHDR 에서 (가로, 세로)를 읽는다."""
    raw = path.read_bytes()[:24]
    if raw[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return struct.unpack(">II", raw[16:24])


def main():
    # ---------- 카드 그림 ----------
    check("카드 파일이 있다", CARD.exists(), CARD)
    if CARD.exists():
        size = png_size(CARD)
        check("카드는 1200×630 PNG", size == (1200, 630), size)
        check("카드 용량이 비어 있지 않다", CARD.stat().st_size > 20_000, CARD.stat().st_size)
    check("예전 파일명도 같은 카드로 맞춰 둔다", THUMB.exists() and THUMB.stat().st_size == CARD.stat().st_size)
    check("index.html og:image = og-card-v3", "assets/og-card-v3.png?v=20261208aa" in INDEX)
    check("index.html twitter:image = og-card-v3", INDEX.count("og-card-v3.png") >= 2, INDEX.count("og-card-v3.png"))
    check("guide.html og:image = og-card-v3", "assets/og-card-v3.png" in GUIDE)
    check("app.js 카톡 카드 그림 = og-card-v3", 'assets/og-card-v3.png?v=20261208aa' in APP)
    check("공유 카드 규격이 1200×630 으로 넘어간다", "SHARE_IMG_W = 1200" in APP and "SHARE_IMG_H = 630" in APP)

    # ---------- 공유 문구 ----------
    check("온라인 승리 문구", "🏆 ${score}점으로 1등 함" in APP)
    check("온라인 승리 설명", "방금 ${n}명 대결 이겼음 ㅋㅋ 한 판 붙자" in APP)
    check("공동 1위 문구", "🤝 ${score}점 공동 1위" in APP and "방금 아깝게 비겼음 ㅋㅋ 들어와 봐" in APP)
    check("패배 문구", "😤 ${score}점 · ${rank}위" in APP and "이 점수 깰 수 있냐?" in APP)
    check("AI·싱글 문구", "🏆 ${score}점 찍음" in APP and "1분 낱말 대결 한 판 할 사람?" in APP)
    check("방 초대 버튼 = 지금 바로 붙기", '"지금 바로 붙기"' in APP)
    check("일반 공유 버튼 = 나도 해보기", APP.count("나도 해보기") >= 2, APP.count("나도 해보기"))
    for old in ["이 방에서 나와 대결", "너라면 이길 수 있어", "친구 ${n - 1}명 제치고", "나도 도전하기", "플레이하기"]:
        check(f"예전 문구 삭제: {old}", old not in APP)

    # ---------- 결과 창 버튼 배치 ----------
    body_start = APP.index("function showBattleResult(")
    body_end = APP.index("function hostRematch(")
    result_body = APP[body_start:body_end]
    check("자랑 버튼은 2열 한 줄", 'class="res-actions two"' in result_body)
    check("카톡·복사 버튼이 같은 줄", 'id="resShareBtn"' in result_body and 'id="resCopyBtn"' in result_body)
    check("대기실로는 보조 버튼으로", 'label: "대기실로"' in result_body)
    check("방 나가기는 두 번째 보조 버튼", 'secondary2: online ? { label: "방 나가기"' in result_body)
    check("결과 창 안에 버튼을 따로 쌓지 않는다", "resLobbyBtn" not in APP)
    check("index.html 에 두 번째 보조 버튼", 'id="modalSecondary2"' in INDEX)
    check("보조 버튼 둘이면 50:50", ".modal-actions.split" in CSS and "grid-template-columns: 1fr 1fr;" in CSS)
    check("자랑 2열 CSS", ".res-actions.two" in CSS)
    check("openModal 이 두 번째 보조 버튼을 받는다", "secondary2" in APP and 'classList.toggle("split"' in APP)
    check("modalActions id 가 있다", 'id="modalActions"' in INDEX)

    # ---------- 대기실 문구 ----------
    check("기다리는 중 문구가 짧아졌다", '"친구를 기다리는 중… (AI 추가 가능)"' in APP)
    check("예전 긴 문구는 사라졌다", "빈 자리에 AI를 넣어도 돼요)" not in APP)

    # ---------- 복사 완료 피드백 ----------
    check("버튼 글자 잠깐 바꾸기", "function flashButtonLabel(" in APP and "1500" in APP)
    check("복사 완료 문구", "✅ 복사 완료!" in APP)
    check("복사 성공 때만 버튼 글자를 바꾼다", "if (ok) flashButtonLabel(btn" in APP)
    check("복사 버튼 세 곳 모두 버튼을 넘긴다", APP.count("copyResultShare(copyText,") == 3 and APP.count("e.currentTarget") >= 3,
          APP.count("e.currentTarget"))

    if FAILED:
        print(f"\n실패 {len(FAILED)}건: {', '.join(FAILED)}")
        sys.exit(1)
    print(f"\n전체 통과 ({COUNT[0]}개 항목)")


if __name__ == "__main__":
    main()
