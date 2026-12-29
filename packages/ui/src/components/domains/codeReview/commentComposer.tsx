import type { LineRange } from "@kokomen/types";
import { FormEvent, JSX, KeyboardEvent, useEffect, useRef } from "react";
import { Button } from "../../button";
import { Textarea } from "../../textarea";
import { formatLineRange } from "./lineSelection";

export interface CommentComposerProps {
  range: LineRange;
  /**
   * 입력창에 적은 본문이다. 부모가 갖고 있어서, 범위를 바꿔 입력창이 다른 줄 아래에서
   * 다시 그려져도 쓰던 본문이 남는다.
   */
  body: string;
  // eslint-disable-next-line no-unused-vars
  onBodyChange: (body: string) => void;
  submitLabel: string;
  maxLength: number;
  // eslint-disable-next-line no-unused-vars
  onSubmit: (body: string) => void;
  onCancel: () => void;
}

/** 코드 줄 아래에 끼우는 코멘트 입력창이며, 새 코멘트와 수정이 같이 쓴다 */
export function CommentComposer({
  range,
  body,
  onBodyChange,
  submitLabel,
  maxLength,
  onSubmit,
  onCancel
}: CommentComposerProps): JSX.Element {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const trimmed = body.trim();
  const label = formatLineRange(range);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }, []);

  const submit = (): void => {
    if (trimmed === "") return;
    onSubmit(trimmed);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    submit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={`${label} 코멘트 입력`}
      className="flex flex-col gap-2 rounded-xl border border-primary-border bg-bg-base p-3"
    >
      <span className="text-xs font-semibold text-text-secondary">
        {label}에 코멘트 남기기
      </span>
      <Textarea
        ref={textareaRef}
        name="review-comment"
        aria-label={`${label} 코멘트`}
        value={body}
        maxLength={maxLength}
        onChange={(event) => onBodyChange(event.target.value)}
        onKeyDown={handleKeyDown}
        size="sm"
        placeholder="어떤 문제가 있고 왜 문제인지 적어 주세요. 마크다운을 쓸 수 있고, 고친 코드는 ``` 코드 블록으로 제안해 보세요."
        className="min-h-24 w-full resize-y"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-text-tertiary tabular-nums">
          {body.length} / {maxLength}
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="small"
            onClick={onCancel}
          >
            취소
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="small"
            disabled={trimmed === ""}
          >
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
