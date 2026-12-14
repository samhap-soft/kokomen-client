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

const HIGHLIGHT_DURATION_MS = 2000;

/** 코멘트마다 강조를 끄는 타이머이다. 같은 코멘트로 다시 이동하면 이전 타이머를 지우고 2초를 새로 센다 */
const highlightTimers = new Map<HTMLElement, number>();

/**
 * 이동한 코멘트를 잠깐 강조한다. 마우스로 눌러서 옮긴 초점에는 focus-visible 표시가 없어서,
 * 초점 표시와 별개로 data-highlighted 속성을 붙이고 스타일은 이 속성으로 준다.
 */
const highlightReviewComment = (element: HTMLElement): void => {
  window.clearTimeout(highlightTimers.get(element));
  element.setAttribute("data-highlighted", "");
  highlightTimers.set(
    element,
    window.setTimeout(() => {
      element.removeAttribute("data-highlighted");
      highlightTimers.delete(element);
    }, HIGHLIGHT_DURATION_MS)
  );
};

/**
 * 같은 화면의 코멘트로 스크롤하고 키보드 초점도 옮긴 뒤, 어느 코멘트인지 알 수 있게 잠깐 강조한다.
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
  highlightReviewComment(element);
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
      className="flex flex-col gap-2 rounded-xl border border-border bg-bg-base p-3 transition-colors focus-visible:outline-2 focus-visible:outline-primary data-highlighted:border-primary data-highlighted:ring-2 data-highlighted:ring-primary-border"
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
