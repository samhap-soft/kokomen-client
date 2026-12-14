import {
  CodeReviewEvaluationError,
  type CodeReviewEvaluationTarget,
  getCodeReviewInterview,
  pollCodeReviewAnswer,
  pollCodeReviewResult,
  submitCodeReview,
  submitCodeReviewAnswer
} from "@/domains/codeReview/api";
import { clearFollowUpDraft } from "@/domains/codeReview/hooks/useFollowUpDraft";
import { codeReviewKeys } from "@/utils/querykeys";
import type {
  AnswerScore,
  CodeReviewInterview,
  CodeReviewInterviewFollowUp,
  CodeReviewInterviewReviewing,
  CodeReviewStepResult,
  CodeReviewSubmitRequest
} from "@kokomen/types";
import {
  useMutation,
  UseMutationResult,
  useQuery,
  UseQueryResult,
  useQueryClient
} from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useCallback, useEffect, useRef, useState } from "react";

const NETWORK_ERROR_MESSAGE: string =
  "네트워크 상태를 확인한 뒤 다시 시도해 주세요.";
/** 새로고침한 뒤처럼 오류 객체가 없을 때도 폴링 실패와 같은 문구를 쓴다 */
const FAILED_MESSAGES: Record<CodeReviewEvaluationTarget, string> = {
  REVIEW: new CodeReviewEvaluationError("FAILED", "REVIEW").message,
  ANSWER: new CodeReviewEvaluationError("FAILED", "ANSWER").message
};

/** 서버 오류 문구({ message })는 명세대로 그대로 보여 준다 */
const getErrorMessage = (error: unknown): string => {
  if (
    isAxiosError<{ message?: string }>(error) &&
    error.response?.data?.message
  ) {
    return error.response.data.message;
  }
  if (error instanceof CodeReviewEvaluationError) return error.message;
  return NETWORK_ERROR_MESSAGE;
};

/** 지금 답할 꼬리질문이다 */
export type CodeReviewFollowUpQuestion = {
  id: number;
  /** 리뷰가 1번이어서 첫 꼬리질문은 2번이다. 면접실 상단의 "질문 n / N" 에 쓴다 */
  number: number;
  text: string;
  /** 마지막 질문의 답변은 리포트까지 만들어서 평가를 더 오래 기다린다 */
  isLast: boolean;
};

/**
 * 면접실이 보여 줄 단계이다. 서버의 면접 조회와 이 화면의 평가 요청 상태를 합쳐 정한다.
 *
 * 리뷰 단계
 * - WRITING: 리뷰를 작성하는 중이다. 제출이 실패했다면 error 에 안내가 있다.
 * - EVALUATING: 제출한 리뷰를 평가하는 중이다.
 * - STALLED: 서버는 평가 중인데 결과를 기다리지 못했다(대기 초과 · 네트워크). 다시 확인할 수 있다.
 * - FAILED: 평가에 실패했다. 같은 리뷰를 다시 제출할 수 있다.
 *
 * 꼬리질문 단계(question 이 지금 답할 질문이다)
 * - ANSWERING: 답변을 작성하는 중이다. 제출이 거절됐다면 error 에 안내가 있다.
 * - ANSWER_EVALUATING: 제출한 답변을 평가하는 중이다.
 * - ANSWER_STALLED: 서버는 답변을 평가 중인데 결과를 기다리지 못했다. 다시 확인할 수 있다.
 * - ANSWER_FAILED: 평가에 실패했다. 같은 질문에 답변을 다시 제출할 수 있다.
 *
 * - FINISHED: 면접이 끝났다.
 */
export type CodeReviewPhase =
  | { name: "WRITING"; error?: string }
  | { name: "EVALUATING" }
  | { name: "STALLED"; message: string }
  | { name: "FAILED"; message: string }
  | { name: "ANSWERING"; question: CodeReviewFollowUpQuestion; error?: string }
  | { name: "ANSWER_EVALUATING"; question: CodeReviewFollowUpQuestion }
  | {
      name: "ANSWER_STALLED";
      question: CodeReviewFollowUpQuestion;
      message: string;
    }
  | {
      name: "ANSWER_FAILED";
      question: CodeReviewFollowUpQuestion;
      message: string;
    }
  | { name: "FINISHED" };

