import type { AnswerScore } from "./index";

/**
 * 코드 리뷰 면접 API 초안이다.
 *
 * 백엔드 작업 전이라 클라이언트와 MSW 목이 이 계약을 함께 따른다.
 * 필드 이름은 기존 면접 API 와 같이 snake_case 를 쓴다.
 */

/** POST /interviews/code-review 는 본문 없이 호출하고 { interview_id } 를 돌려준다 */
type StartCodeReviewInterviewResponse = { interview_id: number };

type CodeReviewLanguage = "JAVASCRIPT" | "TYPESCRIPT" | "PYTHON" | "JAVA" | "CPP";

/**
 * 코드 리뷰 면접 난이도이다. 지금은 BASIC 하나만 연다.
 * 난이도가 늘어도 응답 구조가 바뀌지 않도록 응답에는 지금부터 넣는다.
 */
type CodeReviewDifficulty = "BASIC";

/** 리뷰 작성(평가 중 포함) 다음에 꼬리질문이 이어지고, 꼬리질문 3개에 답하면 면접이 끝난다 */
type CodeReviewStage = "REVIEW" | "FOLLOW_UP";

/** 줄 번호는 1부터 센다. 한 줄이면 start_line 과 end_line 이 같다 */
type LineRange = {
  start_line: number;
  end_line: number;
};

/** 문제마다 운영자가 등록한 "꼭 찾아야 하는 문제점"이다. 면접이 끝나기 전에는 어떤 응답에도 없다 */
type CorePoint = {
  id: number;
  kind: "BUG" | "IMPROVEMENT";
  description: string;
  /** 특정 줄에 묶기 어려운 항목은 없다 */
  line_range?: LineRange;
};

/** body 는 마크다운이다. 고친 코드를 코드 블록으로 제안할 수 있다 */
type ReviewCommentInput = LineRange & {
  body: string;
};

type ReviewComment = ReviewCommentInput & {
  /** 서버가 제출 순서대로 붙인다. 리포트의 판정과 핵심 포인트 연결에 쓴다 */
  comment_id: number;
};

/**
 * MATCHED: 핵심 포인트와 연결되는 지적이다
 * VALID_EXTRA: 핵심 포인트는 아니지만 동작 · 안정성 · 보안 · 성능 · 유지보수에 실제로 영향이 있는 지적이다
 * MINOR: 맞는 말이지만 이름 짓기, 포매팅처럼 사소한 지적이다
 * INVALID: 틀렸거나 코드와 요구사항에서 근거를 찾을 수 없는 지적이다
 */
type CommentVerdict = "MATCHED" | "VALID_EXTRA" | "MINOR" | "INVALID";

/** 지원자에게 보이는 문제이다. core_points 와 난이도 코멘트는 리포트에만 있다 */
type CodeReviewProblem = {
  title: string;
  /** PR 설명이며, 코드가 해야 하는 일과 요구사항을 적는다 */
  description: string;
  file_name: string;
  language: CodeReviewLanguage;
  /** 줄바꿈은 \n 이고, 줄 번호는 code.split("\n") 의 순서와 같다 */
  code: string;
};

type CodeReviewSubmittedReview = {
  comments: ReviewComment[];
  summary: string;
};

type CodeReviewFollowUp = {
  question_id: number;
  question: string;
  answer: string;
};

type CodeReviewInterviewBase = {
  interview_id: number;
  interview_type: "CODE_REVIEW";
  difficulty: CodeReviewDifficulty;
  problem: CodeReviewProblem;
  prev_questions_and_answers: CodeReviewFollowUp[];
  /** 제출한 수이며, 리뷰 제출을 포함한다 */
  cur_question_count: number;
  max_question_count: number;
};

/**
 * 현재 단계의 제출을 평가하는 상태이다. 시스템 설계 면접의 cur_answer_proceed_state 와 같은 값이다.
 * NONE: 평가 중인 제출이 없다
 * LLM_PENDING: 제출을 평가하는 중이다. 새로고침한 화면은 같은 단계의 폴링을 다시 시작한다
 * LLM_FAILED: 평가에 실패했다. 같은 리뷰(또는 같은 질문의 답변)를 다시 제출할 수 있다
 */
type CodeReviewAnswerProceedState = "NONE" | "LLM_PENDING" | "LLM_FAILED";

/**
 * 리뷰를 작성하는 중이거나, 제출한 리뷰를 평가하는 중인 면접이다.
 * 평가 중이면 review 가 제출본이고, 클라이언트는 cur_answer_proceed_state 를 보고 리뷰 결과 폴링을 다시 시작한다.
 */
type CodeReviewInterviewReviewing = CodeReviewInterviewBase & {
  interview_state: "IN_PROGRESS";
  stage: "REVIEW";
  cur_question_id: null;
  cur_question: null;
} & (
    | { review: null; cur_answer_proceed_state: "NONE" }
    | {
        review: CodeReviewSubmittedReview;
        cur_answer_proceed_state: "LLM_PENDING" | "LLM_FAILED";
      }
  );

