#!/usr/bin/env python3
"""supabase/server_rp.sql 시험 (정적으로 읽어서 확인).

Supabase SQL Editor에 그대로 붙이는 파일이라, 여기서 한 줄이 빠지면 실제 서버에서만
문제가 드러난다. 그래서 필요한 조각이 다 있는지 + PL/pgSQL 문법이 맞는지 확인한다.

  - matches.client_match_id 열과 (player_id, client_match_id) 유니크 인덱스
  - submit_match: 같은 판이면 처음 값을 그대로 돌려주는 멱등 처리(조기 반환 + on conflict)
  - submit_match: 예전 6인자 호출과 하위호환 (p_game_id·p_client_match_id 기본값, 6인자 함수는 지움)
  - delete_my_data: auth.uid() 본인 것만 지우고 건수를 돌려준다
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
    check("7인자 함수 하나만 만든다", SQL.count("create function public.submit_match(") == 1)
    check("p_client_match_id 기본값", "p_client_match_id text default null" in SQL and "p_game_id text default null" in SQL)
    check("예전 호출용 인자 기본값", "p_score integer default 0" in SQL and "p_clears integer default 0" in SQL)
    check("결과가 없어도 예전 호출이 막히지 않음", "res text := nullif(btrim(coalesce(p_result, '')), '');" in SQL)
    check("결과 없으면 '-'로 기록", "coalesce(res, '-')" in SQL)

    # ---------- delete_my_data ----------
    check("delete_my_data 함수", "create function public.delete_my_data()" in SQL)
    check("본인 것만 지운다", "delete from public.matches where player_id = uid;" in SQL and "delete from public.profiles where id = uid;" in SQL)
    check("건수를 돌려준다", "returns table (deleted_matches integer, deleted_profile integer)" in SQL and "return query select n_matches, n_profile;" in SQL)
    check("로그인 확인", "if uid is null then" in SQL and "raise exception 'login required'" in SQL)

    # ---------- 권한 ----------
    check("submit_match 실행 권한은 authenticated", "grant execute on function public.submit_match(text, text, integer, integer, text, text, text) to authenticated;" in SQL)
    check("delete_my_data 실행 권한은 authenticated", "grant execute on function public.delete_my_data() to authenticated;" in SQL)
    check("표 직접 쓰기 금지", "revoke insert, update, delete on public.matches from anon, authenticated;" in SQL)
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