type EvaluationState = { isPending: boolean; error: unknown };

/**
 * 답변 요청 상태는 가장 최근 요청의 것이라서, 어느 질문을 제출한 요청인지(variables)도 함께 받는다.
 * 질문이 넘어간 뒤에도 지난 질문의 요청이 남기고 간 대기와 오류가 있기 때문이다.
 */
type AnswerEvaluationState = EvaluationState & {
  variables?: { questionId: number };
};

const NO_EVALUATION: EvaluationState = { isPending: false, error: null };

const getReviewStagePhase = (
  interview: CodeReviewInterviewReviewing,
  evaluation: EvaluationState
): CodeReviewPhase => {
  if (evaluation.isPending) return { name: "EVALUATING" };
  // 폴링이 평가 실패를 알렸다면 면접 조회가 아직 따라오지 않았어도 같은 리뷰를 다시 제출하게 한다
  if (
    evaluation.error instanceof CodeReviewEvaluationError &&
    evaluation.error.kind === "FAILED"
  ) {
    return { name: "FAILED", message: evaluation.error.message };
  }
  const error = evaluation.error
    ? getErrorMessage(evaluation.error)
    : undefined;
  switch (interview.cur_answer_proceed_state) {
    case "NONE":
      return { name: "WRITING", error };
    case "LLM_FAILED":
      // 같은 리뷰를 다시 제출하는 요청 자체가 실패했다면(네트워크 오류, 400) 평가 실패 안내 대신 그 오류를 보여 준다
      return {
        name: "FAILED",
        message:
          error && !(evaluation.error instanceof CodeReviewEvaluationError)
            ? error
            : FAILED_MESSAGES.REVIEW
      };
    case "LLM_PENDING":
      return error
        ? { name: "STALLED", message: error }
        : { name: "EVALUATING" };
  }
};

const toFollowUpQuestion = (
  interview: CodeReviewInterviewFollowUp
): CodeReviewFollowUpQuestion => {
  // 제출한 수(cur_question_count)에는 평가 중이거나 실패한 현재 질문의 답변도 들어 있다
  const number =
    interview.cur_question_count +
    (interview.cur_answer_proceed_state === "NONE" ? 1 : 0);
  return {
    id: interview.cur_question_id,
    number,
    text: interview.cur_question,
    isLast: number >= interview.max_question_count
  };
};

const getFollowUpPhase = (
  interview: CodeReviewInterviewFollowUp,
  request: AnswerEvaluationState
): CodeReviewPhase => {
  const question = toFollowUpQuestion(interview);
  // 지금 질문의 요청이 아니면 그 대기와 오류는 지금 질문에 보여 주지 않는다
  const evaluation =
    request.variables?.questionId === question.id ? request : NO_EVALUATION;
  if (evaluation.isPending) return { name: "ANSWER_EVALUATING", question };
  const evaluationError =
    evaluation.error instanceof CodeReviewEvaluationError
      ? evaluation.error
      : null;
  if (evaluationError?.kind === "FAILED") {
    return {
      name: "ANSWER_FAILED",
      question,
      message: evaluationError.message
    };
  }
  const error = evaluation.error
    ? getErrorMessage(evaluation.error)
    : undefined;
  switch (interview.cur_answer_proceed_state) {
    case "NONE":
      // 대기 초과는 서버가 평가 중일 때만 안내한다. 답할 수 있는 상태에서는 제출이 거절된 이유만 보여 준다
      return {
        name: "ANSWERING",
        question,
        error: evaluationError ? undefined : error
      };
    case "LLM_FAILED":
      return {
        name: "ANSWER_FAILED",
        question,
        message: error && !evaluationError ? error : FAILED_MESSAGES.ANSWER
      };
    case "LLM_PENDING":
      return error
        ? { name: "ANSWER_STALLED", question, message: error }
        : { name: "ANSWER_EVALUATING", question };
  }
};

