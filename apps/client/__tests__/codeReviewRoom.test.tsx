/* eslint-disable @typescript-eslint/typedef */
/* eslint-disable @typescript-eslint/explicit-function-return-type */
jest.mock("@kokomen/ui/domains", () => ({
  ...jest.requireActual("@kokomen/ui/domains"),
  AiInterviewInterface: () => null
}));

import "@testing-library/jest-dom";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/utils/test-utils";
import { server } from "@/mocks";
import {
  CODE_REVIEW_FAILURE_PHRASE,
  codeReviewHandlers,
  resetCodeReviewMock
} from "@/mocks/handlers/codeReview";
import { CODE_REVIEW_PROBLEM } from "@/mocks/fixtures/codeReview";
import {
  CodeReviewEvaluationError,
  startCodeReviewInterview
} from "@/domains/codeReview/api";
import { CodeReviewInterviewRoom } from "@/domains/codeReview/components/codeReviewRoom";
import { CODE_REVIEW_LIMITS } from "@/domains/codeReview/constants";
import { getReviewPhase } from "@/domains/codeReview/hooks/useCodeReviewInterview";
import type {
  CodeReviewInterview,
  CodeReviewInterviewFollowUp
} from "@kokomen/types";
import { mockReplace } from "jest.setup";
import {
  formatLineRange,
  getSelectedRange,
  IDLE_LINE_SELECTION,
  lineSelectionReducer,
  type LineSelectionState
} from "@kokomen/ui/codeReview";
import { http, HttpResponse } from "msw";

const BASE_URL = `${process.env.NEXT_PUBLIC_API_BASE_URL}/interviews/code-review`;
const FIRST_FOLLOW_UP = CODE_REVIEW_PROBLEM.follow_up_questions[0];
const DRAFT_KEY = (interviewId: number) =>
  `kokomen:interview-draft:${interviewId}`;

const joinRoom = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "면접 입장하기" }));
  await screen.findByRole("table");
};

const lineButton = (line: number) =>
  screen.getByRole("button", { name: `${line}번 줄에 코멘트 달기` });

/** 줄 번호를 눌렀다 뗀다. shift 이면 이미 고른 범위를 그 줄까지 늘린다 */
const pressLine = (line: number, { shift = false } = {}) => {
  fireEvent.mouseDown(lineButton(line), { shiftKey: shift });
  fireEvent.mouseUp(lineButton(line));
};

const typeComment = (range: string, body: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: `${range} 코멘트` }), {
    target: { value: body }
  });
};

const writeComment = (range: string, body: string) => {
  typeComment(range, body);
  fireEvent.click(screen.getByRole("button", { name: "코멘트 추가" }));
};

const startRoom = async () => {
  const { interview_id } = await startCodeReviewInterview();
  const view = renderWithProviders(
    <CodeReviewInterviewRoom interviewId={interview_id} />
  );
  await joinRoom();
  return { interviewId: interview_id, ...view };
};

const submitReview = async () => {
  fireEvent.click(screen.getByRole("button", { name: "리뷰 제출" }));
  fireEvent.click(await screen.findByRole("button", { name: "제출하기" }));
};

const SUBMITTED_REVIEW = {
  comments: [
    { start_line: 28, end_line: 28, body: "get() 예외를 처리해 주세요." }
  ],
  summary: "예외 처리가 약합니다."
};

/** 서버에 리뷰가 이미 있고 리뷰 단계에 머무는 면접 조회 응답이다 */
const reviewStageInterview = (
  interviewId: number,
  proceedState: "LLM_PENDING" | "LLM_FAILED"
) => ({
  interview_id: interviewId,
  interview_type: "CODE_REVIEW",
  interview_state: "IN_PROGRESS",
  difficulty: "BASIC",
  problem: CODE_REVIEW_PROBLEM.problem,
  prev_questions_and_answers: [],
  cur_question_count: 1,
  max_question_count: 4,
  stage: "REVIEW",
  cur_question_id: null,
  cur_question: null,
  cur_answer_proceed_state: proceedState,
  review: {
    comments: SUBMITTED_REVIEW.comments.map((item, index) => ({
      ...item,
      comment_id: index + 1
    })),
    summary: SUBMITTED_REVIEW.summary
  }
});

describe("줄 선택 reducer", () => {
  const press = (
    state: LineSelectionState,
    line: number,
    extend = false
  ): LineSelectionState =>
    lineSelectionReducer(state, { type: "press", line, extend });

  it("줄을 누르면 한 줄을 고르고, 떼면 그 줄 아래에 입력창이 열린다", () => {
    const dragging = press(IDLE_LINE_SELECTION, 23);
    expect(dragging).toEqual({
      status: "dragging",
      anchor: 23,
      head: 23,
      body: ""
    });

    const composing = lineSelectionReducer(dragging, { type: "release" });
    expect(composing).toEqual({
      status: "composing",
      anchor: 23,
      head: 23,
      body: ""
    });
    expect(getSelectedRange(composing)).toEqual({
      start_line: 23,
      end_line: 23
    });
  });

  it("누른 채로 다른 줄에 들어가면 범위가 늘어나고, 위로 끌어도 시작 줄이 작다", () => {
    const dragging = lineSelectionReducer(press(IDLE_LINE_SELECTION, 53), {
      type: "enter",
      line: 49
    });
    expect(dragging).toEqual({
      status: "dragging",
      anchor: 53,
      head: 49,
      body: ""
    });
    expect(getSelectedRange(dragging)).toEqual({
      start_line: 49,
      end_line: 53
    });
  });

  it("누르지 않은 채로 줄에 들어가도 상태가 바뀌지 않는다", () => {
    expect(
      lineSelectionReducer(IDLE_LINE_SELECTION, { type: "enter", line: 7 })
    ).toBe(IDLE_LINE_SELECTION);
  });

  it("입력창이 열린 뒤 Shift+클릭하면 처음 고른 줄부터 늘린다", () => {
    const composing = lineSelectionReducer(press(IDLE_LINE_SELECTION, 49), {
      type: "release"
    });
    const extended = lineSelectionReducer(press(composing, 53, true), {
      type: "release"
    });
    expect(extended).toEqual({
      status: "composing",
      anchor: 49,
      head: 53,
      body: ""
    });
  });

  it("Shift 없이 다른 줄을 누르면 새 범위를 시작한다", () => {
    const composing = lineSelectionReducer(press(IDLE_LINE_SELECTION, 49), {
      type: "release"
    });
    expect(press(composing, 53)).toEqual({
      status: "dragging",
      anchor: 53,
      head: 53,
      body: ""
    });
  });

  it("입력창이 열린 채로 다른 줄을 누르거나 Shift+클릭으로 늘려도 쓰던 본문을 이어 간다", () => {
    const composing = lineSelectionReducer(
      lineSelectionReducer(press(IDLE_LINE_SELECTION, 49), {
        type: "release"
      }),
      { type: "change", body: "쓰던 본문" }
    );

    const moved = press(composing, 53);
    expect(moved).toEqual({
      status: "dragging",
      anchor: 53,
      head: 53,
      body: "쓰던 본문"
    });
    const extended = lineSelectionReducer(press(composing, 53, true), {
      type: "release"
    });
    expect(extended).toEqual({
      status: "composing",
      anchor: 49,
      head: 53,
      body: "쓰던 본문"
    });
  });

  it("닫은 입력창의 본문은 다음 입력창으로 이어지지 않는다", () => {
    const composing = lineSelectionReducer(
      lineSelectionReducer(press(IDLE_LINE_SELECTION, 49), {
        type: "release"
      }),
      { type: "change", body: "쓰던 본문" }
    );
    const closed = lineSelectionReducer(composing, { type: "cancel" });

    expect(press(closed, 53)).toMatchObject({ status: "dragging", body: "" });
  });

  it("코멘트를 고치는 중에 줄을 누르면 고치던 본문이 아니라 빈 새 입력창을 연다", () => {
    const editing = lineSelectionReducer(IDLE_LINE_SELECTION, {
      type: "edit",
      commentId: 3,
      body: "원래 본문"
    });
    expect(editing).toEqual({
      status: "editing",
      commentId: 3,
      body: "원래 본문",
      savedBody: "원래 본문"
    });
    expect(
      lineSelectionReducer(editing, { type: "change", body: "고친 본문" })
    ).toEqual({
      status: "editing",
      commentId: 3,
      body: "고친 본문",
      savedBody: "원래 본문"
    });
    expect(press(editing, 10)).toMatchObject({ status: "dragging", body: "" });
  });

  it("새 코멘트 입력창에 본문이 있으면 다른 코멘트를 고치려는 동작을 무시한다", () => {
    const composing = lineSelectionReducer(
      lineSelectionReducer(press(IDLE_LINE_SELECTION, 49), {
        type: "release"
      }),
      { type: "change", body: "쓰던 본문" }
    );

    expect(
      lineSelectionReducer(composing, {
        type: "edit",
        commentId: 3,
        body: "원래 본문"
      })
    ).toBe(composing);
  });

  it("새 코멘트 입력창이 비었거나 공백뿐이면 다른 코멘트를 고치러 갈 수 있다", () => {
    const composing = lineSelectionReducer(press(IDLE_LINE_SELECTION, 49), {
      type: "release"
    });
    const edit = { type: "edit", commentId: 3, body: "원래 본문" } as const;
    const editing = {
      status: "editing",
      commentId: 3,
      body: "원래 본문",
      savedBody: "원래 본문"
    };

    expect(lineSelectionReducer(composing, edit)).toEqual(editing);
    expect(
      lineSelectionReducer(
        lineSelectionReducer(composing, { type: "change", body: "  \n " }),
        edit
      )
    ).toEqual(editing);
  });

  it("코멘트를 고치는 중에 본문이 원래와 달라지면 다른 코멘트를 고치려는 동작을 무시한다", () => {
    const editing = lineSelectionReducer(
      lineSelectionReducer(IDLE_LINE_SELECTION, {
        type: "edit",
        commentId: 3,
        body: "원래 본문"
      }),
      { type: "change", body: "고치는 중인 본문" }
    );

    expect(
      lineSelectionReducer(editing, {
        type: "edit",
        commentId: 4,
        body: "다른 본문"
      })
    ).toBe(editing);
  });

  it("코멘트를 고치는 중이어도 본문이 원래와 같거나 비었거나 공백뿐이면 다른 코멘트를 고치러 갈 수 있다", () => {
    const editing = lineSelectionReducer(IDLE_LINE_SELECTION, {
      type: "edit",
      commentId: 3,
      body: "원래 본문"
    });
    const edit = { type: "edit", commentId: 4, body: "다른 본문" } as const;
    const next = {
      status: "editing",
      commentId: 4,
      body: "다른 본문",
      savedBody: "다른 본문"
    };

    expect(lineSelectionReducer(editing, edit)).toEqual(next);
    for (const body of ["", "  \n ", "  원래 본문 \n"]) {
      const unchanged = lineSelectionReducer(editing, { type: "change", body });
      expect(lineSelectionReducer(unchanged, edit)).toEqual(next);
    }
  });

  it("열린 입력창이 없으면 본문이 바뀌어도 상태가 그대로이다", () => {
    expect(
      lineSelectionReducer(IDLE_LINE_SELECTION, { type: "change", body: "a" })
    ).toBe(IDLE_LINE_SELECTION);
  });

  it("idle 에서 Shift+클릭하면 누른 줄만 고른다", () => {
    expect(press(IDLE_LINE_SELECTION, 30, true)).toEqual({
      status: "dragging",
      anchor: 30,
      head: 30,
      body: ""
    });
  });

  it("취소하면 어느 상태에서든 idle 이 되고, 코멘트 수정은 선택 범위가 없다", () => {
    const editing = lineSelectionReducer(IDLE_LINE_SELECTION, {
      type: "edit",
      commentId: 3,
      body: "본문"
    });
    expect(editing).toEqual({
      status: "editing",
      commentId: 3,
      body: "본문",
      savedBody: "본문"
    });
    expect(getSelectedRange(editing)).toBeNull();
    expect(lineSelectionReducer(editing, { type: "cancel" })).toBe(
      IDLE_LINE_SELECTION
    );
    expect(
      lineSelectionReducer(press(IDLE_LINE_SELECTION, 5), { type: "cancel" })
    ).toBe(IDLE_LINE_SELECTION);
  });

  it("범위는 한 줄이면 L23, 여러 줄이면 L49-L53 으로 적는다", () => {
    expect(formatLineRange({ start_line: 23, end_line: 23 })).toBe("L23");
    expect(formatLineRange({ start_line: 49, end_line: 53 })).toBe("L49-L53");
  });
});

