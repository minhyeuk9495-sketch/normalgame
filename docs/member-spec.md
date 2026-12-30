# 웹 오락실 회원 기능 명세서

> [docs/member-plan.md](./member-plan.md)에 따른 화면·입력 검증·인증 흐름·데이터·기존 기능 보존·테스트 상세 명세입니다.

- 문서 버전: 2026.12 (초안)
- 구현 상태: **미구현 (다음 장에서 구현 진행)**

---

## 1. 회원가입 명세 (`auth/signup.html`, `auth/signup.js`)

### 1.1 입력 항목 (정확히 4개)

| # | 필드명 | HTML 타입 / 속성 | 필수 | 검증 및 처리 규칙 |
|---|---|---|---|---|
| 1 | **ID** | `type="text"`, `autocomplete="username"` | 필수 | 앞뒤 공백 제거(`trim`) + 소문자 정규화. 영문 소문자(`a-z`), 숫자(`0-9`), 밑줄(`_`)만 허용, **4~20자**. **중복 불가**. |
| 2 | **이름** | `type="text"`, `autocomplete="off"` | 필수 | 앞뒤 공백 제거 후 **1~20자**. 가상 이름만 사용하도록 안내. 중복 허용. |
| 3 | **생년월일** | `type="text"`, `autocomplete="off"` | 검증 없음 | **어떤 형식·날짜·미래/과거·나이 검증도 하지 않음.** 가상 정보만 입력 안내. 빈 값 포함 자유 문자열 그대로 저장. |
| 4 | **비밀번호** | `type="password"`, `autocomplete="new-password"` | 필수 | **12자 이상** (최대 예: 72자 권장, bcrypt 한도 고려). 앞뒤 공백은 임의로 제거하지 않고 입력 그대로 전달. |

> **주의**: 비밀번호 확인란은 "네 항목" 요구사항을 엄격히 지키기 위해 기본 설계에서는 두지 않으며, 필요 시 다음 장에서 사용자 승인 후 표시/숨기기 토글 버튼으로 오타를 방지합니다.  
> **안내 문구(고정 노출)**: `"실습용 회원 기능입니다. 가상 정보만 입력하세요. 실제 이름·생년월일·사용 중인 비밀번호를 입력하지 마세요."`

### 1.2 ID 중복 방지 규칙
1. **정규화 기준**: `normalizeId(raw)` = `raw.trim().toLowerCase()` (대소문자만 다른 동일 ID 가입 차단, 예: `Student01`과 `student01`은 동일 ID로 취급).
2. **DB 수준 최종 보장 (필수)**:
   - Supabase Auth 내부 매핑 이메일 `<normalized_id>@members.arcade.local`의 유일성 보장.
   - `public.member_profiles.login_id` 컬럼에 `UNIQUE` 제약(또는 소문자 UNIQUE 인덱스) 부여.
3. **사전 확인 (선택 UX)**: `blur` 시 또는 `중복 확인` 보조 버튼은 열거 공격/개인정보 노출 우려가 있으므로, 별도 공개 조회 RPC 없이 **가입 제출 시 서버 응답으로 중복을 차단**하고 `"이미 사용 중인 ID입니다."` 안내를 우선 권장합니다. (수업 편의상 사전 확인이 꼭 필요하면 boolean만 반환하는 `check_login_id_available(p_login_id)` RPC를 다음 장에서 검토.)
4. **동시 가입 경합**: 두 요청이 동시에 같은 ID로 가입해도 DB `UNIQUE` 제약 및 Auth 고유 제약에 의해 1건만 성공하고 나머지는 실패 처리됩니다.

### 1.3 처리 흐름
1. 폼 제출 시 `novalidate`로 브라우저 기본 생년월일/형식 팝업을 방지하고 JS에서 명시적으로 ID·이름·비밀번호 규칙만 검사합니다. (생년월일은 검사하지 않음.)
2. 검증 실패 시 해당 입력란 아래에 한국어 오류 메시지를 표시하고 제출을 중단합니다.
3. 검증 통과 시 `lib/auth.js`의 `signUpMember({ id, name, birthDate, password })`를 호출합니다.
   - 내부 매핑: `email = `${normalizedId}@members.arcade.local``
   - `supabase.auth.signUp({ email, password, options: { data: { login_id: normalizedId, display_name: name } } })`
   - 가입 성공 후 반환된 세션/사용자 ID(`user.id`)로 `member_profiles`에 `(user_id, login_id, display_name, birth_date_text)`를 저장합니다.
   - (참고) 프로필 저장 실패 시 부분 가입 상태를 방치하지 않도록 안내 메시지를 표시하고 재로그인/복구 절차를 안내합니다(또는 DB 트리거로 `auth.users` 생성 시 프로필 자동 생성 방식을 `member-schema.sql` 단계에서 비교·확정).
