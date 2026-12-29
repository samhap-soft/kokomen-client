# 도메인별 가이드

## interview (면접 진행)

가장 복잡한 핵심 도메인. 실시간 면접 세션을 관리한다.

### 주요 파일

| 파일 | 역할 |
|------|------|
| `api/index.ts` | 면접 생성/조회 (v1 API) |
| `api/interviewAnswer.ts` | 답변 제출 + 폴링 (v2 API, interceptor 기반 retry/polling) |
| `api/questions.ts` | 질문 조회 + 커스텀 면접 생성 (v3 API) |
| `hooks/useFacialExpressionAnalysis.ts` | face-api.js 기반 표정 분석 |
| `hooks/useSpeechRecognitionWithEvents.ts` | Web Speech API 음성 인식 |
| `hooks/useInterviewStatus.ts` | 면접 상태 관리 |
| `hooks/useInterviewSettings.ts` | 면접 옵션(답변 시간 제한 / 답변 수정 금지) 상태 + localStorage 저장 |
| `hooks/useAppendOnlyAnswerInput.ts` | 답변 수정 금지(append-only) 입력 상태 |
| `hooks/useSubmitInterviewAnswer.ts` | 답변 제출 mutation |
| `utils/interviewEventEmitter.ts` | 면접 내 이벤트 통신 |
| `hooks/useCameraStream.ts` | 내 카메라 스트림(입장 화면과 면접실이 공유). 영상은 전송하지 않음 |
| `hooks/useAnswerDraft.ts` | 작성 중 답변 초안 저장(localStorage `kokomen:interview-draft:{interviewId}`) |
| `components/room/basicInterviewRoom.tsx` | 기본 면접실(텍스트 · 음성 · 라이브 코딩) |
| `components/room/useRoomMedia.tsx` | 카메라 · 표정 분석 상태와 조작 바 공통 버튼 |
| `components/room/roomTiles.tsx` | AI 면접관(3D) 타일 · 내 카메라 타일 |
| `components/room/interviewLobbyScreen.tsx` | 입장 전 화면(카메라 미리보기 + "면접 입장하기") |
| `components/interviewAnswerForm.tsx` | 답변 입력 상태 훅(`useInterviewAnswer`)과 입력창 · 제출 버튼 · 안내 |
| `components/liveCodingWorkspace.tsx` | 라이브 코딩 작업 영역과 상태 훅 |
| `components/interviewTimer.tsx` | 답변 제한 시간 카운트다운 |
| `components/interviewSettingsModal.tsx` | 면접 설정 dialog(옵션 on/off) |
| `components/interviewExitModal.tsx` | 면접 중도 종료 확인 dialog |
| `constants.ts` | 답변 제한 시간(`ANSWER_TIME_LIMIT_SECONDS`) |

### 면접실 구조

Figma `인터뷰 / to-be`(1172:2426 텍스트 · 1172:2473 음성 · 1172:2527 답변 기록) 기준.
레이아웃은 `@kokomen/ui/domains` 의 `InterviewRoomLayout` 이 맡는다(헤더 · 영상 타일 · 작업 영역 · 조작 바).

- 라우트는 하나(`/interviews/[interviewId]`)이고 `type` 쿼리로 나눈다: 없음(기본) · `CODE`(라이브 코딩) · `SYSTEM_DESIGN` · `CODE_REVIEW`.
- 배치(`variant`): 텍스트 `split`, 음성 `focus`, 라이브 코딩 · 시스템 설계 · 코드 리뷰 `stage`(작업 영역을 넓게, 영상은 작은 타일).
- 입장: 노크 · 문 열림 연출 대신 입장 화면을 거친다. 이미 끝난 면접은 입장 화면 없이 종료 dialog 를 띄운다.
- 조작 바: 설정 · (음성)녹음 · 카메라 아이콘 버튼은 항상 보이고, 글자 버튼(표정 분석 · 음성으로 말하기 · 면접 중도 종료)은 lg 미만에서 "더보기" 메뉴로 묶인다.
- 헤더의 "OO 모의면접" 제목은 `category` 쿼리(분야 키)로 서버에서 찾는다. 없으면 "모의면접".
- 초안은 면접마다 하나만 두고 지금 답하는 질문(progressKey)이 같을 때만 되살린다. 제출하거나 면접이 끝나면 지운다.
- 면접관은 실사 영상 클립(`public/interviewer/{id}/`)이다. 영상을 불러오지 못하면 같은 면접관의 정지 사진, 사진도 없으면 안내 문구를 보여 주고 면접은 계속된다.
- 화면 세로가 짧아도 영상 타일과 작업 영역이 패널 밖으로 넘치지 않는다. xl 의 영상 열은 size 컨테이너로 높이에 맞춰 타일을 줄이고, 작업 영역은 모자라면 패널 안에서 스크롤한다.