describe("코드 리뷰 면접실", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetCodeReviewMock();
    server.use(...codeReviewHandlers);
  });

  it("PR 제목과 파일 이름, 코드가 줄마다 한 행으로 보인다", async () => {
    await startRoom();

    expect(screen.getByText("주문 생성 API 추가")).toBeInTheDocument();
    expect(screen.getAllByText("OrderService.java").length).toBeGreaterThan(0);
    expect(screen.getByText("Java")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(
      CODE_REVIEW_PROBLEM.problem.code.split("\n").length
    );
  });

  it("줄을 누르고 Shift+클릭으로 범위를 골라 코멘트를 달면 끝 줄 아래에 보인다", async () => {
    await startRoom();

    pressLine(49);
    pressLine(53, { shift: true });
    expect(screen.getByText("L49-L53에 코멘트 남기기")).toBeInTheDocument();
    writeComment("L49-L53", "50000, 3000은 상수로 빼 주세요.");

    const card = await screen.findByRole("article", { name: "L49-L53 코멘트" });
    expect(card).toHaveTextContent("50000, 3000은 상수로 빼 주세요.");
    // 끝 줄(53) 행 바로 다음에 코멘트가 끼어 있다
    const endRow = document.querySelector('tr[data-line="53"]');
    expect(endRow?.nextElementSibling).toContainElement(card);
    expect(screen.getByText("코멘트 1 / 30")).toBeInTheDocument();
  });

  it("끝 줄이 같은 코멘트는 한 줄 아래에 모이고, 범위가 겹쳐도 달 수 있다", async () => {
    await startRoom();

    pressLine(23);
    writeComment("L23", "트랜잭션이 필요해요.");
    pressLine(20);
    pressLine(23, { shift: true });
    writeComment("L20-L23", "생성자 주입은 좋아요.");
    pressLine(23);
    writeComment("L23", "같은 줄에 하나 더요.");

    const thread = document.querySelector('tr[data-line="23"]')
      ?.nextElementSibling as HTMLElement;
    expect(within(thread).getAllByRole("article")).toHaveLength(3);
    expect(screen.getByText("코멘트 3 / 30")).toBeInTheDocument();
  });

  it("Esc 로 입력창을 닫으면 코멘트가 생기지 않는다", async () => {
    await startRoom();

    pressLine(10);
    expect(
      screen.getByRole("textbox", { name: "L10 코멘트" })
    ).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "L10 코멘트" }), {
      key: "Escape"
    });

    expect(
      screen.queryByRole("textbox", { name: "L10 코멘트" })
    ).not.toBeInTheDocument();
    expect(screen.getByText("코멘트 0 / 30")).toBeInTheDocument();
  });

  it("제출 확인 모달에서 Esc 를 눌러 닫아도 입력창에 쓰던 본문은 남는다", async () => {
    await startRoom();
    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "총평입니다." }
    });
    pressLine(23);
    typeComment("L23", "쓰던 코멘트");

    // 브라우저에서는 버튼을 누르면 초점이 버튼으로 옮겨 간다
    const submitButton = screen.getByRole("button", { name: "리뷰 제출" });
    submitButton.focus();
    fireEvent.click(submitButton);
    expect(
      await screen.findByText("작성 중인 코멘트가 있어요")
    ).toBeInTheDocument();

    fireEvent.keyDown(submitButton, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByText("작성 중인 코멘트가 있어요")
      ).not.toBeInTheDocument()
    );
    expect(screen.getByRole("textbox", { name: "L23 코멘트" })).toHaveValue(
      "쓰던 코멘트"
    );
  });

  it("다른 핸들러가 이미 처리한 Esc 는 입력창을 닫지 않는다", async () => {
    await startRoom();

    pressLine(10);
    const textbox = screen.getByRole("textbox", { name: "L10 코멘트" });
    textbox.addEventListener("keydown", (event) => event.preventDefault());
    fireEvent.keyDown(textbox, { key: "Escape" });

    expect(textbox).toBeInTheDocument();
  });

  it("코멘트를 수정하고 삭제할 수 있다", async () => {
    await startRoom();

    pressLine(28);
    writeComment("L28", "get() 예외를 처리해 주세요.");

    fireEvent.click(screen.getByRole("button", { name: "L28 코멘트 수정" }));
    fireEvent.change(screen.getByRole("textbox", { name: "L28 코멘트" }), {
      target: { value: "orElseThrow 로 안내 문구를 던져 주세요." }
    });
    fireEvent.click(screen.getByRole("button", { name: "수정 완료" }));
    expect(
      await screen.findByText("orElseThrow 로 안내 문구를 던져 주세요.")
    ).toBeInTheDocument();
    expect(
      screen.queryByText("get() 예외를 처리해 주세요.")
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "L28 코멘트 삭제" }));
    fireEvent.click(screen.getByRole("button", { name: "삭제 확인" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("article", { name: "L28 코멘트" })
      ).not.toBeInTheDocument()
    );
    expect(screen.getByText("코멘트 0 / 30")).toBeInTheDocument();
  });

  it("코멘트도 총평도 없으면 제출할 수 없고, 하나라도 있으면 제출할 수 있다", async () => {
    await startRoom();
    expect(screen.getByRole("button", { name: "리뷰 제출" })).toBeDisabled();

    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "전반적으로 예외 처리가 약합니다." }
    });
    expect(screen.getByRole("button", { name: "리뷰 제출" })).toBeEnabled();

    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "   " }
    });
    expect(screen.getByRole("button", { name: "리뷰 제출" })).toBeDisabled();

    pressLine(1);
    writeComment("L1", "패키지 이름을 확인해 주세요.");
    expect(screen.getByRole("button", { name: "리뷰 제출" })).toBeEnabled();
  });

  it("코멘트가 30개가 되면 더 달 수 없다", async () => {
    const { interview_id } = await startCodeReviewInterview();
    const comments = Array.from(
      { length: CODE_REVIEW_LIMITS.maxCommentCount },
      (_, index) => ({
        id: index + 1,
        start_line: index + 1,
        end_line: index + 1,
        body: `의견 ${index + 1}`
      })
    );
    window.localStorage.setItem(
      DRAFT_KEY(interview_id),
      JSON.stringify({
        progressKey: "REVIEW",
        value: { comments, summary: "" },
        savedAt: Date.now()
      })
    );
    renderWithProviders(<CodeReviewInterviewRoom interviewId={interview_id} />);
    await joinRoom();

    expect(screen.getByText("코멘트 30 / 30")).toBeInTheDocument();
    expect(lineButton(31)).toBeDisabled();
    expect(
      screen.getByText("코멘트를 더 달려면 기존 코멘트를 지워 주세요.")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "L30 코멘트 삭제" }));
    fireEvent.click(screen.getByRole("button", { name: "삭제 확인" }));
    await waitFor(() => expect(lineButton(31)).toBeEnabled());
  });

  it("새로고침해도 코멘트와 총평 초안이 복원된다", async () => {
    const { interviewId, unmount } = await startRoom();

    pressLine(23);
    writeComment("L23", "트랜잭션이 필요해요.");
    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "예외 처리가 약합니다." }
    });
    await waitFor(() =>
      expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).toContain(
        "예외 처리가 약합니다."
      )
    );
    unmount();

    renderWithProviders(<CodeReviewInterviewRoom interviewId={interviewId} />);
    await joinRoom();

    expect(
      screen.getByRole("article", { name: "L23 코멘트" })
    ).toHaveTextContent("트랜잭션이 필요해요.");
    expect(screen.getByRole("textbox", { name: "전체 총평" })).toHaveValue(
      "예외 처리가 약합니다."
    );
    expect(screen.getByText("코멘트 1 / 30")).toBeInTheDocument();
  });

  it("코멘트를 모두 지우면 저장된 초안도 지워서 지운 코멘트가 되살아나지 않는다", async () => {
    const { interviewId, unmount } = await startRoom();

    pressLine(5);
    writeComment("L5", "임시 의견");
    await waitFor(() =>
      expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).not.toBeNull()
    );
    fireEvent.click(screen.getByRole("button", { name: "L5 코멘트 삭제" }));
    fireEvent.click(screen.getByRole("button", { name: "삭제 확인" }));
    await waitFor(() =>
      expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).toBeNull()
    );
    unmount();

    renderWithProviders(<CodeReviewInterviewRoom interviewId={interviewId} />);
    await joinRoom();
    expect(screen.getByText("코멘트 0 / 30")).toBeInTheDocument();
  });

  it("제출하면 평가를 기다렸다가 등급과 첫 꼬리질문을 보여 주고, 코드와 코멘트는 읽기 전용이 된다", async () => {
    const { interviewId } = await startRoom();

    pressLine(23);
    writeComment(
      "L23",
      "트랜잭션이 없어서 중간에 예외가 나면 재고만 줄어든 상태로 남을 것 같습니다."
    );
    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "전반적으로 예외 처리가 약합니다." }
    });
    await waitFor(() =>
      expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).not.toBeNull()
    );

    await submitReview();
    expect(
      await screen.findByText("면접관이 리뷰를 읽고 있어요")
    ).toBeInTheDocument();

    expect(
      await screen.findByText(FIRST_FOLLOW_UP, {}, { timeout: 10000 })
    ).toBeInTheDocument();
    expect(screen.getByText("리뷰 등급")).toBeInTheDocument();
    expect(
      screen.queryByText("면접관이 리뷰를 읽고 있어요")
    ).not.toBeInTheDocument();

    // 제출한 리뷰는 읽기 전용이고, 초안은 지워진다
    expect(
      screen.getByRole("article", { name: "L23 코멘트" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "L23 코멘트 수정" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "23번 줄에 코멘트 달기" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "전체 총평" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("전반적으로 예외 처리가 약합니다.")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "리뷰 제출" })
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).toBeNull();
  }, 20000);

  it("평가 중에 다시 들어오면 같은 리뷰의 폴링을 이어서 첫 꼬리질문을 보여 준다", async () => {
    const { interview_id } = await startCodeReviewInterview();
    await fetch(`${BASE_URL}/${interview_id}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        comments: [
          { start_line: 28, end_line: 28, body: "get() 예외를 처리해 주세요." }
        ],
        summary: "예외 처리가 약합니다."
      })
    });

    renderWithProviders(<CodeReviewInterviewRoom interviewId={interview_id} />);
    await joinRoom();

    expect(
      await screen.findByText("면접관이 리뷰를 읽고 있어요")
    ).toBeInTheDocument();
    // 제출한 리뷰가 서버에서 와서 읽기 전용으로 보인다
    expect(
      screen.getByRole("article", { name: "L28 코멘트" })
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "전체 총평" })).toHaveValue(
      "예외 처리가 약합니다."
    );
    expect(
      await screen.findByText(FIRST_FOLLOW_UP, {}, { timeout: 10000 })
    ).toBeInTheDocument();
  }, 20000);

  it("평가가 끝난 뒤 다시 들어오면 면접 조회의 꼬리질문을 그대로 보여 준다", async () => {
    const { interview_id } = await startCodeReviewInterview();
    await fetch(`${BASE_URL}/${interview_id}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comments: [], summary: "총평만 적었어요." })
    });
    for (let count = 0; count < 3; count += 1) {
      await fetch(`${BASE_URL}/${interview_id}/review`);
    }

    renderWithProviders(<CodeReviewInterviewRoom interviewId={interview_id} />);
    await joinRoom();

    expect(await screen.findByText(FIRST_FOLLOW_UP)).toBeInTheDocument();
    // 제출한 총평은 꼬리질문 패널에 접어 둔 리뷰 요약에 있다
    expect(screen.getByText("총평만 적었어요.")).toBeInTheDocument();
  });

  it("제출이 거절되면 서버가 준 message 를 보여 주고 다시 제출할 수 있다", async () => {
    await startRoom();
    server.use(
      http.post(`${BASE_URL}/:interviewId/review`, () =>
        HttpResponse.json(
          { message: "코멘트는 30개까지 달 수 있어요." },
          { status: 400 }
        )
      )
    );

    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "총평입니다." }
    });
    await submitReview();

    expect(
      await screen.findByText("코멘트는 30개까지 달 수 있어요.")
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "전체 총평" })).toHaveValue(
      "총평입니다."
    );
    expect(screen.getByRole("button", { name: "리뷰 제출" })).toBeEnabled();
  });

  it("빈 입력창을 연 채 제출했다가 거절되어 돌아와도 입력창이 다시 열리지 않는다", async () => {
    await startRoom();
    server.use(
      http.post(`${BASE_URL}/:interviewId/review`, () =>
        HttpResponse.json(
          { message: "코멘트는 30개까지 달 수 있어요." },
          { status: 400 }
        )
      )
    );
    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "총평입니다." }
    });
    pressLine(10);
    expect(
      screen.getByRole("textbox", { name: "L10 코멘트" })
    ).toBeInTheDocument();

    await submitReview();

    expect(
      await screen.findByText("코멘트는 30개까지 달 수 있어요.")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "L10 코멘트" })
    ).not.toBeInTheDocument();
  });

  it("이미 제출했다는 409 도 message 를 그대로 보여 준다", async () => {
    await startRoom();
    server.use(
      http.post(`${BASE_URL}/:interviewId/review`, () =>
        HttpResponse.json(
          { message: "이미 리뷰를 제출했어요." },
          { status: 409 }
        )
      )
    );

    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "총평입니다." }
    });
    await submitReview();

    expect(
      await screen.findByText("이미 리뷰를 제출했어요.")
    ).toBeInTheDocument();
  });

  it("평가에 실패하면 안내와 함께 다시 제출하는 버튼을 보여 주고, 누르면 같은 리뷰를 다시 평가한다", async () => {
    await startRoom();

    pressLine(23);
    writeComment("L23", `트랜잭션이 필요해요. ${CODE_REVIEW_FAILURE_PHRASE}`);
    await submitReview();

    expect(
      await screen.findByText(
        "평가에 실패했어요. 같은 리뷰를 다시 제출해 주세요.",
        {},
        { timeout: 10000 }
      )
    ).toBeInTheDocument();
    // 실패해도 제출한 리뷰는 그대로 보인다
    expect(
      screen.getByRole("article", { name: "L23 코멘트" })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "다시 제출하기" }));
    expect(
      await screen.findByText("면접관이 리뷰를 읽고 있어요")
    ).toBeInTheDocument();
    // 목은 같은 내용이면 다시 실패시킨다
    expect(
      await screen.findByText(
        "평가에 실패했어요. 같은 리뷰를 다시 제출해 주세요.",
        {},
        { timeout: 10000 }
      )
    ).toBeInTheDocument();
  }, 30000);

  it("실패한 상태로 새로고침해도 같은 내용을 다시 제출할 수 있고, 평가가 끝나면 첫 꼬리질문이 나온다", async () => {
    const { interview_id } = await startCodeReviewInterview();
    const submittedReview = {
      comments: [
        { start_line: 28, end_line: 28, body: "get() 예외를 처리해 주세요." }
      ],
      summary: "예외 처리가 약합니다."
    };
    const base = {
      interview_id,
      interview_type: "CODE_REVIEW",
      interview_state: "IN_PROGRESS",
      difficulty: "BASIC",
      problem: CODE_REVIEW_PROBLEM.problem,
      prev_questions_and_answers: [],
      cur_question_count: 1,
      max_question_count: 4,
      review: {
        comments: submittedReview.comments.map((item, index) => ({
          ...item,
          comment_id: index + 1
        })),
        summary: submittedReview.summary
      }
    };
    let resubmitted: unknown = null;
    server.use(
      http.get(`${BASE_URL}/:interviewId`, () =>
        HttpResponse.json(
          resubmitted
            ? {
                ...base,
                stage: "FOLLOW_UP",
                cur_question_id: 1,
                cur_question: FIRST_FOLLOW_UP,
                cur_answer_proceed_state: "NONE"
              }
            : {
                ...base,
                stage: "REVIEW",
                cur_question_id: null,
                cur_question: null,
                cur_answer_proceed_state: "LLM_FAILED"
              }
        )
      ),
      http.post(`${BASE_URL}/:interviewId/review`, async ({ request }) => {
        resubmitted = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
      http.get(`${BASE_URL}/:interviewId/review`, () =>
        HttpResponse.json({
          proceed_state: "COMPLETED",
          interview_state: "IN_PROGRESS",
          stage: "FOLLOW_UP",
          cur_answer_rank: "B",
          next_question_id: 1,
          next_question: FIRST_FOLLOW_UP
        })
      )
    );

    renderWithProviders(<CodeReviewInterviewRoom interviewId={interview_id} />);
    await joinRoom();

    expect(
      await screen.findByText(
        "평가에 실패했어요. 같은 리뷰를 다시 제출해 주세요."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다시 제출하기" }));

    expect(await screen.findByText(FIRST_FOLLOW_UP)).toBeInTheDocument();
    expect(resubmitted).toEqual(submittedReview);
    expect(screen.getByText("리뷰 등급")).toBeInTheDocument();
  });

  it("평가를 기다리다 네트워크 오류가 나도 면접실을 없애지 않고 다시 확인하는 버튼을 보여 준다", async () => {
    let interviewRequestCount = 0;
    server.use(
      http.get(`${BASE_URL}/:interviewId`, () => {
        interviewRequestCount += 1;
        // 처음 조회만 성공하고, 오류 뒤의 백그라운드 재조회는 네트워크 오류로 실패한다
        return interviewRequestCount === 1
          ? HttpResponse.json(reviewStageInterview(5, "LLM_PENDING"))
          : HttpResponse.error();
      }),
      http.get(`${BASE_URL}/:interviewId/review`, () => HttpResponse.error())
    );

    renderWithProviders(<CodeReviewInterviewRoom interviewId={5} />);
    await joinRoom();

    expect(
      await screen.findByText("네트워크 상태를 확인한 뒤 다시 시도해 주세요.")
    ).toBeInTheDocument();
    expect(interviewRequestCount).toBeGreaterThan(1);
    expect(
      screen.getByRole("button", { name: "결과 다시 확인하기" })
    ).toBeInTheDocument();
    expect(
      screen.queryByText("면접을 불러올 수 없어요")
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("article", { name: "L28 코멘트" })
    ).toBeInTheDocument();
  });

  it("입력창에 쓴 본문을 추가하지 않은 채 제출하려 하면 작성 중인 코멘트를 알리고 제출하지 못하게 한다", async () => {
    await startRoom();
    let submitRequestCount = 0;
    server.use(
      http.post(`${BASE_URL}/:interviewId/review`, () => {
        submitRequestCount += 1;
        return new HttpResponse(null, { status: 202 });
      })
    );
    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "총평입니다." }
    });
    pressLine(23);
    typeComment("L23", "아직 추가하지 않은 코멘트");

    fireEvent.click(screen.getByRole("button", { name: "리뷰 제출" }));
    expect(
      await screen.findByText("작성 중인 코멘트가 있어요")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "제출하기" })
    ).not.toBeInTheDocument();

    // 입력창으로 돌아가면 쓰던 본문이 그대로 있고, 아무것도 제출하지 않았다
    fireEvent.click(
      screen.getByRole("button", { name: "입력창으로 돌아가기" })
    );
    expect(screen.getByRole("textbox", { name: "L23 코멘트" })).toHaveValue(
      "아직 추가하지 않은 코멘트"
    );
    expect(submitRequestCount).toBe(0);

    // 코멘트를 추가하면 제출 확인으로 넘어간다
    fireEvent.click(screen.getByRole("button", { name: "코멘트 추가" }));
    fireEvent.click(screen.getByRole("button", { name: "리뷰 제출" }));
    fireEvent.click(await screen.findByRole("button", { name: "제출하기" }));
    await waitFor(() => expect(submitRequestCount).toBe(1));
  });

  it("입력창이 열린 채 다른 줄을 누르면 쓰던 본문이 새 줄 아래의 입력창에 남는다", async () => {
    await startRoom();
    pressLine(10);
    typeComment("L10", "쓰던 본문");

    pressLine(20);

    expect(
      screen.queryByRole("textbox", { name: "L10 코멘트" })
    ).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "L20 코멘트" })).toHaveValue(
      "쓰던 본문"
    );
    fireEvent.click(screen.getByRole("button", { name: "코멘트 추가" }));
    expect(
      screen.getByRole("article", { name: "L20 코멘트" })
    ).toHaveTextContent("쓰던 본문");
  });

  it("입력창이 열린 채 Shift+클릭으로 범위를 늘려도 쓰던 본문이 남는다", async () => {
    await startRoom();
    pressLine(10);
    typeComment("L10", "쓰던 본문");

    pressLine(14, { shift: true });

    expect(screen.getByRole("textbox", { name: "L10-L14 코멘트" })).toHaveValue(
      "쓰던 본문"
    );
    fireEvent.click(screen.getByRole("button", { name: "코멘트 추가" }));
    expect(
      screen.getByRole("article", { name: "L10-L14 코멘트" })
    ).toHaveTextContent("쓰던 본문");
  });

  it("범위를 바꾸는 사이에도 작성 중인 코멘트가 있다는 안내가 이어지고, 취소하면 다음 입력창에 본문이 남지 않는다", async () => {
    await startRoom();
    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "총평입니다." }
    });
    pressLine(10);
    typeComment("L10", "쓰던 본문");
    pressLine(20);

    fireEvent.click(screen.getByRole("button", { name: "리뷰 제출" }));
    expect(
      await screen.findByText("작성 중인 코멘트가 있어요")
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "입력창으로 돌아가기" })
    );

    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    pressLine(30);
    expect(screen.getByRole("textbox", { name: "L30 코멘트" })).toHaveValue("");
  });

  it("코멘트를 고치다가 다른 줄을 누르면 고치던 본문은 새 코멘트로 옮겨지지 않고 원래 코멘트가 남는다", async () => {
    await startRoom();
    pressLine(28);
    writeComment("L28", "get() 예외를 처리해 주세요.");
    fireEvent.click(screen.getByRole("button", { name: "L28 코멘트 수정" }));
    fireEvent.change(screen.getByRole("textbox", { name: "L28 코멘트" }), {
      target: { value: "고치던 본문" }
    });

    pressLine(40);

    expect(screen.getByRole("textbox", { name: "L40 코멘트" })).toHaveValue("");
    expect(
      screen.getByRole("article", { name: "L28 코멘트" })
    ).toHaveTextContent("get() 예외를 처리해 주세요.");
  });

  it("새 코멘트를 쓰는 중에 다른 코멘트의 수정을 누르면 안내를 보여 주고 쓰던 본문을 지킨다", async () => {
    await startRoom();
    pressLine(28);
    writeComment("L28", "get() 예외를 처리해 주세요.");
    pressLine(40);
    typeComment("L40", "쓰는 중인 본문");
    const guide = "작성 중인 코멘트를 먼저 추가하거나 취소해 주세요.";
    expect(screen.queryByText(guide)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "L28 코멘트 수정" }));

    expect(screen.getByText(guide)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "L40 코멘트" })).toHaveValue(
      "쓰는 중인 본문"
    );
    expect(
      screen.queryByRole("textbox", { name: "L28 코멘트" })
    ).not.toBeInTheDocument();

    // 안내대로 쓰던 코멘트를 추가하면 안내가 사라지고 고칠 수 있다
    fireEvent.click(screen.getByRole("button", { name: "코멘트 추가" }));
    expect(screen.queryByText(guide)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "L28 코멘트 수정" }));
    expect(screen.getByRole("textbox", { name: "L28 코멘트" })).toHaveValue(
      "get() 예외를 처리해 주세요."
    );
  });

  it("코멘트를 고치는 중에 본문을 바꾸고 다른 코멘트의 수정을 누르면 안내를 보여 주고 고치던 본문을 지킨다", async () => {
    await startRoom();
    pressLine(28);
    writeComment("L28", "get() 예외를 처리해 주세요.");
    pressLine(40);
    writeComment("L40", "음수 결제를 막아 주세요.");
    const guide = "작성 중인 코멘트를 먼저 추가하거나 취소해 주세요.";
    fireEvent.click(screen.getByRole("button", { name: "L28 코멘트 수정" }));
    expect(screen.queryByText(guide)).not.toBeInTheDocument();
    typeComment("L28", "고치는 중인 본문");

    fireEvent.click(screen.getByRole("button", { name: "L40 코멘트 수정" }));

    expect(screen.getByText(guide)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "L28 코멘트" })).toHaveValue(
      "고치는 중인 본문"
    );
    expect(
      screen.queryByRole("textbox", { name: "L40 코멘트" })
    ).not.toBeInTheDocument();

    // 안내대로 수정을 완료하면 안내가 사라지고 다른 코멘트를 고칠 수 있다
    fireEvent.click(screen.getByRole("button", { name: "수정 완료" }));
    expect(screen.queryByText(guide)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "L40 코멘트 수정" }));
    expect(screen.getByRole("textbox", { name: "L40 코멘트" })).toHaveValue(
      "음수 결제를 막아 주세요."
    );
  });

  it("코멘트를 고치는 중에 본문을 바꾸지 않았으면 안내 없이 다른 코멘트를 고칠 수 있다", async () => {
    await startRoom();
    pressLine(28);
    writeComment("L28", "get() 예외를 처리해 주세요.");
    pressLine(40);
    writeComment("L40", "음수 결제를 막아 주세요.");
    fireEvent.click(screen.getByRole("button", { name: "L28 코멘트 수정" }));

    fireEvent.click(screen.getByRole("button", { name: "L40 코멘트 수정" }));

    expect(
      screen.queryByText("작성 중인 코멘트를 먼저 추가하거나 취소해 주세요.")
    ).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "L40 코멘트" })).toHaveValue(
      "음수 결제를 막아 주세요."
    );
  });

  it("작성 중인 코멘트가 비어 있으면 안내 없이 다른 코멘트를 고칠 수 있고, 안내는 본문을 고치면 사라진다", async () => {
    await startRoom();
    pressLine(28);
    writeComment("L28", "get() 예외를 처리해 주세요.");
    const guide = "작성 중인 코멘트를 먼저 추가하거나 취소해 주세요.";

    pressLine(40);
    fireEvent.click(screen.getByRole("button", { name: "L28 코멘트 수정" }));
    expect(screen.queryByText(guide)).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "L28 코멘트" })).toHaveValue(
      "get() 예외를 처리해 주세요."
    );

    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    pressLine(40);
    typeComment("L40", "쓰는 중인 본문");
    fireEvent.click(screen.getByRole("button", { name: "L28 코멘트 수정" }));
    expect(screen.getByText(guide)).toBeInTheDocument();

    typeComment("L40", "쓰는 중인 본문을 더 씀");
    expect(screen.queryByText(guide)).not.toBeInTheDocument();
  });

  describe("줄 번호를 누른 채 포인터로 범위를 고를 때", () => {
    const lineRow = (line: number) =>
      lineButton(line).closest("tr") as HTMLTableRowElement;

    it("누른 자리에서 움직이지 않은 채 다른 줄이 포인터 아래로 들어와도 누른 줄만 고른다", async () => {
      await startRoom();
      pressLine(10);
      typeComment("L10", "쓰던 본문");

      // 입력창이 사라지며 아래 줄이 위로 밀려 와 포인터 아래로 들어오는 상황이다
      fireEvent.mouseDown(lineButton(30), { clientX: 60, clientY: 400 });
      fireEvent.mouseEnter(lineRow(38), { clientX: 60, clientY: 400 });
      fireEvent.mouseUp(lineButton(30));

      expect(screen.getByRole("textbox", { name: "L30 코멘트" })).toHaveValue(
        "쓰던 본문"
      );
    });

    it("포인터가 움직이지 않았다면 줄이 들어온 자리의 좌표가 달라도 누른 줄만 고른다", async () => {
      await startRoom();
      pressLine(10);
      typeComment("L10", "쓰던 본문");

      fireEvent.mouseDown(lineButton(30), { clientX: 60, clientY: 400 });
      fireEvent.mouseEnter(lineRow(38), { clientX: 61, clientY: 397 });
      fireEvent.mouseUp(lineButton(30));

      expect(screen.getByRole("textbox", { name: "L30 코멘트" })).toHaveValue(
        "쓰던 본문"
      );
    });

    it("포인터를 움직여 다른 줄로 끌면 그 줄까지 범위가 늘어난다", async () => {
      await startRoom();

      fireEvent.mouseDown(lineButton(30), { clientX: 60, clientY: 400 });
      fireEvent.mouseMove(lineRow(30), { clientX: 60, clientY: 410 });
      fireEvent.mouseEnter(lineRow(32), { clientX: 60, clientY: 440 });
      fireEvent.mouseUp(lineButton(30));

      expect(
        screen.getByRole("textbox", { name: "L30-L32 코멘트" })
      ).toBeInTheDocument();
    });

    it("포인터가 움직이는 첫 순간에 다음 줄로 건너가도 그 줄까지 범위가 늘어난다", async () => {
      await startRoom();

      fireEvent.mouseDown(lineButton(30));
      // 브라우저는 새 줄에 들어가는 mouseenter 를 같은 움직임의 mousemove 보다 먼저 알린다
      fireEvent.mouseEnter(lineRow(31));
      fireEvent.mouseMove(lineRow(31));
      fireEvent.mouseUp(lineButton(30));

      expect(
        screen.getByRole("textbox", { name: "L30-L31 코멘트" })
      ).toBeInTheDocument();
    });

    it("앞선 누름에서 포인터가 움직였어도 다음 누름은 다시 움직이기 전까지 줄 진입을 무시한다", async () => {
      await startRoom();
      fireEvent.mouseDown(lineButton(20));
      fireEvent.mouseMove(lineRow(20));
      fireEvent.mouseUp(lineButton(20));

      fireEvent.mouseDown(lineButton(30));
      fireEvent.mouseEnter(lineRow(38));
      fireEvent.mouseUp(lineButton(30));

      expect(
        screen.getByRole("textbox", { name: "L30 코멘트" })
      ).toBeInTheDocument();
    });
  });

  it("작성 중인 내용이 있으면 새로고침할 때 확인창을 띄우고, 비어 있으면 띄우지 않는다", async () => {
    await startRoom();
    const isReloadBlocked = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(isReloadBlocked()).toBe(false);

    pressLine(10);
    typeComment("L10", "쓰다 만 코멘트");
    expect(isReloadBlocked()).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(isReloadBlocked()).toBe(false);

    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "총평입니다." }
    });
    expect(isReloadBlocked()).toBe(true);
  });

  it.each([
    [
      "400 으로 거절되면 서버가 준 message 를 보여 준다",
      () =>
        HttpResponse.json(
          { message: "코멘트는 30개까지 달 수 있어요." },
          { status: 400 }
        ),
      "코멘트는 30개까지 달 수 있어요."
    ],
    [
      "네트워크 오류로 실패하면 네트워크 안내를 보여 준다",
      () => HttpResponse.error(),
      "네트워크 상태를 확인한 뒤 다시 시도해 주세요."
    ]
  ])("평가에 실패한 리뷰의 다시 제출이 %s", async (_name, respond, message) => {
    server.use(
      http.get(`${BASE_URL}/:interviewId`, () =>
        HttpResponse.json(reviewStageInterview(5, "LLM_FAILED"))
      ),
      http.post(`${BASE_URL}/:interviewId/review`, respond)
    );
    renderWithProviders(<CodeReviewInterviewRoom interviewId={5} />);
    await joinRoom();
    expect(
      await screen.findByText(
        "평가에 실패했어요. 같은 리뷰를 다시 제출해 주세요."
      )
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "다시 제출하기" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(
      screen.queryByText("평가에 실패했어요. 같은 리뷰를 다시 제출해 주세요.")
    ).not.toBeInTheDocument();
    // 다시 눌러 볼 수 있다
    expect(
      screen.getByRole("button", { name: "다시 제출하기" })
    ).toBeInTheDocument();
  });

  it("평가 중에 새로고침하면 입장하기 전에는 폴링하지 않고, 입장하면 이어서 기다린다", async () => {
    let pollRequestCount = 0;
    server.use(
      http.get(`${BASE_URL}/:interviewId`, () =>
        HttpResponse.json(reviewStageInterview(5, "LLM_PENDING"))
      ),
      http.get(`${BASE_URL}/:interviewId/review`, () => {
        pollRequestCount += 1;
        return HttpResponse.json({ proceed_state: "LLM_FAILED" });
      })
    );
    renderWithProviders(<CodeReviewInterviewRoom interviewId={5} />);
    const joinButton = await screen.findByRole("button", {
      name: "면접 입장하기"
    });
    // 면접 조회가 끝난 뒤 폴링이 시작될 만큼 기다려도 입장 전에는 요청이 없다
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(pollRequestCount).toBe(0);

    fireEvent.click(joinButton);

    expect(
      await screen.findByText(
        "평가에 실패했어요. 같은 리뷰를 다시 제출해 주세요."
      )
    ).toBeInTheDocument();
    expect(pollRequestCount).toBe(1);
  });

  describe("서버에 리뷰가 있을 때 남은 초안", () => {
    const renderFailedReview = async (progressKey: string) => {
      window.localStorage.setItem(
        DRAFT_KEY(5),
        JSON.stringify({
          progressKey,
          value: { comments: [], summary: "남은 초안" },
          savedAt: Date.now()
        })
      );
      server.use(
        http.get(`${BASE_URL}/:interviewId`, () =>
          HttpResponse.json(reviewStageInterview(5, "LLM_FAILED"))
        )
      );
      renderWithProviders(<CodeReviewInterviewRoom interviewId={5} />);
      await joinRoom();
      await screen.findByText(
        "평가에 실패했어요. 같은 리뷰를 다시 제출해 주세요."
      );
    };

    it("리뷰 초안은 지운다", async () => {
      await renderFailedReview("REVIEW");

      expect(window.localStorage.getItem(DRAFT_KEY(5))).toBeNull();
    });

    it("꼬리질문 답변 초안(진행 키가 질문 ID)은 지우지 않는다", async () => {
      await renderFailedReview("1");

      expect(window.localStorage.getItem(DRAFT_KEY(5))).toContain("남은 초안");
    });
  });
});

