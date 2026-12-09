#!/usr/bin/env python3
"""js/sb.js 의 submitMatch 시험 — 네트워크 실패 재시도와 반환값 모양.

실제 Supabase 대신 rpc 결과를 미리 정해 두는 가짜 클라이언트를 끼워서
  - 성공: { ok: true, row } 로 돌려준다
  - 네트워크 오류(throw): 500ms 쉬었다 한 번 더 보낸다 (2번 호출)
  - 두 번 다 실패: { ok: false, reason: 'error' }
  - 인자 오류 같은 확정 오류(code 22023): 다시 보내지 않는다 (1번 호출)
  - 함수가 없는 DB(PGRST202): 앱이 직접 쓰지 않고 { ok: false, reason: 'no_function' }
를 확인한다. 브라우저·네트워크는 쓰지 않는다.

준비
  pip install quickjs

실행
  python3 tests/test_submit_match.py
"""
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import test_sb_auth as H  # POLYFILL · STUBS · CONFIG · SB(js/sb.js 본문) 를 그대로 쓴다

try:
    import quickjs
except ImportError:  # pragma: no cover
    sys.exit("quickjs 가 필요합니다: python3 -m pip install quickjs")


def run(rpc_results, insert_results=None):
    """rpc_results: 호출 순서대로 돌려줄 결과 목록. {'data':..,'error':..} 또는 {'throw': 메시지}.
    insert_results: matches 직접 쓰기(예전 DB) 결과 목록."""
    ctx = quickjs.Context()
    ctx.eval(H.POLYFILL)
    pre = (
        "globalThis.window = globalThis;\n"
        "var __store = {};\n"
        "var __url = new URL('https://battle-crossword.pages.dev/');\n"
        "var __assigned = [];\n"
        "var __saved = { id: 'anon-1', is_anonymous: true, identities: [] };\n"
        "var __rpcCalls = [];\n"
        "var __signOuts = [];\n"
        "var __anonCalls = 0;\n"
        "var __anonFail = false;\n"
        "var __inserts = [];\n"
        "var __script = " + json.dumps(rpc_results) + ";\n"
        "var __insertScript = " + json.dumps(insert_results or []) + ";\n"
        # quickjs 에는 setTimeout 이 없다 — 500ms 기다림을 바로 끝내 시험을 빠르게 한다
        "globalThis.setTimeout = function(fn){ fn(); return 0; };\n"
        "globalThis.clearTimeout = function(){};\n"
        "function __sess(user){ return { access_token:'t', refresh_token:'r', user: user }; }\n"
        "var __client = {\n"
        "  auth: {\n"
        "    getSession: async function(){ return { data: { session: __sess(__saved) }, error: null }; },\n"
        # 로그아웃한 뒤에 부르면 새 익명 계정(anon-2)을 준다 (계정 삭제 뒤 다시 시작하는 흐름)
        "    signInAnonymously: async function(){ __anonCalls++; if (__anonFail) return { data: null, error: { message: 'offline' } }; if (!__saved) __saved = { id: 'anon-2', is_anonymous: true, identities: [] }; return { data: { session: __sess(__saved) }, error: null }; },\n"
        "    exchangeCodeForSession: async function(){ return { data: {}, error: null }; },\n"
        "    setSession: async function(){ return { data: { session: __sess(__saved) }, error: null }; },\n"
        "    linkIdentity: async function(){ return { data: null, error: null }; },\n"
        "    signInWithOAuth: async function(){ return { data: null, error: null }; },\n"
        "    signOut: async function(o){ __signOuts.push((o && o.scope) || 'global'); __saved = null; return { error: null }; },\n"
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
        "      insert: async function(row){\n"
        "        __inserts.push({ table: table, row: row });\n"
        "        var r = __insertScript.length ? __insertScript.shift() : { error: null };\n"
        "        return { error: r.error === undefined ? null : r.error };\n"
        "      },\n"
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


def drain_until(ctx, expr, n=2000):
    for _ in range(n):
        ctx.execute_pending_job()
        if ctx.eval(expr):
            return


def submit(ctx, mode="ai-duel", extra=None):
    payload = {"mode": mode, "topic": "sports", "score": 1200, "clears": 2, "result": "win", "gameId": "g-1"}
    if extra:
        payload.update(extra)
    ctx.eval("SB.__done = null; SB.submitMatch(" + json.dumps(payload) + ").then(function(r){ SB.__done = r; })")
    for _ in range(2000):
        ctx.execute_pending_job()
        if ctx.eval("!!SB.__done"):
            break
    return json.loads(ctx.eval("JSON.stringify({ result: SB.__done, calls: __rpcCalls, inserts: __inserts, serverRp: SB.serverRp })"))


def delete_my_data(ctx, opts=None, before=""):
    ctx.eval(before + "SB.__done = null; SB.deleteMyData(" + json.dumps(opts or {}) + ").then(function(r){ SB.__done = r; })")
    for _ in range(2000):
        ctx.execute_pending_job()
        if ctx.eval("!!SB.__done"):
            break
    return json.loads(
        ctx.eval("JSON.stringify({ result: SB.__done, calls: __rpcCalls, signOuts: __signOuts, anonCalls: __anonCalls, userId: SB.userId, enabled: SB.enabled })")
    )


FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def check_true(name, cond, detail=""):
    return check(name, bool(cond), detail)


ROW = {"rp": 1500, "rp_delta": 1000, "wins": 3, "losses": 1, "draws": 0, "best_score": 1200, "flag": None}


def main():
    # 1) 성공 — { ok:true, row } 로 돌려주고 인자를 그대로 넘긴다
    s = submit(run([{"data": [ROW], "error": None}]))
    res = s["result"]
    check("성공 = ok true + row", bool(res and res.get("ok") is True and res.get("row", {}).get("rp") == 1500), res)
    check("성공 = rpc 한 번", len(s["calls"]) == 1, s["calls"])
    check("rpc 이름·인자", s["calls"][0]["fn"] == "submit_match" and s["calls"][0]["args"]["p_mode"] == "ai-duel" and s["calls"][0]["args"]["p_result"] == "win" and s["calls"][0]["args"]["p_game_id"] == "g-1", s["calls"][0])
    check("성공 = serverRp true", s["serverRp"] is True, s["serverRp"])
    cid = s["calls"][0]["args"].get("p_client_match_id")
    check_true("client_match_id = uuid", bool(re.match(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", cid or "")), cid)

    # 1-b) 클라이언트가 만든 client_match_id 는 그대로 쓴다 (한 판 = 한 id)
    s = submit(run([{"data": [ROW], "error": None}]), extra={"clientMatchId": "0b6f7c1e-1111-4222-8333-444455556666"})
    check("넘긴 client_match_id 그대로", s["calls"][0]["args"].get("p_client_match_id") == "0b6f7c1e-1111-4222-8333-444455556666", s["calls"][0]["args"])
    # 허용 문자만 남긴다 (이상한 값이 SQL 유니크 인덱스로 들어가지 않게)
    s = submit(run([{"data": [ROW], "error": None}]), extra={"clientMatchId": "a b@c/12345678"})
    check("client_match_id 문자 정리", s["calls"][0]["args"].get("p_client_match_id") == "abc12345678", s["calls"][0]["args"])

    # 2) 네트워크 실패 한 번 → 500ms 뒤 재시도해서 성공
    s = submit(run([{"throw": "TypeError: Failed to fetch"}, {"data": [ROW], "error": None}]))
    res = s["result"]
    check("네트워크 실패 후 재시도 성공", bool(res and res.get("ok") is True and res.get("row", {}).get("rp") == 1500), res)
    check("재시도 = rpc 두 번", len(s["calls"]) == 2, len(s["calls"]))
    ids = [c["args"].get("p_client_match_id") for c in s["calls"]]
    check_true("재시도에도 같은 client_match_id (이중 적립 방지)", bool(ids[0]) and ids[0] == ids[1], ids)

    # 3) 두 번 다 네트워크 실패 → 실패를 구분해 돌려준다
    s = submit(run([{"throw": "TypeError: Failed to fetch"}, {"throw": "TypeError: Failed to fetch"}]))
    res = s["result"]
    check("두 번 실패 = ok false reason error", bool(res and res.get("ok") is False and res.get("reason") == "error"), res)
    check("두 번 실패 = rpc 두 번", len(s["calls"]) == 2, len(s["calls"]))

    # 4) 확정 오류(잘못된 인자)는 다시 보내지 않는다
    s = submit(run([{"data": None, "error": {"code": "22023", "message": "bad result"}}]))
    res = s["result"]
    check("인자 오류 = 재시도 없이 실패", bool(res and res.get("ok") is False and res.get("reason") == "error") and len(s["calls"]) == 1, (res, len(s["calls"])))

    # 5) 함수가 없는 DB — 앱이 matches·RP를 직접 쓰지 않고(조작 방지) no_function 으로 알린다
    s = submit(run([{"data": None, "error": {"code": "PGRST202", "message": "Could not find the function"}}]))
    res = s["result"]
    check("함수 없음 = no_function", bool(res and res.get("ok") is False and res.get("reason") == "no_function"), res)
    check("함수 없음 = 직접 쓰기 안 함", len(s["inserts"]) == 0, s["inserts"])
    check("함수 없음 = serverRp false", s["serverRp"] is False, s["serverRp"])

    # 6) 잘못된 모드 같은 4xx 는 재시도하지 않는다 (code 22023 과 같은 규칙)
    s = submit(run([{"data": None, "error": {"code": "42501", "message": "permission denied"}}]))
    check("권한 오류 = 재시도 없음", len(s["calls"]) == 1, len(s["calls"]))

    # 7) 계정 삭제 — 예전 서버 함수(계정은 못 지움): 기록만 지워졌다고 알리고 세션은 그대로 둔다
    ctx = run([{"data": [{"deleted_matches": 7, "deleted_profile": 1}], "error": None}])
    d = delete_my_data(ctx)
    res = d["result"]
    check("삭제 성공 = ok + 건수", bool(res and res.get("ok") is True and res.get("matches") == 7 and res.get("profile") == 1), res)
    check("삭제 = rpc delete_my_data", d["calls"][0]["fn"] == "delete_my_data", d["calls"])
    check("예전 서버 함수 = account false", bool(res and res.get("account") is False and res.get("fresh") is False), res)
    check("계정이 안 지워졌으면 로그아웃하지 않는다", d["signOuts"] == [] and d["userId"] == "anon-1", d)

    # 8) 아직 delete_my_data 함수를 안 깐 DB — no_function 으로 알린다
    d = delete_my_data(run([{"data": None, "error": {"code": "PGRST202", "message": "Could not find the function"}}]))
    check("삭제 함수 없음 = no_function", bool(d["result"] and d["result"].get("ok") is False and d["result"].get("reason") == "no_function"), d["result"])

    # 9) 서버 오류 — error 로 알리고 성공이라고 하지 않는다
    d = delete_my_data(run([{"data": None, "error": {"code": "28000", "message": "login required"}}]))
    check("삭제 실패 = error", bool(d["result"] and d["result"].get("ok") is False and d["result"].get("reason") == "error"), d["result"])
    check("삭제 실패면 로그아웃하지 않는다", d["signOuts"] == [] and d["userId"] == "anon-1", d)

    # 10) 계정까지 지워졌다 — 이 기기 세션을 버리고(local) 새 익명 계정으로 다시 시작한다
    ctx = run([{"data": [{"deleted_matches": 3, "deleted_profile": 1, "deleted_account": 1}], "error": None}])
    d = delete_my_data(ctx, {"expectUserId": "anon-1"})
    res = d["result"]
    check("계정 삭제 = account true", bool(res and res.get("ok") is True and res.get("account") is True), res)
    check("계정 삭제 뒤 이 기기만 로그아웃(local)", d["signOuts"] == ["local"], d["signOuts"])
    check("새 익명 계정으로 바뀐다", bool(res and res.get("fresh") is True) and d["userId"] == "anon-2" and d["enabled"] is True, d)

    # 11) 계정은 지웠는데 새 익명 계정을 못 받았다 — 이번 실행에서는 서버에 쓰지 않는다
    ctx = run([{"data": [{"deleted_matches": 0, "deleted_profile": 1, "deleted_account": 1}], "error": None}])
    d = delete_my_data(ctx, {"expectUserId": "anon-1"}, before="__anonFail = true; ")
    res = d["result"]
    check("새 계정 실패 = fresh false", bool(res and res.get("ok") is True and res.get("account") is True and res.get("fresh") is False), res)
    check("새 계정 실패면 서버 쓰기 꺼짐", d["enabled"] is False and not d["userId"], d)

    # 12) 확인 창을 연 뒤 계정이 바뀌었다 — 지우지 않는다 (rpc 를 부르지도 않는다)
    ctx = run([{"data": [{"deleted_matches": 9, "deleted_profile": 1, "deleted_account": 1}], "error": None}])
    d = delete_my_data(ctx, {"expectUserId": "anon-1"}, before="__saved = { id: 'other-9', is_anonymous: false, identities: [] }; ")
    res = d["result"]
    check("계정이 바뀌었으면 account_changed", bool(res and res.get("ok") is False and res.get("reason") == "account_changed"), res)
    check("계정이 바뀌었으면 삭제를 부르지 않는다", d["calls"] == [], d["calls"])

    # 13) 세션을 확인하지 못했다(없음) — 지우지 않는다
    ctx = run([{"data": [{"deleted_matches": 9, "deleted_profile": 1, "deleted_account": 1}], "error": None}])
    d = delete_my_data(ctx, {"expectUserId": "anon-1"}, before="__saved = null; ")
    check("세션이 없으면 account_changed", bool(d["result"] and d["result"].get("reason") == "account_changed") and d["calls"] == [], d)

    print("\n" + ("전체 통과 ({}개 항목)".format(COUNT[0]) if not FAILED else "실패 {}건: {}".format(len(FAILED), ", ".join(FAILED))))
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())
