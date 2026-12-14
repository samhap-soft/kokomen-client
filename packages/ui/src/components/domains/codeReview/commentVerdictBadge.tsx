import type { CommentVerdict } from "@kokomen/types";
import { JSX } from "react";
import { Badge, IBadgeProps } from "../../badge";

/** 판정마다 보이는 문구와 배지 색이다. 리포트에서 판정을 보여 주는 곳은 모두 이 표를 쓴다 */
const COMMENT_VERDICT_DISPLAY: Record<
  CommentVerdict,
  { label: string; type: IBadgeProps["type"] }
> = {
  MATCHED: { label: "핵심 포인트 발견", type: "success" },
  VALID_EXTRA: { label: "유효한 추가 지적", type: "brand" },
  MINOR: { label: "사소한 지적", type: "neutral" },
  INVALID: { label: "근거 없는 지적", type: "error" }
};

export interface CommentVerdictBadgeProps {
  verdict: CommentVerdict;
}

/** 코멘트에 붙는 판정 배지이다 */
export function CommentVerdictBadge({
  verdict
}: CommentVerdictBadgeProps): JSX.Element {
  const { label, type } = COMMENT_VERDICT_DISPLAY[verdict];
  return (
    <Badge type={type} appearance="weak">
      {label}
    </Badge>
  );
}
