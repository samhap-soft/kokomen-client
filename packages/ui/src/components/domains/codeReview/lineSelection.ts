import type { LineRange } from "@kokomen/types";

/**
 * 코드 뷰어에서 입력창이 열리는 과정을 한 곳에서 다루는 상태 기계이다.
 * 입력창은 한 번에 하나만 열리므로, 줄 선택과 코멘트 수정을 같은 상태로 둔다.
 *
 * - idle: 열린 입력창이 없다.
 * - dragging: 줄 번호를 누른 채로 범위를 고르는 중이다. anchor 는 누른 줄이고 head 는 지금 포인터가 있는 줄이다.
 * - composing: 고른 범위의 끝 줄 아래에 새 코멘트 입력창이 열려 있다. Shift+클릭이 anchor 를 기준으로 범위를 늘린다.
 * - editing: 이미 단 코멘트를 그 자리에서 고치는 중이다.
 */
export type LineSelectionState =
  | { status: "idle" }
  | { status: "dragging"; anchor: number; head: number }
  | { status: "composing"; anchor: number; head: number }
  | { status: "editing"; commentId: number };

export type LineSelectionAction =
  /** 줄 번호를 눌렀다. extend 가 true(Shift)이고 이미 고른 범위가 있으면 그 anchor 부터 늘린다 */
  | { type: "press"; line: number; extend: boolean }
  /** 포인터가 줄 위로 들어왔다. 드래그 중에만 범위가 바뀐다 */
  | { type: "enter"; line: number }
  /** 포인터를 뗐다. 드래그 중이었다면 입력창을 연다 */
  | { type: "release" }
  | { type: "edit"; commentId: number }
  /** Esc 나 취소 버튼을 눌렀다. 입력창을 닫는다 */
  | { type: "cancel" };

export const IDLE_LINE_SELECTION: LineSelectionState = { status: "idle" };

export const lineSelectionReducer = (
  state: LineSelectionState,
  action: LineSelectionAction
): LineSelectionState => {
  switch (action.type) {
    case "press": {
      const anchor =
        action.extend && state.status === "composing"
          ? state.anchor
          : action.line;
      return { status: "dragging", anchor, head: action.line };
    }
    case "enter":
      return state.status === "dragging" && state.head !== action.line
        ? { ...state, head: action.line }
        : state;
    case "release":
      return state.status === "dragging"
        ? { status: "composing", anchor: state.anchor, head: state.head }
        : state;
    case "edit":
      return { status: "editing", commentId: action.commentId };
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
