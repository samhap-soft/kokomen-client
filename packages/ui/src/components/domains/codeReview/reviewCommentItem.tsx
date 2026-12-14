import { JSX, useState } from "react";
import { Badge } from "../../badge";
import { Button } from "../../button";
import { formatLineRange } from "./lineSelection";
import { ReviewMarkdown } from "./reviewMarkdown";

/** 화면에 보이는 코멘트이다. 아직 제출 전이면 id 는 클라이언트가 붙이고, 제출한 뒤에는 서버의 comment_id 다 */
export interface ViewerComment {
  id: number;
  start_line: number;
  end_line: number;
  body: string;
}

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
      aria-label={`${label} 코멘트`}
      className="flex flex-col gap-2 rounded-xl border border-border bg-bg-base p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <Badge type="neutral" appearance="weak" className="font-mono">
          {label}
        </Badge>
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
    </article>
  );
}
