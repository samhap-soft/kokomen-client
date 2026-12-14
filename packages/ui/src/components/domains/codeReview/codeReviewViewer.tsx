import type { LineRange } from "@kokomen/types";
import {
  Fragment,
  JSX,
  KeyboardEvent,
  MouseEvent,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState
} from "react";
import { cn } from "../../../utils";
import { CommentComposer } from "./commentComposer";
import {
  getSelectedRange,
  hasNewCommentBody,
  IDLE_LINE_SELECTION,
  lineSelectionReducer,
  type LineSelectionState
} from "./lineSelection";
import { ReviewCommentItem, ViewerComment } from "./reviewCommentItem";

export interface CodeReviewViewerProps {
  fileName: string;
  /** 줄 번호는 1부터이고 배열 순서와 같다 */
  lines: string[];
  comments: ViewerComment[];
  /** 리포트에서 지원자가 놓친 핵심 포인트의 줄 범위이다. 해당 줄을 배경색으로 강조한다 */
  missedRanges?: LineRange[];
  /** true 이면 줄 선택과 코멘트 추가 · 수정 · 삭제를 막고 코드와 코멘트만 보여 준다 */
  readOnly?: boolean;
  /** false 이면(코멘트 수 상한) 줄 번호를 눌러도 새 코멘트 입력창이 열리지 않는다 */
  canAddComment?: boolean;
  maxCommentLength: number;
  // eslint-disable-next-line no-unused-vars
  onAddComment: (comment: LineRange & { body: string }) => void;
  // eslint-disable-next-line no-unused-vars
  onUpdateComment: (id: number, body: string) => void;
  // eslint-disable-next-line no-unused-vars
  onDeleteComment: (id: number) => void;
  /**
   * 열려 있는 입력창에 아직 추가하지 않은 본문이 있는지 알린다. 부모가 제출을 막을 때 쓴다.
   * 새 코멘트는 본문이 비어 있지 않으면, 수정은 본문이 비어 있지 않고 원래 본문과 다르면 true 이다.
   */
  // eslint-disable-next-line no-unused-vars
  onUnsavedCommentChange?: (hasUnsavedComment: boolean) => void;
}

/** 끝 줄이 같은 코멘트는 그 줄 아래에 모은다. 시작 줄이 빠른 순, 같으면 단 순서다 */
const groupByEndLine = (
  comments: ViewerComment[]
): Map<number, ViewerComment[]> => {
  const groups = new Map<number, ViewerComment[]>();
  const sorted = [...comments].sort(
    (a, b) => a.start_line - b.start_line || a.id - b.id
  );
  for (const comment of sorted) {
    groups.set(comment.end_line, [
      ...(groups.get(comment.end_line) ?? []),
      comment
    ]);
  }
  return groups;
};

/** 고른 줄(파랑)이 놓친 줄(붉은색)보다 우선하고, 둘 다 아니면 추가된 줄(초록)이다 */
const rowClassName = (isSelected: boolean, isMissed: boolean): string => {
  if (isSelected) return "bg-primary-bg-light";
  return isMissed ? "bg-warning-bg" : "bg-success-bg";
};

const gutterClassName = (isSelected: boolean, isMissed: boolean): string => {
  if (isSelected) return "bg-primary-bg-light-hover";
  return isMissed ? "bg-warning-bg-hover" : "bg-success-bg-hover";
};

/**
 * GitHub 의 Files changed 처럼 새 파일 하나를 줄마다 한 행인 표로 그린다(모든 줄이 추가된 줄이다).
 * 줄 번호를 누르면 한 줄, Shift+클릭이나 드래그면 여러 줄을 골라 끝 줄 아래에 코멘트 입력창을 연다.
 *
 * 고르는 동작은 lineSelectionReducer 가 맡고, 코멘트 목록은 부모가 갖는다.
 * 문법 하이라이팅은 하지 않는다. 줄 사이에 코멘트를 끼워 넣어야 해서 Monaco 를 쓰지 않는다.
 */
