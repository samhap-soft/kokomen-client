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
 * API 가 아직 없어서 MSW 목이 켜진 환경에서만 연다. 목은 두 경우에 켜진다.
 * 개발 서버(yarn dev:mock, NEXT_PUBLIC_API_MOCKING)에서는 시스템 설계 목도 함께 켜진다.
 * dev 배포(NEXT_PUBLIC_CODE_REVIEW_MOCK)에서는 코드 리뷰 목만 켜지고, 시스템 설계는 실제 API 를 쓴다.
 * 두 값이 모두 없는 운영 배포와 일반 개발 서버(yarn dev)에서는 "준비 중"으로 막는다.
 * 백엔드가 dev 에 배포되면 dev 배포에서 NEXT_PUBLIC_CODE_REVIEW_MOCK 을 지우고, 시스템 설계처럼 배포 환경 변수로 여는 조건으로 바꾼다.
 */
export const IS_CODE_REVIEW_AVAILABLE: boolean =
  process.env.NEXT_PUBLIC_API_MOCKING === "enabled" ||
  process.env.NEXT_PUBLIC_CODE_REVIEW_MOCK === "enabled";
