import { JSX, ReactNode } from "react";
import { Button } from "../../button";
import { RoundSpinner } from "../../spinner";
import { Textarea } from "../../textarea";

/**
 * 패널 아래쪽에 보이는 단계이다. 단계마다 쓰는 값만 갖는다. 제출 버튼은 면접실 조작 바에 있다.
 * - WRITING: 작성 중이다. 총평을 입력할 수 있다. 마지막 제출이 실패했다면 error 에 안내 문구를 둔다.
 * - EVALUATING: 제출한 리뷰를 평가하는 중이다.
 * - FAILED: 평가를 끝내지 못했다. 안내와 다음 동작(다시 제출하기 · 다시 확인하기)을 보여 준다.
 * - RESULT: 평가가 끝났다. 등급과 꼬리질문(또는 종료 안내)을 보여 준다.
 */
export type ReviewPanelStatus =
  | { kind: "WRITING"; error?: string }
  | { kind: "EVALUATING" }
  | {
      kind: "FAILED";
      message: string;
      actionLabel: string;
      onAction: () => void;
    }
  | { kind: "RESULT"; rank?: ReactNode; followUp: ReactNode };

export interface ReviewSidePanelProps {
  commentCount: number;
  maxCommentCount: number;
  summary: string;
  maxSummaryLength: number;
  // eslint-disable-next-line no-unused-vars
  onSummaryChange: (summary: string) => void;
  /** "초안 자동 저장됨" 같은 저장 상태 문구이다. 없으면 숨긴다 */
  draftStatus?: string;
  status: ReviewPanelStatus;
}

/** 리뷰의 총평 입력과 평가 상태, 첫 꼬리질문을 한 패널에 모은다 */
export function ReviewSidePanel({
  commentCount,
  maxCommentCount,
  summary,
  maxSummaryLength,
  onSummaryChange,
  draftStatus,
  status
}: ReviewSidePanelProps): JSX.Element {
  const isWriting = status.kind === "WRITING";
  const isAtLimit = commentCount >= maxCommentCount;

  return (
    <section
      aria-label="리뷰 요약"
      className="flex flex-col gap-3 rounded-xl bg-bg-base p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-text-primary">리뷰 요약</h2>
        <span
          aria-live="polite"
          className={
            isAtLimit && isWriting
              ? "text-sm font-semibold text-warning-text tabular-nums"
              : "text-sm text-text-secondary tabular-nums"
          }
        >
          코멘트 {commentCount} / {maxCommentCount}
        </span>
      </div>
      {isWriting && (
        <p className="text-sm text-text-secondary">
          {isAtLimit
            ? "코멘트를 더 달려면 기존 코멘트를 지워 주세요."
            : "코드의 줄 번호를 눌러 코멘트를 달고, Shift+클릭이나 드래그로 여러 줄을 고를 수 있어요."}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="review-summary"
          className="text-sm font-semibold text-text-primary"
        >
          전체 총평
        </label>
        {draftStatus && (
          <span aria-live="polite" className="text-xs text-text-secondary">
            {draftStatus}
          </span>
        )}
      </div>
      <Textarea
        id="review-summary"
        name="review-summary"
        value={summary}
        maxLength={maxSummaryLength}
        disabled={!isWriting}
        onChange={(event) => onSummaryChange(event.target.value)}
        size="sm"
        placeholder="이 PR 을 전체적으로 어떻게 보는지 적어 주세요. 코멘트를 달지 못한 문제도 여기에 적을 수 있어요."
        className="min-h-32 w-full resize-y"
      />
      <span className="self-end text-xs text-text-tertiary tabular-nums">
        {summary.length} / {maxSummaryLength}
      </span>

      {status.kind === "WRITING" && status.error && (
        <p
          role="alert"
          className="rounded-xl bg-error-bg p-3 text-sm font-semibold text-error-text"
        >
          {status.error}
        </p>
      )}
      {status.kind === "EVALUATING" && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl bg-primary-bg-light p-4"
        >
          <RoundSpinner size="lg" />
          <div className="flex flex-col gap-0.5">
            <p className="font-semibold text-text-primary">
              면접관이 리뷰를 읽고 있어요
            </p>
            <p className="text-sm text-text-secondary">
              평가가 끝나면 등급과 첫 꼬리질문이 보여요.
            </p>
          </div>
        </div>
      )}
      {status.kind === "FAILED" && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl bg-error-bg p-4"
        >
          <p className="text-sm font-semibold text-error-text">
            {status.message}
          </p>
          <Button
            type="button"
            variant="primary"
            size="large"
            onClick={status.onAction}
          >
            {status.actionLabel}
          </Button>
        </div>
      )}
      {status.kind === "RESULT" && (
        <div className="flex flex-col gap-3">
          {status.rank}
          {status.followUp}
        </div>
      )}
    </section>
  );
}