/** 서버 상태를 직접 만들 때 쓴다. 지금 질문의 번호가 2(리뷰 다음)인 꼬리질문 단계이다 */
const followUpInterview = (
  overrides: Partial<CodeReviewInterviewFollowUp> = {}
): CodeReviewInterview => ({
  interview_id: 5,
  interview_type: "CODE_REVIEW",
  interview_state: "IN_PROGRESS",
  difficulty: "BASIC",
  problem: CODE_REVIEW_PROBLEM.problem,
  prev_questions_and_answers: [],
  cur_question_count: 1,
  max_question_count: 4,
  stage: "FOLLOW_UP",
  review: { comments: [], summary: "총평만 적었어요." },
  cur_question_id: 1,
  cur_question: FIRST_FOLLOW_UP,
  cur_answer_proceed_state: "NONE",
  ...overrides
});

describe("getReviewPhase 의 꼬리질문 단계", () => {
  const idle = { isPending: false, error: null };
  /** 답변 요청 상태는 가장 최근 요청의 것이라서, 어느 질문의 요청인지(variables)도 함께 받는다 */
  const forQuestion = (
    questionId: number,
    state: { isPending: boolean; error: unknown }
  ) => ({ ...state, variables: { questionId } });
  const phaseOf = (
    interview: CodeReviewInterview,
    answer: {
      isPending: boolean;
      error: unknown;
      variables?: { questionId: number };
    } = idle,
    review: { isPending: boolean; error: unknown } = idle
  ) => getReviewPhase(interview, { review, answer });

  it("질문 번호는 제출한 수에서 구하고, 현재 질문의 답변을 이미 제출했다면 그 답변을 다시 세지 않는다", () => {
    expect(phaseOf(followUpInterview({ cur_question_count: 1 }))).toMatchObject(
      { name: "ANSWERING", question: { number: 2, isLast: false } }
    );
    // 두 번째 답변을 평가 중이다. 제출한 수는 3이지만 아직 3번째 질문(번호 3)에 답하는 중이다
    expect(
      phaseOf(
        followUpInterview({
          cur_question_count: 3,
          cur_question_id: 2,
          cur_answer_proceed_state: "LLM_PENDING"
        })
      )
    ).toMatchObject({
      name: "ANSWER_EVALUATING",
      question: { id: 2, number: 3, isLast: false }
    });
    expect(phaseOf(followUpInterview({ cur_question_count: 3 }))).toMatchObject(
      {
        name: "ANSWERING",
        question: { number: 4, isLast: true }
      }
    );
  });

  it("답할 수 있는 상태에서는 지난 질문의 대기 초과 오류를 보여 주지 않고, 제출이 거절된 이유는 보여 준다", () => {
    const timeout = new CodeReviewEvaluationError("TIMEOUT", "ANSWER");
    expect(
      phaseOf(
        followUpInterview(),
        forQuestion(1, { isPending: false, error: timeout })
      )
    ).toEqual(expect.objectContaining({ name: "ANSWERING", error: undefined }));

    const conflict = Object.assign(new Error("conflict"), {
      isAxiosError: true,
      response: { data: { message: "지금 질문이 아니에요." } }
    });
    expect(
      phaseOf(
        followUpInterview(),
        forQuestion(1, { isPending: false, error: conflict })
      )
    ).toMatchObject({ name: "ANSWERING", error: "지금 질문이 아니에요." });
  });

  it("리뷰를 기다리다 남은 오류는 꼬리질문 단계에 영향을 주지 않는다", () => {
    expect(
      phaseOf(followUpInterview(), idle, {
        isPending: false,
        error: new CodeReviewEvaluationError("TIMEOUT", "REVIEW")
      })
    ).toEqual(expect.objectContaining({ name: "ANSWERING", error: undefined }));
  });

  it("새로고침한 뒤 평가 실패 상태에는 오류 객체가 없어도 답변을 다시 제출하라고 안내한다", () => {
    expect(
      phaseOf(followUpInterview({ cur_answer_proceed_state: "LLM_FAILED" }))
    ).toEqual(
      expect.objectContaining({
        name: "ANSWER_FAILED",
        message: "평가에 실패했어요. 같은 답변을 다시 제출해 주세요."
      })
    );
  });

  it("서버가 평가 중인데 결과를 기다리지 못했다면 다시 확인하게 한다", () => {
    expect(
      phaseOf(
        followUpInterview({ cur_answer_proceed_state: "LLM_PENDING" }),
        forQuestion(1, {
          isPending: false,
          error: new CodeReviewEvaluationError("TIMEOUT", "ANSWER")
        })
      )
    ).toMatchObject({ name: "ANSWER_STALLED" });
  });

  describe("다른 질문의 제출에서 남은 요청 상태", () => {
    /** 질문 1의 제출이 남긴 상태이고, 서버는 이미 질문 2를 열었다 */
    const fromQuestion1 = (state: { isPending: boolean; error: unknown }) =>
      forQuestion(1, state);
    const question2 = (overrides: Partial<CodeReviewInterviewFollowUp> = {}) =>
      followUpInterview({
        cur_question_id: 2,
        cur_question_count: 2,
        ...overrides
      });

    it.each([
      ["평가 실패", new CodeReviewEvaluationError("FAILED", "ANSWER")],
      ["대기 초과", new CodeReviewEvaluationError("TIMEOUT", "ANSWER")],
      ["네트워크 오류", new Error("Network Error")]
    ])(
      "질문 1의 %s 는 답할 차례인 질문 2에 보여 주지 않는다",
      (_name, error) => {
        expect(
          phaseOf(question2(), fromQuestion1({ isPending: false, error }))
        ).toEqual(
          expect.objectContaining({
            name: "ANSWERING",
            question: expect.objectContaining({ id: 2 }),
            error: undefined
          })
        );
      }
    );

    it("질문 1의 제출을 기다리는 중이라는 상태는 질문 2의 평가 중으로 보지 않는다", () => {
      expect(
        phaseOf(question2(), fromQuestion1({ isPending: true, error: null }))
      ).toMatchObject({ name: "ANSWERING" });
    });

    it("서버가 질문 2의 답변을 평가 중이라고 하면 질문 1의 오류와 상관없이 평가 중이다", () => {
      expect(
        phaseOf(
          question2({
            cur_question_count: 3,
            cur_answer_proceed_state: "LLM_PENDING"
          }),
          fromQuestion1({
            isPending: false,
            error: new CodeReviewEvaluationError("TIMEOUT", "ANSWER")
          })
        )
      ).toMatchObject({ name: "ANSWER_EVALUATING" });
    });

    it("서버가 질문 2의 평가 실패를 알리면 질문 1의 오류 문구 대신 평가 실패 안내를 보여 준다", () => {
      expect(
        phaseOf(
          question2({
            cur_question_count: 3,
            cur_answer_proceed_state: "LLM_FAILED"
          }),
          fromQuestion1({ isPending: false, error: new Error("Network Error") })
        )
      ).toMatchObject({
        name: "ANSWER_FAILED",
        message: "평가에 실패했어요. 같은 답변을 다시 제출해 주세요."
      });
    });
  });
});

