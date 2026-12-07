# 퍼즐 생성기 '단어 조합 다양성' 시뮬레이션 (Python + quickjs)
#
# 같은 주제로 연속 N판을 새로 짤 때, 최근 출제 단어 쿨다운(avoidWords)이 없던 예전 생성기와
# 지금 생성기를 나란히 돌려 수치로 비교한다.
#
# 사용법 (--old에는 비교할 예전 생성기를 준다. git 기록에서 꺼내면 된다)
#   git show bb82025:js/generator.js > /tmp/old_generator.js
#   python3 tools/sim_diversity.py --old /tmp/old_generator.js
#   python3 tools/sim_diversity.py --old /tmp/old_generator.js --games 6 --series 30 --themes daily,it,econ,random
#
# 재는 것 (한 시리즈 = 같은 주제로 연속 N판)
# - 6판 동안 나온 고유 단어 수 / 전체 단어 수
# - 직전 판 대비 중복률 (판마다 |이번 판 ∩ 직전 판| / |이번 판| 의 평균)
# - 6판 누적 중복 단어 수 (2판째부터 이미 앞 판에 나온 단어 수 합)
# - 판당 평균 단어 수
# - 판 밖 / 붙은 칸 / 글자 충돌 문제 건수 (0이어야 한다)
import argparse
import json
import pathlib
import random
import re
import statistics
import sys

import quickjs

ROOT = pathlib.Path(__file__).resolve().parent.parent

INSPECT_JS = r"""
function inspectPuzzle(p) {
  const errs = [];
  const before = __warns.length;
  const b = new Board(p);
  if (__warns.length > before) errs.push("char-conflict");
  for (const w of b.words) {
    for (const k of w.cells) {
      const rc = parseKey(k);
      if (rc[0] < 0 || rc[1] < 0 || rc[0] >= p.size || rc[1] >= p.size) errs.push("outside");
    }
  }
  for (let r = 0; r < p.size; r++) {
    for (let c = 0; c < p.size; c++) {
      const k = key(r, c);
      if (!b.isLetter(k)) continue;
      const dirs = [[0, 1, "h"], [1, 0, "v"]];
      for (const d of dirs) {
        const n = key(r + d[0], c + d[1]);
        if (!b.isLetter(n)) continue;
        const ok = b.wordsAt(k).some((w) => w.dir === d[2] && w.cells.indexOf(n) >= 0);
        if (!ok) errs.push("adjacent");
      }
    }
  }
  return errs;
}

// useRecent=true면 화면(app.js)과 같은 방식으로 주제별 최근 60단어를 굴린다
function simulate(themeId, seeds, useRecent, recentLimit) {
  const recent = {};
  const games = [];
  for (const seed of seeds) {
    const get = useRecent ? (tid) => recent[tid] || [] : null;
    const p = generatePuzzle(themeId, seed, useRecent ? get : null);
    const words = p.words.map((w) => w.word);
    if (useRecent) {
      const list = recent[p.themeId] || (recent[p.themeId] = []);
      for (const w of words) list.push(w);
      while (list.length > recentLimit) list.shift();
    }
    games.push({ themeId: p.themeId, words: words, errs: inspectPuzzle(p) });
  }
  return games;
}
"""


def make_ctx(generator_path):
    ctx = quickjs.Context()
    ctx.eval("var __warns = []; var console = { warn: (m) => __warns.push(m), log: () => {} };")
    src = "\n\n".join((ROOT / f).read_text(encoding="utf-8") for f in ["js/wordbank.js", "js/board.js"])
    src += "\n\n" + pathlib.Path(generator_path).read_text(encoding="utf-8")
    src += "\n\n" + INSPECT_JS
    # 키가 겹치지 않도록 한 스크립트로 이어 붙인다 (standalone 빌드와 같은 방식)
    ctx.eval(src)
    return ctx


def run_series(ctx, theme, seeds, use_recent, recent_limit):
    call = (
        f"JSON.stringify(simulate({json.dumps(theme)}, {json.dumps(seeds)}, "
        f"{'true' if use_recent else 'false'}, {int(recent_limit)}))"
    )
    return json.loads(ctx.eval(call))