/** 리뷰와 꼬리질문 답변은 같은 시각에 하나만 평가하므로, 평가 요청 상태도 각각 하나씩 받는다 */
export const getReviewPhase = (
  interview: CodeReviewInterview,
  evaluations: { review: EvaluationState; answer: AnswerEvaluationState }
): CodeReviewPhase => {
  if (interview.interview_state === "FINISHED") return { name: "FINISHED" };
  if (interview.stage === "FOLLOW_UP") {
    return getFollowUpPhase(interview, evaluations.answer);
  }
  return getReviewStagePhase(interview, evaluations.review);
};

/** 이 화면에서 평가를 기다려 받은 가장 최근 등급이다. 새로고침한 뒤에는 면접 조회에 등급이 없어서 알 수 없다 */
export type CodeReviewLastResult = {
  target: CodeReviewEvaluationTarget;
  rank: AnswerScore;
  /**
   * 이 결과로 열린 질문의 ID 이다. 마지막 답변의 결과라면 다음 질문이 없어서 null 이다.
   * 대기 초과 뒤 재조회로 더 뒤의 질문이 열렸다면 이 값과 지금 질문이 달라서, 등급이 어느 답변의 것인지 알 수 없다.
   */
  nextQuestionId: number | null;
};

/** 꼬리질문 답변 요청이다. answer 가 null 이면 이미 낸 답변의 평가 결과만 기다린다 */
export type CodeReviewAnswerSubmission = {
  questionId: number;
  isLast: boolean;
  answer: string | null;
};

/**
 * 코드 리뷰 면접을 조회하고, 리뷰와 꼬리질문 답변을 제출한 뒤 평가가 끝날 때까지 폴링한다.
 *
 * 평가가 끝나면 응답을 캐시에 끼워 넣지 않고 면접을 다시 조회한다. 단계 유니온의 필드를
 * 화면이 흉내 내서 만들지 않고, 서버가 준 단계를 그대로 따르기 위해서다.
 * 새로고침했을 때 서버가 평가 중(LLM_PENDING)이라고 답하면 같은 대상(리뷰, 또는 지금 질문의 답변)의 폴링을 한 번 이어 간다.
 * 입장 화면에 머무는 동안 폴링 제한 시간이 지나지 않도록, 폴링은 입장(isJoined)한 뒤에 이어 간다.
 */
