import { CODE_REVIEW_LIMITS } from "@/domains/codeReview/constants";
import {
  clearAnswerDraft,
  readAnswerDraft,
  useAnswerDraft
} from "@/domains/interview/hooks/useAnswerDraft";
import type { CodeReviewSubmitRequest, LineRange } from "@kokomen/types";
import type { ViewerComment } from "@kokomen/ui/codeReview";
import { useCallback, useEffect, useState } from "react";

type ReviewDraft = {
  comments: ViewerComment[];
  summary: string;
};

/** 리뷰는 면접 하나에 하나뿐이라 초안 키도 하나다 */
const DRAFT_PROGRESS_KEY: string = "REVIEW";

/** 리뷰 초안만 지운다. 같은 면접의 꼬리질문 답변 초안(진행 키가 질문 ID)은 남긴다 */
export const clearReviewDraft = (interviewId: number): void =>
  clearAnswerDraft(interviewId, DRAFT_PROGRESS_KEY);

const nextCommentId = (comments: ViewerComment[]): number =>
  Math.max(0, ...comments.map(({ id }) => id)) + 1;

/**
 * 제출하기 전의 코멘트와 총평을 다룬다. 면접 ID 별로 localStorage 에 초안을 저장하고, 새로고침하면 되살린다.
 * 코멘트를 모두 지우고 총평도 비우면 저장한 초안도 지워서, 지운 코멘트가 되살아나지 않게 한다.
 */
export function useReviewDraft({
  interviewId,
  enabled
}: {
  interviewId: number;
  /** 입장 전이거나 이미 제출했다면 false 이다. 이때는 초안을 저장하지 않는다 */
  enabled: boolean;
}): {
  comments: ViewerComment[];
  summary: string;
  setSummary: (summary: string) => void; // eslint-disable-line no-unused-vars
  addComment: (comment: LineRange & { body: string }) => void; // eslint-disable-line no-unused-vars
  updateComment: (id: number, body: string) => void; // eslint-disable-line no-unused-vars
  removeComment: (id: number) => void; // eslint-disable-line no-unused-vars
  canAddComment: boolean;
  canSubmit: boolean;
  isSaved: boolean;
  toSubmitRequest: () => CodeReviewSubmitRequest;
} {
  const [initialDraft] = useState<ReviewDraft | null>(() =>
    readAnswerDraft<ReviewDraft>(interviewId, DRAFT_PROGRESS_KEY)
  );
  const [comments, setComments] = useState<ViewerComment[]>(
    initialDraft?.comments ?? []
  );
  const [summary, setSummary] = useState<string>(initialDraft?.summary ?? "");

  const isEmpty = comments.length === 0 && summary === "";
  const { isSaved } = useAnswerDraft<ReviewDraft>({
    interviewId,
    progressKey: DRAFT_PROGRESS_KEY,
    value: { comments, summary },
    isEmpty,
    enabled
  });

  useEffect(() => {
    if (enabled && isEmpty) clearReviewDraft(interviewId);
  }, [enabled, isEmpty, interviewId]);

  const addComment = useCallback(
    (comment: LineRange & { body: string }): void => {
      setComments((prev) => [...prev, { ...comment, id: nextCommentId(prev) }]);
    },
    []
  );

  const updateComment = useCallback((id: number, body: string): void => {
    setComments((prev) =>
      prev.map((comment) =>
        comment.id === id ? { ...comment, body } : comment
      )
    );
  }, []);

  const removeComment = useCallback((id: number): void => {
    setComments((prev) => prev.filter((comment) => comment.id !== id));
  }, []);

  const toSubmitRequest = (): CodeReviewSubmitRequest => ({
    comments: comments.map(({ start_line, end_line, body }) => ({
      start_line,
      end_line,
      body
    })),
    summary: summary.trim()
  });

  return {
    comments,
    summary,
    setSummary,
    addComment,
    updateComment,
    removeComment,
    canAddComment: comments.length < CODE_REVIEW_LIMITS.maxCommentCount,
    // 명세: 코멘트가 0개이고 총평도 비어 있으면 제출할 수 없다
    canSubmit: comments.length > 0 || summary.trim() !== "",
    isSaved,
    toSubmitRequest
  };
}
