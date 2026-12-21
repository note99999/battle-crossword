#!/usr/bin/env python3
"""치는 도중에 "땡"이 나오지 않는지 시험 (두벌식 · 단모음 · 천지인).

칸을 다 채우면 저절로 제출하는데, 틀렸다고 볼 때가 문제다. 키보드마다 글자를 만드는 길이 달라서
정답을 치는 도중에도 "다 채웠는데 틀린" 모습을 지나간다.
  - 두벌식: 여과 → 여, 역, 여과 (다음 글자의 첫소리가 받침으로 붙었다가 넘어간다)
  - 단모음: 같은 글쇠를 두 번 눌러 ㅑ ㅕ ㅛ ㅠ ㅒ ㅖ ㄲ ㄸ ㅃ ㅆ ㅉ 를 만든다 (아 → 야)
  - 천지인: ㅣ ㆍ ㅡ 로 모음을 짓고 (기 → 가 → 갸) 자음은 같은 글쇠로 돌린다 (각 → 갘 → 갂)
js/app.js 의 typedVerdict 를 그대로 잘라 quickjs 로 불러, 낱말 은행의 모든 낱말을 세 키보드로 쳐 본다.
  - 정답을 치는 도중에는 한 번도 "wrong"(곧바로 땡)이 나오면 안 된다
  - 끝까지 치면 "right"
  - 더 쳐도 정답이 될 수 없는 것은 "wrong" (곧바로 알려 준다)
키보드 흉내는 여기서 만든 모형이다 (실제 폰 키보드를 돌린 것이 아니다).

실행
  python3 tests/test_typing_keyboards.py
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
BANK = (ROOT / "js" / "wordbank.js").read_text(encoding="utf-8")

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


# ---------- 한글 ----------
LS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
VS = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
TS = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
COMP_T = {("ㄱ", "ㅅ"): "ㄳ", ("ㄴ", "ㅈ"): "ㄵ", ("ㄴ", "ㅎ"): "ㄶ", ("ㄹ", "ㄱ"): "ㄺ", ("ㄹ", "ㅁ"): "ㄻ", ("ㄹ", "ㅂ"): "ㄼ", ("ㄹ", "ㅅ"): "ㄽ", ("ㄹ", "ㅌ"): "ㄾ", ("ㄹ", "ㅍ"): "ㄿ", ("ㄹ", "ㅎ"): "ㅀ", ("ㅂ", "ㅅ"): "ㅄ"}
SPLIT_T = {v: k for k, v in COMP_T.items()}
COMP_V = {("ㅗ", "ㅏ"): "ㅘ", ("ㅗ", "ㅐ"): "ㅙ", ("ㅗ", "ㅣ"): "ㅚ", ("ㅜ", "ㅓ"): "ㅝ", ("ㅜ", "ㅔ"): "ㅞ", ("ㅜ", "ㅣ"): "ㅟ", ("ㅡ", "ㅣ"): "ㅢ"}
SPLIT_V = {v: k for k, v in COMP_V.items()}
DOUBLE = {"ㄲ": "ㄱ", "ㄸ": "ㄷ", "ㅃ": "ㅂ", "ㅆ": "ㅅ", "ㅉ": "ㅈ", "ㅑ": "ㅏ", "ㅕ": "ㅓ", "ㅛ": "ㅗ", "ㅠ": "ㅜ", "ㅒ": "ㅐ", "ㅖ": "ㅔ"}
DOUBLED = {v: k for k, v in DOUBLE.items()}


def parts(ch):
    c = ord(ch) - 0xAC00
    return LS[c // 588], VS[(c % 588) // 28], TS[c % 28]


def syl(l, v, t=""):
    return chr(0xAC00 + LS.index(l) * 588 + VS.index(v) * 28 + TS.index(t))


# ---------- 두벌식 · 단모음: 글쇠를 하나씩 넣는 조합기 ----------
class Composer:
    def __init__(self):
        self.out = ""
        self.L = self.V = self.T = ""

    def cur(self):
        if self.L and self.V:
            return syl(self.L, self.V, self.T)
        return self.L or self.V

    def text(self):
        return self.out + self.cur()

    def commit(self):
        self.out += self.cur()
        self.L = self.V = self.T = ""

    def cons(self, c):
        if self.L and self.V and not self.T and c in TS:
            self.T = c
        elif self.L and self.V and self.T and (self.T, c) in COMP_T:
            self.T = COMP_T[(self.T, c)]
        else:
            self.commit()
            self.L = c

    def vowel(self, v):
        if self.L and not self.V:
            self.V = v
        elif self.V and not self.T and (self.V, v) in COMP_V:
            self.V = COMP_V[(self.V, v)]
        elif self.L and self.V and self.T:
            a, b = SPLIT_T.get(self.T, ("", self.T))
            self.T = a
            self.commit()
            self.L, self.V = b, v
        else:
            self.commit()
            self.V = v

    # 단모음: 같은 글쇠를 한 번 더
    def double(self, base):
        d = DOUBLED[base]
        if base in VS:
            if self.V == base:
                self.V = d
            return
        if self.L == base and not self.V:
            self.L = d
        elif self.T == base and d in TS:
            self.T = d
        elif self.T == base:
            self.T = ""
            self.commit()
            self.L = d
        elif self.T in SPLIT_T and SPLIT_T[self.T][1] == base:
            self.T = SPLIT_T[self.T][0]
            self.commit()
            self.L = d

    def pause(self):
        self.commit()


def keys_2set(word):
    out = []
    for ch in word:
        l, v, t = parts(ch)
        out.append(("c", l))
        out += [("v", x) for x in SPLIT_V.get(v, (v,))]
        out += [("c", x) for x in SPLIT_T.get(t, (t,)) if x]
    return out


def states_2set(word):
    c = Composer()
    res = []
    for kind, k in keys_2set(word):
        c.cons(k) if kind == "c" else c.vowel(k)
        res.append(c.text())
    return res


def states_danmoeum(word):
    c = Composer()
    res = []
    prev = None
    for kind, k in keys_2set(word):
        base = DOUBLE.get(k)
        if base:
            if prev == base:
                c.pause()
            c.cons(base) if kind == "c" else c.vowel(base)
            res.append(c.text())
            c.double(base)
            res.append(c.text())
        else:
            if prev == k and k in DOUBLED:
                c.pause()  # 학교: ㄱ 을 이어 누르면 ㄲ 이 되므로 잠깐 쉰다
            c.cons(k) if kind == "c" else c.vowel(k)
            res.append(c.text())
        prev = base or k
    return res


# ---------- 천지인 ----------
CYCLES = ["ㄱㅋㄲ", "ㄴㄹ", "ㄷㅌㄸ", "ㅂㅍㅃ", "ㅅㅎㅆ", "ㅈㅊㅉ", "ㅇㅁ"]
STROKES = {"ㅣ": "I", "ㅏ": "ID", "ㅑ": "IDD", "ㅐ": "IDI", "ㅒ": "IDDI", "ㅓ": "DI", "ㅔ": "DII", "ㅕ": "DDI", "ㅖ": "DDII", "ㅗ": "DU", "ㅚ": "DUI", "ㅘ": "DUID", "ㅙ": "DUIDI", "ㅛ": "DDU", "ㅡ": "U", "ㅜ": "UD", "ㅠ": "UDD", "ㅟ": "UDI", "ㅝ": "UDDI", "ㅞ": "UDDII", "ㅢ": "UI"}
BY_STROKES = {v: k for k, v in STROKES.items()}


def cycle(c):
    g = next(x for x in CYCLES if c in x)
    return g, list(g[: g.index(c) + 1])


def states_cheonjiin(word, dots=("ㆍ", "ᆢ")):
    res = []
    done = []  # 다 친 글자 (l, v, t)
    last_group = None  # 바로 앞에 누른 자음 글쇠

    def prefix(n=None, t_last=None):
        s = "".join(syl(*x) for x in done[:n])
        if t_last is not None:
            l, v, _ = done[-1]
            s = "".join(syl(*x) for x in done[:-1]) + syl(l, v, t_last)
        return s

    for ch in word:
        l, v, t = parts(ch)
        g, cyc = cycle(l)
        paused = g == last_group
        for c in cyc:
            if done and not paused and not done[-1][2] and c in TS:
                res.append(prefix(t_last=c))  # 가 + ㅅ → 갓
            elif done and not paused and (done[-1][2], c) in COMP_T:
                res.append(prefix(t_last=COMP_T[(done[-1][2], c)]))  # 안 + ㅈ → 앉
            else:
                res.append(prefix() + c)
        st = ""
        for s in STROKES[v]:
            st += s
            if st in BY_STROKES:
                res.append(prefix() + syl(l, BY_STROKES[st]))
            else:
                res.append(prefix() + l + dots[len(st) - 1])
        last_group = None
        if t:
            a, b = SPLIT_T.get(t, (t, ""))
            ga, ca = cycle(a)
            for c in ca:
                res.append(prefix() + (syl(l, v, c) if c in TS else syl(l, v) + c))
            last_group = ga
            if b:
                gb, cb = cycle(b)
                for c in cb:
                    res.append(prefix() + (syl(l, v, COMP_T[(a, c)]) if (a, c) in COMP_T else syl(l, v, a) + c))
                last_group = gb
        done.append((l, v, t))
    return res


# ---------- app.js 의 판단을 그대로 ----------
def verdict_js():
    a = APP.index("  // ---------- 치는 글자를 판의 어느 칸에 쓸지 ----------")
    b = APP.index("  // ---------- 다 채우면 저절로 제출 ----------")
    ctx = quickjs.Context()
    ctx.eval("var S = { board: null };\n" + APP[a:b] + """
