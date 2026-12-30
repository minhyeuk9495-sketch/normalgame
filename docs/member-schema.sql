-- ============================================================
-- 웹 오락실 회원 기능 SQL 점검 및 검토 초안 (edu_member_profiles)
-- 주의:
-- 1) 이 파일은 사용자가 직접 검토 후 "별도 Supabase 실습 프로젝트"에서만 실행합니다.
-- 2) 기존 DB/운영 프로젝트에서는 실행하지 마세요.
-- 3) 비밀번호 컬럼은 절대 두지 않습니다(Supabase Auth가 해시 관리).
-- 4) birth_date는 가상 정보용 자유 문자열(text)이며 형식·날짜·연령 검증을 하지 않습니다.
-- ============================================================

-- ------------------------------------------------------------
-- [1단계] 읽기 전용 현재 상태 점검 SQL (먼저 이 영역만 선택 실행)
-- ------------------------------------------------------------
-- 1-1. 컬럼명·타입·NULL 여부·기본값 확인 (특히 birth_date가 text인지 확인)
select
    column_name,
    data_type,
    is_nullable,
    column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'edu_member_profiles'
order by ordinal_position;

-- 1-2. PK / UNIQUE / CHECK 제약 확인
select
    conname as constraint_name,
    contype as constraint_type,
    pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.edu_member_profiles'::regclass;

-- 1-3. 인덱스(UNIQUE 인덱스 포함) 확인
select
    indexname,
    indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'edu_member_profiles';

-- 1-4. RLS 활성화 여부 확인 (rowsecurity = true 여야 함)
select
    schemaname,
    tablename,
    rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename = 'edu_member_profiles';

-- 1-5. 현재 RLS 정책 확인
select
    policyname,
    permissive,
    roles,
    cmd,
    qual,
    with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'edu_member_profiles';

-- 1-6. 테이블·컬럼 GRANT 권한 확인
select
    grantee,
    privilege_type,
    column_name
from information_schema.role_column_grants
where table_schema = 'public'
  and table_name = 'edu_member_profiles'
  and grantee in ('anon', 'authenticated', 'PUBLIC')
order by grantee, privilege_type, column_name;

-- 1-7. auth.users 관련 트리거 존재 여부 확인
select
    trigger_name,
    event_manipulation,
    action_timing,
    action_statement
from information_schema.triggers
where event_object_schema = 'auth'
  and event_object_table = 'users';

-- ------------------------------------------------------------
-- [2단계] 검토용 목표 스키마 / 권한 / RLS / 트리거 (필요한 항목만 직접 실행)
-- 목표:
--   - 내 회원만 SELECT 가능 (auth.uid() = id)
--   - 내 회원의 display_name(이름) 컬럼만 UPDATE 가능
--   - id, login_id, birth_date, created_at 수정 차단
--   - login_id 중복(대소문자 포함) DB 수준 차단
--   - anon(비로그인) 완전 차단
--   - 회원 생성은 auth.users INSERT 트리거로 원자적 생성 (실패 시 가입 롤백)
-- ------------------------------------------------------------

/*
-- 2-1. 테이블 (신규 생성 시 기준. 이미 존재하면 [1단계] 결과와 비교 후 필요한 제약만 반영)
create table if not exists public.edu_member_profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    login_id text not null,
    display_name text not null,
    birth_date text not null default '',
    created_at timestamptz not null default now(),
    constraint edu_member_profiles_login_id_format
        check (login_id ~ '^[a-z0-9_]{4,20}$'),
    constraint edu_member_profiles_display_name_len
        check (char_length(btrim(display_name)) between 1 and 20)
    -- birth_date에는 CHECK 제약을 두지 않음 (가상 정보, 무검증)
);

-- 2-2. ID 중복 방지 (대소문자 무관 유일성 보장)
create unique index if not exists edu_member_profiles_login_id_lower_ux
    on public.edu_member_profiles (lower(login_id));

-- 2-3. RLS 활성화
alter table public.edu_member_profiles enable row level security;

-- 2-4. 최소 권한 부여 (핵심: 내 회원만 읽기 + 이름 컬럼만 수정)
revoke all on table public.edu_member_profiles from public, anon, authenticated;
grant select on table public.edu_member_profiles to authenticated;
grant update (display_name) on table public.edu_member_profiles to authenticated;
-- 직접 INSERT 권한은 부여하지 않음 (아래 트리거가 생성 담당)
-- DELETE 권한도 부여하지 않음

-- 2-5. RLS 정책 (기존 충돌 정책이 있으면 이름 확인 후 정리)
drop policy if exists "edu_member_select_own" on public.edu_member_profiles;
create policy "edu_member_select_own"
    on public.edu_member_profiles
    for select
    to authenticated
    using (auth.uid() = id);

drop policy if exists "edu_member_update_own_name" on public.edu_member_profiles;
create policy "edu_member_update_own_name"
    on public.edu_member_profiles
    for update
    to authenticated
    using (auth.uid() = id)
    with check (auth.uid() = id);

-- 2-6. 회원 생성 트리거 (가상 이메일 도메인 가입 시에만 실행되어 다른 가입 흐름 간섭 방지)
create or replace function public.handle_new_edu_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_login_id text;
    v_display_name text;
    v_birth_date text;
begin
    v_login_id := lower(btrim(coalesce(new.raw_user_meta_data ->> 'login_id', '')));
    v_display_name := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
    -- birth_date는 형식·날짜·나이 검증 없이 그대로 저장
    v_birth_date := coalesce(new.raw_user_meta_data ->> 'birth_date', '');

    if v_login_id !~ '^[a-z0-9_]{4,20}$' then
        raise exception 'invalid_login_id';
    end if;

    if char_length(v_display_name) < 1 or char_length(v_display_name) > 20 then
        raise exception 'invalid_display_name';
    end if;

    insert into public.edu_member_profiles (id, login_id, display_name, birth_date)
    values (new.id, v_login_id, v_display_name, v_birth_date);

    return new;
end;
$$;

drop trigger if exists on_auth_user_created_edu_member on auth.users;
create trigger on_auth_user_created_edu_member
    after insert on auth.users
    for each row
    when (new.email like '%@members.arcade.local')
    execute function public.handle_new_edu_member();
*/

-- ------------------------------------------------------------
-- [3단계] ID 중복 / 권한 / 수정 제한 수동 확인 시나리오 (직접 실행 후 결과 확인)
-- ------------------------------------------------------------
-- 1) 비로그인(anon): edu_member_profiles SELECT/INSERT/UPDATE 모두 42501 거부되는지 확인
-- 2) 회원 A 로그인 후:
--    - SELECT: A 본인 행 1건만 조회되는지 확인
--    - UPDATE (display_name): 성공 확인
--    - UPDATE (login_id 또는 birth_date 또는 id): permission denied (42501) 차단 확인
--    - DELETE: permission denied 차단 확인
-- 3) 회원 B 로그인 후:
--    - 회원 A id로 SELECT: 0행 반환 확인
--    - 회원 A id로 UPDATE display_name: 0행 반영 확인
-- 4) 동일/대소문자 변형 login_id 재가입:
--    - Auth/UNIQUE 인덱스에 의해 차단되는지 확인
-- 5) birth_date에 '모름', '2099-99-99', '' 등 비표준 값 입력:
--    - 오류 없이 저장되는지 확인
-- 6) Supabase 대시보드 Authentication 설정 확인:
--    - Confirm email: OFF (ID/비밀번호 전용 가상 이메일 가입 즉시 로그인용)
--    - Minimum password length: 12
