/** 리뷰를 1번, 꼬리질문 답변을 3번 제출하며, 제출할 때마다 TEXT 토큰을 1개 쓴다 */
export const CODE_REVIEW_MAX_QUESTION_COUNT: number = 4;
export const CODE_REVIEW_MAX_TOKEN_COUNT: number = CODE_REVIEW_MAX_QUESTION_COUNT;

/** 서버가 검증하는 입력 상한이다. 본문과 답변의 하한은 공백 아닌 글자 1자이다 */
export const CODE_REVIEW_LIMITS: {
  maxCommentCount: number;
  maxCommentBodyLength: number;
  maxSummaryLength: number;
  maxAnswerLength: number;
} = {
  maxCommentCount: 30,
  maxCommentBodyLength: 1000,
  maxSummaryLength: 2000,
  maxAnswerLength: 3000
};

/** 면접이 끝나면 이 주소로 보낸다 */
export const getCodeReviewReportPath = (interviewId: number): string =>
  `/interviews/${interviewId}/code-review-report`;

/** 면접이 끝나지 않은 채 리포트를 열면 이 주소로 돌려보낸다. 면접실의 쿼리(mode, type)는 코드 리뷰 면접의 고정 값이다 */
export const getCodeReviewRoomPath = (interviewId: number): string =>
  `/interviews/${interviewId}?mode=TEXT&type=CODE_REVIEW`;

/**
 * 코드 리뷰 면접을 고를 수 있는지 나타낸다.
 *
 * API 가 아직 없어서 목을 켠 개발 서버(yarn dev:mock)에서만 연다.
 * 백엔드가 dev 에 배포되면 시스템 설계처럼 배포 환경 변수 조건을 더한다.
 */
export const IS_CODE_REVIEW_AVAILABLE: boolean =
  process.env.NEXT_PUBLIC_API_MOCKING === "enabled";
