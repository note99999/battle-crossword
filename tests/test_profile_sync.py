#!/usr/bin/env python3
"""js/sb.js 의 프로필 조회(fetchProfileResult) 시험.

계정을 바꾸거나 복원할 때 서버 profiles 조회가 *실패* 한 것과 *기록이 없는 것* 은
완전히 다르다. 실패를 "기록 없음"으로 뭉뚱그리면 이 기기의 전적을 지우고 새 계정으로
덮어쓰게 되므로, sb.js 는 둘을 구분해서 돌려주고 js/app.js 는 실패 시 로컬을 보존한다.

  - 행이 있으면 { ok: true, row }
  - 행이 없으면 { ok: true, row: null }  ← 서버가 답한 "기록 없음"
  - 일시 오류(5xx·네트워크)는 한 번 더 시도한 뒤에도 실패하면 { ok: false }
  - 확정 오류(권한 등)는 다시 보내지 않고 { ok: false }
  - fetchProfile 은 예전처럼 행 또는 null (하위호환)

준비
  pip install quickjs

실행
  python3 tests/test_profile_sync.py
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import test_sb_auth as H  # POLYFILL · STUBS · CONFIG · SB(js/sb.js 본문) 를 그대로 쓴다

try:
    import quickjs
except ImportError:  # pragma: no cover
    sys.exit("quickjs 가 필요합니다: python3 -m pip install quickjs")


def run(script):
    """script: select 순서대로 돌려줄 결과 목록. {'data':..,'error':..} 또는 {'throw': 메시지}."""
    ctx = quickjs.Context()
    ctx.eval(H.POLYFILL)
    pre = (
        "globalThis.window = globalThis;\n"
        "var __store = {};\n"
        "var __url = new URL('https://battle-crossword.pages.dev/');\n"
        "var __assigned = [];\n"
        "var __saved = { id: 'anon-1', is_anonymous: true, identities: [] };\n"
        "var __selects = [];\n"
        "var __script = " + json.dumps(script) + ";\n"
        "globalThis.setTimeout = function(fn){ fn(); return 0; };\n"
        "globalThis.clearTimeout = function(){};\n"
        "function __sess(user){ return { access_token:'t', refresh_token:'r', user: user }; }\n"
        "function __chain(table, cols){\n"
        "  var q = {\n"
        "    eq: function(){ return q; },\n"
        "    maybeSingle: async function(){\n"
        "      __selects.push({ table: table, cols: cols });\n"
        "      var r = __script.length ? __script.shift() : { data: null, error: null };\n"
        "      if (r.throw) throw { message: r.throw };\n"
        "      return { data: r.data === undefined ? null : r.data, error: r.error === undefined ? null : r.error };\n"
        "    }\n"
        "  };\n"
        "  return q;\n"
        "}\n"
        "var __client = {\n"
        "  auth: {\n"
        "    getSession: async function(){ return { data: { session: __sess(__saved) }, error: null }; },\n"
        "    signInAnonymously: async function(){ return { data: { session: __sess(__saved) }, error: null }; },\n"
        "    exchangeCodeForSession: async function(){ return { data: {}, error: null }; },\n"
        "    setSession: async function(){ return { data: { session: __sess(__saved) }, error: null }; },\n"
        "    linkIdentity: async function(){ return { data: null, error: null }; },\n"
        "    signInWithOAuth: async function(){ return { data: null, error: null }; },\n"
        "    signOut: async function(){ __saved = null; return { error: null }; }\n"
        "  },\n"
        "  from: function(table){ return { select: function(cols){ return __chain(table, cols); } }; },\n"
        "  rpc: async function(){ return { data: null, error: null }; }\n"
        "};\n"
        "window.supabase = { createClient: function(){ return __client; } };\n"
    )
    ctx.eval(pre + H.STUBS + H.CONFIG + "\n" + H.SB)
    ctx.eval("SB.ready.then(function(){ SB.__ready = true; })")
    for _ in range(500):
        ctx.execute_pending_job()
        if ctx.eval("!!SB.__ready"):
            break
    return ctx


def call(ctx, js):
    ctx.eval("SB.__done = null; (" + js + ").then(function(r){ SB.__done = r; })")
    for _ in range(2000):
        ctx.execute_pending_job()
        if ctx.eval("!!SB.__done"):
            break
    return json.loads(ctx.eval("JSON.stringify({ result: SB.__done, selects: __selects })"))


FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


ROW = {"id": "anon-1", "nickname": "상훈", "avatar_id": "baechu", "rp": 900, "wins": 2, "losses": 1, "draws": 0, "best_score": 1200}


def main():
    # 1) 서버가 답했고 내 줄이 있다
    ctx = run([{"data": ROW, "error": None}])
    r = call(ctx, "SB.fetchProfileResult()")
    check("행 있음 = ok true + row", r["result"] == {"ok": True, "row": ROW}, r["result"])
    check("행 있음 = 조회 한 번", len(r["selects"]) == 1, len(r["selects"]))

    # 2) 서버가 답했는데 내 줄이 없다 (새 계정) — 실패가 아니다
    ctx = run([{"data": None, "error": None}])
    r = call(ctx, "SB.fetchProfileResult()")
    check("행 없음 = ok true + row null", r["result"] == {"ok": True, "row": None}, r["result"])

    # 3) 일시 오류(503) 한 번 → 500ms 뒤 재시도해서 성공
    ctx = run([{"data": None, "error": {"code": "503", "message": "service unavailable"}}, {"data": ROW, "error": None}])
    r = call(ctx, "SB.fetchProfileResult()")
    check("일시 오류 후 재시도 성공", r["result"] == {"ok": True, "row": ROW}, r["result"])
    check("일시 오류 = 조회 두 번", len(r["selects"]) == 2, len(r["selects"]))

    # 4) 네트워크가 계속 끊김 → ok false (로컬 기록을 건드리면 안 되는 상태)
    ctx = run([{"throw": "TypeError: Failed to fetch"}, {"throw": "TypeError: Failed to fetch"}])
    r = call(ctx, "SB.fetchProfileResult()")
    check("계속 실패 = ok false", r["result"].get("ok") is False and "error" in r["result"], r["result"])
    check("계속 실패 = 두 번 시도", len(r["selects"]) == 2, len(r["selects"]))

    # 5) 확정 오류(권한) → 다시 보내지 않는다
    ctx = run([{"data": None, "error": {"code": "42501", "message": "permission denied"}}])
    r = call(ctx, "SB.fetchProfileResult()")
    check("권한 오류 = ok false · 재시도 없음", r["result"].get("ok") is False and len(r["selects"]) == 1, (r["result"], len(r["selects"])))

    # 6) 하위호환: fetchProfile 은 행 또는 null (랭킹 조회가 쓴다)
    ctx = run([{"data": ROW, "error": None}])
    r = call(ctx, "SB.fetchProfile()")
    check("fetchProfile = 행", r["result"] == ROW, r["result"])
    ctx = run([{"data": None, "error": {"code": "500", "message": "boom"}}])
    r = call(ctx, "SB.fetchProfile()")
    check("fetchProfile = 오류면 null · 재시도 없음", r["result"] is None and len(r["selects"]) == 1, (r["result"], len(r["selects"])))

    print("\n" + ("전체 통과 ({}개 항목)".format(COUNT[0]) if not FAILED else "실패 {}건: {}".format(len(FAILED), ", ".join(FAILED))))
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())
