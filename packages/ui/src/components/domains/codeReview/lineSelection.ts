import type { LineRange } from "@kokomen/types";

/**
 * 코드 뷰어에서 입력창이 열리는 과정을 한 곳에서 다루는 상태 기계이다.
 * 입력창은 한 번에 하나만 열리므로, 줄 선택과 코멘트 수정을 같은 상태로 둔다.
 *
 * 입력창에 쓴 본문(body)도 이 상태가 갖는다. 범위를 바꾸면 입력창이 다른 줄 아래에서 다시 그려지는데,
 * 본문이 입력창 안에만 있으면 그때 사라지기 때문이다.
 *
 * - idle: 열린 입력창이 없다.
 * - dragging: 줄 번호를 누른 채로 범위를 고르는 중이다. anchor 는 누른 줄이고 head 는 지금 포인터가 있는 줄이다. 이미 쓰던 본문은 이어 간다.
 * - composing: 고른 범위의 끝 줄 아래에 새 코멘트 입력창이 열려 있다. Shift+클릭이 anchor 를 기준으로 범위를 늘린다.
 * - editing: 이미 단 코멘트를 그 자리에서 고치는 중이다. body 는 고치는 중인 본문이고, savedBody 는 고치기 전의 원래 본문이다.
 *
 * 입력창에 아직 저장하지 않은 본문이 있으면(hasUnsavedBody) 다른 코멘트를 고치러 갈 수 없다. 확인 없이 본문이 사라지기 때문이다.
 */
export type LineSelectionState =
  | { status: "idle" }
  | { status: "dragging"; anchor: number; head: number; body: string }
  | { status: "composing"; anchor: number; head: number; body: string }
  | { status: "editing"; commentId: number; body: string; savedBody: string };

export type LineSelectionAction =
  /**
   * 줄 번호를 눌렀다. extend 가 true(Shift)이고 이미 고른 범위가 있으면 그 anchor 부터 늘린다.
   * 새 코멘트 입력창이 열려 있었다면 쓰던 본문을 새 범위의 입력창으로 이어 간다.
   */
  | { type: "press"; line: number; extend: boolean }
  /** 포인터가 줄 위로 들어왔다. 드래그 중에만 범위가 바뀐다 */
  | { type: "enter"; line: number }
  /** 포인터를 뗐다. 드래그 중이었다면 입력창을 연다 */
  | { type: "release" }
  /** body 는 고칠 코멘트의 지금 본문이다. 열린 입력창에 저장하지 않은 본문이 있으면 무시한다 */
  | { type: "edit"; commentId: number; body: string }
  /** 열린 입력창의 본문이 바뀌었다 */
  | { type: "change"; body: string }
  /** Esc 나 취소 버튼을 눌렀다. 입력창을 닫는다 */
  | { type: "cancel" };

export const IDLE_LINE_SELECTION: LineSelectionState = { status: "idle" };

/**
 * 열린 입력창에 아직 저장하지 않은 본문이 있는지이다. 공백뿐이면 없는 것으로 본다.
 * 새 코멘트는 본문이 비어 있지 않으면, 수정은 본문이 비어 있지 않고 원래 본문과 다르면 있다.
 */
export const hasUnsavedBody = (state: LineSelectionState): boolean => {
  if (state.status === "idle") return false;
  const body = state.body.trim();
  return (
    body !== "" &&
    (state.status !== "editing" || body !== state.savedBody.trim())
  );
};

export const lineSelectionReducer = (
  state: LineSelectionState,
  action: LineSelectionAction
): LineSelectionState => {
  switch (action.type) {
    case "press": {
      const isComposing = state.status === "composing";
      return {
        status: "dragging",
        anchor: action.extend && isComposing ? state.anchor : action.line,
        head: action.line,
        body: isComposing ? state.body : ""
      };
    }
    case "enter":
      return state.status === "dragging" && state.head !== action.line
        ? { ...state, head: action.line }
        : state;
    case "release":
      return state.status === "dragging"
        ? { ...state, status: "composing" }
        : state;
    case "edit":
      return hasUnsavedBody(state)
        ? state
        : {
            status: "editing",
            commentId: action.commentId,
            body: action.body,
            savedBody: action.body
          };
    case "change":
      return state.status === "idle" ? state : { ...state, body: action.body };
    case "cancel":
      return state.status === "idle" ? state : IDLE_LINE_SELECTION;
  }
};

/** 고르는 중이거나 입력창이 열린 범위이며, anchor 가 head 보다 아래여도 start_line 이 항상 작다 */
export const getSelectedRange = (
  state: LineSelectionState
): LineRange | null =>
  state.status === "dragging" || state.status === "composing"
    ? {
        start_line: Math.min(state.anchor, state.head),
        end_line: Math.max(state.anchor, state.head)
      }
    : null;

/** 범위를 한 줄이면 `L23`, 여러 줄이면 `L49-L53` 으로 적는다 */
export const formatLineRange = ({ start_line, end_line }: LineRange): string =>
  start_line === end_line ? `L${start_line}` : `L${start_line}-L${end_line}`;
