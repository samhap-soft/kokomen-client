import type {
  AnswerScore,
  CommentEvaluation,
  CommentVerdict,
  CorePointResult,
  LineRange,
  ReviewComment
} from "@kokomen/types";
import type { CodeReviewProblemData } from "@/mocks/fixtures/codeReview";

/**
 * 코드 리뷰 목의 판정 규칙이다. 실제 서버는 LLM 이 코멘트별 판정을 하고, 서버가 같은 등급 규칙으로 계산한다.
 * 목은 LLM 대신 코멘트의 줄 범위만 보고 판정한다. 총평은 판정에 쓰지 않는다.
 */

const MATCHED_REASON: string =
  "요구사항과 코드를 비교해야 찾을 수 있는 핵심 문제를 짚었어요.";
const UNLISTED_REASON: string =
  "동작에 영향을 주는 문제로 보기 어려워서 사소한 지적으로 봤어요.";

type Reference = {
  line_range: LineRange;
  verdict: CommentVerdict;
  reason: string;
  /** MATCHED 일 때 연결되는 핵심 포인트의 id 이다 */
  point_id: number | null;
};

const countLines = ({ start_line, end_line }: LineRange): number =>
  end_line - start_line + 1;

/** outer 가 inner 의 모든 줄을 포함하는지 확인한다 */
const covers = (outer: LineRange, inner: LineRange): boolean =>
  outer.start_line <= inner.start_line && inner.end_line <= outer.end_line;

/** 겹치는 줄 수를 두 범위의 합집합 줄 수로 나눈 값이다. 같은 범위면 1, 겹치지 않으면 0 이다 */
const similarity = (a: LineRange, b: LineRange): number => {
  const shared =
    Math.min(a.end_line, b.end_line) - Math.max(a.start_line, b.start_line) + 1;
  if (shared <= 0) return 0;
  return shared / (countLines(a) + countLines(b) - shared);
};

const toReferences = (data: CodeReviewProblemData): Reference[] => [
  ...data.core_points.flatMap((point): Reference[] =>
    point.line_range
      ? [
          {
            line_range: point.line_range,
            verdict: "MATCHED",
            reason: MATCHED_REASON,
            point_id: point.id
          }
        ]
      : []
  ),
  ...data.line_verdicts.map(
    (item): Reference => ({ ...item, point_id: null })
  )
];

/**
 * 코멘트 범위가 핵심 포인트의 line_range 를 완전히 덮으면 덮은 핵심 포인트를 모두 찾은 것으로 보고 MATCHED 로 판정한다.
 * 덮은 핵심 포인트가 없을 때만 코멘트와 가장 비슷한 범위의 기준 하나가 판정을 정한다.
 * 단순히 겹치기만 하면 정하지 않는 이유는, 핵심 포인트(41~45줄) 안의 43줄 지적이 핵심이 아닌 유효한 지적이고,
 * 49줄과 49~53줄이 판정이 다르기 때문이다. 비슷한 정도가 같으면 앞에 있는 기준(핵심 포인트, 그다음 line_verdicts 순서)을 쓴다.
 */
const judgeComment = (
  references: Reference[],
  comment: ReviewComment
): CommentEvaluation => {
  const coveredPointIds = references.flatMap(({ point_id, line_range }) =>
    point_id !== null && covers(comment, line_range) ? [point_id] : []
  );
  if (coveredPointIds.length > 0) {
    return {
      comment_id: comment.comment_id,
      verdict: "MATCHED",
      matched_point_ids: coveredPointIds,
      reason: MATCHED_REASON
    };
  }
  let best: Reference | null = null;
  let bestScore = 0;
  for (const reference of references) {
    const score = similarity(comment, reference.line_range);
    if (score > bestScore) {
      best = reference;
      bestScore = score;
    }
  }
  if (!best) {
    return {
      comment_id: comment.comment_id,
      verdict: "MINOR",
      matched_point_ids: [],
      reason: UNLISTED_REASON
    };
  }
  return {
    comment_id: comment.comment_id,
    verdict: best.verdict,
    matched_point_ids: best.point_id === null ? [] : [best.point_id],
    reason: best.reason
  };
};

const RANKS: readonly AnswerScore[] = ["F", "D", "C", "B", "A"];

/** 위에서부터 보고 처음 맞는 조건의 등급을 준다. 추가로 유효한 지적이 2개 이상이면 한 단계만 올린다 */
export const calculateReviewRank = ({
  coreTotalCount,
  coreFoundCount,
  validExtraCount
}: {
  coreTotalCount: number;
  coreFoundCount: number;
  validExtraCount: number;
}): AnswerScore => {
  const missedCount = coreTotalCount - coreFoundCount;
  const base = ((): AnswerScore => {
    if (coreFoundCount === 0) return validExtraCount === 0 ? "F" : "D";
    if (missedCount === 0) return "A";
    if (missedCount === 1) return "B";
    if (missedCount === 2) return "C";
    return "D";
  })();
  const bonus = validExtraCount >= 2 ? 1 : 0;
  return RANKS[Math.min(RANKS.indexOf(base) + bonus, RANKS.length - 1)];
};

export type ReviewEvaluation = {
  comment_evaluations: CommentEvaluation[];
  core_points: CorePointResult[];
  core_found_count: number;
  core_total_count: number;
  extra_valid_count: number;
  answer_rank: AnswerScore;
};

export const evaluateReview = (
  data: CodeReviewProblemData,
  comments: ReviewComment[]
): ReviewEvaluation => {
  const references = toReferences(data);
  const commentEvaluations = comments.map((comment) =>
    judgeComment(references, comment)
  );
  const corePoints = data.core_points.map((point): CorePointResult => {
    const matchedCommentIds = commentEvaluations
      .filter((evaluation) => evaluation.matched_point_ids.includes(point.id))
      .map((evaluation) => evaluation.comment_id);
    return {
      ...point,
      is_found: matchedCommentIds.length > 0,
      matched_comment_ids: matchedCommentIds
    };
  });
  const coreFoundCount = corePoints.filter((point) => point.is_found).length;
  const extraValidCount = commentEvaluations.filter(
    (evaluation) => evaluation.verdict === "VALID_EXTRA"
  ).length;
  return {
    comment_evaluations: commentEvaluations,
    core_points: corePoints,
    core_found_count: coreFoundCount,
    core_total_count: corePoints.length,
    extra_valid_count: extraValidCount,
    answer_rank: calculateReviewRank({
      coreTotalCount: corePoints.length,
      coreFoundCount,
      validExtraCount: extraValidCount
    })
  };
};

/** 꼬리질문 답변 등급: 답변 길이만 본다. 실제 평가는 서버 LLM 이 한다 */
export const rankFollowUpAnswer = (answer: string): AnswerScore => {
  const length = answer.trim().length;
  if (length >= 200) return "A";
  if (length >= 100) return "B";
  if (length >= 40) return "C";
  if (length >= 10) return "D";
  return "F";
};
