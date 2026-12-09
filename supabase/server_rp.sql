-- ============================================================
--  랭킹 RP를 서버가 계산한다 (클라이언트가 RP·승패를 직접 못 쓰게)
--
--  Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여 넣고 Run.
--  여러 번 실행해도 결과가 같다 (있으면 건너뛰고, 정책·함수는 새로 만든다).
--
--  바뀌는 것
--   1) profiles: 앱은 닉네임·캐릭터만 쓸 수 있다. rp·wins·losses·draws·best_score는
--      아래 submit_match() 함수만 바꾼다 (열 단위 권한).
--   2) matches: 앱이 직접 넣지 못한다. submit_match()만 넣는다.
--   3) submit_match(): 경기 결과(모드·점수·CLEAR 수·승패)를 받아 서버가 RP를 계산한다.
--      - 한 판 상한: 점수 5,000 · CLEAR 10번 (자유 모드 클리어는 +100 고정)
--      - 너무 빨리 다시 낸 판은 RP·승패에 안 넣는다: 시간 제한 판(배틀·타임어택) 45초, 자유 모드 클리어 15초
--        (3분짜리 판을 1~2분 만에 끝내고 바로 다음 판을 해도 점수가 남도록 150초 → 45초로 줄였다)
--      - 하루(한국 시간) RP 상한 15,000
--      - 막히면 오류 대신 RP 0으로 기록하고 이유(flag)를 남긴다 (너무 빨리 낸 판은 승패·최고 점수에도 안 넣는다)
--      - 같은 판을 다시 보내도 한 번만 적립된다: 클라이언트가 만든 고유값 client_match_id 로 구분한다
--        (재시도·중복 호출이면 처음 값을 그대로 돌려준다)
--      - 같은 온라인 판(game_id)을 다른 client_match_id로 또 내면 기록하지 않고 flag 'duplicate', RP 0
--      - 모드·결과가 비었거나(null) 모르는 값이면 오류 (빈 값으로 검사·너무 빠른 제출 확인을 건너뛰지 못하게)
--   4) delete_my_data(): 이용자가 앱에서 직접 자기 서버 기록(profiles·matches)과
--      계정(auth.users: 익명 식별자·카카오/Google 연결)을 지운다 = 계정 삭제(탈퇴)
--   5) 정책(RLS): 이 두 표의 기존 정책을 지우고 아래 것만 둔다
--      profiles  읽기 모두(랭킹에 보이는 열만) · 쓰기 본인 줄만(닉네임·캐릭터)
--      matches   읽기 본인 것만 · 쓰기 없음(함수만)
--   6) 앱 역할(anon·authenticated)은 표 비우기(TRUNCATE)·참조·트리거 권한이 없다
-- ============================================================

-- ---------- 열·기본값 (이미 있으면 그대로) ----------
alter table public.profiles add column if not exists rp integer not null default 0;
alter table public.profiles add column if not exists wins integer not null default 0;
alter table public.profiles add column if not exists losses integer not null default 0;
alter table public.profiles add column if not exists draws integer not null default 0;
alter table public.profiles add column if not exists best_score integer not null default 0;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
alter table public.profiles alter column nickname set default '플레이어';
alter table public.profiles alter column avatar_id set default 'baechu';
alter table public.profiles alter column rp set default 0;
alter table public.profiles alter column wins set default 0;
alter table public.profiles alter column losses set default 0;
alter table public.profiles alter column draws set default 0;
alter table public.profiles alter column best_score set default 0;
alter table public.profiles alter column updated_at set default now();

alter table public.matches add column if not exists created_at timestamptz not null default now();
alter table public.matches add column if not exists clears integer not null default 0;
alter table public.matches add column if not exists game_id text;
alter table public.matches add column if not exists flag text; -- RP를 깎거나 0으로 만든 이유
-- 한 판을 구분하는 클라이언트 고유값(uuid). 같은 판이 두 번 들어와도 아래 유니크 인덱스가 막는다
alter table public.matches add column if not exists client_match_id text;

create index if not exists matches_player_time_idx on public.matches (player_id, created_at desc);
-- 같은 사람의 같은 판은 한 번만 (client_match_id 가 없는 예전 행은 검사하지 않는다)
create unique index if not exists matches_client_match_uidx
  on public.matches (player_id, client_match_id)
  where client_match_id is not null;

-- ---------- 권한: RP 관련 열과 matches는 함수만 ----------
alter table public.profiles enable row level security;
alter table public.matches enable row level security;

revoke insert, update, delete, truncate, references, trigger on public.profiles from anon, authenticated;
-- 읽기는 랭킹에 보이는 열만 (나중에 열이 늘어도 저절로 공개되지 않게)
revoke select on public.profiles from anon, authenticated;
grant select (id, nickname, avatar_id, rp, wins, losses, draws, best_score, updated_at) on public.profiles to anon, authenticated;
grant insert (id, nickname, avatar_id, updated_at) on public.profiles to authenticated;
-- upsert(on conflict)는 id도 다시 쓰므로 id 갱신 권한이 필요하다. 남의 id로 바꾸는 건 아래 정책(with check)이 막는다
grant update (id, nickname, avatar_id, updated_at) on public.profiles to authenticated;

