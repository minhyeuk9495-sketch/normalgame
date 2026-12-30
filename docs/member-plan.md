# 웹 오락실 회원 기능 기획서

> 기존 캠퍼스 오락실(`index.html`, `games/*`, `ranking.html`, `lobby.html`)을 그대로 보존하면서, 가상 정보 기반의 회원가입·로그인·마이페이지와 메인 네비게이션 연동을 추가하기 위한 기획서입니다.

- 문서 버전: 2026.12 (초안)
- 관련 문서: [docs/member-spec.md](./member-spec.md), [docs/member-schema.sql](./member-schema.sql) (추후 작성), [docs/arcade-plan.md](./arcade-plan.md)
- 현재 단계: **기획·명세 작성 완료 / 구현·SQL 실행·DB 변경·배포 미진행**

---

## 1. 목적 및 기본 원칙

| 항목 | 내용 |
|---|---|
| 목적 | 기존 오락실 사용자가 간단한 회원 가입·로그인 후 마이페이지에서 본인 정보와 게임 기록을 확인할 수 있도록 확장 |
| 입력 정보 원칙 | **가상 정보만 사용** (실명·실제 생년월일·실제 연락처 입력 금지 안내 필수) |
| 회원가입 항목 | **ID, 이름, 생년월일, 비밀번호** (정확히 4개 항목) |
| 로그인 항목 | **ID, 비밀번호** (2개 항목 전용) |
| 핵심 제약 | ID 중복 방지, 비밀번호 **12자 이상**, 생년월일 **검증 없음** |
| 보존 대상 | 기존 게임 3종(`rps`, `tetris`, `blackjack`), 실시간 TOP 5 랭킹(`scores`, `score.js`, `ranking.html`, `raknking.js`), 채팅방(`lobby.html`, `lobby.js`, `lib/rooms.js`), 2인 멀티 대전(`games/rps/multi.html`, `games/tetris/duel.html`), `supabase.js` |

---

## 2. 인증 방식 선택 (설계 방향)

Supabase Auth는 기본적으로 이메일+비밀번호 인증을 제공합니다. 본 프로젝트는 **이메일을 받지 않고 ID와 비밀번호로만 가입·로그인**해야 하므로 아래 방식을 채택합니다.

- **권장 방식**: Supabase Auth + **내부 가상 이메일 매핑**
  - 사용자가 입력한 `ID`를 정규화(`trim` + 소문자 변환)한 뒤, 내부 전용 식별자(예: `<normalized_id>@members.arcade.local`)로 변환해 Supabase Auth(`signUp` / `signInWithPassword`)에 전달합니다.
  - 화면·안내·오류 메시지에는 이메일 개념을 노출하지 않으며, 사용자는 **ID와 비밀번호만** 입력·관리합니다.
  - Supabase 프로젝트 설정에서 **Email Confirmation(이메일 확인) 비활성화**가 선행되어야 합니다(DB/설정 변경은 다음 단계 승인 후 진행).
- **장점**: 비밀번호 평문 저장 없이 Supabase Auth 표준 해싱·세션·JWT·RLS(`auth.uid()`)를 그대로 활용할 수 있습니다.
- **부가 테이블**: `public.member_profiles`에 `user_id`, `login_id`(UNIQUE), `display_name`(이름), `birth_date_text`(생년월일 자유 문자열, 검증 없음), `created_at`을 저장합니다. **비밀번호는 프로필 테이블에 절대 저장하지 않습니다.**

---

## 3. 정보 구조 및 화면 흐름

