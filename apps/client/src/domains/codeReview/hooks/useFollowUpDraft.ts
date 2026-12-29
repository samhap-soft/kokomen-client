import {
  clearAnswerDraft,
  readAnswerDraft,
  useAnswerDraft
} from "@/domains/interview/hooks/useAnswerDraft";
import { useCallback, useMemo, useState } from "react";

/**
 * 꼬리질문 답변 초안의 진행 키는 질문 ID 이다.
 * 리뷰 초안(진행 키 REVIEW)과 같은 면접 키를 나눠 쓰므로, 진행 키가 다르면 서로 지우지 않는다.
 */
const toProgressKey = (questionId: number): string => String(questionId);

/** 그 질문의 초안만 지운다. 진행 키가 다른 초안은 남긴다 */
export const clearFollowUpDraft = (
  interviewId: number,
  questionId: number
): void => clearAnswerDraft(interviewId, toProgressKey(questionId));

/**
 * 지금 답할 꼬리질문의 답변과 초안을 다룬다. 질문마다 초안을 따로 저장하고, 새로고침하면 같은 질문의 초안을 되살린다.
 * 질문이 바뀌면 그 질문의 초안(없으면 빈 답변)을 보여 주므로, 이전 질문에 쓴 답변이 넘어오지 않는다.
 */
export function useFollowUpDraft({
  interviewId,
  questionId,
  enabled
}: {
  interviewId: number;
  /** 답할 꼬리질문이 없으면(리뷰 단계, 끝난 면접) null 이다 */
  questionId: number | null;
  /** 입장 전이거나 답할 질문이 없으면 false 이다. 이때는 초안을 저장하지 않는다 */
  enabled: boolean;
}): {
  answer: string;
  setAnswer: (answer: string) => void; // eslint-disable-line no-unused-vars
  canSubmit: boolean;
  isSaved: boolean;
} {
  const savedAnswer = useMemo(
    () =>
      questionId === null
        ? ""
        : (readAnswerDraft<string>(interviewId, toProgressKey(questionId)) ??
          ""),
    [interviewId, questionId]
  );
  const [typed, setTyped] = useState<{
    questionId: number | null;
    value: string;
  } | null>(null);
  const answer = typed?.questionId === questionId ? typed.value : savedAnswer;
  const setAnswer = useCallback(
    (value: string): void => setTyped({ questionId, value }),
    [questionId]
  );

  const trimmedLength = answer.trim().length;
  const { isSaved } = useAnswerDraft<string>({
    interviewId,
    progressKey: questionId === null ? "" : toProgressKey(questionId),
    value: answer,
    isEmpty: trimmedLength === 0,
    enabled: enabled && questionId !== null
  });

  return {
    answer,
    setAnswer,
    // 상한(3,000자)은 입력창의 maxLength 가 지키고, 공백만 있는 답변은 낼 수 없다
    canSubmit: trimmedLength > 0,
    isSaved
  };
}
