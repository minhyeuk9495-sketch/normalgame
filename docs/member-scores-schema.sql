-- ============================================================
-- 회원 점수 분리(edu_member_scores) 및 이전 익명 저장 차단 SQL 초안
-- 주의:
-- 1) 실행 전 검토용입니다. 사용자 승인 및 직접 실행 전까지 DB를 변경하지 않습니다.
-- 2) 기존 public.scores 데이터와 공개 SELECT(랭킹 조회)는 보존합니다.
-- ============================================================

-- ------------------------------------------------------------
-- [1단계] 기존 public.scores 익명 저장 경로 읽기 전용 점검 SQL
-- ------------------------------------------------------------
select
    schemaname,
    tablename,
    rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename = 'scores';

select
    policyname,
    roles,
    cmd,
    qual,
    with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'scores';

select
    grantee,
    privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'scores'
  and grantee in ('anon', 'authenticated', 'PUBLIC');

-- ------------------------------------------------------------
-- [2단계] 승인 후 실행: 기존 public.scores 익명/직접 저장 차단
--   - 기존 데이터와 공개 SELECT는 유지
--   - anon/authenticated의 INSERT, UPDATE, DELETE만 차단
-- ------------------------------------------------------------
/*
alter table public.scores enable row level security;

revoke insert, update, delete on table public.scores from public, anon, authenticated;
grant select on table public.scores to anon, authenticated;

-- 기존 익명 insert 정책명이 다를 수 있으므로 [1단계] 결과 확인 후 해당 정책을 drop
drop policy if exists "Allow anonymous insert" on public.scores;
drop policy if exists "Enable insert for all users" on public.scores;
drop policy if exists "scores_insert_all" on public.scores;

drop policy if exists "scores_public_read" on public.scores;
create policy "scores_public_read"
    on public.scores
    for select
    to anon, authenticated
    using (true);
*/

-- ------------------------------------------------------------
-- [3단계] 승인 후 실행: edu_member_scores 생성, RLS, 중복 저장 방지, 공개 랭킹 RPC
-- ------------------------------------------------------------
/*
create table if not exists public.edu_member_scores (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    game text not null check (game in ('rps', 'tetris', 'blackjack')),
    score integer not null check (score >= 0 and score <= 1000000),
    display_name text not null check (char_length(btrim(display_name)) between 1 and 20),
    client_match_id uuid not null,
    created_at timestamptz not null default now()
);

-- 같은 판(client_match_id) 중복 저장 DB 수준 차단
create unique index if not exists edu_member_scores_match_ux
    on public.edu_member_scores (user_id, game, client_match_id);

create index if not exists edu_member_scores_game_score_idx
    on public.edu_member_scores (game, score desc, created_at asc);

alter table public.edu_member_scores enable row level security;

-- 테이블 직접 접근: 본인 기록만 SELECT 허용, 타인 기록 SELECT 차단, 직접 INSERT/UPDATE/DELETE 차단
revoke all on table public.edu_member_scores from public, anon, authenticated;
grant select on table public.edu_member_scores to authenticated;

drop policy if exists "edu_member_scores_select_own" on public.edu_member_scores;
create policy "edu_member_scores_select_own"
    on public.edu_member_scores
    for select
    to authenticated
    using (user_id = auth.uid());

-- 회원 점수 저장 RPC:
--   - 서버에서 auth.uid()로 user_id 결정
--   - edu_member_profiles에서 가상 이름(display_name) 조회 (미완료 시 차단)
--   - client_match_id 중복 시 예외 발생
create or replace function public.save_member_score(
    p_game text,
    p_score integer,
    p_match_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_uid uuid := auth.uid();
    v_name text;
begin
    if v_uid is null then
        raise exception '로그인이 필요합니다.';
    end if;

    select btrim(p.display_name)
    into v_name
    from public.edu_member_profiles p
    where p.id = v_uid;

    if v_name is null or v_name = '' then
        raise exception '마이페이지에서 프로필을 먼저 완료하세요.';
    end if;

    if p_game not in ('rps', 'tetris', 'blackjack') then
        raise exception '지원하지 않는 게임입니다.';
    end if;

    if p_score is null or p_score < 0 or p_score > 1000000 then
        raise exception '유효하지 않은 점수입니다.';
    end if;

    if p_match_id is null then
        raise exception '경기 식별자가 필요합니다.';
    end if;

    insert into public.edu_member_scores (user_id, game, score, display_name, client_match_id)
    values (v_uid, p_game, p_score, left(v_name, 20), p_match_id);

    return jsonb_build_object('ok', true);
exception
    when unique_violation then
        raise exception '이미 저장된 경기 점수입니다.';
end;
$$;

revoke all on function public.save_member_score(text, integer, uuid) from public, anon;
grant execute on function public.save_member_score(text, integer, uuid) to authenticated;

-- 공개 랭킹 RPC: 가상 이름(display_name)과 점수(score)만 반환 (UUID/개인정보 미노출)
create or replace function public.edu_public_top_scores(
    p_game text,
    p_limit integer default 5
)
returns table (
    display_name text,
    score integer,
    created_at timestamptz
)
language sql
security definer
set search_path = ''
as $$
    select s.display_name, s.score, s.created_at
    from public.edu_member_scores s
    where s.game = p_game
    order by s.score desc, s.created_at asc
    limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;

revoke all on function public.edu_public_top_scores(text, integer) from public;
grant execute on function public.edu_public_top_scores(text, integer) to anon, authenticated;
*/