```text
[메인: index.html]
 ├── 상단 네비게이션 (lib/member-nav.js 연동)
 │    ├── [비로그인] 가입(auth/signup.html) · 로그인(auth/login.html)
 │    ├── [로그인]   표시 이름/ID · 마이페이지(auth/profile.html) · 로그아웃
 │    ├── 채팅방 입장 (lobby.html)                    ← 기존 유지
 │    └── 멀티 대전 입장 (games/rps/multi.html 등)    ← 기존 유지·통합 안내
 ├── 기존 게임 카드 3종 + 실시간 TOP 5 랭킹           ← 기존 유지
 │    ├── 가위바위보 (games/rps/index.html)
 │    ├── 테트리스 (games/tetris/index.html) + 블록 릴레이 2인 대전 (games/tetris/duel.html)
 │    └── 카드 21 / 블랙잭 (games/blackjack/index.html)
 └── [회원 페이지: auth/]
      ├── auth/signup.html  (ID, 이름, 생년월일, 비밀번호)
      ├── auth/login.html   (ID, 비밀번호)
      └── auth/profile.html (내 정보 확인 · 내 기록 요약 · 로그아웃)
```

---

## 4. 핵심 기능 범위

### 4.1 포함 범위 (MVP)
1. **회원가입 (`auth/signup.html`)**: ID, 이름, 생년월일(가상·무검증), 비밀번호(12자 이상) 4개 항목 가입 및 ID 중복 방지.
2. **로그인 (`auth/login.html`)**: ID와 비밀번호로만 로그인, 세션 유지.
3. **로그아웃**: 메인 상단 및 마이페이지에서 로그아웃 처리 후 비로그인 UI로 전환.
4. **마이페이지 (`auth/profile.html`)**: 본인 프로필 조회(ID, 이름, 생년월일, 가입일) 및 본인 게임 기록 요약 조회(비로그인 접근 차단).
5. **메인 버튼 연동 (`lib/member-nav.js`)**: 로그인 상태에 따라 `가입`·`로그인` ↔ `마이페이지`·`로그아웃` 전환, `채팅방 입장`·`멀티 대전 입장` 버튼 배치 설계.
6. **기존 기능 보존**: 비로그인 상태에서도 기존 게임 3종, 실시간 TOP 5 랭킹, 채팅방, 2인 대전 이용 흐름을 유지.

### 4.2 이번 단계 제외 범위
- 실제 이메일/휴대폰 인증, 비밀번호 찾기/재설정, 소셜 로그인
- 생년월일 형식·날짜 유효성·연령(만 나이) 검증
- 관리자 페이지, 회원 탈퇴/강제 추방, 결제 기능
- 기존 게임 점수 저장 로직의 대규모 개편(회원 기록 연동은 `lib/member-scores.js`를 통해 점진 확장)
- SQL 실행, DB 스키마 반영, Supabase 대시보드 설정 변경, 배포

---

## 5. 파일별 역할 계획

| 경로 | 역할 | 상태 |
|---|---|---|
| `docs/member-plan.md` | 회원 기능 기획서 | 본 문서 |
| `docs/member-spec.md` | 기능·데이터·UI·테스트 상세 명세서 | 작성 완료 |
| `docs/member-schema.sql` | 프로필 테이블·인덱스·RLS 초안 SQL | 준비됨(빈 파일, 추후 작성) |
| `auth/auth.css` | 가입·로그인·마이페이지 공통 스타일 (기존 크림톤 `#FAF8F5` 계열과 통일) | 준비됨(빈 파일) |
| `auth/signup.html` / `auth/signup.js` | 회원가입 화면 및 검증·제출 로직 | 준비됨(빈 파일) |
| `auth/login.html` / `auth/login.js` | 로그인 화면 및 인증 처리 로직 | 준비됨(빈 파일) |
| `auth/profile.html` / `auth/profile.js` | 마이페이지 화면 및 프로필·기록 조회 로직 | 준비됨(빈 파일) |
| `lib/auth.js` | ID 정규화, 가상 이메일 매핑, 가입·로그인·로그아웃·세션 조회 공통 모듈 | 준비됨(빈 파일) |
| `lib/member-nav.js` | 메인(`index.html`) 등 상단 회원·채팅방·멀티 대전 버튼 상태 렌더링 | 준비됨(빈 파일) |
| `lib/member-scores.js` | 기존 `scores` 보존 및 회원 기록 조회·선택적 연동 헬퍼 | 준비됨(빈 파일) |