revoke insert, update, delete, truncate, references, trigger on public.matches from anon, authenticated;
grant select on public.matches to authenticated;

-- 기존 정책을 모두 지우고 새로 만든다 (어떤 정책이 있었든 결과가 같게)
do $$
declare
  r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('profiles', 'matches')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

create policy profiles_read_all on public.profiles
  for select to anon, authenticated using (true);
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy matches_read_own on public.matches
  for select to authenticated using (player_id = auth.uid());

-- ---------- 경기 결과 제출 ----------
-- 예전 6인자 함수는 지우고, 같은 이름의 7인자 함수 하나만 둔다.
-- p_game_id·p_client_match_id 는 기본값이 있어 예전처럼 6개(또는 그 이하)만 보내도 그대로 동작한다.
-- 7인자 함수도 먼저 지워야 이 파일을 다시 실행할 수 있다 (create function은 같은 함수가 있으면 실패한다)
drop function if exists public.submit_match(text, text, integer, integer, text, text);
drop function if exists public.submit_match(text, text, integer, integer, text, text, text);

create function public.submit_match(
  p_mode text,
  p_topic text default 'random',
  p_score integer default 0,
  p_clears integer default 0,
  p_result text default null,
  p_game_id text default null,
  p_client_match_id text default null
)
returns table (rp integer, rp_delta integer, wins integer, losses integer, draws integer, best_score integer, flag text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  is_free boolean := (p_mode = 'single');
  is_battle boolean := p_mode in ('ai-duel', 'ai-team22', 'ai-ffa4', 'duel', 'ffa', 'team22');
  sc integer := greatest(0, least(coalesce(p_score, 0), 5000));
  cl integer := greatest(0, least(coalesce(p_clears, 0), 10));
  res text := nullif(btrim(coalesce(p_result, '')), '');
  cid text := nullif(btrim(coalesce(p_client_match_id, '')), '');
  gid text := nullif(btrim(left(coalesce(p_game_id, ''), 40)), '');
  delta integer := 0;
  why text := null;
  counts boolean := true; -- 승패 수에 넣을지 (너무 빨리 낸 판은 승패도 안 센다)
  last_at timestamptz;
  today_sum integer;
  day_start timestamptz := (date_trunc('day', now() at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul';
  prev_delta integer;
  prev_flag text;
  inserted integer := 0;
begin
  if uid is null then
    raise exception 'login required' using errcode = '28000';
  end if;
  -- null 은 아래 비교를 모두 null(=통과)로 만들므로 먼저 막는다
  if p_mode is null or not (is_free or is_battle or p_mode = 'race') then
    raise exception 'unknown mode %', p_mode using errcode = '22023';
  end if;
  if res is null then
    raise exception 'bad result %', res using errcode = '22023';
  end if;
  if is_battle and res not in ('win', 'lose', 'draw') then
    raise exception 'bad result %', res using errcode = '22023';
  end if;
  if not is_battle and res not in ('clear', 'time') then
    raise exception 'bad result %', res using errcode = '22023';
  end if;

  -- 판 식별자는 uuid(또는 짧은 영숫자) 모양만 받는다. 이상한 값이면 멱등성 없이 기록만 한다
  if cid is not null and (length(cid) < 8 or length(cid) > 64 or cid !~ '^[0-9A-Za-z_-]+$') then
    cid := null;
  end if;

  -- 내 줄이 없으면 만든다 (닉네임은 앱이 나중에 채운다)
  insert into profiles (id, nickname) values (uid, '플레이어') on conflict (id) do nothing;
  -- 같은 사람이 동시에 두 번 내도 한 번씩 차례로 계산되게 잠근다
  perform 1 from profiles where id = uid for update;

  -- 이미 받은 판이면 처음 결과를 그대로 돌려준다 (RP·승패를 다시 더하지 않는다)
  if cid is not null then
    select m.rp_delta, m.flag into prev_delta, prev_flag
    from matches m
    where m.player_id = uid and m.client_match_id = cid;
    if found then
      return query
        select p.rp, prev_delta, p.wins, p.losses, p.draws, p.best_score, prev_flag
        from profiles p where p.id = uid;
      return;
    end if;
  end if;

  -- 같은 온라인 판(game_id)을 새 client_match_id로 또 낸 경우: 기록하지 않고 지금 값을 돌려준다
  -- (위 잠금 덕분에 같은 사람의 제출은 차례로 처리돼서, 이 검사와 아래 insert 사이에 끼어들 수 없다)
  if gid is not null and exists (
    select 1 from matches m where m.player_id = uid and m.game_id = gid
  ) then
    return query
      select p.rp, 0, p.wins, p.losses, p.draws, p.best_score, 'duplicate'::text
      from profiles p where p.id = uid;
    return;
  end if;

  -- RP = 점수 + CLEAR × 100 + 승리 × 300 (앱의 계급 계산과 같은 식, 상한 적용)
  if is_free then
    sc := 0;
    cl := 1;
    delta := 100;
  else
    delta := sc + cl * 100 + (case when res = 'win' then 300 else 0 end);
  end if;

  -- 너무 빨리 다시 낸 판 (배틀·타임어택은 45초, 자유 모드 클리어는 15초)
  select max(m.created_at) into last_at
  from matches m
  where m.player_id = uid
    and ((is_free and m.mode = 'single') or (not is_free and m.mode <> 'single'));
  if last_at is not null and now() - last_at < (case when is_free then interval '15 seconds' else interval '45 seconds' end) then
    delta := 0;
    counts := false;
    why := 'too_fast';
  end if;

  -- 하루 상한
  select coalesce(sum(m.rp_delta), 0) into today_sum
  from matches m
  where m.player_id = uid and m.created_at >= day_start;
  if delta > 0 and today_sum + delta > 15000 then
    delta := greatest(0, 15000 - today_sum);
    why := coalesce(why, 'daily_cap');
  end if;
  if coalesce(p_score, 0) > 5000 or coalesce(p_clears, 0) > 10 then
    why := coalesce(why, 'capped');
  end if;

  insert into matches (player_id, mode, topic, score, clears, result, rp_delta, game_id, flag, client_match_id)
  values (uid, left(p_mode, 24), left(coalesce(p_topic, 'random'), 32), sc, cl, coalesce(res, '-'), delta,
          gid, why, cid)
  on conflict (player_id, client_match_id) where client_match_id is not null do nothing;
  get diagnostics inserted = row_count;

  -- 같은 판이 동시에 두 번 들어온 경우: 먼저 들어간 결과를 그대로 돌려준다
  if inserted = 0 then
    select m.rp_delta, m.flag into prev_delta, prev_flag
    from matches m
    where m.player_id = uid and m.client_match_id = cid;
    return query
      select p.rp, prev_delta, p.wins, p.losses, p.draws, p.best_score, prev_flag
      from profiles p where p.id = uid;
    return;
  end if;

  return query
  update profiles p set
    rp = p.rp + delta,
    wins = p.wins + (case when counts and res = 'win' then 1 else 0 end),
    losses = p.losses + (case when counts and res = 'lose' then 1 else 0 end),
    draws = p.draws + (case when counts and res = 'draw' then 1 else 0 end),
    best_score = greatest(p.best_score, case when counts then sc else 0 end),
    updated_at = now()
  where p.id = uid
  returning p.rp, delta, p.wins, p.losses, p.draws, p.best_score, why;
end;
$$;

revoke all on function public.submit_match(text, text, integer, integer, text, text, text) from public, anon;
grant execute on function public.submit_match(text, text, integer, integer, text, text, text) to authenticated;

-- ---------- 계정 삭제(탈퇴) = 내 서버 기록 + 계정 (이용자 직접) ----------
-- 앱 홈 맨 아래 '계정 삭제' 버튼이 부른다. auth.uid() 본인 것만 지운다.
--   1) public.matches · public.profiles 의 내 줄
--   2) auth.users 의 내 줄 (익명 식별자, 카카오·Google 연결 정보, 세션이 함께 지워진다)
-- 계정을 지우고 나면 앱은 그 자리에서 로그아웃하고 새 익명 계정으로 다시 시작한다 (js/sb.js SB.deleteMyData).
-- 계정 삭제(2)가 권한 문제 등으로 안 되더라도 기록 삭제(1)는 그대로 끝내고, deleted_account = 0 으로 알린다
-- (앱이 "기록만 지웠다"고 정확히 안내할 수 있게).
drop function if exists public.delete_my_data();

create function public.delete_my_data()
returns table (deleted_matches integer, deleted_profile integer, deleted_account integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  n_matches integer := 0;
  n_profile integer := 0;
  n_account integer := 0;
begin
  if uid is null then
    raise exception 'login required' using errcode = '28000';
  end if;
  delete from public.matches where player_id = uid;
  get diagnostics n_matches = row_count;
  delete from public.profiles where id = uid;
  get diagnostics n_profile = row_count;
  begin
    delete from auth.users where id = uid;
    get diagnostics n_account = row_count;
  exception when others then
    n_account := 0;
  end;
  return query select n_matches, n_profile, n_account;
end;
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

-- 함수·열이 바뀌었으니 PostgREST 스키마 캐시를 바로 새로 읽게 한다 (몇 초 뒤 적용)
notify pgrst, 'reload schema';