function run(json) {
  return JSON.stringify(JSON.parse(json).map(function (c) {
    var known = c.k;
    S.board = { letterAt: function (k) { return known[k] || ""; }, isKnown: function (k) { return !!known[k]; } };
    var chars = Array.from(c.w);
    var w = { word: c.w, len: chars.length, cells: chars.map(function (_, i) { return String(i); }) };
    return c.s.map(function (t) { return typedVerdict(w, t); });
  }));
}""")
    return lambda cases: json.loads(ctx.eval("run")(json.dumps(cases, ensure_ascii=False)))


def masks(n):
    """공개된 칸의 모양들: 없음, 첫 글자, 끝 글자, 가운데, 끝만 빼고, 첫 글자만 빼고."""
    out = [set(), {0}, {n - 1}]
    if n >= 3:
        out += [{1}, set(range(n - 1)), set(range(1, n))]
    seen = []
    for m in out:
        if m not in seen and len(m) < n:
            seen.append(m)
    return seen


def main():
    run = verdict_js()
    words = sorted(set(re.findall(r'\[\s*"([가-힣]{2,})"\s*,\s*"', BANK)))
    check("낱말 은행을 읽었다", len(words) > 2000, len(words))

    boards = {
        "두벌식": states_2set,
        "단모음": states_danmoeum,
        "천지인": states_cheonjiin,
        "천지인(가운뎃점)": lambda w: states_cheonjiin(w, ("·", "‥")),
    }
    for name, sim in boards.items():
        cases = []
        for w in words:
            for m in masks(len(w)):
                known = {str(i): w[i] for i in m}
                blanks = "".join(ch for i, ch in enumerate(w) if i not in m)
                cases.append({"w": w, "k": known, "s": sim(w), "how": "처음부터 다"})
                if m:
                    cases.append({"w": w, "k": known, "s": sim(blanks), "how": "빈칸만"})
        got = run([{"w": c["w"], "k": c["k"], "s": c["s"]} for c in cases])
        early, never = [], []
        for c, vs in zip(cases, got):
            if "right" not in vs:
                never.append((c["w"], c["k"], c["how"], c["s"][-1]))
                continue
            cut = vs.index("right")
            bad = [c["s"][i] for i in range(cut) if vs[i] == "wrong"]
            if bad:
                early.append((c["w"], c["k"], c["how"], bad))
        check(f"{name}: 정답을 치는 도중에 땡이 없다 ({len(cases):,}가지)", not early, f"{len(early)}건 예: {early[:4]}")
        check(f"{name}: 끝까지 치면 정답", not never, f"{len(never)}건 예: {never[:4]}")

    # 영상에서 본 것: 단모음으로 "야"를 치려고 ㅏ 를 두 번 누르는 사이 ("아")
    def one(word, known, typed):
        return run([{"w": word, "k": known, "s": [typed]}])[0][0]

    check("단모음: 이○ 에서 '아'는 기다린다 (야가 될 수 있다)", one("이야", {"0": "이"}, "아") == "wait")
    check("천지인: 과○ 에서 '지'는 기다린다 (자가 될 수 있다)", one("과자", {"0": "과"}, "지") == "wait")
    check("천지인: 낱자 + 점으로 끝나면 아직 치는 중", one("센서", {"0": "센"}, "ㅅㆍ") == "" and one("가서", {}, "가ㅅㆍ") == "")
    check("두벌식: 여○ 에서 처음부터 치는 '역'은 기다린다", one("여과", {"0": "여"}, "역") == "wait")
    check("달○ 에서 처음부터 치는 '닭'은 기다린다", one("달걀", {"0": "달"}, "닭") == "wait")

    # 더 쳐도 정답이 될 수 없으면 곧바로 알려 준다
    check("첫소리가 다르면 곧바로 땡", one("센서", {"0": "센"}, "아") == "wrong" and one("센서", {"0": "센"}, "나") == "wrong")
    check("다 쳤는데 앞 글자가 틀리면 곧바로 땡", one("센서", {}, "선서") == "wrong" and one("과학자", {}, "가학자") == "wrong")
    check("모음이 거꾸로면 곧바로 땡 (야 → 아 는 없다)", one("이아", {"0": "이"}, "야") == "wrong")
    check("받침이 다르면 곧바로 땡", one("가방", {"0": "가"}, "발") == "wrong")
    check("맞으면 정답", one("센서", {"0": "센"}, "서") == "right" and one("센서", {"0": "센"}, "센서") == "right")

    print()
    if FAILED:
        print(f"실패 {len(FAILED)}개 / {COUNT[0]}개")
        sys.exit(1)
    print(f"전체 통과 ({COUNT[0]}개 항목)")


if __name__ == "__main__":
    main()