def summarize(series):
    """series: [ [game, game, ...], ... ]  (한 시리즈 = 연속 N판)"""
    uniq_all, total_all, avg_words = 0, 0, []
    dup_rate, cumulative_dups, errors = [], [], 0
    for games in series:
        seen = set()
        prev = set()
        dups = 0
        for i, g in enumerate(games):
            words = g["words"]
            cur = set(words)
            total_all += len(words)
            avg_words.append(len(words))
            if i > 0:
                dup_rate.append(len(cur & prev) / max(1, len(cur)))
                dups += len(cur & seen)
            errors += len(g["errs"])
            seen |= cur
            prev = cur
        uniq_all += len(seen)
        cumulative_dups.append(dups)
    n = len(series)
    return {
        "series": n,
        "unique_words_per_series": round(uniq_all / n, 2),
        "total_words_per_series": round(total_all / n, 2),
        "prev_duplicate_rate_pct": round(100 * statistics.mean(dup_rate), 2) if dup_rate else 0.0,
        "cumulative_duplicate_words_per_series": round(statistics.mean(cumulative_dups), 2) if cumulative_dups else 0.0,
        "avg_words_per_puzzle": round(statistics.mean(avg_words), 2),
        "puzzle_errors": errors,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--old", required=True, help="예전 generator.js 경로 (예: /tmp/old_generator.js)")
    ap.add_argument("--games", type=int, default=6)
    ap.add_argument("--series", type=int, default=30, help="주제마다 시리즈(연속 N판 세트) 몇 개")
    ap.add_argument("--themes", default="daily,food,it,econ,random")
    ap.add_argument("--recent-limit", type=int, default=60)
    args = ap.parse_args()

    themes = [t.strip() for t in args.themes.split(",") if t.strip()]
    rnd = random.Random(20261207)
    seed_sets = [[rnd.randrange(1, 2147483646) for _ in range(args.games)] for _ in range(args.series)]

    old_ctx = make_ctx(args.old)
    new_ctx = make_ctx(ROOT / "js/generator.js")

    print(f"연속 {args.games}판 × {args.series}시리즈 · 주제 {', '.join(themes)} · 최근 단어 {args.recent_limit}개")
    print(f"{'주제':8s} {'방식':6s} {'판당단어':>7s} {'고유단어':>7s} {'전체단어':>7s} {'직전중복률':>8s} {'누적중복':>7s} {'오류':>4s}")
    grand = {"old": [], "new": []}
    for theme in themes:
        rows = {}
        for tag, ctx, use_recent in (("기존", old_ctx, False), ("개선", new_ctx, True)):
            series_runs = [run_series(ctx, theme, seeds, use_recent, args.recent_limit) for seeds in seed_sets]
            s = summarize(series_runs)
            rows[tag] = s
            grand["old" if tag == "기존" else "new"].append(s)
            print(
                f"{theme:8s} {tag:6s} {s['avg_words_per_puzzle']:7.2f} {s['unique_words_per_series']:7.2f} "
                f"{s['total_words_per_series']:7.2f} {s['prev_duplicate_rate_pct']:7.2f}% "
                f"{s['cumulative_duplicate_words_per_series']:7.2f} {s['puzzle_errors']:4d}"
            )
        o, n = rows["기존"], rows["개선"]
        d_rate = n["prev_duplicate_rate_pct"] - o["prev_duplicate_rate_pct"]
        d_uniq = n["unique_words_per_series"] - o["unique_words_per_series"]
        print(f"{'':8s} {'차이':6s} {'':>7s} {d_uniq:+7.2f} {'':>7s} {d_rate:+8.2f}%p")
        print()

    def avg(rows, k):
        return round(statistics.mean(r[k] for r in rows), 2)

    print("== 전체 평균 ==")
    for tag in ("old", "new"):
        rows = grand[tag]
        print(
            f"{'기존' if tag == 'old' else '개선'}: 판당 {avg(rows, 'avg_words_per_puzzle')}단어 · "
            f"고유 {avg(rows, 'unique_words_per_series')}단어/{avg(rows, 'total_words_per_series')}단어 · "
            f"직전 판 중복 {avg(rows, 'prev_duplicate_rate_pct')}% · "
            f"누적 중복 {avg(rows, 'cumulative_duplicate_words_per_series')}단어 · "
            f"오류 {sum(r['puzzle_errors'] for r in rows)}건"
        )

    # 결정론: 같은 seed + 같은 최근 목록이면 항상 같은 판 (그리고 최근 목록이 다르면 다른 판)
    det = json.loads(
        new_ctx.eval(
            "JSON.stringify([JSON.stringify(generatePuzzle('daily', 12345)), "
            "JSON.stringify(generatePuzzle('daily', 12345))])"
        )
    )
    print(f"\n같은 seed 같은 조건 재현: {'OK' if det[0] == det[1] else '실패'}")
    det2 = json.loads(
        new_ctx.eval(
            "JSON.stringify([JSON.stringify(generatePuzzle('daily', 12345, ['월세','전세','이사','청소','빨래'])), "
            "JSON.stringify(generatePuzzle('daily', 12345, ['월세','전세','이사','청소','빨래']))])"
        )
    )
    print(f"같은 seed + 같은 최근 목록 재현: {'OK' if det2[0] == det2[1] else '실패'}")
    avoided = json.loads(
        new_ctx.eval(
            "JSON.stringify((() => { const all = THEMES.find((t) => t.id === 'daily').words.map((w) => w[0]);"
            " const p = generatePuzzle('daily', 777, all); return p.words.map((w) => w.word); })())"
        )
    )
    print(f"주제 단어 전부를 최근 목록으로 줬을 때 쓴 단어: {', '.join(avoided)}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
