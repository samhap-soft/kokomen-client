import type { CommentEvaluation } from "@kokomen/types";
import { JSX, useState } from "react";
import { Badge } from "../../badge";
import { Button } from "../../button";
import { CommentVerdictBadge } from "./commentVerdictBadge";
import { formatLineRange } from "./lineSelection";
import { ReviewMarkdown } from "./reviewMarkdown";

/** 화면에 보이는 코멘트이다. 아직 제출 전이면 id 는 클라이언트가 붙이고, 제출한 뒤에는 서버의 comment_id 다 */
export interface ViewerComment {
  id: number;
  start_line: number;
  end_line: number;
  body: string;
  /** 리포트에서만 있다. 있으면 판정 배지와 이유를 코멘트 아래에 붙인다 */
  evaluation?: Pick<CommentEvaluation, "verdict" | "reason">;
}

const getCommentElementId = (id: number): string => `review-comment-${id}`;

/**
 * 같은 화면의 코멘트로 스크롤하고 키보드 초점도 옮긴다.
 * 리포트의 핵심 포인트 목록에서 "찾은 코멘트"로 이동할 때 쓴다.
 */
export const scrollToReviewComment = (id: number): void => {
  const element = document.getElementById(getCommentElementId(id));
  if (!element) return;
  const prefersReducedMotion =
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  element.scrollIntoView({
    behavior: prefersReducedMotion ? "auto" : "smooth",
    block: "center"
  });
  element.focus({ preventScroll: true });
};

export interface ReviewCommentItemProps {
  comment: ViewerComment;
  /** true 이면 수정과 삭제 버튼을 숨긴다 */
  readOnly: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

/** 코드 줄 아래에 붙는 코멘트 카드이며, 삭제는 한 번 더 눌러 확인한다 */
export function ReviewCommentItem({
  comment,
  readOnly,
  onEdit,
  onDelete
}: ReviewCommentItemProps): JSX.Element {
  const [isConfirmingDelete, setIsConfirmingDelete] = useState<boolean>(false);
  const label = formatLineRange(comment);

  return (
    <article
      id={getCommentElementId(comment.id)}
      tabIndex={-1}
      aria-label={`${label} 코멘트`}
      className="flex flex-col gap-2 rounded-xl border border-border bg-bg-base p-3 focus-visible:outline-2 focus-visible:outline-primary"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge type="neutral" appearance="weak" className="font-mono">
            {label}
          </Badge>
          {comment.evaluation && (
            <CommentVerdictBadge verdict={comment.evaluation.verdict} />
          )}
        </div>
        {!readOnly && (
          <div className="flex items-center gap-1.5">
            {isConfirmingDelete ? (
              <>
                <span className="text-xs text-text-secondary">삭제할까요?</span>
                <Button
                  type="button"
                  variant="danger"
                  size="small"
                  onClick={onDelete}
                >
                  삭제 확인
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="small"
                  onClick={() => setIsConfirmingDelete(false)}
                >
                  취소
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="small"
                  aria-label={`${label} 코멘트 수정`}
                  onClick={onEdit}
                >
                  수정
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="small"
                  aria-label={`${label} 코멘트 삭제`}
                  onClick={() => setIsConfirmingDelete(true)}
                >
                  삭제
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      <ReviewMarkdown content={comment.body} />
      {comment.evaluation && (
        <p className="rounded-lg bg-bg-layout px-3 py-2 text-sm text-text-secondary">
          {comment.evaluation.reason}
        </p>
      )}
    </article>
  );
}
