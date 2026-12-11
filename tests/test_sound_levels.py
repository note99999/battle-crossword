#!/usr/bin/env python3
"""js/sound.js 의 효과음·진동 세기가 '폰 스피커에서 들리는' 수준으로 유지되는지 검사한다.

2026-12-11 사용자 지적: "정답 맞췄을 때 효과음+진동이 너무 작고 아예 안 들림,
버튼 선택할 때 누르는 효과음 소리 너무 작음". 그때 올린 값들이 나중에 다시
작아지지 않게 하한선만 잡는다 (정확한 값은 자유롭게 조정해도 된다).

준비
  pip install quickjs        (python3 -m pip install quickjs)

실행
  python3 tests/test_sound_levels.py
"""
import pathlib
import re
import sys

try:
    import quickjs
except ImportError:  # pragma: no cover - 개발 환경 안내용
    print("[건너뜀] quickjs 없음 — python3 -m pip install quickjs")
    sys.exit(0)

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = (ROOT / "js" / "sound.js").read_text(encoding="utf-8")
fails = 0
checks = 0


def check(name, ok, detail=""):
    global fails, checks
    checks += 1
    if not ok:
        fails += 1
        print(f"  ✗ {name} {detail}")


# 1) 문법이 깨지지 않았는지 (new Function은 컴파일만 하고 실행하지 않는다)
ctx = quickjs.Context()
ctx.eval("var SRC = " + repr(SRC) + ";")
try:
    ctx.eval('new Function(SRC); "ok"')
    syntax_ok = True
except Exception as e:  # noqa: BLE001
    syntax_ok = False
    print("  문법 오류:", e)
check("sound.js 문법", syntax_ok)

# 2) 전체 게인
m = re.search(r"const VOL_BOOST = ([0-9.]+);", SRC)
check("VOL_BOOST 있음", bool(m))
if m:
    check("VOL_BOOST >= 3.0 (폰 스피커용)", float(m.group(1)) >= 3.0, f"= {m.group(1)}")

# 3) 버튼 클릭음: 몸통 게인·대역
m = re.search(r"exponentialRampToValueAtTime\(([0-9.]+), t0 \+ 0\.003\)", SRC)
check("tapPop 몸통 게인 있음", bool(m))
if m:
    check("tapPop 몸통 게인 >= 0.2", float(m.group(1)) >= 0.2, f"= {m.group(1)}")
check(
    "tapPop 몸통 주파수가 폰 스피커 대역(360~680Hz)",
    "setValueAtTime(680, t0)" in SRC and "exponentialRampToValueAtTime(360, t0 + 0.045)" in SRC,
)

# 4) 정답음: 타격 펀치가 저역에만 있으면 폰 스피커에서 사라진다
check("정답 펀치가 200Hz 이상에서 시작", "setValueAtTime(260, t0)" in SRC and "exponentialRampToValueAtTime(95, t0 + 0.095)" in SRC)
m = re.search(r"bellSeq\(\[1046\.5, 1318\.5, 1568\], 0\.07, \{ dur: 0\.34, vol: ([0-9.]+)", SRC)
check("정답 벨 게인 >= 0.35", bool(m) and float(m.group(1)) >= 0.35, f"= {m.group(1) if m else '없음'}")
m = re.search(r"bell\(2093, 0\.45, \{ vol: ([0-9.]+)", SRC)
check("정답 옥타브 배음 >= 0.1", bool(m) and float(m.group(1)) >= 0.1, f"= {m.group(1) if m else '없음'}")
m = re.search(r"ng\.gain\.value = (0\.36);", SRC)
check("정답 스냅 노이즈 0.36", bool(m))

# 5) 진동: capHaptics가 90ms 이상을 HEAVY로 본다
block = re.search(r"const HAPTIC = \{(.*?)\};", SRC, re.S)
check("HAPTIC 표 있음", bool(block))
if block:
    for name in ("correct", "clear"):
        m = re.search(rf"{name}: \[([0-9, ]+)\]", block.group(1))
        peak = max(int(x) for x in re.findall(r"\d+", m.group(1))) if m else -1
        check(f"HAPTIC.{name} 최대 {peak}ms >= 90 (HEAVY)", peak >= 90)
check("capHaptics HEAVY 기준 90ms", "peak >= 90" in SRC)

# 6) iOS 사파리는 진동이 막혀 있다는 안내 주석 유지 (지우면 오해를 산다)
check("iOS 진동 차단 주석 유지", "iOS 사파리는 애플 정책상 막혀 있다" in SRC)

if fails:
    print(f"실패 {fails}건 / 검사 {checks}건")
    sys.exit(1)
print(f"전체 통과 ({checks}개 항목)")
