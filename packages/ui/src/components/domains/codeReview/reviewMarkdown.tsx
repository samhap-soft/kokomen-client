import { JSX, memo } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "../../../utils";

export interface ReviewMarkdownProps {
  content: string;
  className?: string;
}

/**
 * PR 설명과 코멘트 본문처럼 코드 리뷰 화면에서 쓰는 마크다운을 그린다.
 * 코드 블록으로 고친 코드를 제안할 수 있도록 pre 와 인라인 코드를 구분해서 그린다.
 * 입력창에 글자를 칠 때마다 뷰어가 다시 그려지므로, 내용이 같으면 다시 해석하지 않는다.
 */
export const ReviewMarkdown = memo(function ReviewMarkdown({
  content,
  className
}: ReviewMarkdownProps): JSX.Element {
  return (
    <div
      className={cn(
        "text-sm leading-relaxed break-words text-text-primary",
        className
      )}
    >
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => (
            <p className="mb-2 whitespace-pre-wrap last:mb-0">{children}</p>
          ),
          h1: ({ children }) => (
            <h3 className="mt-3 mb-2 text-base font-bold first:mt-0">
              {children}
            </h3>
          ),
          h2: ({ children }) => (
            <h3 className="mt-3 mb-2 text-base font-bold first:mt-0">
              {children}
            </h3>
          ),
          h3: ({ children }) => (
            <h4 className="mt-3 mb-1 text-sm font-bold first:mt-0">
              {children}
            </h4>
          ),
          ul: ({ children }) => (
            <ul className="mb-2 list-disc space-y-0.5 pl-5 last:mb-0">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-2 list-decimal space-y-0.5 pl-5 last:mb-0">
              {children}
            </ol>
          ),
          blockquote: ({ children }) => (
            <blockquote className="mb-2 border-l-4 border-primary-border pl-3 text-text-secondary last:mb-0">
              {children}
            </blockquote>
          ),
          a: ({ children, href }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer noopener"
              className="text-info-text underline"
            >
              {children}
            </a>
          ),
          // react-markdown v10 에는 inline prop 이 없고, 언어를 적지 않은 fenced code 는 className 도 없다.
          // 그래서 부모가 pre 인 code 는 블록 코드로 보고 상자 스타일은 pre 가 정한다
          code: ({ children }) => (
            <code className="font-mono text-[13px] not-in-[pre]:rounded not-in-[pre]:bg-fill-secondary not-in-[pre]:px-1.5 not-in-[pre]:py-0.5">
              {children}
            </code>
          ),
          pre: ({ children }) => (
            <pre className="mb-2 overflow-x-auto rounded-lg bg-bg-layout p-3 leading-5 last:mb-0">
              {children}
            </pre>
          )
        }}
      >
        {content}
      </Markdown>
    </div>
  );
});
