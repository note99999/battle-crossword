#!/usr/bin/env python3
"""결과 자랑 복사 — 워들(Wordle)식 7×7 이모지 그리드 시험.

js/share.js 를 quickjs 로 그대로 불러 다음을 확인한다.
  - 칸 이모지: 막힌 칸 ⬛ · 빈 칸 ⬜ · 내 칸 🟦 · 상대1 🟥 · 상대2 🟨 · 상대3 🟩
  - 판 모양: 7줄 × 7칸, 글자 없는 칸은 ⬛, 아직 안 열린 칸은 ⬜
  - 2:2 팀전: 같은 팀이 맞힌 칸은 내 색(🟦), 반대 팀은 🟥
  - 숫자: 1,120 처럼 세 자리 쉼표
  - 공유 글: 첫 줄 모드·결과 → 둘째 줄 점수 요약 → 7×7 이모지 → 마지막 줄 주소
  - app.js 의 결과 화면 세 곳(배틀·타임어택·싱글 자유)에 버튼과 클립보드 복사가 붙어 있는지

네트워크·브라우저는 쓰지 않는다.

실행
  python3 tests/test_share_result.py
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHARE_JS = (ROOT / "js" / "share.js").read_text(encoding="utf-8")
APP = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")

try:
    import quickjs
except ImportError:  # pragma: no cover
    sys.exit("quickjs 가 필요합니다: python3 -m pip install quickjs")

FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def js_call(expr):
    ctx = quickjs.Context()
    ctx.eval(SHARE_JS)
    return json.loads(ctx.eval("JSON.stringify(" + expr + ")"))


# 7×7 가짜 판: 가운데 십자 모양이 글자, 나머지는 막힌 칸
def cross_cells(owner_grid=None):
    cells = []
    for r in range(7):
        row = []
        for c in range(7):
            letter = r == 3 or c == 3
            owner = None
            if owner_grid and letter:
                owner = owner_grid[r][c]
            row.append({"letter": letter, "owner": owner})
        cells.append(row)
    return cells


def main():
    # ---------- 이모지 표 ----------
    emoji = js_call("BCWShare.EMOJI")
    check("이모지: 막힌 칸 ⬛", emoji.get("block") == "⬛", emoji.get("block"))
    check("이모지: 빈 칸 ⬜", emoji.get("open") == "⬜", emoji.get("open"))
    check("이모지: 내 칸 🟦", emoji.get("mine") == "🟦", emoji.get("mine"))
    check("이모지: 상대 1 🟥", emoji.get("p1") == "🟥", emoji.get("p1"))
    check("이모지: 상대 2 🟨", emoji.get("p2") == "🟨", emoji.get("p2"))
    check("이모지: 상대 3 🟩", emoji.get("p3") == "🟩", emoji.get("p3"))
    check("공유 주소 = 배포 주소", js_call("BCWShare.SHARE_URL") == "https://battle-crossword.pages.dev/")

    # ---------- 숫자 쉼표 ----------
    check("1,120점", js_call("BCWShare.num(1120)") == "1,120")
    check("0점", js_call("BCWShare.num(0)") == "0")
    check("12,345,678", js_call("BCWShare.num(12345678)") == "12,345,678")
    check("음수·NaN 은 0", js_call("BCWShare.num(-5)") == "0" and js_call("BCWShare.num(NaN)") == "0")

    # ---------- 칸 주인 → 색 ----------
    players2 = [{"id": "me", "team": 0}, {"id": "b1", "team": 1}]
    players4 = [{"id": "me", "team": 0}, {"id": "p1", "team": 1}, {"id": "p2", "team": 2}, {"id": "p3", "team": 3}]
    check(
        "1:1 — 내 칸/상대 칸",
        js_call(f"BCWShare.ownerCode({json.dumps(players2)}, 'me', false, 'me')") == "mine"
        and js_call(f"BCWShare.ownerCode({json.dumps(players2)}, 'me', false, 'b1')") == "p1",
    )
    check(
        "4인전 — 명단 순서대로 🟥🟨🟩",
        [js_call(f"BCWShare.ownerCode({json.dumps(players4)}, 'me', false, '{pid}')") for pid in ("p1", "p2", "p3")]
        == ["p1", "p2", "p3"],
    )
    check("빈 칸(주인 없음) = open", js_call("BCWShare.ownerCode([], 'me', false, null)") == "open")
    team = [{"id": "me", "team": 0}, {"id": "mate", "team": 0}, {"id": "r1", "team": 1}, {"id": "r2", "team": 1}]
    check(
        "2:2 — 같은 팀은 내 색, 반대 팀은 🟥",
        js_call(f"BCWShare.ownerCode({json.dumps(team)}, 'me', true, 'mate')") == "mine"
        and js_call(f"BCWShare.ownerCode({json.dumps(team)}, 'me', true, 'r1')") == "p1"
        and js_call(f"BCWShare.ownerCode({json.dumps(team)}, 'me', true, 'r2')") == "p1",
    )

    # ---------- 판 모양 ----------
    rows = js_call(
        "BCWShare.buildRows("
        + json.dumps(cross_cells())
        + ", 7, " + json.dumps(players2) + ", 'me', false)"
    )
    check("판은 7줄", len(rows) == 7, len(rows))
    check("한 줄에 7칸", all(len(r) == 7 for r in rows), [len(r) for r in rows])
    check("글자 없는 칸은 막힘", rows[0][0] == "block" and rows[6][6] == "block")
    check("가운데 십자만 글자", [rows[3][c] for c in range(7)].count("open") == 7 and [rows[r][3] for r in range(7)].count("open") == 7)

    # 맞힌 칸·안 맞힌 칸 섞인 판
    owner_grid = [[("me" if (r, c) == (3, 3) else ("b1" if (r, c) == (3, 4) else None)) for c in range(7)] for r in range(7)]
    rows2 = js_call(
        "BCWShare.buildRows("
        + json.dumps(cross_cells(owner_grid))
        + ", 7, " + json.dumps(players2) + ", 'me', false)"
    )
    check("내가 맞힌 칸 = mine", rows2[3][3] == "mine")
    check("상대가 맞힌 칸 = p1", rows2[3][4] == "p1")
    check("아직 안 열린 칸 = open", rows2[3][5] == "open" and rows2[0][3] == "open")

    lines = js_call("BCWShare.gridLines(" + json.dumps(rows2) + ")")
    check("이모지 줄은 7글자(이모지 7개)", all(len(line) == 7 for line in lines), [len(x) for x in lines])
    check("3번째 줄 3번째 칸이 🟦", list(lines[3])[3] == "🟦", list(lines[3]))
    check("3번째 줄 4번째 칸이 🟥", list(lines[3])[4] == "🟥", list(lines[3]))
    check("막힌 칸이 ⬛", list(lines[0])[0] == "⬛", list(lines[0])[0])

    # ---------- 공유 글 ----------
    text = js_call(
        "BCWShare.shareText({title: '배틀 가로세로 · AI 1:1 승리 (+28 RP)', summary: '340점 · 클리어 2번', rows: "
        + json.dumps(rows2)
        + "})"
    )
    parts = text.split("\n")
    check("첫 줄 = 모드·결과", parts[0] == "배틀 가로세로 · AI 1:1 승리 (+28 RP)", parts[0])
    check("둘째 줄 = 점수 요약", parts[1] == "340점 · 클리어 2번", parts[1])
    check("셋째 줄부터 7×7 이모지", len(parts) == 2 + 7 + 1 and parts[2] == lines[0] and parts[8] == lines[6])
    check("마지막 줄 = 배포 주소", parts[-1] == "https://battle-crossword.pages.dev/", parts[-1])
    custom = js_call("BCWShare.shareText({title: 't', rows: [], url: 'https://example.com/x'})")
    check("주소는 바꿔 넣을 수 있다", custom.split("\n")[-1] == "https://example.com/x", custom)

    # ---------- 서버 RP 붙이기 (withRp) ----------
    # 기기가 계산한 RP는 서버의 너무 빠른 제출·하루 상한을 몰라서 쓰지 않는다. 서버가 준 값만 첫 줄 끝에 붙인다
    base = js_call("BCWShare.shareText({title: '배틀 가로세로 · AI 1:1 승리', summary: '340점', rows: []})")
    with_rp = js_call("BCWShare.withRp(" + json.dumps(base) + ", 1200)")
    check("서버 RP는 첫 줄 끝에", with_rp.split("\n")[0] == "배틀 가로세로 · AI 1:1 승리 (+1,200 RP)", with_rp.split("\n")[0])
    check("나머지 줄은 그대로", with_rp.split("\n")[1:] == base.split("\n")[1:])
    check("RP 0이면 안 붙임", js_call("BCWShare.withRp(" + json.dumps(base) + ", 0)") == base)
    check("응답 전(null)이면 안 붙임", js_call("BCWShare.withRp(" + json.dumps(base) + ", null)") == base)
    check("한 줄짜리 글에도 붙음", js_call("BCWShare.withRp('t', 5)") == "t (+5 RP)")
    check("결과 창은 서버 RP만 쓴다", "withServerRp(copyText, ticket)" in APP and "ticket.rp = " in APP)
    check("복사 글에 기기 계산 RP를 넣지 않는다", "battleShareText(res, rpDelta)" not in APP and "singleShareText(clears.total, rpDelta)" not in APP)

    # ---------- app.js 결선 ----------
    check("index.html 이 js/share.js 를 싣는다", 'src="js/share.js' in INDEX)
    check("index.html 이 js/quickwait.js 를 싣는다", 'src="js/quickwait.js' in INDEX)
    check("결과 자랑 복사 버튼 문구", ">결과 자랑 복사</button>" in APP)
    check("배틀 결과 창에 복사 버튼", 'id="resCopyBtn"' in APP and "battleShareText" in APP)
    check("타임어택 결과 창에 복사 버튼", "raceShareText(" in APP)
    check("싱글 자유 완성 창에 복사 버튼", "singleShareText(" in APP)
    check("클립보드 writeText 를 쓴다", "navigator.clipboard.writeText" in APP)
    check("execCommand('copy') 폴백", 'execCommand("copy")' in APP)
    check("복사 완료 토스트", "결과를 복사했어요" in APP)
    check("판 상태를 이모지로 옮긴다", "cellOwner(k)" in APP and "BCWShare" in APP)
    check("AI·팀 색을 share.js 에 맡긴다", "Share.buildRows" in APP)
    check("결과 버튼은 결과 창마다 새로 연결", APP.count('id="resCopyBtn"') >= 3, APP.count('id="resCopyBtn"'))

    # ---------- 마무리 ----------
    if FAILED:
        print(f"\n실패 {len(FAILED)}건: {', '.join(FAILED)}")
        sys.exit(1)
    print(f"\n전체 통과 ({COUNT[0]}개 항목)")


if __name__ == "__main__":
    main()