4. 성공 시 `auth/profile.html` 또는 `index.html`로 이동합니다.
5. 제출 중에는 가입 버튼을 비활성화해 중복 제출을 막습니다.

---

## 2. 로그인 명세 (`auth/login.html`, `auth/login.js`)

### 2.1 입력 항목 (정확히 2개)

| # | 필드명 | HTML 타입 / 속성 | 필수 | 규칙 |
|---|---|---|---|---|
| 1 | **ID** | `type="text"`, `autocomplete="username"` | 필수 | `trim` + 소문자 정규화. 빈 값이면 안내 후 중단. |
| 2 | **비밀번호** | `type="password"`, `autocomplete="current-password"` | 필수 | 빈 값이면 안내 후 중단. (로그인 시에는 길이 재안내 없이 서버 인증에 위임.) |

### 2.2 처리 흐름 및 오류 메시지
1. `lib/auth.js`의 `signInMember({ id, password })`가 `<normalized_id>@members.arcade.local`로 변환 후 `supabase.auth.signInWithPassword({ email, password })`를 호출합니다.
2. 성공 시 이전 페이지(`returnTo`, 동일 출처 상대 경로만 허용) 또는 `index.html`로 이동합니다.
3. 실패 시 아이디 존재 여부를 드러내지 않도록 `"ID 또는 비밀번호가 올바르지 않습니다."`로 통합 안내합니다.
4. 네트워크/서버 장애 시 `"일시적인 오류가 발생했습니다. 잠시 후 다시 시도하세요."`로 안내합니다.
5. **오픈 리다이렉트 방지**: `returnTo` 파라미터 사용 시 `http://`, `https://`, `//` 등 외부 URL은 무시하고 `index.html`로 이동합니다.

---

## 3. 로그아웃 명세

1. 호출 위치: 메인(`index.html`) 상단 `로그아웃` 버튼, 마이페이지(`auth/profile.html`) `로그아웃` 버튼.
2. `lib/auth.js`의 `signOutMember()`에서 `supabase.auth.signOut()`을 실행합니다.
3. 로그아웃 성공 시:
   - 메인 화면: 즉시 비로그인 UI(`가입`, `로그인`)로 갱신합니다.
   - 마이페이지: `index.html` 또는 `auth/login.html`로 이동합니다.
4. 기존 게임 점수·실시간 랭킹 표시(`#board-rps`, `#board-tetris`, `#board-blackjack`)는 영향 없이 유지됩니다.

---

## 4. 메인 화면 버튼 및 네비게이션 명세 (`index.html`, `lib/member-nav.js`)

### 4.1 상단 버튼 구성 (`.topbar-actions`)

| 버튼 라벨 | 대상 경로 / 동작 | 비로그인 표시 | 로그인 표시 | 비고 |
|---|---|---|---|---|
| `가입` | `auth/signup.html` | 표시 | 숨김 | 신규 |
| `로그인` | `auth/login.html` | 표시 | 숨김 | 신규 |
| `(이름/ID)` | 텍스트 또는 `auth/profile.html` 링크 | 숨김 | 표시 | 신규 (`textContent` 사용) |
| `마이페이지` | `auth/profile.html` | 숨김 | 표시 | 신규 |
| `로그아웃` | `<button type="button">` (`signOutMember`) | 숨김 | 표시 | 신규 |
| `💬 채팅방 입장` | `lobby.html` | 표시 | 표시 | 기존 유지 |
| `⚔️ 멀티 대전 입장` | 2인 대전 진입(아래 참고) | 표시 | 표시 | 기존 `games/rps/multi.html` 유지 + 테트리스 대전 연결 |

### 4.2 멀티 대전 입장 버튼 설계
현재 `index.html`에는 이미 두 곳의 2인 대전 진입점이 있습니다.
- 상단: `<a class="chat-link duel-link" href="games/rps/multi.html">⚔️ 2인 대전</a>`
- 테트리스 카드: `<a class="card-duel-btn" href="games/tetris/duel.html">🧱 블록 릴레이 2인 대전 입장</a>`

