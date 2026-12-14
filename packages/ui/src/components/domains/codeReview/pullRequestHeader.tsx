import type { CodeReviewLanguage } from "@kokomen/types";
import { JSX } from "react";
import { Badge } from "../../badge";
import { ReviewMarkdown } from "./reviewMarkdown";

const LANGUAGE_LABELS: Record<CodeReviewLanguage, string> = {
  JAVASCRIPT: "JavaScript",
  TYPESCRIPT: "TypeScript",
  PYTHON: "Python",
  JAVA: "Java",
  CPP: "C++"
};

export interface PullRequestHeaderProps {
  title: string;
  /** 마크다운 형식이다 */
  description: string;
  fileName: string;
  language: CodeReviewLanguage;
}

/** 리뷰할 PR 의 제목과 설명, 파일 이름과 언어를 보여 준다 */
export function PullRequestHeader({
  title,
  description,
  fileName,
  language
}: PullRequestHeaderProps): JSX.Element {
  return (
    <section
      aria-label="리뷰할 PR"
      className="flex flex-col gap-3 rounded-xl bg-bg-base p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge type="brand" appearance="weak">
          리뷰할 PR
        </Badge>
        <h2 className="min-w-0 text-lg font-bold break-keep text-text-primary md:text-xl">
          {title}
        </h2>
      </div>
      <ReviewMarkdown content={description} />
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm text-text-secondary">
        <span className="font-mono text-text-primary">{fileName}</span>
        <Badge type="neutral" appearance="weak">
          {LANGUAGE_LABELS[language]}
        </Badge>
        <span>새 파일 추가</span>
      </div>
    </section>
  );
}
