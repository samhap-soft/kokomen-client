import { enableMocking, isApiMockingEnabled } from "@/mocks/enableMocking";
import axios, { AxiosInstance } from "axios";
import {
  CodeReviewAnswerRequest,
  CodeReviewInterview,
  CodeReviewPolling,
  CodeReviewReport,
  CodeReviewStepResult,
  CodeReviewSubmitRequest,
  StartCodeReviewInterviewResponse
} from "@kokomen/types";

/**
 * 코드 리뷰 면접 API 모듈이다. 명세는 백엔드 작업 전에 만든 초안이다(타입: @kokomen/types 의 interviews/codeReview.ts).
 * 오류 본문은 { message } 이고, 문구를 그대로 사용자에게 보여 준다.
 *
 * yarn dev:mock 과 dev 배포(NEXT_PUBLIC_CODE_REVIEW_MOCK)에서는 MSW 목(src/mocks/handlers/codeReview.ts)이 대신 응답한다.
 */
const BASE_PATH: string = "/interviews/code-review";

const codeReviewApiInstance: AxiosInstance = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  withCredentials: true
});

if (isApiMockingEnabled()) {
  codeReviewApiInstance.interceptors.request.use(async (config) => {
    await enableMocking();
    return config;
  });
}

/** 본문 없이 보낸다. 서버가 난이도를 BASIC 으로 정한다 */
export const startCodeReviewInterview =
  async (): Promise<StartCodeReviewInterviewResponse> => {
    const { data } =
      await codeReviewApiInstance.post<StartCodeReviewInterviewResponse>(
        BASE_PATH
      );
    return data;
  };

export const getCodeReviewInterview = async (
  interviewId: number | string
): Promise<CodeReviewInterview> => {
  const { data } = await codeReviewApiInstance.get<CodeReviewInterview>(
    `${BASE_PATH}/${interviewId}`
  );
  return data;
};

const POLLING_INTERVAL_MS: number = 1000;
/** 리뷰와 1~2번째 꼬리질문은 30초, 리포트까지 만드는 마지막 꼬리질문은 90초 안에 끝나는 것이 서버 기준이다 */
const POLLING_MAX_COUNT: number = 30;
const LAST_ANSWER_POLLING_MAX_COUNT: number = 90;

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** 평가를 기다리는 제출의 종류이다. 리뷰와 답변 모두 평가에 실패하면 같은 내용을 다시 제출할 수 있다 */
export type CodeReviewEvaluationTarget = "REVIEW" | "ANSWER";

const RESUBMIT_GUIDE: Record<CodeReviewEvaluationTarget, string> = {
  REVIEW: "같은 리뷰를 다시 제출해 주세요.",
  ANSWER: "같은 답변을 다시 제출해 주세요."
};

/**
 * 평가 결과를 기다리다 실패했을 때 던지는 오류이다. 화면은 kind 를 보고 안내와 다음 동작을 고른다.
 * kind 가 FAILED 이면 target 이 가리키는 리뷰나 답변을 같은 내용으로 다시 제출할 수 있다.
 */
export class CodeReviewEvaluationError extends Error {
  public readonly kind: "FAILED" | "TIMEOUT";
  public readonly target: CodeReviewEvaluationTarget;

  public constructor(
    kind: "FAILED" | "TIMEOUT",
    target: CodeReviewEvaluationTarget = "REVIEW"
  ) {
    super(
      kind === "FAILED"
        ? `평가에 실패했어요. ${RESUBMIT_GUIDE[target]}`
        : "평가가 오래 걸리고 있어요. 잠시 후 면접 상태를 다시 확인해 주세요."
    );
    this.name = "CodeReviewEvaluationError";
    this.kind = kind;
    this.target = target;
  }
}

/** 리뷰와 꼬리질문 답변의 폴링 응답 구조가 같아서 한 함수로 기다린다 */
const pollUntilCompleted = async (
  path: string,
  maxCount: number,
  target: CodeReviewEvaluationTarget
): Promise<CodeReviewStepResult> => {
  for (let count = 0; count < maxCount; count += 1) {
    const { data } = await codeReviewApiInstance.get<CodeReviewPolling>(path);
    if (data.proceed_state === "COMPLETED") {
      const { proceed_state: _state, ...result } = data; // eslint-disable-line no-unused-vars, @typescript-eslint/no-unused-vars
      return result;
    }
    if (data.proceed_state === "LLM_FAILED") {
      throw new CodeReviewEvaluationError("FAILED", target);
    }
    await wait(POLLING_INTERVAL_MS);
  }
  throw new CodeReviewEvaluationError("TIMEOUT", target);
};

/**
 * 리뷰 평가 결과를 1초마다 최대 30번 조회한다.
 * 평가 중에 새로고침한 경우(면접 조회의 stage 가 REVIEW 이고 cur_answer_proceed_state 가 LLM_PENDING 일 때)에도 이 함수로 이어서 기다린다.
 */
export const pollCodeReviewResult = (
  interviewId: number | string
): Promise<CodeReviewStepResult> =>
  pollUntilCompleted(
    `${BASE_PATH}/${interviewId}/review`,
    POLLING_MAX_COUNT,
    "REVIEW"
  );

/**
 * 꼬리질문 답변 결과를 1초마다 조회한다. 마지막 질문이면 최대 90번, 아니면 30번이다.
 * 평가 중에 새로고침한 경우(면접 조회의 cur_answer_proceed_state 가 LLM_PENDING 일 때)에는 cur_question_id 로 이어서 기다린다.
 */
export const pollCodeReviewAnswer = ({
  interviewId,
  questionId,
  isLastQuestion
}: {
  interviewId: number | string;
  questionId: number;
  isLastQuestion: boolean;
}): Promise<CodeReviewStepResult> =>
  pollUntilCompleted(
    `${BASE_PATH}/${interviewId}/questions/${questionId}`,
    isLastQuestion ? LAST_ANSWER_POLLING_MAX_COUNT : POLLING_MAX_COUNT,
    "ANSWER"
  );

/** 리뷰를 제출(202)한 뒤 평가가 끝날 때까지 폴링한다 */
export const submitCodeReview = async ({
  interviewId,
  ...body
}: CodeReviewSubmitRequest & {
  interviewId: number | string;
}): Promise<CodeReviewStepResult> => {
  await codeReviewApiInstance.post(`${BASE_PATH}/${interviewId}/review`, body);
  return pollCodeReviewResult(interviewId);
};

/** 꼬리질문 답변을 제출(202)한 뒤 평가가 끝날 때까지 폴링한다 */
export const submitCodeReviewAnswer = async ({
  interviewId,
  questionId,
  isLastQuestion,
  ...body
}: CodeReviewAnswerRequest & {
  interviewId: number | string;
  questionId: number;
  isLastQuestion: boolean;
}): Promise<CodeReviewStepResult> => {
  await codeReviewApiInstance.post(
    `${BASE_PATH}/${interviewId}/questions/${questionId}/answers`,
    body
  );
  return pollCodeReviewAnswer({ interviewId, questionId, isLastQuestion });
};

export const getCodeReviewReport = async (
  interviewId: number | string
): Promise<CodeReviewReport> => {
  const { data } = await codeReviewApiInstance.get<CodeReviewReport>(
    `${BASE_PATH}/${interviewId}/report`
  );
  return data;
};
