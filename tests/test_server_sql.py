#!/usr/bin/env python3
"""supabase/server_rp.sql 시험 (정적으로 읽어서 확인).

Supabase SQL Editor에 그대로 붙이는 파일이라, 여기서 한 줄이 빠지면 실제 서버에서만
문제가 드러난다. 그래서 필요한 조각이 다 있는지 + PL/pgSQL 문법이 맞는지 확인한다.

  - matches.client_match_id 열과 (player_id, client_match_id) 유니크 인덱스
  - submit_match: 같은 판이면 처음 값을 그대로 돌려주는 멱등 처리(조기 반환 + on conflict)
  - submit_match: 예전 6인자 호출과 하위호환 (p_game_id·p_client_match_id 기본값, 6인자 함수는 지움)
  - delete_my_data: auth.uid() 본인 것만(기록 + 계정 auth.users) 지우고 건수를 돌려준다
  - 권한: 함수는 authenticated 만 실행, 표에는 직접 insert/update/delete 금지

pglast 가 있으면 SQL·PL/pgSQL 문법까지 검사한다 (없으면 건너뛴다).
  pip install pglast

실행
  python3 tests/test_server_sql.py
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SQL = (ROOT / "supabase" / "server_rp.sql").read_text(encoding="utf-8")

FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def main():
    # ---------- 열·인덱스 ----------
    check("matches.client_match_id 열", "alter table public.matches add column if not exists client_match_id text;" in SQL)
    check(
        "client_match_id 유니크 인덱스(부분)",
        re.search(
            r"create unique index if not exists matches_client_match_uidx\s+on public\.matches \(player_id, client_match_id\)\s+where client_match_id is not null;",
            SQL,
        )
        is not None,
    )

    # ---------- submit_match 멱등성 ----------
    check("같은 판 조기 반환", "이미 받은 판이면 처음 결과를 그대로 돌려준다" in SQL and "where m.player_id = uid and m.client_match_id = cid;" in SQL)
    check("동시 중복 방지(on conflict)", "on conflict (player_id, client_match_id) where client_match_id is not null do nothing;" in SQL)
    check("중복이면 RP 다시 안 더함", "if inserted = 0 then" in SQL)
    check("판 식별자 모양 검사", "cid !~ '^[0-9A-Za-z_-]+$'" in SQL)

    # ---------- 하위호환 ----------
    check("예전 6인자 함수는 지운다", "drop function if exists public.submit_match(text, text, integer, integer, text, text);" in SQL)
    # 7인자 함수도 지우고 다시 만들어야 이 파일을 두 번 실행할 수 있다 (create function 은 같은 함수가 있으면 실패)
    check("다시 실행 가능: 7인자 함수도 먼저 지운다", "drop function if exists public.submit_match(text, text, integer, integer, text, text, text);" in SQL)
    check("7인자 함수 하나만 만든다", SQL.count("create function public.submit_match(") == 1)
    check("p_client_match_id 기본값", "p_client_match_id text default null" in SQL and "p_game_id text default null" in SQL)
    check("예전 호출용 인자 기본값", "p_score integer default 0" in SQL and "p_clears integer default 0" in SQL)
    check("결과가 없어도 예전 호출이 막히지 않음", "res text := nullif(btrim(coalesce(p_result, '')), '');" in SQL)
    check("결과 없으면 '-'로 기록", "coalesce(res, '-')" in SQL)

    # ---------- 빈 값으로 검사 건너뛰기 막기 ----------
    # null 은 not in (...) 비교를 null(=통과)로 만들어서, 모드·결과를 비우면 검사와 너무 빠른 제출 확인을 피할 수 있었다
    check("모드 null 막음", "if p_mode is null or not (is_free or is_battle or p_mode = 'race') then" in SQL)
    check("결과 null 막음", re.search(r"if res is null then\s+raise exception 'bad result", SQL) is not None)

    # ---------- 같은 온라인 판 다시 내기 ----------
    check("같은 game_id 는 duplicate", "m.player_id = uid and m.game_id = gid" in SQL and "'duplicate'::text" in SQL)
    check("game_id 정리해서 기록", "gid text := nullif(btrim(left(coalesce(p_game_id, ''), 40)), '');" in SQL)

    # ---------- delete_my_data ----------
    check("delete_my_data 함수", "create function public.delete_my_data()" in SQL)
    check("본인 것만 지운다", "delete from public.matches where player_id = uid;" in SQL and "delete from public.profiles where id = uid;" in SQL)
    check(
        "건수를 돌려준다 (기록 + 계정)",
        "returns table (deleted_matches integer, deleted_profile integer, deleted_account integer)" in SQL
        and "return query select n_matches, n_profile, n_account;" in SQL,
    )
    # 계정 삭제(탈퇴): auth.users 의 본인 줄도 지운다. 기록을 먼저 지우고, 계정 삭제가 실패해도 기록 삭제는 유지한다
    fn = SQL[SQL.find("create function public.delete_my_data()") :]
    fn = fn[: fn.find("$$;") + 3]
    check("계정(auth.users)도 본인 것만 지운다", "delete from auth.users where id = uid;" in fn and fn.count("auth.users") == 1, fn.count("auth.users"))
    check(
        "기록 삭제 → 계정 삭제 순서",
        0 < fn.find("delete from public.matches") < fn.find("delete from public.profiles") < fn.find("delete from auth.users"),
    )
    check("계정 삭제 실패는 0건으로 알린다 (기록 삭제는 유지)", "exception when others then" in fn and "n_account := 0;" in fn)
    check("삭제 함수는 uid 를 인자로 받지 않는다", "create function public.delete_my_data()\n" in SQL and "uid uuid := auth.uid();" in fn)
    check("로그인 확인", "if uid is null then" in SQL and "raise exception 'login required'" in SQL)

    # ---------- 권한 ----------
    check("submit_match 실행 권한은 authenticated", "grant execute on function public.submit_match(text, text, integer, integer, text, text, text) to authenticated;" in SQL)
    check("delete_my_data 실행 권한은 authenticated", "grant execute on function public.delete_my_data() to authenticated;" in SQL)
    check("표 직접 쓰기 금지", "revoke insert, update, delete, truncate, references, trigger on public.matches from anon, authenticated;" in SQL)
    check("profiles 비우기 금지", "revoke insert, update, delete, truncate, references, trigger on public.profiles from anon, authenticated;" in SQL)
    check("profiles 읽기는 랭킹 열만", "grant select (id, nickname, avatar_id, rp, wins, losses, draws, best_score, updated_at) on public.profiles to anon, authenticated;" in SQL)
    check("스키마 캐시 새로 읽기", "notify pgrst, 'reload schema';" in SQL)

    # ---------- PL/pgSQL 문법 (pglast 있으면) ----------
    try:
        from pglast import parse_sql
        from pglast.parser import parse_plpgsql_json
    except ImportError:
        print("SKIP  pglast 없음 — SQL·PL/pgSQL 문법 검사는 건너뜀 (pip install pglast)")
    else:
        try:
            stmts = parse_sql(SQL)
            check("SQL 문법 ({}개 문장)".format(len(stmts)), len(stmts) > 20)
        except Exception as e:  # noqa: BLE001
            check("SQL 문법", False, e)
        try:
            parse_plpgsql_json(SQL)
            check("PL/pgSQL 문법", True)
        except Exception as e:  # noqa: BLE001
            check("PL/pgSQL 문법", False, e)

    print("\n" + ("전체 통과 ({}개 항목)".format(COUNT[0]) if not FAILED else "실패 {}건: {}".format(len(FAILED), ", ".join(FAILED))))
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())
