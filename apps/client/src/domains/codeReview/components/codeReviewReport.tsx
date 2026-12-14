import { getCodeReviewReport } from "@/domains/codeReview/api";
import {
  CODE_REVIEW_LIMITS,
  getCodeReviewRoomPath
} from "@/domains/codeReview/constants";
import { splitCodeLines } from "@/domains/codeReview/utils/splitCodeLines";
import { RankLabel } from "@/domains/interviewReport/components/rankLabel";
import { codeReviewKeys } from "@/utils/querykeys";
import type {
  CodeReviewReport,
  CorePoint,
  CorePointResult,
  ReviewComment
} from "@kokomen/types";
import { Badge, Button, Skeleton } from "@kokomen/ui";
import {
  CodeReviewViewer,
  formatLineRange,
  scrollToReviewComment,
  type ViewerComment
} from "@kokomen/ui/codeReview";
import { useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import Link from "next/link";
import { JSX } from "react";

const KIND_LABELS: Record<CorePoint["kind"], string> = {
  BUG: "버그",
  IMPROVEMENT: "개선"
};

/** 서버가 표에 없는 종류를 보내도 화면이 깨지지 않도록 원래 값을 그대로 보여 준다 */
const getKindLabel = (kind: string): string =>
  Object.hasOwn(KIND_LABELS, kind)
    ? KIND_LABELS[kind as CorePoint["kind"]]
    : kind;

const cardClassName: string =
  "flex flex-col gap-4 rounded-[20px] border border-border bg-bg-elevated p-5 md:p-6";

/** 리포트에서는 코멘트를 고치거나 달 수 없어서 뷰어의 편집 콜백은 쓰이지 않는다 */
const NOOP = (): void => undefined;

const MAX_RETRY_COUNT: number = 2;

const isConflictError = (error: unknown): boolean =>
  isAxiosError(error) && error.response?.status === 409;

/** 서버가 평가 중이거나 면접이 끝나지 않은 경우를 모두 409 로 답하므로, 문구를 모를 때도 둘을 모두 담는다 */
const DEFAULT_CONFLICT_MESSAGE: string =
  "아직 리포트를 만드는 중이거나 면접이 끝나지 않았어요.";

/** 서버 오류 문구({ message })가 있으면 그대로 보여 준다 */
const getConflictMessage = (error: unknown): string =>
  (isAxiosError<{ message?: string }>(error)
    ? error.response?.data?.message
    : undefined) || DEFAULT_CONFLICT_MESSAGE;

/** 4xx 는 다시 요청해도 같은 응답이라 재시도하지 않는다 */
const shouldRetry = (failureCount: number, error: unknown): boolean =>
  !(
    isAxiosError(error) &&
    error.response?.status !== undefined &&
    error.response.status >= 400 &&
    error.response.status < 500
  ) && failureCount < MAX_RETRY_COUNT;

/**
 * 코드 리뷰 면접 리포트. 시스템 설계 리포트와 같은 카드 · 배지 규칙을 쓴다.
 * 백엔드 작업 전이라 MSW 목이 응답한다(서버 렌더링 없이 브라우저에서 조회).
 */
export function CodeReviewReportView({
  interviewId
}: {
  interviewId: number;
}): JSX.Element {
  const { data, error, isPending } = useQuery({
    queryKey: codeReviewKeys.reportByInterviewId(interviewId),
    queryFn: () => getCodeReviewReport(interviewId),
    retry: shouldRetry,
    // 끝난 면접의 리포트는 바뀌지 않으므로 한 번 받으면 다시 조회하지 않는다
    staleTime: Infinity
  });

  // 이미 받은 리포트가 있으면 다시 조회가 실패해도 리포트를 그대로 보여 준다
  if (data) return <ReportContent report={data} />;
  if (isPending) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-1/2 rounded-lg bg-fill-tertiary" />
        <Skeleton className="h-48 w-full rounded-[20px] bg-fill-tertiary" />
        <Skeleton className="h-96 w-full rounded-[20px] bg-fill-tertiary" />
      </div>
    );
  }
  if (isConflictError(error)) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-[20px] border border-border p-10 text-center">
        <p className="text-lg font-semibold text-text-primary">
          {getConflictMessage(error)}
        </p>
        <p className="text-text-secondary">
          면접실에서 진행 상황을 확인해 주세요.
        </p>
        <Link
          href={getCodeReviewRoomPath(interviewId)}
          className="text-primary-text underline"
        >
          면접실로 돌아가기
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-4 rounded-[20px] border border-border p-10 text-center">
      <p className="text-lg font-semibold text-text-primary">
        리포트를 불러오지 못했어요.
      </p>
      <p className="text-text-secondary">
        면접이 아직 끝나지 않았거나, 없는 면접일 수 있어요.
      </p>
      <Link href="/interviews" className="text-primary-text underline">
        면접 메인으로
      </Link>
    </div>
  );
}