/** cur_answer_proceed_state 는 현재 꼬리질문의 답변을 평가하는 상태이다 */
type CodeReviewInterviewFollowUp = CodeReviewInterviewBase & {
  interview_state: "IN_PROGRESS";
  stage: "FOLLOW_UP";
  review: CodeReviewSubmittedReview;
  cur_question_id: number;
  cur_question: string;
  cur_answer_proceed_state: CodeReviewAnswerProceedState;
};

/** 끝난 면접에는 현재 질문이 없어서 cur_answer_proceed_state 키가 없다 */
type CodeReviewInterviewFinished = CodeReviewInterviewBase & {
  interview_state: "FINISHED";
  stage: "FOLLOW_UP";
  review: CodeReviewSubmittedReview;
  cur_question_id: null;
  cur_question: null;
};

/** GET /interviews/code-review/{interviewId} 의 응답이다. 단계마다 가능한 필드 조합만 타입으로 허용한다 */
type CodeReviewInterview =
  | CodeReviewInterviewReviewing
  | CodeReviewInterviewFollowUp
  | CodeReviewInterviewFinished;

/**
 * POST /interviews/code-review/{interviewId}/review 의 요청 본문이며, 202 로 응답한다.
 * 평가는 기존 면접처럼 비동기로 하고, 결과는 CodeReviewPolling 으로 조회한다.
 */
type CodeReviewSubmitRequest = {
  comments: ReviewCommentInput[];
  summary: string;
};

/** POST /interviews/code-review/{interviewId}/questions/{questionId}/answers 의 요청 본문이며, 202 로 응답한다 */
type CodeReviewAnswerRequest = {
  answer: string;
};

/**
 * 리뷰와 꼬리질문 답변의 평가 결과이다. 리뷰 제출도 답변 하나로 보고 등급을 매겨서 구조가 같다.
 * COMPLETED 이면 늘 FOLLOW_UP 이고, 마지막 꼬리질문의 답변이면 FINISHED 와 함께 다음 질문이 null 이다.
 */
type CodeReviewStepResult =
  | {
      interview_state: "IN_PROGRESS";
      stage: "FOLLOW_UP";
      cur_answer_rank: AnswerScore;
      next_question_id: number;
      next_question: string;
    }
  | {
      interview_state: "FINISHED";
      stage: "FOLLOW_UP";
      cur_answer_rank: AnswerScore;
      next_question_id: null;
      next_question: null;
    };

/**
 * GET /interviews/code-review/{interviewId}/review 와
 * GET /interviews/code-review/{interviewId}/questions/{questionId} 의 응답이다. TEXT 전용이라 TTS 상태는 없다
 */
type CodeReviewPolling =
  | { proceed_state: "LLM_PENDING" }
  | { proceed_state: "LLM_FAILED" }
  | ({ proceed_state: "COMPLETED" } & CodeReviewStepResult);

type CorePointResult = CorePoint & {
  is_found: boolean;
  /** 찾은 코멘트의 comment_id 이다. 총평에서만 찾았으면 빈 배열이다 */
  matched_comment_ids: number[];
};

type CommentEvaluation = {
  comment_id: number;
  verdict: CommentVerdict;
  /** MATCHED 일 때만 값이 있다. 한 코멘트가 여러 핵심 포인트를 함께 찾을 수 있다 */
  matched_point_ids: number[];
  reason: string;
};

type CodeReviewFollowUpFeedback = CodeReviewFollowUp & {
  answer_rank: AnswerScore;
  answer_feedback: string;
};

/** GET /interviews/code-review/{interviewId}/report 의 응답이다. 면접이 끝나기 전에는 409 를 돌려준다 */
type CodeReviewReport = {
  interview_id: number;
  difficulty: CodeReviewDifficulty;
  problem: CodeReviewProblem;
  /** 0~100 */
  total_score: number;
  total_feedback: string;
  difficulty_comment: string;
  review: CodeReviewSubmittedReview & {
    /** 추가로 유효한 지적(가산점)을 반영한 최종 등급이다 */
    answer_rank: AnswerScore;
    answer_feedback: string;
  };
  core_points: CorePointResult[];
  /** review.comments 의 모든 코멘트에 하나씩 있다 */
  comment_evaluations: CommentEvaluation[];
  core_found_count: number;
  core_total_count: number;
  extra_valid_count: number;
  feedbacks: CodeReviewFollowUpFeedback[];
  /** 회원 점수와 등급(랭킹)이며, 기존 면접 리포트와 같은 필드다 */
  user_cur_score: number;
  user_prev_score: number;
  user_cur_rank: string;
  user_prev_rank: string;
};

export type {
  StartCodeReviewInterviewResponse,
  CodeReviewLanguage,
  CodeReviewDifficulty,
  CodeReviewStage,
  LineRange,
  CorePoint,
  ReviewCommentInput,
  ReviewComment,
  CommentVerdict,
  CodeReviewProblem,
  CodeReviewSubmittedReview,
  CodeReviewFollowUp,
  CodeReviewAnswerProceedState,
  CodeReviewInterviewReviewing,
  CodeReviewInterviewFollowUp,
  CodeReviewInterviewFinished,
  CodeReviewInterview,
  CodeReviewSubmitRequest,
  CodeReviewAnswerRequest,
  CodeReviewStepResult,
  CodeReviewPolling,
  CorePointResult,
  CommentEvaluation,
  CodeReviewFollowUpFeedback,
  CodeReviewReport
};