export function CodeReviewViewer({
  fileName,
  lines,
  comments,
  missedRanges = [],
  readOnly = false,
  canAddComment = true,
  maxCommentLength,
  onAddComment,
  onUpdateComment,
  onDeleteComment,
  onUnsavedCommentChange
}: CodeReviewViewerProps): JSX.Element {
  const [rawSelection, dispatch] = useReducer(
    lineSelectionReducer,
    IDLE_LINE_SELECTION
  );
  // 제출해서 읽기 전용이 되면 열려 있던 입력창은 없는 것으로 본다
  const selection = readOnly ? IDLE_LINE_SELECTION : rawSelection;
  // 실제 선택 상태도 비운다. 제출이 거절되어 작성 화면으로 돌아와도 빈 입력창이 다시 열리지 않는다
  useEffect(() => {
    if (readOnly) dispatch({ type: "cancel" });
  }, [readOnly]);
  const range = getSelectedRange(selection);
  // 입력창에 쓴 본문은 상태가 갖는다. 범위를 바꾸면 입력창이 다른 줄 아래에서 다시 그려져도 본문이 이어진다
  const composerBody = selection.status === "idle" ? "" : selection.body;
  const savedBody =
    selection.status === "editing"
      ? (comments.find(({ id }) => id === selection.commentId)?.body ?? "")
      : "";
  const hasUnsavedComment =
    composerBody.trim() !== "" && composerBody.trim() !== savedBody;
  const commentsByEndLine = useMemo(() => groupByEndLine(comments), [comments]);
  const isDragging = selection.status === "dragging";

  useEffect(() => {
    onUnsavedCommentChange?.(hasUnsavedComment);
  }, [hasUnsavedComment, onUnsavedCommentChange]);
  useEffect(
    () => () => onUnsavedCommentChange?.(false),
    [onUnsavedCommentChange]
  );

  // 쓰던 새 코멘트 때문에 막힌 "수정"이다. 막힌 순간의 선택 상태를 함께 담아서,
  // 입력창의 본문이나 열린 입력창이 바뀌면(selection 이 다른 값이 되면) 안내가 저절로 사라진다
  const [blockedEdit, setBlockedEdit] = useState<{
    commentId: number;
    selection: LineSelectionState;
  } | null>(null);
  const blockedEditCommentId =
    blockedEdit?.selection === selection ? blockedEdit.commentId : null;

  const handleEdit = (comment: ViewerComment): void => {
    // 쓰던 본문이 있으면 reducer 가 이 동작을 무시하므로, 왜 안 열리는지만 알려 준다
    if (hasNewCommentBody(selection)) {
      setBlockedEdit({ commentId: comment.id, selection });
    }
    dispatch({ type: "edit", commentId: comment.id, body: comment.body });
  };

  // 뷰어 안(입력창 포함)에서 누른 Esc 만 입력창을 닫는다. 제출 확인 모달처럼 다른 곳의 Esc 가 쓰던 본문을 지우면 안 된다
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      dispatch({ type: "cancel" });
    }
  };

  // 줄 번호를 누른 뒤 포인터가 실제로 움직였는지이다. 누르거나 떼면 다시 false 가 된다
  const hasPointerMovedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isDragging) return;
    const handleMouseUp = (): void => {
      hasPointerMovedRef.current = false;
      dispatch({ type: "release" });
    };
    window.addEventListener("mouseup", handleMouseUp);
    return () => window.removeEventListener("mouseup", handleMouseUp);
  }, [isDragging]);

  const handleMouseDown = (
    event: MouseEvent<HTMLButtonElement>,
    line: number
  ): void => {
    if (event.button !== 0) return;
    // 글자 선택이 시작되면 드래그로 범위를 고르는 동작과 겹친다
    event.preventDefault();
    hasPointerMovedRef.current = false;
    dispatch({ type: "press", line, extend: event.shiftKey });
  };

  // 입력창이 열린 채 아래쪽 줄을 누르면 입력창이 사라지며 줄이 위로 밀려, 포인터는 그대로인데 다른 줄이 포인터 아래로 들어온다.
  // 이것을 드래그로 보면 누른 줄이 아니라 밀려 온 줄까지 범위가 늘어나므로, 누른 뒤 첫 mousemove 전의 mouseenter 는 무시한다
  const handleRowEnter = (line: number): void => {
    if (!hasPointerMovedRef.current) return;
    dispatch({ type: "enter", line });
  };

  // 브라우저는 새 줄에 들어가는 mouseenter 를 같은 움직임의 mousemove 보다 먼저 알린다.
  // 움직임이 줄 경계를 처음 넘은 순간의 진입이 무시되지 않도록, 움직이는 줄도 함께 알린다
  const handleRowMove = (line: number): void => {
    hasPointerMovedRef.current = true;
    if (isDragging) dispatch({ type: "enter", line });
  };

  // 키보드(Enter, Space)로 누른 클릭은 mousedown 이 없어서 detail 이 0이다. 이때는 한 번에 누르고 뗀다
  const handleKeyboardClick = (
    event: MouseEvent<HTMLButtonElement>,
    line: number
  ): void => {
    if (event.detail !== 0) return;
    dispatch({ type: "press", line, extend: event.shiftKey });
    dispatch({ type: "release" });
  };

  const renderThread = (endLine: number): JSX.Element | null => {
    const threadComments = commentsByEndLine.get(endLine) ?? [];
    const composingRange =
      selection.status === "composing" && range?.end_line === endLine
        ? range
        : null;
    if (threadComments.length === 0 && composingRange === null) return null;
    return (
      <tr>
        <td colSpan={3} className="border-y border-border bg-bg-layout p-3">
          <div className="flex flex-col gap-2">
            {threadComments.map((comment) =>
              selection.status === "editing" &&
              selection.commentId === comment.id ? (
                <CommentComposer
                  key={comment.id}
                  range={comment}
                  body={composerBody}
                  onBodyChange={(body) => dispatch({ type: "change", body })}
                  submitLabel="수정 완료"
                  maxLength={maxCommentLength}
                  onSubmit={(body) => {
                    onUpdateComment(comment.id, body);
                    dispatch({ type: "cancel" });
                  }}
                  onCancel={() => dispatch({ type: "cancel" })}
                />
              ) : (
                <ReviewCommentItem
                  key={comment.id}
                  comment={comment}
                  readOnly={readOnly}
                  onEdit={() => handleEdit(comment)}
                  onDelete={() => onDeleteComment(comment.id)}
                />
              )
            )}
            {threadComments.some(({ id }) => id === blockedEditCommentId) && (
              <p
                role="alert"
                className="rounded-lg bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text"
              >
                작성 중인 코멘트를 먼저 추가하거나 취소해 주세요.
              </p>
            )}
            {composingRange && (
              <CommentComposer
                range={composingRange}
                body={composerBody}
                onBodyChange={(body) => dispatch({ type: "change", body })}
                submitLabel="코멘트 추가"
                maxLength={maxCommentLength}
                onSubmit={(body) => {
                  onAddComment({ ...composingRange, body });
                  dispatch({ type: "cancel" });
                }}
                onCancel={() => dispatch({ type: "cancel" })}
              />
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div
      onKeyDown={handleKeyDown}
      className="overflow-hidden rounded-xl border border-border bg-bg-base"
    >
      <div className="border-b border-border bg-bg-layout px-4 py-2 font-mono text-sm text-text-primary">
        {fileName}
      </div>
      <table
        aria-label={`${fileName} 변경 내용`}
        className={cn(
          "w-full table-fixed border-collapse font-mono text-[13px] leading-5",
          isDragging && "select-none"
        )}
      >
        <colgroup>
          <col className="w-14" />
          <col className="w-6" />
          <col />
        </colgroup>
        <tbody>
          {lines.map((text, index) => {
            const line = index + 1;
            const isSelected =
              range !== null &&
              line >= range.start_line &&
              line <= range.end_line;
            const isMissed = missedRanges.some(
              ({ start_line, end_line }) =>
                line >= start_line && line <= end_line
            );
            return (
              <Fragment key={line}>
                <tr
                  data-line={line}
                  data-selected={isSelected || undefined}
                  onMouseEnter={() => handleRowEnter(line)}
                  onMouseMove={() => handleRowMove(line)}
                  className={rowClassName(isSelected, isMissed)}
                >
                  <td
                    className={cn(
                      "border-r border-border px-2 text-right align-top tabular-nums select-none",
                      gutterClassName(isSelected, isMissed)
                    )}
                  >
                    {readOnly ? (
                      <span className="text-text-secondary">
                        {line}
                        {isMissed && (
                          <span className="sr-only"> (놓친 핵심 포인트)</span>
                        )}
                      </span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`${line}번 줄에 코멘트 달기`}
                        aria-pressed={isSelected}
                        disabled={!canAddComment}
                        onMouseDown={(event) => handleMouseDown(event, line)}
                        onClick={(event) => handleKeyboardClick(event, line)}
                        className="w-full cursor-pointer text-right text-text-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {line}
                      </button>
                    )}
                  </td>
                  <td
                    className={cn(
                      "text-center select-none",
                      isMissed ? "text-warning-text" : "text-success-text"
                    )}
                  >
                    +
                  </td>
                  <td className="pr-4 break-words whitespace-pre-wrap text-text-primary">
                    {text === "" ? " " : text}
                  </td>
                </tr>
                {renderThread(line)}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