**설계 방침**:
- 기존 두 링크를 제거하지 않고 보존합니다.
- 상단 버튼 문구를 `⚔️ 멀티 대전` 또는 `⚔️ 멀티 대전 입장`으로 정리하거나, 클릭 시 작은 드롭다운/선택 패널로 **가위바위보 2인 대전(`games/rps/multi.html`)**과 **테트리스 블록 릴레이 2인 대전(`games/tetris/duel.html`)**을 모두 선택할 수 있도록 확장합니다. (최소 수정안: 상단 `games/rps/multi.html` 링크 라벨만 명확히 하고 테트리스 카드의 `games/tetris/duel.html` 버튼 유지.)
- `lib/member-nav.js`는 `supabase.auth.onAuthStateChange()`를 구독해 탭 간 로그인/로그아웃 상태 변경도 즉시 UI에 반영합니다.

### 4.3 디자인·반응형·접근성 기준
- 기존 `arcade.css` 라이트 크림톤(`#FAF8F5` 배경, `#0F172A` 기본 버튼, `#1D4ED8` 강조 버튼)과 통일합니다.
- 모든 버튼·링크 최소 높이 `40px` 이상(권장 `44px`), 모바일 폭(`320~390px`)에서 줄바꿈(`flex-wrap: wrap`) 시 겹침과 가로 스크롤이 없어야 합니다.
- 키보드 `Tab` / `Enter` / `Space` 조작과 `:focus-visible` 외곽선을 유지합니다.

---

## 5. 마이페이지 명세 (`auth/profile.html`, `auth/profile.js`, `lib/member-scores.js`)

| 영역 | 내용 | 비고 |
|---|---|---|
| 접근 제어 | 비로그인 상태로 진입 시 안내 후 `auth/login.html`로 이동 | 필수 |
| 내 정보 | ID(`login_id`), 이름(`display_name`), 생년월일(`birth_date_text`), 가입일(`created_at`) | 본인 데이터만 조회 |
| 내 기록 요약 | 게임별(`rps`, `tetris`, `blackjack`) 최근 기록 및 최고 점수 | `lib/member-scores.js` 담당 |
| 이동·제어 | `← 오락실 홈`(`../index.html`), `채팅방 입장`(`../lobby.html`), `로그아웃` | 버튼 크기 `44px` 권장 |

> **점수 연동 정책 (보존 우선)**: 기존 `public.scores` 테이블과 `score.js`는 비로그인 랭킹 호환을 위해 그대로 유지합니다. 추후 `member-schema.sql` 작성 시 `scores`에 nullable `user_id` 컬럼 추가 또는 별도 `member_game_records` 테이블 방식을 비교해 확정합니다.

---

## 6. 데이터 모델 초안 (`docs/member-schema.sql` 반영 예정)

> **주의**: SQL 작성·실행·DB 변경은 다음 장에서 진행합니다. 아래는 명세 수준의 논리 구조입니다.

### `public.member_profiles`
| 컬럼 | 타입 | 제약 | 설명 |
|---|---|---|---|
| `user_id` | `uuid` | PK, FK → `auth.users(id)` ON DELETE CASCADE | Supabase Auth 사용자 식별자 |
| `login_id` | `text` | NOT NULL, UNIQUE, CHECK(`login_id ~ '^[a-z0-9_]{4,20}$'`) | 정규화된 로그인 ID |
| `display_name` | `text` | NOT NULL, CHECK(`char_length(display_name) between 1 and 20`) | 가상 이름 |
| `birth_date_text` | `text` | NULL 또는 기본값 `''` (형식 CHECK **없음**) | 가상 생년월일 자유 문자열 (무검증) |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | 가입 시각 |

### RLS (Row Level Security) 원칙
- `member_profiles`에 RLS **활성화**.
- `SELECT`: `auth.uid() = user_id` (본인만 조회 — 생년월일 비공개 보장).
- `INSERT`: `auth.uid() = user_id` (본인 계정 생성 시 1회).
- `UPDATE`: `auth.uid() = user_id` (추후 정보 수정 기능 추가 시 적용; `login_id` 변경 불가 권장).
- `DELETE`: 기본 비허용.
- **비밀번호 컬럼 없음**: 비밀번호는 Supabase Auth가 해시해 관리.

---

## 7. 공통 모듈 인터페이스 설계 (`lib/auth.js`)