### 면접 모드

`InterviewMode` 타입으로 구분 (일반/게스트/커스텀 등)

### 답변 제출 흐름

1. `submitInterviewAnswerV2` POST → v2 API (10초 timeout, 3회 재시도)
2. `getInterviewAnswerV2` GET polling → `proceed_state`가 `COMPLETED`될 때까지 1초 간격 최대 30회
3. `LLM_FAILED` / `TTS_FAILED`이면 에러 처리

### 면접 설정 (답변 시간 제한 / 답변 수정 금지)

두 옵션은 기본값이 꺼짐이고, 면접 중에도 조작 바의 설정 버튼으로 켜고 끌 수 있다.
상태는 `BasicInterviewRoom` 의 `useInterviewSettings`가 갖고
`useInterviewAnswer`에 넘긴다. 변경한 값은 localStorage(`interview-settings`)에 저장된다.

- 답변 시간 제한: 켜져 있을 때만 `InterviewTimer`를 렌더한다. 옵션을 켜면 컴포넌트가 새로
  마운트되므로 제한 시간이 그 순간부터 시작된다(질문이 바뀔 때는 `key={cur_question_id}`로 리셋).
- 답변 수정 금지: `useAppendOnlyAnswerInput`의 `enabled`로 제어한다. 꺼져 있으면 일반 textarea처럼
  동작하고, 켜는 순간까지 입력한 내용이 확정(잠금)된다.

### 수정 시 주의사항

- `interviewAnswer.ts`의 interceptor는 요청별 retry 상태를 Map으로 관리함 — 전역 상태가 아님
- 폴링 로직은 interceptor 내부에서 재귀적으로 동작하므로, 무한루프 방지를 위해 maxRetries 확인 필수
- `interviewEventEmitter`는 컴포넌트 간 결합을 낮추기 위한 pub/sub 패턴

---

## systemDesign (시스템 설계 면접)

