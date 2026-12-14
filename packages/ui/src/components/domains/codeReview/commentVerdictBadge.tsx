import type { CommentVerdict } from "@kokomen/types";
import { JSX } from "react";
import { Badge, IBadgeProps } from "../../badge";

interface VerdictDisplay {
  label: string;
  type: IBadgeProps["type"];
}

/** 판정마다 보이는 문구와 배지 색이다. 리포트에서 판정을 보여 주는 곳은 모두 이 표를 쓴다 */
const COMMENT_VERDICT_DISPLAY: Record<CommentVerdict, VerdictDisplay> = {
  MATCHED: { label: "핵심 포인트 발견", type: "success" },
  VALID_EXTRA: { label: "유효한 추가 지적", type: "brand" },
  MINOR: { label: "사소한 지적", type: "neutral" },
  INVALID: { label: "근거 없는 지적", type: "error" }
};

export interface CommentVerdictBadgeProps {
  verdict: CommentVerdict;
}

/**
 * 서버가 표에 없는 판정을 보내도 화면이 깨지지 않도록, 원래 값을 중립 배지로 보여 준다.
 * 판정은 서버가 추가할 수 있어서 표의 키만 믿지 않고 값이 표에 있는지 확인한다.
 */
const getVerdictDisplay = (verdict: string): VerdictDisplay =>
  Object.hasOwn(COMMENT_VERDICT_DISPLAY, verdict)
    ? COMMENT_VERDICT_DISPLAY[verdict as CommentVerdict]
    : { label: verdict, type: "neutral" };

/** 코멘트에 붙는 판정 배지이다 */
export function CommentVerdictBadge({
  verdict
}: CommentVerdictBadgeProps): JSX.Element {
  const { label, type } = getVerdictDisplay(verdict);
  return (
    <Badge type={type} appearance="weak">
      {label}
    </Badge>
  );
}