function ReportContent({ report }: { report: CodeReviewReport }): JSX.Element {
  const scoreDiff = report.user_cur_score - report.user_prev_score;
  const commentsById = new Map(
    report.review.comments.map((comment) => [comment.comment_id, comment])
  );
  const evaluationsById = new Map(
    report.comment_evaluations.map((evaluation) => [
      evaluation.comment_id,
      evaluation
    ])
  );
  const viewerComments: ViewerComment[] = report.review.comments.map(
    ({ comment_id, ...range }) => ({
      ...range,
      id: comment_id,
      evaluation: evaluationsById.get(comment_id)
    })
  );
  const missedRanges = report.core_points.flatMap((point) =>
    !point.is_found && point.line_range ? [point.line_range] : []
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Badge appearance="weak" type="brand" className="self-start">
          코드 리뷰
        </Badge>
        <h1 className="text-3xl font-bold text-text-primary">
          {report.problem.title}
        </h1>
        <p className="font-mono text-lg text-text-secondary">
          {report.problem.file_name}
        </p>
      </div>

      <section className={cardClassName} aria-labelledby="cr-summary">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="cr-summary" className="text-xl font-bold text-text-primary">
            종합 평가
          </h2>
          <div className="flex items-center gap-3">
            {/* 회원 점수(랭킹)의 변화. 리포트 점수(total_score)와 다른 값이다 */}
            <Badge appearance="weak" type={scoreDiff < 0 ? "error" : "brand"}>
              랭킹 점수 {scoreDiff > 0 ? "+" : ""}
              {scoreDiff}점
            </Badge>
            <p className="text-3xl font-bold text-primary">
              {report.total_score}점
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-sm font-semibold text-text-secondary">
            리뷰 등급
          </span>
          <RankLabel rank={report.review.answer_rank} />
        </div>
        <p className="text-lg font-semibold text-text-primary">
          핵심 포인트 {report.core_total_count}개 중 {report.core_found_count}개
          발견, 추가로 유효한 지적 {report.extra_valid_count}개
        </p>
        <p className="text-base text-text-primary">{report.total_feedback}</p>
        <p className="rounded-xl bg-bg-layout px-4 py-3 text-sm text-text-secondary">
          {report.difficulty_comment}
        </p>
      </section>

      <section className={cardClassName} aria-labelledby="cr-core-points">
        <h2 id="cr-core-points" className="text-xl font-bold text-text-primary">
          핵심 포인트
        </h2>
        <ul className="flex flex-col gap-4">
          {report.core_points.map((point) => (
            <CorePointItem
              key={point.id}
              point={point}
              commentsById={commentsById}
            />
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="cr-review">
        <h2 id="cr-review" className="text-xl font-bold text-text-primary">
          내 리뷰와 판정
        </h2>
        {missedRanges.length > 0 && (
          <p className="text-sm text-text-secondary">
            붉은 배경은 놓친 핵심 포인트가 있는 줄이에요.
          </p>
        )}
        <CodeReviewViewer
          fileName={report.problem.file_name}
          lines={splitCodeLines(report.problem.code)}
          comments={viewerComments}
          missedRanges={missedRanges}
          readOnly
          maxCommentLength={CODE_REVIEW_LIMITS.maxCommentBodyLength}
          onAddComment={NOOP}
          onUpdateComment={NOOP}
          onDeleteComment={NOOP}
        />
      </section>

      <section className={cardClassName} aria-labelledby="cr-summary-text">
        <h2
          id="cr-summary-text"
          className="text-xl font-bold text-text-primary"
        >
          내 총평
        </h2>
        {report.review.summary.trim() === "" ? (
          <p className="text-text-secondary">총평을 적지 않았어요.</p>
        ) : (
          <p className="whitespace-pre-wrap text-base text-text-primary">
            {report.review.summary}
          </p>
        )}
        <p className="rounded-xl bg-bg-layout px-4 py-3 text-sm text-text-secondary">
          {report.review.answer_feedback}
        </p>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="cr-follow-ups">
        <h2 id="cr-follow-ups" className="text-xl font-bold text-text-primary">
          꼬리질문
        </h2>
        <ol className="flex flex-col gap-4">
          {report.feedbacks.map((feedback, index) => (
            <li key={feedback.question_id} className={cardClassName}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-text-secondary">
                  질문 {String(index + 1).padStart(2, "0")}
                </span>
                <RankLabel rank={feedback.answer_rank} />
              </div>
              <p className="text-lg font-semibold text-text-primary">
                {feedback.question}
              </p>
              <p className="whitespace-pre-wrap text-base text-text-primary">
                {feedback.answer}
              </p>
              <p className="rounded-xl bg-bg-layout px-4 py-3 text-sm text-text-secondary">
                {feedback.answer_feedback}
              </p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function CorePointItem({
  point,
  commentsById
}: {
  point: CorePointResult;
  commentsById: Map<number, ReviewComment>;
}): JSX.Element {
  const matchedComments = point.matched_comment_ids.flatMap((id) => {
    const comment = commentsById.get(id);
    return comment ? [comment] : [];
  });

  return (
    <li className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge appearance="weak" type={point.is_found ? "success" : "warning"}>
          {point.is_found ? "발견" : "놓침"}
        </Badge>
        <Badge appearance="weak" type="neutral">
          {getKindLabel(point.kind)}
        </Badge>
        {point.line_range && (
          <span className="font-mono text-sm text-text-secondary">
            {formatLineRange(point.line_range)}
          </span>
        )}
      </div>
      <p className="text-base text-text-primary">{point.description}</p>
      {/* 코멘트 ID 가 비어 있을 때만 총평에서 찾은 것이다. ID 가 있는데 코멘트를 못 찾으면 이동할 곳이 없을 뿐이다 */}
      {point.is_found && point.matched_comment_ids.length === 0 && (
        <p className="text-sm text-text-secondary">총평에서 지적했어요.</p>
      )}
      {point.is_found && matchedComments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {matchedComments.map((comment) => (
            <Button
              key={comment.comment_id}
              type="button"
              variant="secondary"
              size="small"
              onClick={() => scrollToReviewComment(comment.comment_id)}
            >
              {formatLineRange(comment)} 코멘트로 이동
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}
