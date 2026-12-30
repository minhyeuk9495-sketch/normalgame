-- ============================================================
-- 웹 오락실 멀티 방(채팅·가위바위보·블록) 인증/좌석/RLS 검토용 SQL 초안
-- 주의:
-- 1) 사용자가 검토 및 승인하기 전까지 DB에 실행하지 않습니다.
-- 2) 기존 SQL/공개 설정은 무단 변경하지 않습니다.
-- 3) 먼저 [1단계] 읽기 전용 SQL로 기존 edu_room_action과 테이블 구조를 확인하세요.
-- ============================================================

-- ------------------------------------------------------------
-- [1단계] 기존 edu_room_action 및 관련 테이블 읽기 전용 확인 SQL
-- ------------------------------------------------------------
-- 1-1. 기존 edu_room_action 함수 정의 확인
select
    n.nspname as schema_name,
    p.proname as function_name,
    pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.proname = 'edu_room_action';

-- 1-2. 기존 방/좌석 관련 테이블 및 컬럼 확인
select
    table_name,
    column_name,
    data_type,
    is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name like 'edu_room%'
order by table_name, ordinal_position;

-- 1-3. realtime.messages 현재 RLS 활성화 및 정책 확인
select
    schemaname,
    tablename,
    rowsecurity
from pg_tables
where schemaname = 'realtime'
  and tablename = 'messages';

select
    policyname,
    roles,
    cmd,
    qual,
    with_check
from pg_policies
where schemaname = 'realtime'
  and tablename = 'messages';

-- ------------------------------------------------------------
-- [2단계] 승인 후 적용할 목표 SQL 초안
--   - 입장 조건: 로그인(auth.uid() IS NOT NULL) + 프로필 완료(edu_member_profiles 존재)
--   - 좌석 구분: 클라이언트 p_token 대신 서버 auth.uid() 사용
--   - 지원 kind: 'chat'(정원 2~20), 'rps'(정원 2), 'tetris'(정원 2)
--   - 세 채널 private: true 대응:
--       arcade:<code>, rps:<code>, block-relay:<code>
-- ------------------------------------------------------------