---

## 6. 보안 및 개인정보 원칙
- 회원가입 화면 상단에 **"가상 정보만 입력하고 실제 개인정보(실명·실제 생년월일·타 사이트 비밀번호)를 사용하지 마세요"** 경고 문구를 표시합니다.
- 비밀번호는 12자 이상만 허용하고, 클라이언트·콘솔·URL·`member_profiles` 테이블에 평문으로 저장하거나 출력하지 않습니다.
- `생년월일`은 본인만 조회(`RLS`: `auth.uid() = user_id`)하며 공개 랭킹·채팅방에 노출하지 않습니다.
- 사용자 입력값 출력 시 `textContent`를 사용해 XSS를 방지합니다.
- API 키, 토큰, `.env` 등 민감한 값은 문서·로그·저장소에 추가하지 않습니다.

---

## 7. 기존 문서·코드 확인 사항 및 향후 수정 계획

> 아래 항목은 **확인만 완료**했으며, 이번 단계에서는 수정하지 않았습니다.

1. **`docs/arcade-plan.md`와 실제 코드 불일치**:
   - 기존 `docs/arcade-plan.md`는 "서버·로그인·DB 없음, 다크 테마(`#0B1120`)" 기준으로 작성되어 있습니다.
   - 실제 `index.html`/`arcade.css`는 라이트 크림톤(`#FAF8F5`)이며 Supabase 실시간 랭킹·채팅방(`lobby.html`)·2인 대전(`games/rps/multi.html`, `games/tetris/duel.html`)이 이미 연결되어 있습니다.
   - **수정 계획(승인 후)**: `docs/arcade-plan.md` 상단에 현재 구현 기준 및 `docs/member-plan.md` 참조 안내를 추가합니다.
2. **메인 화면(`index.html`) 최소 수정 계획(다음 장)**:
   - 기존 `.topbar-actions`의 `2인 대전`·`채팅방 입장` 버튼을 보존하고, 회원 버튼 슬롯(`가입`, `로그인`, `마이페이지`, `로그아웃`)과 `lib/member-nav.js` 로드만 최소 추가합니다.
   - `games/*`, `score.js`, `ranking.html`, `raknking.js`, `supabase.js`, `lib/rooms.js`는 그대로 유지합니다.
3. **참고(기존 구조 이슈)**:
   - `lib/` 내부에 루트 파일들과 동일한 이름의 중복 사본(`lib/supabase.js`, `lib/index.html`, `lib/agents.md` 등)이 존재합니다. 구현 단계에서는 어느 `supabase.js`를 기준 모듈로 참조할지(예: `lib/auth.js` → `../supabase.js` 또는 `./supabase.js`) 먼저 확정합니다.
   - `arcade.js` 내 카테고리/검색 이벤트 리스너마다 실시간 채널 구독·`setInterval`이 중복 등록되는 현상이 확인되었으나, 보존 원칙상 별도 승인 시에만 정리합니다.

---

## 8. 단계별 추진 일정 (다음 장 이후)
1. **설계 확정**: 본 기획서·명세서 검토, ID 허용 문자/길이 및 `supabase.js` 참조 경로 확정
2. **DB 초안 작성**: `docs/member-schema.sql` 작성 (실행 전 검토)
3. **DB 적용(승인 후)**: Supabase에 테이블·UNIQUE·RLS 적용 및 이메일 확인 비활성화
4. **회원 모듈·화면 구현**: `lib/auth.js`, `auth/auth.css`, `auth/signup.*`, `auth/login.*`, `auth/profile.*`
5. **메인·기록 연동**: `lib/member-nav.js`, `lib/member-scores.js` 및 `index.html` 상단 버튼 최소 연결
6. **테스트 및 기록**: 정상·예외·보존 테스트 수행 및 `docs/member-progress.md` 기록