| 함수 | 입력 | 반환 / 동작 |
|---|---|---|
| `normalizeId(rawId)` | `string` | `trim().toLowerCase()` |
| `toInternalEmail(normalizedId)` | `string` | `${normalizedId}@members.arcade.local` |
| `validateSignupInput({ id, name, birthDate, password })` | 객체 | `{ ok, errors, normalized }` (생년월일 검증 제외) |
| `signUpMember({ id, name, birthDate, password })` | 객체 | Auth 가입 + 프로필 생성, 오류 메시지 한국어 매핑 |
| `signInMember({ id, password })` | 객체 | ID/PW 로그인, 통합 오류 메시지 반환 |
| `signOutMember()` | 없음 | 로그아웃 |
| `getSession()` / `getCurrentUser()` | 없음 | 현재 세션·사용자 반환 (없으면 `null`) |
| `getMyProfile()` | 없음 | 현재 로그인 사용자의 `member_profiles` 행 반환 |
| `onAuthChange(callback)` | 함수 | Supabase 인증 상태 변경 구독 해제 함수 반환 |

---

## 8. 기존 기능 보존 체크리스트

- [ ] `games/rps/*`, `games/tetris/*`, `games/blackjack/*` 파일 및 로직 미변경
- [ ] `score.js`의 `saveScore`, `topScores` 시그니처와 `public.scores` 비로그인 조회 유지
- [ ] `ranking.html`, `raknking.js`, `ranking.css` 정상 동작 유지
- [ ] `index.html`의 `#board-rps`, `#board-tetris`, `#board-blackjack` TOP 5 실시간 랭킹 유지
- [ ] `lobby.html`, `lobby.js`, `lib/rooms.js` 채팅방 및 `games/rps/multi.html`, `games/tetris/duel.html` 멀티 대전 유지
- [ ] `supabase.js` 기존 클라이언트 설정 미변경

---

## 9. 테스트 계획 (다음 장 구현 후 실행)

### 9.1 정상 시나리오
- [ ] **MT01 (회원가입)**: 유효한 ID, 가상 이름, 임의의 생년월일 문자열(예: `"모름"`, `"2099-99-99"`, `""`), 12자 이상 비밀번호로 가입 성공
- [ ] **MT02 (로그인)**: 가입한 ID(대소문자 혼용 포함)와 비밀번호만으로 로그인 성공
- [ ] **MT03 (메인 UI 전환)**: 로그인 전 `가입`·`로그인`, 로그인 후 `마이페이지`·`로그아웃` 노출 확인
- [ ] **MT04 (마이페이지)**: 로그인 상태에서 내 정보(ID, 이름, 생년월일, 가입일) 조회 성공
- [ ] **MT05 (로그아웃)**: 메인/마이페이지 로그아웃 후 비로그인 UI로 즉시 복귀
- [ ] **MT06 (기존 버튼·게임)**: 메인에서 채팅방·가위바위보·테트리스·블랙잭·2인 대전 진입 정상

### 9.2 예외·보안 시나리오
- [ ] **MT07 (ID 중복 차단)**: 동일 ID 또는 대소문자만 다른 ID 재가입 시 차단 및 안내 표시
- [ ] **MT08 (비밀번호 길이 차단)**: 11자 이하 비밀번호 가입 시 차단 및 안내 표시
- [ ] **MT09 (생년월일 무검증)**: 비표준 형식/빈 값 생년월일로도 가입 오류가 발생하지 않음
- [ ] **MT10 (잘못된 로그인)**: 미존재 ID 또는 틀린 비밀번호 입력 시 통합 오류 메시지 표시
- [ ] **MT11 (비로그인 마이페이지)**: 로그아웃 상태에서 `auth/profile.html` 직접 접속 시 로그인 화면으로 안내/이동
- [ ] **MT12 (RLS 격리)**: 타 사용자의 `member_profiles`(생년월일 포함) 조회 불가
- [ ] **MT13 (XSS 및 민감정보)**: 이름/생년월일에 `<script>` 등 특수문자 입력 시 텍스트로만 렌더링, 콘솔·네트워크에 비밀번호 평문/불필요 정보 미노출

### 9.3 기존 보존·반응형 시나리오
- [ ] **MT14 (랭킹·게임 보존)**: 비로그인/로그인 모두 TOP 5 랭킹과 기존 게임 3종 정상 동작
- [ ] **MT15 (반응형)**: `320`, `360`, `390`, `768`, `1024`, `1440px`에서 상단 버튼 겹침·가로 스크롤 없음
