#!/usr/bin/env python3
"""오늘의 퍼즐 시험.

js/app.js 의 오늘의 퍼즐 도우미(날짜·번호·시드·판·연속 기록·시간 표시·자랑 글)를 그대로 잘라
js/wordbank.js · js/generator.js · js/board.js · js/share.js 와 함께 quickjs 로 불러 확인한다.
  - 한국 날짜(UTC+9) 기준: 한국 자정에 날짜가 바뀐다
  - 같은 날이면 몇 번을 짜도 똑같은 판(단어·위치·뜻풀이까지), 날이 바뀌면 다른 판
  - #1 = 2026-12-10, 하루에 1씩
  - 연속 기록: 오늘 풀었으면 오늘부터, 아직이면 어제부터 센다 / 하루 빠지면 끊긴다
  - 자랑 글: 제목(번호 없이)·시간·힌트·연속 + 🟩(맞힘)·🟨(힌트) 판 + ?daily 주소
그리고 index.html·app.js·style.css 에 실제로 연결돼 있는지 글자로 확인한다.

실행
  python3 tests/test_daily.py
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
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


def helpers_src():
    a = APP.index("  // ---------- 오늘의 퍼즐 ----------")
    b = APP.index("  function saveDaily() {")
    return APP[a:b]


def const_line(name):
    line = next(l for l in APP.splitlines() if l.strip().startswith(f"const {name} ="))
    return line.strip()


def make_ctx():
    ctx = quickjs.Context()
    ctx.eval("var window = globalThis;")
    for f in ("wordbank.js", "generator.js", "board.js", "share.js"):
        ctx.eval((ROOT / "js" / f).read_text(encoding="utf-8"))
    ctx.eval(
        """
        var __store = {};
        var Store = {
          getJSON: function (k, fb) { return k in __store ? JSON.parse(__store[k]) : fb; },
          setJSON: function (k, v) { __store[k] = JSON.stringify(v); },
        };
        var Share = window.BCWShare;
        """
    )
    for name in ("DAILY_EPOCH", "DAILY_PROGRESS", "DAILY_LOG", "DAILY_LOG_KEEP"):
        ctx.eval(const_line(name))
    ctx.eval(helpers_src())
    return ctx


def q(ctx, expr):
    return json.loads(ctx.eval("JSON.stringify(" + expr + ")"))


def main():
    ctx = make_ctx()

    # ---------- 날짜 ----------
    # 2026-12-10 14:59:59 UTC = 한국 23:59:59 → 아직 10일, 15:00 UTC = 한국 11일 0시
    check("한국 자정 직전은 그날", q(ctx, 'dailyKey(Date.parse("2026-12-10T14:59:59Z"))') == "2026-12-10")
    check("한국 자정이 지나면 다음 날", q(ctx, 'dailyKey(Date.parse("2026-12-10T15:00:00Z"))') == "2026-12-11")
    check("#1 = 2026-12-10", q(ctx, 'dailyNo("2026-12-10")') == 1)
    check("하루에 1씩 (#22 = 12-31, 해 넘김)", q(ctx, '[dailyNo("2026-12-31"), dailyNo("2027-01-01")]') == [22, 23])
    check("shiftDay 달·해 넘김", q(ctx, '[shiftDay("2026-12-31", 1), shiftDay("2027-03-01", -1)]') == ["2027-01-01", "2027-02-28"])
    check("다음 퍼즐까지 (한국 23:30 → 30분)", q(ctx, 'untilNextDaily(Date.parse("2026-12-10T14:30:00Z"))') == "30분")
    check("다음 퍼즐까지 (한국 0:00 → 24시간 0분)", q(ctx, 'untilNextDaily(Date.parse("2026-12-10T15:00:00Z"))') == "24시간 0분")

    # ---------- 판 결정론 ----------
    sig = "(function(p){return p.words.map(function(w){return w.word+w.dir+w.r+w.c+w.clue}).join('|')})"
    same = q(ctx, f'{sig}(dailyPuzzle("2026-12-10")) === {sig}(dailyPuzzle("2026-12-10"))')
    check("같은 날 = 같은 판 (단어·위치·뜻풀이)", same)
    # 새 context 에서 짜도 같다 (기기마다 같은 판)
    ctx2 = make_ctx()
    check("다른 기기(새로 불러도)도 같은 판", q(ctx, f'{sig}(dailyPuzzle("2026-12-10"))') == q(ctx2, f'{sig}(dailyPuzzle("2026-12-10"))'))
    # 판 짜기가 무거워서(quickjs) 14일만 한 번에 짜 본다
    days = q(ctx, f'(function(){{var out=[];for(var i=0;i<14;i++){{var p=dailyPuzzle(shiftDay("2026-12-10",i));out.push([{sig}(p),p.words.length,p.themeId])}}return out}})()')
    check("14일 동안 판이 모두 다르다", len(set(d[0] for d in days)) == 14)
    check("14일 모두 단어 8개 이상", min(d[1] for d in days) >= 8, [d[1] for d in days])
    check("12/10(#1)은 예전 판 그대로 = 여행·지리 (DAILY_ROTATE_PREV)", days[0][2] == "travel" == q(ctx, "DAILY_ROTATE_PREV"), days[0][2])
    check("12/11~12/23 주제가 모두 다르다", len(set(d[2] for d in days[1:])) == 13, [d[2] for d in days])
    check("판의 주제 = dailyThemeId", all(d[2] == q(ctx, f'dailyThemeId(shiftDay("2026-12-10",{i}))') for i, d in enumerate(days) if i), None)

    # ---------- 주제 돌리기 (판은 안 짜고 주제만, 100바퀴) ----------
    ids = q(ctx, '(function(){var o=[];for(var i=0;i<THEMES.length*100;i++)o.push(dailyThemeId(shiftDay("2026-12-11",i)));return o})()')
    n = q(ctx, "THEMES.length")
    check("바퀴마다 모든 주제가 한 번씩 (100바퀴)", all(len(set(ids[k*n:(k+1)*n])) == n for k in range(100)))
    check("이틀 연속 같은 주제 없음 (12/10→12/11 포함)", ids[0] != "travel" and all(ids[i] != ids[i-1] for i in range(1, len(ids))))
    check("12/10 전·당일은 예전 방식(null)", q(ctx, '[dailyThemeId("2026-12-10"), dailyThemeId("2026-12-09")]') == [None, None])
    check("같은 날 = 같은 주제 (다른 기기)", q(ctx, 'dailyThemeId("2027-06-30")') == q(ctx2, 'dailyThemeId("2027-06-30")'))
    check("시드는 1 이상 정수", q(ctx, '[dailySeed("2026-12-10"), dailySeed("2099-01-01")].every(function(v){return v>=1 && v===Math.floor(v)})'))

    # ---------- 연속 기록 ----------
    log = {"2026-12-08": {"ms": 1}, "2026-12-09": {"ms": 1}, "2026-12-10": {"ms": 1}, "2026-12-06": {"ms": 1}}
    L = json.dumps(log)
    check("오늘까지 3일 연속", q(ctx, f'dailyStreak({L}, "2026-12-10")') == 3)
    check("오늘 아직 안 풀어도 어제까지 연속은 유지", q(ctx, f'dailyStreak({L}, "2026-12-11")') == 3)
    check("하루 빠지면 0", q(ctx, f'dailyStreak({L}, "2026-12-12")') == 0)
    check("기록 없으면 0", q(ctx, 'dailyStreak({}, "2026-12-10")') == 0)

    # ---------- 기록 저장 ----------
    q(ctx, '(function(){var l={};for(var i=0;i<DAILY_LOG_KEEP+20;i++){l[shiftDay("2026-01-01",i)]={ms:1}}l["bad"]={ms:1};saveDailyLog(l);return 1})()')
    kept = q(ctx, "Object.keys(readDailyLog())")
    check("기록은 최근 DAILY_LOG_KEEP 날만, 이상한 키는 버림", len(kept) == q(ctx, "DAILY_LOG_KEEP") and "bad" not in kept and min(kept) > "2026-01-01")
    q(ctx, '(function(){__store[DAILY_LOG]="[1,2]";return 1})()')
    check("깨진 기록은 빈 기록으로", q(ctx, "readDailyLog()") == {})

    # ---------- 시간 표시 ----------
    check("시간 표시", q(ctx, "[fmtClock(0), fmtClock(65400), fmtClock(3725000)]") == ["0:00", "1:05", "1:02:05"])

    # ---------- 결과 판 · 자랑 글 ----------
    rows = q(ctx, """(function(){
      var b = new Board(dailyPuzzle("2026-12-10"));
      var k = Object.keys(b.solution)[3];
      b.hinted.add(k);
      return { rows: dailyRowsFromBoard(b), k: k, size: b.size, letters: Object.keys(b.solution).length };
    })()""")
    flat = "".join(rows["rows"])
    check("결과 판은 size×size", len(rows["rows"]) == rows["size"] and all(len(r) == rows["size"] for r in rows["rows"]))
    check("글자 칸 = s+h, 힌트 칸 1개", flat.count("s") + flat.count("h") == rows["letters"] and flat.count("h") == 1)
    r_, c_ = map(int, rows["k"].split("_"))
    check("힌트 칸 위치가 맞다", rows["rows"][r_][c_] == "h")
    text = q(ctx, 'dailyShareText("2026-12-12", {ms: 133000, hints: 2, rows: ["bsh"]}, 5)')
    lines = text.split("\n")
    check("자랑 글 제목 (번호 없음)", lines[0] == "가로세로 낱말배틀 📅 오늘의 퍼즐", lines[0])
    check("자랑 글 요약", lines[1] == "⏱ 2:13 · 💡 힌트 2 · 🔥 5일 연속", lines[1])
    check("자랑 글 판: ⬛🟩🟨", lines[2] == "⬛🟩🟨", lines[2])
    check("자랑 글 주소는 ?daily", lines[-1].endswith("/?daily"), lines[-1])

    # ---------- 화면 연결 ----------
    check("혼자 하기 화면에 오늘의 퍼즐 카드 · 홈에는 한 줄 알림", 'data-home="daily"' in INDEX and 'id="dailyCard"' in INDEX and 'id="dailyStreak"' in INDEX and INDEX.index('id="screenSingle"') < INDEX.index('id="dailyCard"') and 'id="homeDailyTag"' in INDEX)
    check("게임 화면에 오늘의 퍼즐 HUD", all(f'id="{i}"' in INDEX for i in ("dailyHud", "dailyTimer", "dailySolved", "dailyHints")))
    check("홈 카드 누르면 startDaily", 'home === "daily"' in APP and "startDaily();" in APP)
    check("?daily 링크로 들어오면 바로 오늘의 퍼즐", "/[?&]daily(=|&|$)/.test(location.search)" in APP)
    check("홈으로 가면 카드 다시 그림", "renderDailyCard();" in APP[APP.index("function goHome()"):APP.index("function buildPlayers(")])
    for fn in ("function goHome()", "function startSingle(", "function startSingleRace("):
        body = APP[APP.index(fn):APP.index(fn) + 900]
        check(f"{fn} 에서 오늘의 퍼즐 타이머 정리 (leaveDaily)", "leaveDaily();" in body)
    check("자유 퍼즐 저장(saveSingle)이 오늘의 퍼즐 진행을 덮어쓰지 않음", "if (S.daily) return saveDaily();" in APP)
    check("다 풀면 finishDaily", "if (S.daily) return finishDaily();" in APP)
    check("이미 푼 날은 다시 못 풀고 결과만", "if (readDailyLog()[key]) {" in APP and "showDailyResult(key, false);" in APP)
    check("오늘의 퍼즐은 최근 단어 피하기 없이 (기기마다 같은 판)", "generatePuzzle(dailyThemeId(key) || RANDOM_THEME, dailySeed(key), null)" in APP)
    check("시간은 화면을 볼 때만", 'document.visibilityState !== "hidden"' in APP)
    check("계급 점수는 자유 퍼즐과 같은 힌트 규칙", 'topic: "daily"' in APP and "Math.floor(Object.keys(b.solution).length / 4)" in APP)

    # ---------- 하루 한 번만 적립 (다른 폰·앱 데이터 지운 뒤 또 풀어도) ----------
    check("오늘의 퍼즐은 날짜로 정한 client_match_id 를 보낸다", 'clientMatchId: "daily-" + d.key' in APP)
    fn = APP[APP.index("  const matchIds = new Map();"):APP.index("  function recordCloudMatch(info) {")]
    mctx = quickjs.Context()
    mctx.eval("var n=0; var window={SB:{newMatchId:function(){n++;return 'rand-0000000'+n}}};" + fn)
    ids = q(mctx, '[clientMatchIdFor({clientMatchId:"daily-2026-12-11"}), clientMatchIdFor({clientMatchId:"daily-2026-12-11"}), clientMatchIdFor({mode:"single"}), clientMatchIdFor({mode:"single"})]')
    check("같은 날 오늘의 퍼즐 = 같은 id, 다른 판은 새 id", ids[0] == ids[1] == "daily-2026-12-11" and ids[2] != ids[3], ids)
    SQL = (ROOT / "supabase" / "server_rp.sql").read_text(encoding="utf-8")
    check("서버가 받는 모양 (8~64자 영숫자·_·-)", 8 <= len(ids[0]) <= 64 and "cid !~ '^[0-9A-Za-z_-]+$'" in SQL and all(c.isalnum() or c in "-_" for c in ids[0]))
    check("서버는 같은 client_match_id 면 처음 값을 돌려준다 (두 번 적립 안 함)", "where m.player_id = uid and m.client_match_id = cid;\n    if found then" in SQL)
    check("홈 카드 CSS", ".daily-card .daily-streak" in CSS)
    daily_ui = APP[APP.index("  // ---------- 오늘의 퍼즐 ----------"):APP.index("  // ---------- 단어 선택 ----------")]
    check("화면·공유 글에 퍼즐 번호(#N)를 쓰지 않는다", "#${" not in daily_ui and 'id="dailyNo"' not in INDEX)

    print()
    if FAILED:
        print(f"실패 {len(FAILED)}개 / {COUNT[0]}개")
        sys.exit(1)
    print(f"전체 통과 ({COUNT[0]}개 항목)")


if __name__ == "__main__":
    main()