요구사항(역질문 최대 5개) → 개략 설계(질문 최대 3개) → 심화(질문 최대 3개). TEXT 전용.
API 명세는 dev 백엔드 문서(https://api-dev.kokomen.kr/docs/index.html) 5장이다. `yarn dev:mock` 에서는 MSW 목이 응답한다.

| 파일 | 역할 |
|------|------|
| `api/index.ts` | API(`/interviews/system-design/...`). 답변은 202 로 받고 1초마다 폴링한다(1~5번째 30번, 마지막 90번). 타입은 `@kokomen/types` 의 `interviews/systemDesign.ts` |
| `hooks/useSystemDesignInterview.ts` | 조회 + 역질문 · 요구사항 완료 · 답변 제출 mutation |
| `components/systemDesignRoom.tsx` | 면접실(stage 배치). 페이지에서 dynamic import 해서 React Flow 를 기본 면접에 싣지 않는다 |
| `components/systemDesignReport.tsx` | 리포트(`/interviews/[id]/system-design-report`) |
| `constants.ts` | 최대 질문 수 · 노출 여부(`IS_SYSTEM_DESIGN_AVAILABLE`) |

- 다이어그램 에디터는 `@kokomen/ui/systemDesign` 의 `DiagramEditor`(React Flow). 저장 형식은 블록(`id · kind · label · props · position`)과 연결(`source → target · label`)만 담는다.
- LLM 에 보낼 텍스트 변환은 서버에서만 한다(클라이언트는 JSON 만 보낸다). 입력 상한은 `DIAGRAM_LIMITS` 와 같게 서버도 검증해야 한다.
- 채점 중에 새로고침하면 면접 조회가 `cur_answer_proceed_state = LLM_PENDING` 을 준다. 면접실은 같은 질문의 폴링을 이어 간다. 채점 실패(`LLM_FAILED`)는 저장되지 않으므로 입력한 답변과 다이어그램을 그대로 두고 다시 내게 한다.
- 서버 오류 문구(`{ message }`)는 토스트에 그대로 보여 준다.
- 목: `src/mocks/handlers/systemDesign.ts`(상태는 sessionStorage 에도 저장), 문제 데이터 `src/mocks/fixtures/systemDesign.ts`.

---

## codeReview (코드 리뷰 면접)

PR 을 리뷰하듯 코드의 줄마다 코멘트를 달고(리뷰 1개), 면접관의 꼬리질문 3개에 답한다. TEXT 전용.
백엔드가 아직 없어서 API 는 초안이고, MSW 목만 응답한다. `yarn dev:mock` 과 `NEXT_PUBLIC_CODE_REVIEW_MOCK=enabled` 를 넣은 빌드에서 목이 켜진다. 지금은 어느 배포에도 이 값을 넣지 않는다. 이 값만 켠 빌드에서는 시스템 설계가 목 없이 실제 API 를 쓴다. 리뷰 작성(코드 뷰어 · 코멘트 · 총평 제출 · 평가 대기), 꼬리질문 답변, 완료 화면, 리포트 화면(`/interviews/{id}/code-review-report`)까지 있다.

| 파일 | 역할 |
|------|------|
| `api/index.ts` | API(`/interviews/code-review/...`). 리뷰와 꼬리질문 답변은 202 로 받고 1초마다 폴링한다(리뷰와 1~2번째 답변은 30번, 마지막 답변은 90번). 타입은 `@kokomen/types` 의 `interviews/codeReview.ts` |
| `utils/splitCodeLines.ts` | 줄 번호 기준(`code.split("\n")`, 1부터). 코드 뷰어와 목의 줄 범위 검증이 같은 함수를 쓴다 |
| `constants.ts` | 최대 질문 수 · 토큰 수 · 입력 상한 · 노출 여부(`IS_CODE_REVIEW_AVAILABLE`, `NEXT_PUBLIC_CODE_REVIEW_ENABLED=true` 인 빌드나 `NEXT_PUBLIC_API_MOCKING` 이 켜진 개발 서버에서만 true. 지금은 모든 배포에서 false) · 리포트 경로(`getCodeReviewReportPath`)와 면접실 경로(`getCodeReviewRoomPath`). 경로를 적는 곳은 여기뿐이다 |
| `components/codeReviewRoom.tsx` | 면접실(stage 배치). 페이지에서 dynamic import 해서 기본 면접에 싣지 않는다 |
| `components/reviewSubmitModal.tsx` | 제출 확인 모달(제출한 뒤에는 코멘트와 총평을 고칠 수 없다) |
| `components/codeReviewReport.tsx` | 리포트 화면(`CodeReviewReportView`). 페이지는 `pages/interviews/[interviewId]/code-review-report.tsx`(SEO noindex) |
| `hooks/useCodeReviewInterview.ts` | 면접 조회 + 리뷰 평가 mutation(`evaluateMutation`) + 꼬리질문 답변 mutation(`answerMutation`), 면접실이 보여 줄 단계(`getReviewPhase`) |
| `hooks/useReviewDraft.ts` | 제출 전 코멘트 · 총평 상태와 초안 저장(아래 참고) |
| `hooks/useFollowUpDraft.ts` | 꼬리질문 답변 입력과 초안 저장(진행 키가 질문 ID, 아래 참고) |

- 진입점: 면접 메인(`interview/components/createInterviewForm.tsx`)의 "코드 리뷰" 탭이다. `IS_CODE_REVIEW_AVAILABLE` 이 false 이면 "준비 중" 툴팁으로 막히고, true 이면 `CodeReviewIntro` 와 시작 모달(토큰 최대 4개)을 거쳐 `createCodeReviewInterviewMutation`(`interview/hooks/useInterviewCreateMutation.ts`)이 면접을 만든 뒤 `getCodeReviewRoomPath` 주소로 이동한다. 시스템 설계와 같은 `FIXED_KIND_PROFILES` 표로 문구를 정한다. 생성에 실패하면 서버 `message` 를 토스트로 보여 주고, `message` 가 없거나 응답 자체가 없으면(네트워크 오류) "잠시 후 다시 시도해주세요."를 보여 준다. 면접 유형 탭을 바꾸면 기본 탭에서 직접 고른 질문(`selectedQuestions`)을 지운다.
- 면접 조회(`CodeReviewInterview`)는 단계별 유니온이다. 리뷰 작성 중(또는 평가 중, `stage=REVIEW`), 꼬리질문 중, 끝남 세 가지이고, 꼬리질문 중에는 `review` 와 `cur_question` 이 항상 있다.
- 평가 중에 새로고침하면 면접 조회의 `cur_answer_proceed_state`(`NONE | LLM_PENDING | LLM_FAILED`, 시스템 설계와 같은 값)가 `LLM_PENDING` 이다. 리뷰 평가 중(`stage=REVIEW`, `review` 는 제출본)이면 `pollCodeReviewResult` 로, 꼬리질문 중이면 같은 `cur_question_id` 로 `pollCodeReviewAnswer` 를 다시 시작한다. 끝난 면접에는 이 키가 없다.
- 평가에 실패하면(`LLM_FAILED`) 같은 리뷰(또는 같은 질문의 답변)를 다시 제출할 수 있다. 다시 낸 내용이 이전 제출을 대신해서 `cur_question_count` 는 늘지 않고, 실패한 제출이 `prev_questions_and_answers` 에 남지 않는다. `CodeReviewEvaluationError.target`(`REVIEW | ANSWER`)이 어느 쪽이 실패했는지 알려 준다.
- 문제의 핵심 포인트(`core_points`)와 코멘트별 판정은 면접이 끝난 뒤 리포트에만 있다. 리포트는 마지막 답변의 폴링이 `COMPLETED` 가 되면 바로 볼 수 있다.
- 서버 오류 문구(`{ message }`)는 사용자에게 그대로 보이는 문구다. 평가 실패(`LLM_FAILED`)와 대기 초과는 `CodeReviewEvaluationError.kind` 로 구분한다.
- 목: `src/mocks/handlers/codeReview.ts`(상태는 sessionStorage 에도 저장), 문제 데이터 `src/mocks/fixtures/codeReview.ts`(주문 생성 API 예시 문제 하나).
  - 면접마다 작성 중 → 리뷰 평가 중 → 꼬리질문 → 끝 순서로 진행한다. 평가를 요청한 뒤 처음 두 번의 조회는 `LLM_PENDING` 이고 그다음 `COMPLETED` 이다.
  - 목에서 평가 실패를 재현하려면 코멘트 본문, 총평, 꼬리질문 답변 중 하나에 `[평가 실패 시연]`(`CODE_REVIEW_FAILURE_PHRASE`)을 넣는다. 평가를 기다리는 조회 3번째에 `LLM_FAILED` 가 된다.
  - 코멘트 판정은 `src/mocks/codeReviewJudge.ts` 가 한다. LLM 대신 코멘트의 줄 범위만 본다. 코멘트가 핵심 포인트의 `line_range` 를 완전히 덮으면 덮은 핵심 포인트를 모두 찾은 것으로 보고(`matched_point_ids` 에 여러 개), 덮은 것이 없을 때만 가장 비슷한 기준(핵심 포인트, 기대 판정 목록)의 판정을 따른다. 총평은 보지 않는다. 등급은 명세의 표와 가산점 규칙을 계산한다.

### 리뷰 작성 화면

표현 컴포넌트는 `packages/ui/src/components/domains/codeReview/`(`@kokomen/ui/codeReview`)이고 스토리(`CodeReview.stories.tsx`)가 있다.

- 코드 뷰어(`CodeReviewViewer`)는 줄마다 한 행인 표다(모든 줄이 추가된 줄 `+`). Monaco 를 쓰지 않는 이유는 줄 사이에 코멘트 입력창과 목록을 끼워야 해서이고, 문법 하이라이팅은 없다. 줄 번호는 `splitCodeLines` 기준이다.
- 줄 선택은 `lineSelectionReducer`(`idle | dragging(anchor, head, body) | composing(anchor, head, body) | editing(commentId, body, savedBody)`)가 맡는다. 줄 번호 클릭은 한 줄, Shift+클릭과 줄 번호 드래그는 여러 줄이고, 뷰어 안에서 누른 Esc 나 취소는 idle 로 돌아간다(모달의 Esc 는 입력창을 닫지 않는다). 입력창은 한 번에 하나만 열리고, 읽기 전용으로 바뀌면 닫힌다. 입력창에 쓴 본문(`body`)도 이 상태가 갖는다(`CommentComposer` 는 본문을 props 로 받는다). 새 코멘트 입력창이 열린 채 다른 줄을 누르거나 Shift+클릭으로 범위를 바꾸면 입력창이 다른 줄 아래에서 다시 그려지는데, 쓰던 본문은 새 입력창으로 이어진다. 코멘트를 고치다가 다른 줄을 누르면 고치던 본문은 버리고 빈 새 입력창을 연다. 반대로 입력창에 저장하지 않은 본문이 있는데 다른 코멘트의 "수정"을 누르면(`hasUnsavedBody`: 새 코멘트는 본문이 비어 있지 않을 때, 수정은 본문이 비어 있지 않고 원래 본문 `savedBody` 와 다를 때이고 공백뿐이면 없는 것으로 본다) reducer 가 `edit` 을 무시해서 본문이 확인 없이 사라지지 않고, 누른 코멘트 아래에 "작성 중인 코멘트를 먼저 추가하거나 취소해 주세요."를 보여 준다(입력창이 바뀌면 안내도 사라진다). 입력창이 열린 채 그 아래쪽 줄을 누르면 입력창이 사라지며 아래 줄이 위로 밀려 오는데, 줄 번호를 누른 뒤 포인터가 실제로 움직이기(mousemove) 전에 줄에 들어오는 것(mouseenter)은 드래그로 보지 않는다(밀려 온 줄까지 범위가 늘어나지 않도록, 좌표를 비교하지 않는다). 움직인 뒤에는 mouseenter 와 mousemove 모두 그 줄을 범위의 끝으로 삼는다. 이 기준은 누르거나 뗄 때마다 처음으로 돌아간다.
- 코멘트는 끝 줄 아래에 모아 보여 준다(시작 줄이 빠른 순). 같은 범위에 여러 개를 달 수 있고 범위가 겹쳐도 된다. 범위는 `L23` 또는 `L49-L53` 으로 적고, 본문은 마크다운이다.
- 제출 전 상태(코멘트 · 총평)는 `useReviewDraft` 가 갖고, 제출한 뒤에는 서버가 준 `review` 를 읽기 전용으로 보여 준다. 코멘트 상한(30개)을 채우면 줄 번호를 눌러도 입력창이 열리지 않는다.
- 초안은 면접 ID 별로 localStorage(`kokomen:interview-draft:{interviewId}`, 진행 키 `REVIEW`)에 `useAnswerDraft` 로 저장한다. 서버에 제출한 리뷰가 있으면 진행 키가 `REVIEW` 인 초안만 지운다(같은 키 공간에 둘 꼬리질문 답변 초안은 남긴다). 코멘트와 총평을 모두 비우면 저장한 초안도 지운다. 열린 입력창에 쓴 본문은 코멘트로 추가하기 전까지 초안과 제출에 들어가지 않아서, 있으면 제출 확인 모달이 "작성 중인 코멘트가 있어요"를 알리고 제출을 막으며, 작성 중인 내용이 있으면 `useInterviewDraftGuard` 로 새로고침 확인창을 띄운다.
- 면접실이 보여 주는 단계(`getReviewPhase`)는 면접 조회와 이 화면의 평가 요청 상태를 합쳐 정한다: 작성 중(`WRITING`) · 평가 중(`EVALUATING`) · 대기 초과(`STALLED`, "결과 다시 확인하기") · 평가 실패(`FAILED`, "다시 제출하기") · 꼬리질문 단계(`ANSWERING` · `ANSWER_EVALUATING` · `ANSWER_STALLED` · `ANSWER_FAILED`) · 끝(`FINISHED`). 꼬리질문 단계는 아래 "꼬리질문 화면"에 적는다.
- 평가가 끝나면 응답을 캐시에 끼우지 않고 면접을 다시 조회한다. 새로고침했을 때 면접 조회의 `cur_answer_proceed_state` 가 `LLM_PENDING` 이면 입장한 뒤에 같은 리뷰의 폴링을 한 번 이어 가고, `LLM_FAILED` 면 같은 리뷰를 다시 제출하게 한다. 등급은 이 화면에서 평가를 기다렸을 때만 알 수 있다(면접 조회에는 없다).
- 오류는 응답의 `{ message }`(또는 `CodeReviewEvaluationError.message`)를 그대로 보여 준다. 제출이 400 · 409 로 거절되면 작성 화면에 문구를 띄우고 입력은 그대로 둔다. 평가에 실패한 리뷰를 다시 제출하는 요청이 실패해도 그 오류 문구를 보여 준다. 평가를 기다리다 재조회가 실패해도 이미 받은 면접이 있으면 면접실을 유지한다.
- md 미만에서는 코드 뷰어를 숨기고 안내 문구만 보여 준다(총평은 쓸 수 있다).

### 꼬리질문 화면

리뷰 평가가 끝나면 코드 뷰어와 코멘트는 읽기 전용으로 남고, 오른쪽 패널이 `FollowUpPanel`(`@kokomen/ui/codeReview`)로 바뀐다. 순서는 등급 배지(리뷰 등급, 첫 답변 뒤에는 직전 답변 등급), 현재 질문, 답변 입력, 지금까지의 질문과 답변이다. 등급 배지는 그 평가 결과로 열린 질문 앞에서만 보인다(`lastResult.nextQuestionId` 가 지금 질문 ID 와 같을 때). 대기 초과 뒤 재조회로 등급을 받지 못한 질문까지 넘어왔다면 어느 답변의 등급인지 알 수 없어서 숨긴다. 지금까지의 질문과 답변에는 제출한 리뷰(코멘트 개수와 총평)가 접힌 상태로 들어 있다.

- 단계(`getReviewPhase`)는 하나의 유니온이다. 리뷰 단계는 `WRITING | EVALUATING | STALLED | FAILED`, 꼬리질문 단계는 `ANSWERING{question, error?} | ANSWER_EVALUATING | ANSWER_STALLED{message} | ANSWER_FAILED{message}`, 마지막은 `FINISHED` 이다. 리뷰 평가와 답변 평가는 mutation 을 따로 둬서 한쪽 오류가 다른 쪽 화면에 나오지 않는다.
- 질문 번호는 `cur_question_count` 에 답변을 제출하기 전이면(`cur_answer_proceed_state=NONE`) 1을 더한 값이고, 이 번호가 최대 질문 수 이상이면 마지막 질문이다. 리뷰가 1번이라 헤더(`질문 n / 4`)는 첫 꼬리질문부터 2이다. 질문 ID 는 1, 2, 3 이라고 가정하지 않고 서버가 준 `cur_question_id` 를 그대로 쓴다.
- 답변은 202 로 받고 폴링한다. 마지막 질문은 폴링을 더 오래 한다(API 표 참고). 평가 중에는 입력과 제출을 막고 "면접관이 답변을 읽고 있어요"를 보여 준다. 평가가 끝나면 면접을 다시 조회해서 다음 질문이나 `FINISHED` 로 넘어간다.
- 새로고침했을 때 `cur_answer_proceed_state` 가 `LLM_PENDING` 이면 입장한 뒤에(입장 전에는 요청하지 않는다) 같은 `cur_question_id` 로 폴링을 이어 가고, 질문마다 한 번만 시작한다. `LLM_FAILED` 면 "같은 답변을 다시 제출해 주세요"와 함께 입력을 열어 둔다. 폴링 요청의 오류(대기 초과 등)는 `ANSWER_STALLED`, 평가 실패는 `ANSWER_FAILED` 이다.
- 제출이 400 · 409 로 거절되면 응답의 `message` 를 입력창 위에 그대로 보여 주고 입력은 그대로 둔다. 이미 `ANSWERING` 인 화면에서는 이전 폴링이 남긴 오류(예: 대기 초과)를 보여 주지 않는다. 답변 요청의 대기와 오류는 그 요청이 제출한 질문(`variables.questionId`)이 지금 질문일 때만 단계에 반영한다. 그래서 대기 초과 뒤 재조회로 다음 질문이 열려도 지난 질문의 실패 안내가 남지 않고, 지난 질문의 오류가 새 질문의 폴링 재개를 막지도 않는다.
- 평가 상태 안내(평가 중 · 실패 · 오류)는 입력창 위에 둔다. 낮은 화면에서 입력창 아래로 밀려나 안 보이는 일을 막기 위해서다.
- 답변 초안은 `useFollowUpDraft` 가 `useAnswerDraft` 로 저장한다. 키는 리뷰 초안과 같은 `kokomen:interview-draft:{interviewId}` 이고 진행 키는 질문 ID 이다. 다른 질문의 초안은 불러오지 않는다. 초안은 제출이 받아들여질 때가 아니라 평가가 성공했을 때 해당 진행 키만 지운다(평가가 실패한 뒤 새로고침해도 같은 답변을 다시 제출할 수 있어야 해서이다). 서버가 이미 평가를 끝낸 질문(`prev_questions_and_answers`)의 초안은 면접 조회가 올 때마다 지운다. 대기 초과 뒤 재조회로 다음 질문이 열려서 평가 성공을 받지 못한 질문도 이때 정리된다. `FINISHED` 가 되면 이 면접의 초안을 모두 지운다. 리뷰 초안 정리(`REVIEW` 키만 지움)는 답변 초안을 지우지 않는다.
- `FINISHED` 에서는 "수고했어요"와 "질문 N개를 모두 마쳤어요"를 보여 주고, "리포트 보기"가 `getCodeReviewReportPath(id)` 로 `router.replace` 한다(`InterviewFinishModal` 과 같은 방식이어서 뒤로 가기로 끝난 면접실에 돌아오지 않는다). 이미 끝난 면접을 다시 열면 입장 없이 이 화면을 보여 준다.
- 면접 중에 새로고침이나 이탈을 하면 확인창이 뜨는 조건(`useInterviewDraftGuard`)에 답변 입력도 포함한다.

### 리포트 화면

`/interviews/{id}/code-review-report` 는 브라우저에서 `GET /interviews/code-review/{id}/report`(`getCodeReviewReport`, 쿼리 키 `codeReviewKeys.reportByInterviewId`)를 조회해서 그린다. 구성은 시스템 설계 리포트와 같은 카드 · 배지 규칙을 따른다. 위에서부터 순서는 다음과 같다.

1. 종합 평가: 총점, 랭킹 점수 변화(`랭킹 점수 +N점`, 시스템 설계 리포트와 같은 표시), 리뷰 등급(`review.answer_rank`), "핵심 포인트 3개 중 1개 발견, 추가로 유효한 지적 2개", 총평 피드백, 난이도 코멘트.
2. 핵심 포인트: 발견 · 놓침 배지, 종류(BUG · IMPROVEMENT), 줄 범위, 설명. 찾은 포인트는 `matched_comment_ids` 의 코멘트마다 "L23 코멘트로 이동" 버튼이 있고, 총평에서만 찾은 포인트(`matched_comment_ids` 가 빔)는 "총평에서 지적했어요."를 보여 준다. ID 는 있는데 해당 코멘트를 못 찾으면 이동 버튼도 그 안내도 없이 줄 범위만 보인다.
3. 내 리뷰와 판정: 읽기 전용 코드 뷰어에 코멘트가 원래 줄 아래에 있고, 코멘트마다 판정 배지와 이유(`reason`)가 붙는다. `is_found` 가 false 인 핵심 포인트의 `line_range` 는 줄 배경(warning 토큰)으로 강조한다.
4. 내 총평: 총평 원문(비었으면 안내)과 리뷰 피드백(`review.answer_feedback`).
5. 꼬리질문: 질문별 질문 · 답변 · 등급 · 피드백.

- 판정 배지의 문구와 색은 `@kokomen/ui/codeReview` 의 `CommentVerdictBadge` 한 곳(`commentVerdictBadge.tsx` 의 표)에 있다. `MATCHED` 핵심 포인트 발견(success), `VALID_EXTRA` 유효한 추가 지적(brand), `MINOR` 사소한 지적(neutral), `INVALID` 근거 없는 지적(error).
- 코드 뷰어(`CodeReviewViewer`)는 리포트용으로 두 가지를 받는다. `ViewerComment.evaluation`(`verdict`, `reason`)이 있으면 코멘트 카드에 배지와 이유를 붙이고, `missedRanges` 에 준 줄은 강조한다(강조한 줄 번호 옆에 스크린리더용 "(놓친 핵심 포인트)"를 둔다). 리포트에서는 `readOnly` 라서 편집 콜백은 쓰이지 않는다.
- "코멘트로 이동"은 같은 화면의 코멘트(`article` 의 id)로 `scrollToReviewComment` 가 스크롤하고 초점을 옮긴 뒤, 그 코멘트에 `data-highlighted` 를 2초 동안 붙여 테두리로 강조한다(마우스 클릭은 focus-visible 표시가 없어서 초점과 별개로 강조한다). 움직임 줄이기 설정이면 부드럽게 스크롤하지 않는다.
- 이미 받은 리포트(`data`)는 다시 조회가 실패해도 계속 보여 준다. 끝난 면접의 리포트는 바뀌지 않아서 `staleTime` 이 `Infinity` 이다. 표에 없는 판정이나 종류 값은 원래 값을 중립 배지로 보여 준다.
- 오류: 409 는 평가 중이거나 면접이 끝나지 않은 경우여서 응답의 `message` 를 그대로(없으면 "아직 리포트를 만드는 중이거나 면접이 끝나지 않았어요.") 보여 주고 면접실(`getCodeReviewRoomPath`) 링크를 붙인다. 그 밖의 오류는 시스템 설계 리포트와 같은 안내와 "면접 메인으로" 링크이다. 4xx 는 다시 요청해도 같은 응답이라 재시도하지 않아서 409 안내가 바로 나온다.

---

## resume (이력서)

이력서 업로드, 평가, 이력서 기반 면접 기능을 담당.

### 주요 파일

| 파일 | 역할 |
|------|------|
| `api/index.ts` | 이력서 평가 API |
| `api/archive.ts` | 이력서 아카이브 CRUD |
| `api/resumeBasedInterview.ts` | 이력서 기반 면접 생성 |
| `context/resumeStore.tsx` | 이력서 전역 상태 (Context) |
| `context/resumeBasedInterviewStore.tsx` | 이력서 면접 전역 상태 |
| `components/pdfViewer.tsx` | react-pdf 기반 PDF 렌더링 |
| `components/resumeEvaluationForm.tsx` | 평가 요청 폼 |

### 수정 시 주의사항

- `resumeStore`와 `resumeBasedInterviewStore`는 `_app.tsx`에서 전역 제공됨
- PDF 관련 기능은 webpack에서 `canvas: false` 설정 필요 (next.config.ts)
- 데모 모드(`resumeEvaluationForm.demo.tsx`)가 별도로 존재

---

## purchase (결제)

토스페이먼츠 SDK 연동.

### 주요 파일

| 파일 | 역할 |
|------|------|
| `api/index.ts` | 결제 확인/내역 API |
| `components/PurchaseSection.tsx` | 결제 UI |
| `components/purchaseSuccessModal.tsx` | 결제 성공 모달 |
| `components/refund.tsx` | 환불 처리 |

### 결제 흐름

1. `/purchase` → 토스페이먼츠 SDK 위젯 렌더
2. 결제 완료 → `/purchase/confirm`으로 리다이렉트 (서버에서 결제 승인)
3. 실패 → `/purchase/error`

---

## recruit (채용 공고)

외부 채용 공고를 필터링하여 보여주는 기능.

### 주요 파일

- `hooks/useInfiniteRecruitList.ts` — 무한 스크롤 목록
- `components/recruitFilterContext.tsx` — 필터 상태 (Context)
- `components/recruitFilter.tsx` — 필터 UI
- `components/recruitList.tsx` — 목록 렌더링

---

## admin (관리자)

`/admin` 경로. 루트 질문 CRUD, 결제 내역 관리.

### 수정 시 주의사항

- middleware에서 JSESSIONID 기반 인증만 체크 — admin 권한 검증은 아직 TODO
- 레이아웃은 `adminLayout.tsx` + `adminSidebar.tsx`로 별도 구성

---

## dashboard (대시보드)

로그인 후 마이페이지(`/dashboard`). 면접 기록, 이력서 평가 기록, 아카이브, 닉네임 변경, 회원 탈퇴, 스트릭.

- 섹션은 `?tab=` 쿼리로 고른다(`interviews` | `resume-analyses` | `archive` | `nickname` | `withdrawal`). 잘못된 값이면 `interviews`. 파싱은 `components/selectSection.tsx` 의 `parseDashboardTab`.
- 목록 페이지 번호는 `?page=`(0부터)로 두고 `utils/pageQuery.ts` 의 `getRouterPage` · `setRouterPage` 로 읽고 쓴다. 다른 쿼리(tab)는 유지된다.
- 면접 기록 API(`/interviews/me`)는 전체 개수를 주지 않아 `size + 1` 개를 받아 다음 페이지 여부만 판단한다.

---

## members (멤버)

공개 멤버 프로필. 랭킹 카드, 면접 기록 열람.

---

## interviewReport (면접 리포트)

면접 완료 후 결과 페이지. 답변별 피드백, 메모 기능.

---

## notifications (알림)

알림 패널 컴포넌트. 별도 알림 API(`NEXT_PUBLIC_NOTIFICATION_API_BASE_URL`) 사용.