describe("코드 리뷰 면접실의 꼬리질문", () => {
  const FOLLOW_UP_QUESTIONS = CODE_REVIEW_PROBLEM.follow_up_questions;
  const answerBox = () => screen.getByRole("textbox", { name: "나의 답변" });
  const typeAnswer = (value: string) =>
    fireEvent.change(answerBox(), { target: { value } });
  const submitAnswer = () =>
    fireEvent.click(screen.getByRole("button", { name: "답변 제출" }));
  const EVALUATING_NOTICE = "면접관이 답변을 읽고 있어요";
  const FAILED_NOTICE = "평가에 실패했어요. 같은 답변을 다시 제출해 주세요.";

  const post = (path: string, body: unknown) =>
    fetch(`${BASE_URL}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

  /** 평가에는 처음 두 번의 조회가 LLM_PENDING 이라서, 세 번 조회하면 평가가 끝난다 */
  const pollThrice = async (path: string) => {
    for (let count = 0; count < 3; count += 1) {
      await fetch(`${BASE_URL}/${path}`);
    }
  };

  /** 리뷰를 내고 평가를 끝낸 뒤, 주어진 답변으로 앞쪽 꼬리질문을 차례로 끝낸 면접을 만든다 */
  const createInterview = async (answers: string[] = []) => {
    const { interview_id } = await startCodeReviewInterview();
    await post(`${interview_id}/review`, {
      comments: [],
      summary: "총평만 적었어요."
    });
    await pollThrice(`${interview_id}/review`);
    for (const [index, answer] of answers.entries()) {
      await post(`${interview_id}/questions/${index + 1}/answers`, { answer });
      await pollThrice(`${interview_id}/questions/${index + 1}`);
    }
    return interview_id;
  };

  const renderInterview = async (interviewId: number) => {
    renderWithProviders(<CodeReviewInterviewRoom interviewId={interviewId} />);
    await joinRoom();
  };

  beforeEach(() => {
    window.localStorage.clear();
    resetCodeReviewMock();
    mockReplace.mockClear();
    server.use(...codeReviewHandlers);
  });

  it("리뷰를 낸 뒤 꼬리질문 3개에 차례로 답하면 완료 화면이 나오고, 리포트 보기가 리포트 주소로 이동한다", async () => {
    const { interviewId } = await startRoom();
    fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
      target: { value: "예외 처리가 약합니다." }
    });
    await submitReview();

    // 리뷰 평가가 끝나면 첫 꼬리질문이 나오고, 리뷰가 1번이라 진행은 2 / 4 이다
    expect(
      await screen.findByText(FOLLOW_UP_QUESTIONS[0], {}, { timeout: 10000 })
    ).toBeInTheDocument();
    expect(screen.getByText("질문 2 / 4")).toBeInTheDocument();
    expect(screen.getByText("리뷰 등급")).toBeInTheDocument();
    // 아직 답하지 않았으니 제출할 수 없다
    expect(screen.getByRole("button", { name: "답변 제출" })).toBeDisabled();

    const answers = [
      "재고를 확인하고 차감하는 사이에 다른 요청이 끼어들면 둘 다 통과할 수 있어요.",
      "쿠폰 소유자와 요청한 회원이 같은지 확인하지 않아서 다른 회원의 쿠폰도 쓸 수 있어요.",
      "트랜잭션을 붙여도 예외를 삼키고 null 을 돌려주면 롤백되지 않아요."
    ];
    for (const [index, answer] of answers.entries()) {
      typeAnswer(answer);
      submitAnswer();
      expect(await screen.findByText(EVALUATING_NOTICE)).toBeInTheDocument();
      // 평가 중에는 입력과 제출을 막는다
      expect(answerBox()).toBeDisabled();
      expect(screen.getByRole("button", { name: /평가 중/ })).toBeDisabled();

      if (index < answers.length - 1) {
        expect(
          await screen.findByText(
            FOLLOW_UP_QUESTIONS[index + 1],
            {},
            { timeout: 10000 }
          )
        ).toBeInTheDocument();
        // 답할 때마다 진행이 올라가고, 새 질문의 입력창은 비어 있으며, 낸 답변은 기록에 남는다
        expect(screen.getByText(`질문 ${index + 3} / 4`)).toBeInTheDocument();
        expect(answerBox()).toHaveValue("");
        expect(answerBox()).toBeEnabled();
        expect(screen.getByText("직전 답변 등급")).toBeInTheDocument();
        expect(screen.getByText(answer)).toBeInTheDocument();
      }
    }

    // 마지막 답변의 평가가 끝나면 완료 화면이 나온다
    expect(
      await screen.findByText("수고했어요", {}, { timeout: 10000 })
    ).toBeInTheDocument();
    expect(screen.getByText(/질문 4개를 모두 마쳤어요/)).toBeInTheDocument();
    expect(screen.getByText("질문 4 / 4")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "나의 답변" })).toBeNull();
    for (const answer of answers) {
      expect(screen.getByText(answer)).toBeInTheDocument();
    }
    expect(mockReplace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "리포트 보기" }));
    expect(mockReplace).toHaveBeenCalledWith(
      `/interviews/${interviewId}/code-review-report`
    );
  }, 60000);

  it("끝난 면접을 열면 입장하지 않고도 완료 화면과 지금까지의 질문과 답변을 보여 준다", async () => {
    const answers = [
      "첫 번째 답변이에요.",
      "두 번째 답변이에요.",
      "세 번째 답변이에요."
    ];
    const interviewId = await createInterview(answers);
    // 이전에 쓰던 초안이 남아 있어도 끝난 면접에서는 지운다
    window.localStorage.setItem(
      DRAFT_KEY(interviewId),
      JSON.stringify({ progressKey: "3", value: "남은 초안", savedAt: 1 })
    );

    renderWithProviders(<CodeReviewInterviewRoom interviewId={interviewId} />);

    expect(await screen.findByText("수고했어요")).toBeInTheDocument();
    expect(screen.getByText("질문 4 / 4")).toBeInTheDocument();
    for (const [index, answer] of answers.entries()) {
      expect(screen.getByText(answer)).toBeInTheDocument();
      expect(screen.getByText(FOLLOW_UP_QUESTIONS[index])).toBeInTheDocument();
    }
    // 새로고침한 뒤에는 등급을 알 수 없어서 배지를 그리지 않는다
    expect(screen.queryByText("직전 답변 등급")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "리포트 보기" }));
    expect(mockReplace).toHaveBeenCalledWith(
      `/interviews/${interviewId}/code-review-report`
    );
  });

  it("답변 평가 중에 다시 들어오면 입장한 뒤에 같은 질문의 폴링을 이어서 다음 질문을 보여 준다", async () => {
    const interviewId = await createInterview();
    await post(`${interviewId}/questions/1/answers`, {
      answer: "새로고침 전에 낸 답변이에요."
    });

    await renderInterview(interviewId);

    // 평가 중에는 입력을 막고, 아직 답변을 평가하는 중이라 진행은 그대로 2 / 4 이다
    expect(await screen.findByText(EVALUATING_NOTICE)).toBeInTheDocument();
    expect(screen.getByText("질문 2 / 4")).toBeInTheDocument();
    expect(answerBox()).toBeDisabled();
    expect(
      await screen.findByText(FOLLOW_UP_QUESTIONS[1], {}, { timeout: 10000 })
    ).toBeInTheDocument();
    expect(screen.getByText("질문 3 / 4")).toBeInTheDocument();
    expect(screen.getByText("직전 답변 등급")).toBeInTheDocument();
    expect(
      screen.getByText("새로고침 전에 낸 답변이에요.")
    ).toBeInTheDocument();
    expect(answerBox()).toBeEnabled();
  }, 20000);

  it("평가 중 폴링은 입장하기 전에는 하지 않고, 면접 조회가 준 질문 ID 로 이어 간다", async () => {
    const polledQuestionIds: string[] = [];
    server.use(
      http.get(`${BASE_URL}/:interviewId`, () =>
        HttpResponse.json(
          followUpInterview({
            cur_question_count: 2,
            cur_question_id: 777,
            cur_answer_proceed_state: "LLM_PENDING"
          })
        )
      ),
      http.get(
        `${BASE_URL}/:interviewId/questions/:questionId`,
        ({ params }) => {
          polledQuestionIds.push(String(params.questionId));
          return HttpResponse.json({ proceed_state: "LLM_FAILED" });
        }
      )
    );
    renderWithProviders(<CodeReviewInterviewRoom interviewId={5} />);
    const joinButton = await screen.findByRole("button", {
      name: "면접 입장하기"
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(polledQuestionIds).toEqual([]);

    fireEvent.click(joinButton);

    expect(await screen.findByText(FAILED_NOTICE)).toBeInTheDocument();
    expect(polledQuestionIds).toEqual(["777"]);
  });

  it("답변 평가에 실패하면 같은 질문에 다시 제출할 수 있고, 진행 표시는 늘지 않는다", async () => {
    const interviewId = await createInterview();
    await renderInterview(interviewId);
    const failingAnswer = `재고 문제를 놓쳤어요. ${CODE_REVIEW_FAILURE_PHRASE}`;

    typeAnswer(failingAnswer);
    submitAnswer();
    expect(await screen.findByText(EVALUATING_NOTICE)).toBeInTheDocument();

    expect(
      await screen.findByText(FAILED_NOTICE, {}, { timeout: 10000 })
    ).toBeInTheDocument();
    expect(screen.getByText("질문 2 / 4")).toBeInTheDocument();
    // 입력한 답변은 그대로 있고 고칠 수 있으며, 제출은 패널의 다시 제출하기로 한다
    expect(answerBox()).toHaveValue(failingAnswer);
    expect(answerBox()).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "답변 제출" })
    ).not.toBeInTheDocument();

    // 같은 답변을 다시 내면 목이 다시 실패시킨다
    fireEvent.click(screen.getByRole("button", { name: "다시 제출하기" }));
    expect(await screen.findByText(EVALUATING_NOTICE)).toBeInTheDocument();
    expect(
      await screen.findByText(FAILED_NOTICE, {}, { timeout: 10000 })
    ).toBeInTheDocument();

    // 답변을 고쳐 다시 내면 평가가 끝나고 다음 질문으로 넘어간다
    typeAnswer("재고 차감과 주문 저장이 한 트랜잭션이 아니에요.");
    fireEvent.click(screen.getByRole("button", { name: "다시 제출하기" }));
    expect(
      await screen.findByText(FOLLOW_UP_QUESTIONS[1], {}, { timeout: 10000 })
    ).toBeInTheDocument();
    expect(screen.getByText("질문 3 / 4")).toBeInTheDocument();
    expect(answerBox()).toHaveValue("");
  }, 40000);

  it("평가 실패 상태로 새로고침해도 저장된 초안으로 같은 질문에 다시 제출할 수 있다", async () => {
    const interviewId = await createInterview();
    await post(`${interviewId}/questions/1/answers`, {
      answer: `실패하는 답변이에요. ${CODE_REVIEW_FAILURE_PHRASE}`
    });
    await pollThrice(`${interviewId}/questions/1`);
    // 실패한 답변은 서버에 남지 않으므로, 다시 낼 답변은 제출할 때 저장해 둔 초안에서 되살린다
    window.localStorage.setItem(
      DRAFT_KEY(interviewId),
      JSON.stringify({
        progressKey: "1",
        value: "저장해 둔 초안이에요.",
        savedAt: Date.now()
      })
    );

    await renderInterview(interviewId);

    expect(await screen.findByText(FAILED_NOTICE)).toBeInTheDocument();
    expect(answerBox()).toHaveValue("저장해 둔 초안이에요.");
    fireEvent.click(screen.getByRole("button", { name: "다시 제출하기" }));
    expect(
      await screen.findByText(FOLLOW_UP_QUESTIONS[1], {}, { timeout: 10000 })
    ).toBeInTheDocument();
  }, 20000);

  it("실패한 답변을 다시 내는 요청이 거절되면 그 오류 문구를 보여 준다", async () => {
    const interviewId = await createInterview();
    await post(`${interviewId}/questions/1/answers`, {
      answer: `실패하는 답변이에요. ${CODE_REVIEW_FAILURE_PHRASE}`
    });
    await pollThrice(`${interviewId}/questions/1`);
    window.localStorage.setItem(
      DRAFT_KEY(interviewId),
      JSON.stringify({ progressKey: "1", value: "초안", savedAt: Date.now() })
    );
    server.use(
      http.post(`${BASE_URL}/:interviewId/questions/:questionId/answers`, () =>
        HttpResponse.json({ message: "지금 질문이 아니에요." }, { status: 409 })
      )
    );
    await renderInterview(interviewId);
    await screen.findByText(FAILED_NOTICE);

    fireEvent.click(screen.getByRole("button", { name: "다시 제출하기" }));

    expect(
      await screen.findByText("지금 질문이 아니에요.")
    ).toBeInTheDocument();
    expect(screen.queryByText(FAILED_NOTICE)).not.toBeInTheDocument();
    expect(answerBox()).toHaveValue("초안");
  });

  it.each([
    [409, "지금 질문이 아니에요."],
    [409, "이미 답변을 제출했어요."],
    [400, "답변은 1~3000자로 적어 주세요."]
  ])(
    "제출이 %i 로 거절되면 서버가 준 message(%s)를 보여 주고, 쓰던 답변은 그대로 두어 다시 제출할 수 있다",
    async (status, message) => {
      const interviewId = await createInterview();
      await renderInterview(interviewId);
      server.use(
        http.post(
          `${BASE_URL}/:interviewId/questions/:questionId/answers`,
          () => HttpResponse.json({ message }, { status })
        )
      );

      typeAnswer("쓰던 답변이에요.");
      submitAnswer();

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(answerBox()).toHaveValue("쓰던 답변이에요.");
      expect(answerBox()).toBeEnabled();
      expect(screen.getByRole("button", { name: "답변 제출" })).toBeEnabled();
      expect(screen.queryByText(EVALUATING_NOTICE)).not.toBeInTheDocument();
    }
  );

  it("답변을 기다리다 네트워크 오류가 나면 안내와 다시 확인하는 버튼을 보여 주고, 누르면 같은 질문의 결과를 이어서 기다린다", async () => {
    const interviewId = await createInterview();
    await renderInterview(interviewId);
    server.use(
      http.get(`${BASE_URL}/:interviewId/questions/:questionId`, () =>
        HttpResponse.error()
      )
    );

    typeAnswer("답변이에요.");
    submitAnswer();

    expect(
      await screen.findByText("네트워크 상태를 확인한 뒤 다시 시도해 주세요.")
    ).toBeInTheDocument();
    expect(answerBox()).toBeDisabled();
    // 이미 받은 면접이 있어서 면접실은 그대로이다
    expect(screen.getByText("질문 2 / 4")).toBeInTheDocument();

    server.use(...codeReviewHandlers);
    fireEvent.click(screen.getByRole("button", { name: "결과 다시 확인하기" }));

    expect(
      await screen.findByText(FOLLOW_UP_QUESTIONS[1], {}, { timeout: 10000 })
    ).toBeInTheDocument();
  }, 20000);

  describe("답변 초안", () => {
    it("쓰는 답변을 질문 ID 를 진행 키로 저장하고, 새로고침하면 같은 질문의 초안을 되살린다", async () => {
      const interviewId = await createInterview();
      const { unmount } = renderWithProviders(
        <CodeReviewInterviewRoom interviewId={interviewId} />
      );
      await joinRoom();

      typeAnswer("쓰다 만 답변이에요.");
      await waitFor(() =>
        expect(
          JSON.parse(
            window.localStorage.getItem(DRAFT_KEY(interviewId)) ?? "null"
          )
        ).toMatchObject({ progressKey: "1", value: "쓰다 만 답변이에요." })
      );
      expect(screen.getByText("초안 자동 저장됨")).toBeInTheDocument();
      unmount();

      await renderInterview(interviewId);
      expect(answerBox()).toHaveValue("쓰다 만 답변이에요.");
    });

    it("리뷰 초안을 정리해도 질문 ID 를 진행 키로 둔 답변 초안은 지우지 않는다", async () => {
      const interviewId = await createInterview();
      window.localStorage.setItem(
        DRAFT_KEY(interviewId),
        JSON.stringify({
          progressKey: "1",
          value: "남아 있는 답변 초안",
          savedAt: Date.now()
        })
      );

      await renderInterview(interviewId);

      expect(answerBox()).toHaveValue("남아 있는 답변 초안");
      // 리뷰를 이미 냈으므로 리뷰 초안 정리가 돌았지만 답변 초안은 그대로이다
      expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).toContain(
        "남아 있는 답변 초안"
      );
    });

    it("다른 질문의 초안은 지금 질문의 입력창에 되살리지 않는다", async () => {
      const interviewId = await createInterview();
      window.localStorage.setItem(
        DRAFT_KEY(interviewId),
        JSON.stringify({
          progressKey: "2",
          value: "다음 질문의 초안",
          savedAt: Date.now()
        })
      );

      await renderInterview(interviewId);

      expect(answerBox()).toHaveValue("");
    });

    it("제출한 답변의 평가가 끝나면 그 질문의 초안을 지우고, 다음 질문 입력창에는 넘기지 않는다", async () => {
      const interviewId = await createInterview();
      await renderInterview(interviewId);

      typeAnswer("제출할 답변이에요.");
      await waitFor(() =>
        expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).toContain(
          "제출할 답변이에요."
        )
      );
      submitAnswer();

      expect(
        await screen.findByText(FOLLOW_UP_QUESTIONS[1], {}, { timeout: 10000 })
      ).toBeInTheDocument();
      expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).toBeNull();
      expect(answerBox()).toHaveValue("");
    }, 20000);

    it("서버에 리뷰가 이미 있으면 남은 리뷰 초안(진행 키 REVIEW)은 꼬리질문 단계에서 지워진다", async () => {
      const interviewId = await createInterview();
      window.localStorage.setItem(
        DRAFT_KEY(interviewId),
        JSON.stringify({
          progressKey: "REVIEW",
          value: { comments: [], summary: "남은 리뷰 초안" },
          savedAt: Date.now()
        })
      );

      await renderInterview(interviewId);

      expect(answerBox()).toHaveValue("");
      expect(window.localStorage.getItem(DRAFT_KEY(interviewId))).toBeNull();
    });
  });

  it("답변을 쓰는 중이면 새로고침 확인창을 띄우고, 답변이 비어 있으면 띄우지 않는다", async () => {
    const interviewId = await createInterview();
    await renderInterview(interviewId);
    const hasGuard = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(hasGuard()).toBe(false);
    typeAnswer("쓰는 중인 답변");
    expect(hasGuard()).toBe(true);
    typeAnswer("   ");
    expect(hasGuard()).toBe(false);
  });

  describe("지난 질문의 요청 상태가 남은 채 서버가 다음 질문으로 넘어갔을 때", () => {
    const NETWORK_NOTICE = "네트워크 상태를 확인한 뒤 다시 시도해 주세요.";

    /** questionId 번 질문 차례인 면접 조회 응답이다. 그 질문의 답변을 평가 중이거나 실패했다면 제출한 수가 하나 더 많다 */
    const interviewAt = (
      questionId: number,
      proceedState: "NONE" | "LLM_PENDING" | "LLM_FAILED" = "NONE"
    ) =>
      followUpInterview({
        cur_question_count:
          proceedState === "NONE" ? questionId : questionId + 1,
        cur_question_id: questionId,
        cur_question: FOLLOW_UP_QUESTIONS[questionId - 1],
        cur_answer_proceed_state: proceedState,
        prev_questions_and_answers: FOLLOW_UP_QUESTIONS.slice(
          0,
          questionId - 1
        ).map((question, index) => ({
          question_id: index + 1,
          question,
          answer: `${index + 1}번 답변이에요.`
        }))
      });

    const completed = (nextQuestionId: number, rank = "B") =>
      HttpResponse.json({
        proceed_state: "COMPLETED",
        interview_state: "IN_PROGRESS",
        stage: "FOLLOW_UP",
        cur_answer_rank: rank,
        next_question_id: nextQuestionId,
        next_question: FOLLOW_UP_QUESTIONS[nextQuestionId - 1]
      });

    /** 면접 조회와 질문별 폴링 응답을 테스트가 정한다. 정하지 않은 질문의 폴링은 평가 실패로 끝난다 */
    const scriptServer = (initial: CodeReviewInterview) => {
      let interview = initial;
      let reviewPoller: (() => Response) | null = null;
      const pollers = new Map<number, () => Response>();
      const polledQuestionIds: number[] = [];
      server.use(
        http.get(`${BASE_URL}/:interviewId`, () =>
          HttpResponse.json(interview)
        ),
        http.post(
          `${BASE_URL}/:interviewId/review`,
          () => new HttpResponse(null, { status: 202 })
        ),
        http.get(
          `${BASE_URL}/:interviewId/review`,
          () =>
            reviewPoller?.() ??
            HttpResponse.json({ proceed_state: "LLM_FAILED" })
        ),
        http.post(
          `${BASE_URL}/:interviewId/questions/:questionId/answers`,
          () => new HttpResponse(null, { status: 202 })
        ),
        http.get(
          `${BASE_URL}/:interviewId/questions/:questionId`,
          ({ params }) => {
            const questionId = Number(params.questionId);
            polledQuestionIds.push(questionId);
            return (
              pollers.get(questionId)?.() ??
              HttpResponse.json({ proceed_state: "LLM_FAILED" })
            );
          }
        )
      );
      return {
        polledQuestionIds,
        serve: (next: CodeReviewInterview) => {
          interview = next;
        },
        onPoll: (questionId: number, respond: () => Response) => {
          pollers.set(questionId, respond);
        },
        onReviewPoll: (respond: () => Response) => {
          reviewPoller = respond;
        }
      };
    };

    /** 리뷰를 쓰는 중인 면접 조회 응답이다 */
    const writingInterview = (): CodeReviewInterview => ({
      interview_id: 5,
      interview_type: "CODE_REVIEW",
      interview_state: "IN_PROGRESS",
      difficulty: "BASIC",
      problem: CODE_REVIEW_PROBLEM.problem,
      prev_questions_and_answers: [],
      cur_question_count: 0,
      max_question_count: 4,
      stage: "REVIEW",
      review: null,
      cur_question_id: null,
      cur_question: null,
      cur_answer_proceed_state: "NONE"
    });

    it.each([
      ["평가 실패", () => HttpResponse.json({ proceed_state: "LLM_FAILED" })],
      ["네트워크 오류", () => HttpResponse.error()]
    ])(
      "질문 1의 %s 가 남아 있어도 서버가 질문 2를 열어 주면 안내 없이 질문 2에 답할 수 있다",
      async (_name, fail) => {
        const script = scriptServer(interviewAt(1));
        script.onPoll(1, () => {
          // 결과를 기다리지 못하는 사이에 서버는 평가를 끝내고 다음 질문을 열었다
          script.serve(interviewAt(2));
          return fail();
        });
        renderWithProviders(<CodeReviewInterviewRoom interviewId={5} />);
        await joinRoom();

        typeAnswer("1번 질문의 답변이에요.");
        submitAnswer();

        expect(
          await screen.findByText(FOLLOW_UP_QUESTIONS[1])
        ).toBeInTheDocument();
        expect(
          await screen.findByRole("button", { name: "답변 제출" })
        ).toBeInTheDocument();
        expect(answerBox()).toBeEnabled();
        expect(answerBox()).toHaveValue("");
        expect(screen.queryByText(FAILED_NOTICE)).not.toBeInTheDocument();
        expect(screen.queryByText(NETWORK_NOTICE)).not.toBeInTheDocument();
        expect(
          screen.queryByRole("button", { name: "다시 제출하기" })
        ).not.toBeInTheDocument();
      }
    );

    it.each([
      ["평가 실패", () => HttpResponse.json({ proceed_state: "LLM_FAILED" })],
      ["네트워크 오류", () => HttpResponse.error()]
    ])(
      "질문 1의 %s 가 남아 있어도 서버가 질문 2를 평가 중이라고 하면 질문 2의 폴링을 이어 간다",
      async (_name, fail) => {
        const script = scriptServer(interviewAt(1));
        script.onPoll(1, () => {
          script.serve(interviewAt(2, "LLM_PENDING"));
          return fail();
        });
        script.onPoll(2, () => {
          script.serve(interviewAt(3));
          return completed(3);
        });
        renderWithProviders(<CodeReviewInterviewRoom interviewId={5} />);
        await joinRoom();

        typeAnswer("1번 질문의 답변이에요.");
        submitAnswer();

        expect(
          await screen.findByText(FOLLOW_UP_QUESTIONS[2], {}, { timeout: 3000 })
        ).toBeInTheDocument();
        expect(script.polledQuestionIds).toEqual([1, 2]);
        expect(screen.getByText("질문 4 / 4")).toBeInTheDocument();
        expect(screen.queryByText(FAILED_NOTICE)).not.toBeInTheDocument();
        expect(screen.queryByText(NETWORK_NOTICE)).not.toBeInTheDocument();
        expect(answerBox()).toBeEnabled();
      }
    );

    it("답변 등급을 받은 뒤 다음 답변이 대기 초과로 끝나도 서버가 다음 질문을 열면 직전 답변 등급을 숨기고 지난 질문의 초안을 지운다", async () => {
      const script = scriptServer(interviewAt(1));
      script.onPoll(1, () => {
        script.serve(interviewAt(2));
        return completed(2, "A");
      });
      script.onPoll(2, () => {
        // 결과를 기다리지 못하는 사이에 서버는 평가를 끝내고 다음 질문을 열었다
        script.serve(interviewAt(3));
        return HttpResponse.error();
      });
      renderWithProviders(<CodeReviewInterviewRoom interviewId={5} />);
      await joinRoom();

      typeAnswer("1번 질문의 답변이에요.");
      submitAnswer();
      expect(
        await screen.findByText(FOLLOW_UP_QUESTIONS[1])
      ).toBeInTheDocument();
      expect(screen.getByText("직전 답변 등급")).toBeInTheDocument();

      typeAnswer("2번 질문의 답변이에요.");
      await waitFor(
        () =>
          expect(window.localStorage.getItem(DRAFT_KEY(5))).toContain(
            "2번 질문의 답변이에요."
          ),
        { timeout: 3000 }
      );
      submitAnswer();

      expect(
        await screen.findByText(FOLLOW_UP_QUESTIONS[2])
      ).toBeInTheDocument();
      // 질문 3 앞의 등급은 방금 낸 질문 2의 것인데 받지 못했다. 질문 1의 등급을 직전 등급으로 보여 주면 틀리다
      expect(screen.queryByText("직전 답변 등급")).not.toBeInTheDocument();
      expect(screen.queryByText("리뷰 등급")).not.toBeInTheDocument();
      expect(answerBox()).toHaveValue("");
      await waitFor(() =>
        expect(window.localStorage.getItem(DRAFT_KEY(5))).toBeNull()
      );
    });

    it("리뷰 등급을 받은 뒤 첫 답변이 대기 초과로 끝나도 서버가 다음 질문을 열면 리뷰 등급을 숨긴다", async () => {
      const script = scriptServer(writingInterview());
      script.onReviewPoll(() => {
        script.serve(interviewAt(1));
        return completed(1, "C");
      });
      script.onPoll(1, () => {
        script.serve(interviewAt(2));
        return HttpResponse.error();
      });
      renderWithProviders(<CodeReviewInterviewRoom interviewId={5} />);
      await joinRoom();

      fireEvent.change(screen.getByRole("textbox", { name: "전체 총평" }), {
        target: { value: "총평입니다." }
      });
      await submitReview();
      expect(
        await screen.findByText(FOLLOW_UP_QUESTIONS[0])
      ).toBeInTheDocument();
      expect(screen.getByText("리뷰 등급")).toBeInTheDocument();

      typeAnswer("1번 질문의 답변이에요.");
      submitAnswer();

      expect(
        await screen.findByText(FOLLOW_UP_QUESTIONS[1])
      ).toBeInTheDocument();
      expect(screen.queryByText("리뷰 등급")).not.toBeInTheDocument();
      expect(screen.queryByText("직전 답변 등급")).not.toBeInTheDocument();
    });
  });
});
