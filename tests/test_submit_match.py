#!/usr/bin/env python3
"""js/sb.js 의 submitMatch 시험 — 네트워크 실패 재시도와 반환값 모양.

실제 Supabase 대신 rpc 결과를 미리 정해 두는 가짜 클라이언트를 끼워서
  - 성공: { ok: true, row } 로 돌려준다
  - 네트워크 오류(throw): 500ms 쉬었다 한 번 더 보낸다 (2번 호출)
  - 두 번 다 실패: { ok: false, reason: 'error' }
  - 인자 오류 같은 확정 오류(code 22023): 다시 보내지 않는다 (1번 호출)
  - 함수가 없는 예전 DB(PGRST202): 직접 쓰기로 대신하고 { ok: false, reason: 'no_function' }
를 확인한다. 브라우저·네트워크는 쓰지 않는다.

준비
  pip install quickjs

실행
  python3 tests/test_submit_match.py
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


def run(rpc_results):
    """rpc_results: 호출 순서대로 돌려줄 결과 목록. {'data':..,'error':..} 또는 {'throw': 메시지}."""
    ctx = quickjs.Context()
    ctx.eval(H.POLYFILL)
    pre = (
        "globalThis.window = globalThis;\n"
        "var __store = {};\n"
        "var __url = new URL('https://battle-crossword.pages.dev/');\n"
        "var __assigned = [];\n"
        "var __saved = { id: 'anon-1', is_anonymous: true, identities: [] };\n"
        "var __rpcCalls = [];\n"
        "var __inserts = [];\n"
        "var __script = " + json.dumps(rpc_results) + ";\n"
        # quickjs 에는 setTimeout 이 없다 — 500ms 기다림을 바로 끝내 시험을 빠르게 한다
        "globalThis.setTimeout = function(fn){ fn(); return 0; };\n"
        "globalThis.clearTimeout = function(){};\n"
        "function __sess(user){ return { access_token:'t', refresh_token:'r', user: user }; }\n"
        "var __client = {\n"
        "  auth: {\n"
        "    getSession: async function(){ return { data: { session: __sess(__saved) }, error: null }; },\n"
        "    signInAnonymously: async function(){ return { data: { session: __sess(__saved) }, error: null }; },\n"
        "    exchangeCodeForSession: async function(){ return { data: {}, error: null }; },\n"
        "    setSession: async function(){ return { data: { session: __sess(__saved) }, error: null }; },\n"
        "    linkIdentity: async function(){ return { data: null, error: null }; },\n"
        "    signInWithOAuth: async function(){ return { data: null, error: null }; },\n"
        "    signOut: async function(){ __saved = null; return { error: null }; },\n"
        "    onAuthStateChange: function(){ return { data: { subscription: { unsubscribe: function(){} } } }; }\n"
        "  },\n"
        "  rpc: async function(fn, args){\n"
        "    __rpcCalls.push({ fn: fn, args: args });\n"
        "    var r = __script.length ? __script.shift() : { data: null, error: null };\n"
        "    if (r.throw) throw { message: r.throw };\n"
        "    return { data: r.data === undefined ? null : r.data, error: r.error === undefined ? null : r.error };\n"
        "  },\n"
        "  from: function(table){\n"
        "    return {\n"
        "      insert: async function(row){ __inserts.push({ table: table, row: row }); return { error: null }; },\n"
        "      upsert: async function(row){ return { error: null }; },\n"
        "      select: function(){ var q = { eq: function(){ return q; }, gt: function(){ return q; }, maybeSingle: async function(){ return { data: null, error: null }; }, then: function(r){ r({ data: [], error: null }); } }; return q; }\n"
        "    };\n"
        "  }\n"
        "};\n"
        "window.supabase = { createClient: function(){ return __client; } };\n"
    )
    ctx.eval(pre + H.STUBS + H.CONFIG + "\n" + H.SB)
    ctx.eval("SB.ready.then(function(){ SB.__ready = true; })")
    drain(ctx)
    return ctx


def drain(ctx, n=2000):
    for _ in range(n):
        ctx.execute_pending_job()
        if ctx.eval("!!SB.__ready"):
            return


def submit(ctx, mode="ai-duel"):
    ctx.eval("SB.__done = null; SB.submitMatch(" + json.dumps({
        "mode": mode, "topic": "sports", "score": 1200, "clears": 2, "result": "win", "gameId": "g-1",
    }) + ").then(function(r){ SB.__done = r; })")
    for _ in range(2000):
        ctx.execute_pending_job()
        if ctx.eval("!!SB.__done"):
            break
    return json.loads(ctx.eval("JSON.stringify({ result: SB.__done, calls: __rpcCalls, inserts: __inserts, serverRp: SB.serverRp })"))


FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


ROW = {"rp": 1500, "rp_delta": 1000, "wins": 3, "losses": 1, "draws": 0, "best_score": 1200, "flag": None}


def main():
    # 1) 성공 — { ok:true, row } 로 돌려주고 인자를 그대로 넘긴다
    s = submit(run([{"data": [ROW], "error": None}]))
    res = s["result"]
    check("성공 = ok true + row", bool(res and res.get("ok") is True and res.get("row", {}).get("rp") == 1500), res)
    check("성공 = rpc 한 번", len(s["calls"]) == 1, s["calls"])
    check("rpc 이름·인자", s["calls"][0]["fn"] == "submit_match" and s["calls"][0]["args"]["p_mode"] == "ai-duel" and s["calls"][0]["args"]["p_result"] == "win" and s["calls"][0]["args"]["p_game_id"] == "g-1", s["calls"][0])
    check("성공 = serverRp true", s["serverRp"] is True, s["serverRp"])

    # 2) 네트워크 실패 한 번 → 500ms 뒤 재시도해서 성공
    s = submit(run([{"throw": "TypeError: Failed to fetch"}, {"data": [ROW], "error": None}]))
    res = s["result"]
    check("네트워크 실패 후 재시도 성공", bool(res and res.get("ok") is True and res.get("row", {}).get("rp") == 1500), res)
    check("재시도 = rpc 두 번", len(s["calls"]) == 2, len(s["calls"]))

    # 3) 두 번 다 네트워크 실패 → 실패를 구분해 돌려준다
    s = submit(run([{"throw": "TypeError: Failed to fetch"}, {"throw": "TypeError: Failed to fetch"}]))
    res = s["result"]
    check("두 번 실패 = ok false reason error", bool(res and res.get("ok") is False and res.get("reason") == "error"), res)
    check("두 번 실패 = rpc 두 번", len(s["calls"]) == 2, len(s["calls"]))

    # 4) 확정 오류(잘못된 인자)는 다시 보내지 않는다
    s = submit(run([{"data": None, "error": {"code": "22023", "message": "bad result"}}]))
    res = s["result"]
    check("인자 오류 = 재시도 없이 실패", bool(res and res.get("ok") is False and res.get("reason") == "error") and len(s["calls"]) == 1, (res, len(s["calls"])))

    # 5) 함수가 없는 예전 DB — 직접 쓰기로 대신하고 no_function 으로 알린다
    s = submit(run([{"data": None, "error": {"code": "PGRST202", "message": "Could not find the function"}}]))
    res = s["result"]
    check("함수 없음 = no_function", bool(res and res.get("ok") is False and res.get("reason") == "no_function"), res)
    check("함수 없음 = matches 직접 쓰기", len(s["inserts"]) == 1 and s["inserts"][0]["table"] == "matches", s["inserts"])
    check("함수 없음 = serverRp false", s["serverRp"] is False, s["serverRp"])

    # 6) 잘못된 모드 같은 4xx 는 재시도하지 않는다 (code 22023 과 같은 규칙)
    s = submit(run([{"data": None, "error": {"code": "42501", "message": "permission denied"}}]))
    check("권한 오류 = 재시도 없음", len(s["calls"]) == 1, len(s["calls"]))

    print("\n" + ("전체 통과 ({}개 항목)".format(COUNT[0]) if not FAILED else "실패 {}건: {}".format(len(FAILED), ", ".join(FAILED))))
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())
