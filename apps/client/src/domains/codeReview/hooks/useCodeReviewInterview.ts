import {
  CodeReviewEvaluationError,
  getCodeReviewInterview,
  pollCodeReviewResult,
  submitCodeReview
} from "@/domains/codeReview/api";
import { codeReviewKeys } from "@/utils/querykeys";
import type {
  CodeReviewInterview,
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
import { useCallback, useEffect, useRef } from "react";

const NETWORK_ERROR_MESSAGE: string =
  "네트워크 상태를 확인한 뒤 다시 시도해 주세요.";
/** 새로고침한 뒤처럼 오류 객체가 없을 때도 폴링 실패와 같은 문구를 쓴다 */
const FAILED_MESSAGE: string = new CodeReviewEvaluationError("FAILED", "REVIEW")
  .message;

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

/**
 * 면접실이 보여 줄 단계이다. 서버의 면접 조회와 이 화면의 평가 요청 상태를 합쳐 정한다.
 * - WRITING: 리뷰를 작성하는 중이다. 제출이 실패했다면 error 에 안내가 있다.
 * - EVALUATING: 제출한 리뷰를 평가하는 중이다.
 * - STALLED: 서버는 평가 중인데 결과를 기다리지 못했다(대기 초과 · 네트워크). 다시 확인할 수 있다.
 * - FAILED: 평가에 실패했다. 같은 리뷰를 다시 제출할 수 있다.
 * - FOLLOW_UP: 평가가 끝나 꼬리질문이 나왔다. questionNumber 는 지금 답할 질문의 번호(리뷰가 1번)이다.
 * - FINISHED: 면접이 끝났다.
 */
export type CodeReviewPhase =
  | { name: "WRITING"; error?: string }
  | { name: "EVALUATING" }
  | { name: "STALLED"; message: string }
  | { name: "FAILED"; message: string }
  | { name: "FOLLOW_UP"; questionNumber: number; question: string }
  | { name: "FINISHED" };

export const getReviewPhase = (
  interview: CodeReviewInterview,
  evaluation: { isPending: boolean; error: unknown }
): CodeReviewPhase => {
  if (interview.interview_state === "FINISHED") return { name: "FINISHED" };
  if (interview.stage === "FOLLOW_UP") {
    return {
      name: "FOLLOW_UP",
      questionNumber: interview.cur_question_count + 1,
      question: interview.cur_question
    };
  }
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
            : FAILED_MESSAGE
      };
    case "LLM_PENDING":
      return error
        ? { name: "STALLED", message: error }
        : { name: "EVALUATING" };
  }
};

/**
 * 코드 리뷰 면접을 조회하고, 리뷰를 제출한 뒤 평가가 끝날 때까지 폴링한다.
 *
 * 평가가 끝나면 응답을 캐시에 끼워 넣지 않고 면접을 다시 조회한다. 단계 유니온의 필드를
 * 화면이 흉내 내서 만들지 않고, 서버가 준 단계를 그대로 따르기 위해서다.
 * 새로고침했을 때 서버가 평가 중(LLM_PENDING)이라고 답하면 같은 리뷰의 폴링을 한 번 이어 간다.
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
  resumeEvaluation: () => void;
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

  /** submission 이 있으면 리뷰를 제출하고, null 이면 이미 제출한 리뷰의 평가 결과만 기다린다 */
  const evaluateMutation = useMutation({
    mutationFn: (submission: CodeReviewSubmitRequest | null) =>
      submission
        ? submitCodeReview({ interviewId, ...submission })
        : pollCodeReviewResult(interviewId),
    // 다시 조회가 끝날 때까지 평가 중으로 둔다. 서버 상태와 화면이 어긋났을 수 있는 실패도 다시 조회한다
    onSuccess: refetch,
    onError: refetch
  });

  const interview = query.data;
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

  return { query, evaluateMutation, resumeEvaluation };
}
