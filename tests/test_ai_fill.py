#!/usr/bin/env python3
"""빠른 대전 15초 대기 → AI 난입 시험.

js/quickwait.js 를 quickjs 로 그대로 불러 다음을 확인한다.
  - 대기 시작(0초): 남은 15초, 버튼은 아직 (ready=false)
  - 14.2초까지는 아직 버튼 없음, 15초가 되면 버튼(ready=true)
  - 사람으로 정원이 차면 full=true → 기다리지 않고 바로 시작
  - 방장이 아니거나 대기 중이 아니면(대기실 밖·게임 중) 아무것도 보이지 않는다
  - 빈자리 계산: 정원 안의 빈 자리만, AI가 앉은 자리는 빈자리가 아니다
  - AI가 낀 판의 서버 모드 이름: duel→ai-duel, ffa·ffa4→ai-ffa4, team22→ai-team22

그리고 index.html·app.js 에 그 판단이 실제로 연결돼 있는지(버튼·자동 시작·모드 전송) 글자로 확인한다.

네트워크·브라우저는 쓰지 않는다.

실행
  python3 tests/test_ai_fill.py
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
QUICK_JS = (ROOT / "js" / "quickwait.js").read_text(encoding="utf-8")
APP = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")
CSS = (ROOT / "css" / "style.css").read_text(encoding="utf-8")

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


def q(expr):
    ctx = quickjs.Context()
    ctx.eval(QUICK_JS)
    return json.loads(ctx.eval("JSON.stringify(" + expr + ")"))


T0 = 1_800_000_000_000  # 기준 시각 (ms)


def st(**kw):
    opts = {"host": True, "phase": "lobby", "startedAt": T0, "now": T0, "people": 1, "capacity": 2}
    opts.update(kw)
    return q("BCWQuickWait.state(" + json.dumps(opts) + ")")


def main():
    check("대기 시간 = 15초", q("BCWQuickWait.WAIT_MS") == 15000)

    # ---------- 15초 카운트다운 ----------
    s0 = st()
    check("대기 시작: 남은 15초", s0["left"] == 15, s0)
    check("대기 시작: 버튼 아직 없음", s0["ready"] is False and s0["show"] is True and s0["waiting"] is True, s0)
    check("7초 뒤: 남은 8초", st(now=T0 + 7000)["left"] == 8, st(now=T0 + 7000))
    s14 = st(now=T0 + 14200)
    check("14.2초: 남은 1초·버튼 없음", s14["left"] == 1 and s14["ready"] is False, s14)
    s15 = st(now=T0 + 15000)
    check("15초: 남은 0초·버튼 나온다", s15["left"] == 0 and s15["ready"] is True and s15["show"] is True, s15)
    s99 = st(now=T0 + 99000)
    check("그 뒤로도 계속 버튼", s99["ready"] is True and s99["left"] == 0, s99)
    check("빈자리 수: 1:1 한 명이면 1", s15["empty"] == 1, s15)
    check("빈자리 수: 4인전 한 명이면 3", st(capacity=4)["empty"] == 3, st(capacity=4)["empty"])

    # ---------- 사람으로 꽉 차면 바로 시작 ----------
    full = st(now=T0 + 3000, people=2)
    check("2/2 꽉 참: full", full["full"] is True, full)
    check("꽉 차면 카운트다운 대신 바로 시작", full["show"] is False, full)
    full4 = st(now=T0 + 3000, people=4, capacity=4)
    check("4/4 꽉 참도 같다", full4["full"] is True and full4["show"] is False, full4)
    check("꽉 차지 않았으면 full=false", st(now=T0 + 3000, people=3, capacity=4)["full"] is False)

    # ---------- 대기 중이 아닐 때 ----------
    check("방장이 아니면 표시 안 함", st(host=False)["show"] is False and st(host=False)["waiting"] is False)
    check("게임 중이면 표시 안 함", st(phase="game")["show"] is False and st(phase="game")["waiting"] is False)
    check("대기를 안 시작했으면(startedAt=0) 표시 안 함", st(startedAt=0)["show"] is False)
    check("남은 초는 음수로 안 내려간다", st(now=T0 - 60000)["left"] == 15, st(now=T0 - 60000)["left"])

    # ---------- 빈자리 계산 ----------
    check("빈 자리 [1,2] (1:1)", q("BCWQuickWait.emptySeats([{id:'me'}, null, null, null], 2)") == [1])
    check("빈 자리 [1,2,3] (4인전)", q("BCWQuickWait.emptySeats([{id:'me'}, null, null, null], 4)") == [1, 2, 3])
    check(
        "AI가 앉은 자리는 빈자리가 아니다",
        q("BCWQuickWait.emptySeats([{id:'me'}, null, {id:'b', bot:true}, null], 4)") == [1, 3],
    )
    check("꽉 차면 빈자리 없음", q("BCWQuickWait.emptySeats([{id:'a'}, {id:'b'}], 2)") == [])
    check("정원 밖 자리는 안 센다", q("BCWQuickWait.emptySeats([{id:'a'}, {id:'b'}, {id:'c'}, null], 2)") == [])

    # ---------- AI가 낀 판의 서버 모드 ----------
    check("1:1 + AI → ai-duel", q("BCWQuickWait.aiMode('duel')") == "ai-duel")
    check("4인전 + AI → ai-ffa4", q("BCWQuickWait.aiMode('ffa4')") == "ai-ffa4")
    check("온라인 4인전(ffa) + AI → ai-ffa4", q("BCWQuickWait.aiMode('ffa')") == "ai-ffa4")
    check("2:2 + AI → ai-team22", q("BCWQuickWait.aiMode('team22')") == "ai-team22")
    check("이미 ai- 모드여도 그대로", q("BCWQuickWait.aiMode('ai-team22')") == "ai-team22" and q("BCWQuickWait.aiMode('ai-ffa4')") == "ai-ffa4")
    check("모르는 값은 ai-duel", q("BCWQuickWait.aiMode('')") == "ai-duel")

    # ---------- 화면·코드 결선 ----------
    check("index.html: 대기 안내 상자", 'id="roomAiFill"' in INDEX)
    check("index.html: 안내 문구 줄", 'id="roomAiFillNote"' in INDEX)
    check("index.html: AI 채우기 버튼", 'id="roomAiFillBtn"' in INDEX and "빈자리 AI 채워서 바로 시작" in INDEX)
    check("index.html: 버튼은 처음엔 숨김", 'class="primary-btn ai-fill-btn hidden"' in INDEX)
    check("index.html: quickwait.js 를 싣는다", 'src="js/quickwait.js' in INDEX)
    check("style.css: 대기 상자 모양", ".ai-fill {" in CSS and ".copy-share-btn {" in CSS)
    check("app.js: 대기 타이머를 건다", "setInterval(quickWaitTick, 1000)" in APP)
    check("app.js: 빠른 대전으로 방을 만들면 대기 시작", APP.count("startQuickWait()") >= 2)
    check("app.js: 버튼 → AI 채우고 시작", "$(\"roomAiFillBtn\").addEventListener(\"click\", fillEmptySeatsWithAI)" in APP)
    check("app.js: 빈자리를 AI로 채운다", "QW.emptySeats(ON.seats, roomCapacity())" in APP and APP.count("addBotAt(seat)") >= 1)
    check("app.js: 꽉 차면 자동 시작", "if (quickWaitState().full)" in APP and "hostStart();" in APP)
    check("app.js: 대기 상태를 방장만 본다", "host: ON.isHost," in APP and 'phase: ON.phase,' in APP)
    check("app.js: 방을 나가면 대기 취소", APP.count("stopQuickWait()") >= 4)
    check("app.js: 결과 화면에서 빈 초를 그린다", "st.ready" in APP and "st.left" in APP)
    check("app.js: AI 낀 온라인 판은 ai- 모드로 전송", "hasBot ? aiMode(ON.rmode) : ON.rmode" in APP)
    check("app.js: AI 난입 판의 p_mode 계산", "hasBot ? aiMode(ON.rmode)" in APP and "QW.aiMode(m)" in APP)

    # ---------- 마무리 ----------
    if FAILED:
        print(f"\n실패 {len(FAILED)}건: {', '.join(FAILED)}")
        sys.exit(1)
    print(f"\n전체 통과 ({COUNT[0]}개 항목)")


if __name__ == "__main__":
    main()