/*
-- 2-1. 기존 edu_room_seats에 user_id 컬럼 추가 또는 좌석 고유화 (실제 [1단계] 테이블명 확인 후 반영)
-- 예시 구조(테이블명이 edu_rooms / edu_room_seats 인 경우):
alter table public.edu_room_seats
    add column if not exists user_id uuid references auth.users(id) on delete cascade;

-- 방(room_code) 내 동일 사용자 중복 좌석 방지
create unique index if not exists edu_room_seats_room_user_ux
    on public.edu_room_seats (room_code, user_id)
    where user_id is not null;

-- 방/좌석 테이블 직접 접근 차단 (RPC로만 제어)
alter table public.edu_rooms enable row level security;
alter table public.edu_room_seats enable row level security;
revoke all on table public.edu_rooms from public, anon, authenticated;
revoke all on table public.edu_room_seats from public, anon, authenticated;

-- 2-2. edu_room_action을 auth.uid() + 프로필 완료 검증 기반으로 교체
-- (기존 시그니처 호환을 위해 p_token 파라미터는 유지하되 서버에서는 auth.uid()만 신뢰)
create or replace function public.edu_room_action(
    p_action text,
    p_kind text,
    p_code text default '',
    p_title text default '',
    p_capacity integer default 2,
    p_token uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_uid uuid := auth.uid();
    v_has_profile boolean;
    v_code text := lower(btrim(coalesce(p_code, '')));
    v_title text := btrim(coalesce(p_title, ''));
    v_cap integer := coalesce(p_capacity, 2);
    v_occupied integer;
    v_room record;
begin
    -- 1) 비회원 차단
    if v_uid is null then
        raise exception '로그인이 필요합니다.';
    end if;

    -- 2) 프로필 완료 여부 확인
    select exists (
        select 1
        from public.edu_member_profiles p
        where p.id = v_uid
          and char_length(btrim(p.display_name)) >= 1
    ) into v_has_profile;

    if not v_has_profile then
        raise exception '마이페이지에서 프로필을 먼저 완료하세요.';
    end if;

    -- 3) kind 검증 ('chat', 'rps', 'tetris')
    if p_kind not in ('chat', 'rps', 'tetris') then
        raise exception '지원하지 않는 방 종류입니다.';
    end if;

    -- 만료 방/좌석 정리
    delete from public.edu_room_seats where expires_at <= now();
    delete from public.edu_rooms where expires_at <= now();

    if p_action = 'list' then
        return coalesce((
            select jsonb_agg(jsonb_build_object(
                'code', r.code,
                'title', r.title,
                'capacity', r.capacity,
                'sealed', r.sealed,
                'occupied', (
                    select count(*)
                    from public.edu_room_seats s
                    where s.room_code = r.code and s.expires_at > now()
                )
            ) order by r.created_at desc)
            from public.edu_rooms r
            where r.kind = p_kind and r.expires_at > now()
        ), '[]'::jsonb);
    end if;

    if p_action = 'create' then
        if p_kind = 'chat' then
            if v_cap < 2 or v_cap > 20 then raise exception '정원은 2~20명입니다.'; end if;
        else
            v_cap := 2;
        end if;
        if v_title = '' then v_title := p_kind || ' 방'; end if;
        v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);

        insert into public.edu_rooms (code, kind, title, capacity, sealed, expires_at)
        values (v_code, p_kind, left(v_title, 30), v_cap, false, now() + interval '120 seconds');

        insert into public.edu_room_seats (room_code, user_id, expires_at)
        values (v_code, v_uid, now() + interval '120 seconds');

        return jsonb_build_object('code', v_code, 'capacity', v_cap, 'role', 1);
    end if;

    if v_code !~ '^[0-9a-f]{8}$' then
        raise exception '8자리 방 코드를 확인하세요.';
    end if;

    select * into v_room
    from public.edu_rooms
    where code = v_code and kind = p_kind and expires_at > now()
    for update;

    if not found then
        raise exception '방을 찾을 수 없거나 만료되었습니다.';
    end if;

    if p_action = 'join' then
        -- 이미 같은 방에 내 좌석이 있으면 만료 시간만 연장
        if exists (
            select 1 from public.edu_room_seats
            where room_code = v_code and user_id = v_uid and expires_at > now()
        ) then
            update public.edu_room_seats
            set expires_at = now() + interval '120 seconds'
            where room_code = v_code and user_id = v_uid;
        else
            select count(*) into v_occupied
            from public.edu_room_seats
            where room_code = v_code and expires_at > now();

            if v_room.sealed or v_occupied >= v_room.capacity then
                raise exception '방 정원이 가득 찼습니다.';
            end if;

            insert into public.edu_room_seats (room_code, user_id, expires_at)
            values (v_code, v_uid, now() + interval '120 seconds');
        end if;

        return jsonb_build_object('code', v_code, 'capacity', v_room.capacity, 'role', 2);
    end if;

    if p_action = 'renew' then
        update public.edu_room_seats
        set expires_at = now() + interval '120 seconds'
        where room_code = v_code and user_id = v_uid;

        if not found then
            raise exception '방 좌석 권한이 없습니다.';
        end if;

        update public.edu_rooms
        set expires_at = now() + interval '120 seconds'
        where code = v_code;

        return jsonb_build_object('ok', true);
    end if;

    if p_action = 'leave' then
        delete from public.edu_room_seats
        where room_code = v_code and user_id = v_uid;

        if not exists (
            select 1 from public.edu_room_seats
            where room_code = v_code and expires_at > now()
        ) then
            delete from public.edu_rooms where code = v_code;
        end if;

        return jsonb_build_object('ok', true);
    end if;

    raise exception '알 수 없는 요청입니다.';
end;
$$;

revoke all on function public.edu_room_action(text, text, text, text, integer, uuid) from public, anon;
grant execute on function public.edu_room_action(text, text, text, text, integer, uuid) to authenticated;

-- 2-3. Private Channel (private: true) RLS 정책: 방 참가자만 구독·전송 가능
alter table realtime.messages enable row level security;

drop policy if exists "edu_room_participants_read" on realtime.messages;
create policy "edu_room_participants_read"
    on realtime.messages
    for select
    to authenticated
    using (
        exists (
            select 1
            from public.edu_room_seats s
            join public.edu_rooms r on r.code = s.room_code
            where s.user_id = auth.uid()
              and s.expires_at > now()
              and r.expires_at > now()
              and realtime.topic() = (
                  case r.kind
                      when 'chat' then 'arcade:'
                      when 'rps' then 'rps:'
                      when 'tetris' then 'block-relay:'
                      else ''
                  end
              ) || r.code
        )
    );

drop policy if exists "edu_room_participants_write" on realtime.messages;
create policy "edu_room_participants_write"
    on realtime.messages
    for insert
    to authenticated
    with check (
        exists (
            select 1
            from public.edu_room_seats s
            join public.edu_rooms r on r.code = s.room_code
            where s.user_id = auth.uid()
              and s.expires_at > now()
              and r.expires_at > now()
              and realtime.topic() = (
                  case r.kind
                      when 'chat' then 'arcade:'
                      when 'rps' then 'rps:'
                      when 'tetris' then 'block-relay:'
                      else ''
                  end
              ) || r.code
        )
    );
*/