export function useCodeReviewInterview(
  interviewId: number,
  isJoined: boolean
): {
  query: UseQueryResult<CodeReviewInterview>;
  evaluateMutation: UseMutationResult<
    CodeReviewStepResult,
    Error,
    CodeReviewSubmitRequest | null
  >;
  answerMutation: UseMutationResult<
    CodeReviewStepResult,
    Error,
    CodeReviewAnswerSubmission
  >;
  lastResult: CodeReviewLastResult | null;
  resumeEvaluation: () => void;
  resumeAnswer: () => void;
} {
  const queryClient = useQueryClient();
  const queryKey = codeReviewKeys.byInterviewId(interviewId);

  const query = useQuery({
    queryKey,
    queryFn: () => getCodeReviewInterview(interviewId)
  });

  const refetch = useCallback(
    () => queryClient.invalidateQueries({ queryKey }),
    [queryClient, queryKey]
  );

  // 다음 평가를 기다리는 동안 요청 상태는 비워지므로, 등급은 따로 간직한다
  const [lastResult, setLastResult] = useState<CodeReviewLastResult | null>(
    null
  );

  /** submission 이 있으면 리뷰를 제출하고, null 이면 이미 제출한 리뷰의 평가 결과만 기다린다 */
  const evaluateMutation = useMutation({
    mutationFn: (submission: CodeReviewSubmitRequest | null) =>
      submission
        ? submitCodeReview({ interviewId, ...submission })
        : pollCodeReviewResult(interviewId),
    // 다시 조회가 끝날 때까지 평가 중으로 둔다. 서버 상태와 화면이 어긋났을 수 있는 실패도 다시 조회한다
    onSuccess: (result) => {
      setLastResult({
        target: "REVIEW",
        rank: result.cur_answer_rank,
        nextQuestionId: result.next_question_id
      });
      return refetch();
    },
    onError: refetch
  });

  /**
   * 평가를 기다리는 제출은 늘 하나라서 질문마다 따로 만들지 않고, 지금 질문의 요청 상태를 담는다.
   * 평가가 끝난 질문의 답변 초안은 그 질문의 것만 지운다(진행 키가 질문 ID 이다).
   */
  const answerMutation = useMutation({
    mutationFn: ({ questionId, isLast, answer }: CodeReviewAnswerSubmission) =>
      answer === null
        ? pollCodeReviewAnswer({
            interviewId,
            questionId,
            isLastQuestion: isLast
          })
        : submitCodeReviewAnswer({
            interviewId,
            questionId,
            isLastQuestion: isLast,
            answer
          }),
    onSuccess: (result, { questionId }) => {
      clearFollowUpDraft(interviewId, questionId);
      setLastResult({
        target: "ANSWER",
        rank: result.cur_answer_rank,
        nextQuestionId: result.next_question_id
      });
      return refetch();
    },
    onError: refetch
  });

  const interview = query.data;

  // 서버가 평가를 끝낸 질문의 답변 초안은 쓸 일이 없다. 대기 초과 뒤 재조회로 다음 질문이 열려서
  // 이 화면이 평가 성공을 받지 못한 질문도 여기서 지운다
  useEffect(() => {
    for (const { question_id } of interview?.prev_questions_and_answers ?? []) {
      clearFollowUpDraft(interviewId, question_id);
    }
  }, [interview, interviewId]);

  const isServerEvaluating =
    interview?.interview_state === "IN_PROGRESS" &&
    interview.stage === "REVIEW" &&
    interview.cur_answer_proceed_state === "LLM_PENDING";
  const hasResumedRef = useRef<boolean>(false);
  const { mutate: evaluate, isIdle } = evaluateMutation;
  useEffect(() => {
    if (!isJoined || !isServerEvaluating || !isIdle || hasResumedRef.current) {
      return;
    }
    hasResumedRef.current = true;
    evaluate(null);
  }, [isJoined, isServerEvaluating, isIdle, evaluate]);

  /** 대기 초과 뒤에 같은 리뷰의 평가 결과를 다시 기다린다 */
  const { reset } = evaluateMutation;
  const resumeEvaluation = useCallback((): void => {
    hasResumedRef.current = false;
    reset();
  }, [reset]);

  // 지금 질문의 답변을 평가 중이라는 답을 받았다면 같은 질문의 폴링을 질문마다 한 번 이어 간다
  const pendingQuestion =
    interview?.interview_state === "IN_PROGRESS" &&
    interview.stage === "FOLLOW_UP" &&
    interview.cur_answer_proceed_state === "LLM_PENDING"
      ? toFollowUpQuestion(interview)
      : null;
  const pendingQuestionId = pendingQuestion?.id ?? null;
  const isPendingQuestionLast = pendingQuestion?.isLast ?? false;
  const resumedQuestionIdRef = useRef<number | null>(null);
  const {
    mutate: answer,
    status: answerStatus,
    variables: answerVariables
  } = answerMutation;
  const answeredQuestionId = answerVariables?.questionId ?? null;
  useEffect(() => {
    // 지난 질문의 결과를 받은 직후(success)에는 새 질문을 이어 기다릴 수 있다. 이 질문의 대기 초과 · 실패(error)는 사용자가 다시 확인할 때까지 기다린다
    if (!isJoined || pendingQuestionId === null) return;
    if (answerStatus === "pending") return;
    if (answerStatus === "error" && answeredQuestionId === pendingQuestionId) {
      return;
    }
    if (resumedQuestionIdRef.current === pendingQuestionId) return;
    resumedQuestionIdRef.current = pendingQuestionId;
    answer({
      questionId: pendingQuestionId,
      isLast: isPendingQuestionLast,
      answer: null
    });
  }, [
    isJoined,
    pendingQuestionId,
    isPendingQuestionLast,
    answerStatus,
    answeredQuestionId,
    answer
  ]);

  /** 대기 초과 뒤에 같은 질문의 평가 결과를 다시 기다린다 */
  const { reset: resetAnswer } = answerMutation;
  const resumeAnswer = useCallback((): void => {
    resumedQuestionIdRef.current = null;
    resetAnswer();
  }, [resetAnswer]);

  return {
    query,
    evaluateMutation,
    answerMutation,
    lastResult,
    resumeEvaluation,
    resumeAnswer
  };
}
