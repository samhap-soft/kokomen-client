/* eslint-disable @typescript-eslint/typedef */
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import "@testing-library/jest-dom";
import { act, fireEvent, screen, within } from "@testing-library/react";
import axios from "axios";
import { renderWithProviders } from "@/utils/test-utils";
import { server } from "@/mocks";
import {
  codeReviewHandlers,
  resetCodeReviewMock
} from "@/mocks/handlers/codeReview";
import { CODE_REVIEW_PROBLEM } from "@/mocks/fixtures/codeReview";
import { startCodeReviewInterview } from "@/domains/codeReview/api";
import { CodeReviewReportView } from "@/domains/codeReview/components/codeReviewReport";
import { codeReviewKeys } from "@/utils/querykeys";
import type { CodeReviewReport, ReviewCommentInput } from "@kokomen/types";
import { http, HttpResponse } from "msw";

const BASE_URL = `${process.env.NEXT_PUBLIC_API_BASE_URL}/interviews/code-review`;
const client = axios.create({ baseURL: BASE_URL });

/** 목은 평가를 요청한 뒤 세 번째 조회에서 평가를 끝내서, 기다리지 않고 세 번 조회한다 */
const settle = async (path: string) => {
  for (let count = 0; count < 3; count += 1) await client.get(path);
};

/** 길이로 등급이 정해지는 꼬리질문 답변이다. 200자 이상 A, 100자 이상 B, 40자 이상 C */
const ANSWERS = ["가".repeat(200), "나".repeat(100), "다".repeat(40)];

const EXAMPLE_COMMENTS: ReviewCommentInput[] = [
  {
    start_line: 23,
    end_line: 23,
    body: "트랜잭션이 없어서 중간에 예외가 나면 재고만 줄어든 상태로 남을 것 같습니다."
  },
  {
    start_line: 28,
    end_line: 28,
    body: "상품이 없으면 get()에서 예외가 나요. orElseThrow로 안내 문구를 던져 주세요."
  },
  {
    start_line: 43,
    end_line: 43,
    body: "할인 금액이 더 크면 음수 결제가 됩니다. Math.max(0, ...)가 필요해 보여요."
  },
  {
    start_line: 49,
    end_line: 53,
    body: "50000, 3000은 상수로 빼 주세요. totalPrice -= 0은 지워도 될 것 같습니다."
  }
];
const EXAMPLE_SUMMARY =
  "전반적으로 예외 처리가 약합니다. 쿠폰 검증도 더 필요해 보입니다.";

const submitReview = async (
  interviewId: number,
  comments: ReviewCommentInput[],
  summary: string
) => {
  await client.post(`/${interviewId}/review`, { comments, summary });
  await settle(`/${interviewId}/review`);
};

/** 리뷰를 내고 꼬리질문 3개에 답해서 끝난 면접을 만든다 */
const finishInterview = async (
  comments: ReviewCommentInput[] = EXAMPLE_COMMENTS,
  summary: string = EXAMPLE_SUMMARY
) => {
  const { interview_id } = await startCodeReviewInterview();
  await submitReview(interview_id, comments, summary);
  for (const [index, answer] of ANSWERS.entries()) {
    const questionId = index + 1;
    await client.post(`/${interview_id}/questions/${questionId}/answers`, {
      answer
    });
    await settle(`/${interview_id}/questions/${questionId}`);
  }
  return interview_id;
};

const renderReport = (interviewId: number) =>
  renderWithProviders(<CodeReviewReportView interviewId={interviewId} />);

const region = (name: string) => screen.getByRole("region", { name });

/** 놓친 핵심 포인트로 강조된 줄 번호이다 */
const missedLines = () =>
  screen
    .queryAllByText("(놓친 핵심 포인트)")
    .map((label) => Number(label.closest("tr")?.getAttribute("data-line")));

const range = (start: number, end: number) =>
  Array.from({ length: end - start + 1 }, (_, index) => start + index);

/** jsdom 에는 scrollIntoView 가 없어서, 쓰는 테스트가 끝나면 원래 상태로 되돌려 다른 테스트에 남지 않게 한다 */
const hadScrollIntoView = "scrollIntoView" in Element.prototype;
const originalScrollIntoView = Element.prototype.scrollIntoView;
const mockScrollIntoView = () => {
  const scrollIntoView = jest.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  return scrollIntoView;
};

describe("코드 리뷰 리포트", () => {
  beforeEach(() => {
    resetCodeReviewMock();
    server.use(...codeReviewHandlers);
  });

  afterEach(() => {
    if (hadScrollIntoView) {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    } else {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("예시 리뷰로 끝낸 면접은 총점, B등급, 핵심 포인트 1개 발견과 추가 지적 2개, 랭킹 점수 변화를 보여 준다", async () => {
    renderReport(await finishInterview());

    expect(
      await screen.findByText(
        "핵심 포인트 3개 중 1개 발견, 추가로 유효한 지적 2개"
      )
    ).toBeInTheDocument();
    const summary = region("종합 평가");
    // 리뷰 B(80), 꼬리질문 A(100) B(80) C(60) 의 평균
    expect(within(summary).getByText("80점")).toBeInTheDocument();
    expect(within(summary).getByText("랭킹 점수 +80점")).toBeInTheDocument();
    expect(within(summary).getByText(/B등급/)).toBeInTheDocument();
    expect(
      within(summary).getByText(CODE_REVIEW_PROBLEM.difficulty_comment)
    ).toBeInTheDocument();
    expect(
      within(summary).getByText(/핵심 문제를 대부분 짚었고/)
    ).toBeInTheDocument();
  });

  it("핵심 포인트마다 찾음과 놓침, 종류, 줄 범위, 설명을 보여 준다", async () => {
    renderReport(await finishInterview());

    const list = within(
      await screen.findByRole("region", { name: "핵심 포인트" })
    );
    const [first, second, third] = list.getAllByRole("listitem");
    expect(first).toHaveTextContent("발견");
    expect(first).toHaveTextContent("버그");
    expect(first).toHaveTextContent("L23");
    expect(first).toHaveTextContent(
      "트랜잭션이 없어 실패 시 재고와 쿠폰이 되돌아가지 않음"
    );
    expect(second).toHaveTextContent("놓침");
    expect(second).toHaveTextContent("L30-L34");
    expect(second).toHaveTextContent(
      "재고 검사와 차감 사이의 동시성 문제로 초과 판매"
    );
    expect(third).toHaveTextContent("놓침");
    expect(third).toHaveTextContent("L41-L45");
    expect(third).toHaveTextContent("쿠폰 소유자와 사용 여부를 확인하지 않음");
  });

  it("놓친 핵심 포인트의 줄(30~34, 41~45)만 강조한다", async () => {
    renderReport(await finishInterview());
    await screen.findByRole("table");

    expect(missedLines()).toEqual([...range(30, 34), ...range(41, 45)]);
  });

  it("코멘트는 원래 줄 아래에 있고, 코멘트마다 판정 배지 하나와 이유가 붙는다", async () => {
    renderReport(await finishInterview());
    await screen.findByRole("table");

    const expected = [
      ["L23", "핵심 포인트 발견", /핵심 문제를 짚었어요/],
      ["L28", "유효한 추가 지적", /500 오류가 되고/],
      ["L43", "유효한 추가 지적", /결제 금액이 음수가 되어/],
      ["L49-L53", "사소한 지적", /동작에는 영향이 없는 정리 수준/]
    ] as const;
    const articles = screen.getAllByRole("article");
    expect(articles).toHaveLength(expected.length);
    for (const [label, badge, reason] of expected) {
      const article = screen.getByRole("article", { name: `${label} 코멘트` });
      expect(within(article).getByText(badge)).toBeInTheDocument();
      expect(within(article).getByText(reason)).toBeInTheDocument();
      // 한 코멘트에 판정 배지는 하나다
      const badges = [
        "핵심 포인트 발견",
        "유효한 추가 지적",
        "사소한 지적",
        "근거 없는 지적"
      ];
      expect(
        badges.filter((text) => within(article).queryByText(text))
      ).toEqual([badge]);
    }
    // 코멘트는 끝 줄 행 바로 아래에 있다
    const endRow = document.querySelector('tr[data-line="53"]');
    expect(endRow?.nextElementSibling).toContainElement(
      screen.getByRole("article", { name: "L49-L53 코멘트" })
    );
  });

  it("네 가지 판정을 문구로 구분해서 보여 준다", async () => {
    renderReport(
      await finishInterview([
        { start_line: 23, end_line: 23, body: "트랜잭션이 필요해요." },
        { start_line: 28, end_line: 28, body: "없는 상품을 처리해 주세요." },
        { start_line: 24, end_line: 24, body: "변수 이름을 바꿔 주세요." },
        {
          start_line: 37,
          end_line: 37,
          body: "가격을 OrderItem 에 남기지 마세요."
        }
      ])
    );
    await screen.findByRole("table");

    const badgeOf = (label: string) =>
      within(screen.getByRole("article", { name: `${label} 코멘트` }));
    expect(badgeOf("L23").getByText("핵심 포인트 발견")).toBeInTheDocument();
    expect(badgeOf("L28").getByText("유효한 추가 지적")).toBeInTheDocument();
    expect(badgeOf("L24").getByText("사소한 지적")).toBeInTheDocument();
    expect(badgeOf("L37").getByText("근거 없는 지적")).toBeInTheDocument();
  });

  it("서버가 새로 추가한 판정과 종류 값은 원래 값을 중립 배지로 보여 주고 화면이 깨지지 않는다", async () => {
    const interviewId = await finishInterview();
    const { data } = await client.get<CodeReviewReport>(
      `/${interviewId}/report`
    );
    server.use(
      http.get(`${BASE_URL}/:interviewId/report`, () =>
        HttpResponse.json({
          ...data,
          comment_evaluations: data.comment_evaluations.map((evaluation) =>
            evaluation.comment_id === data.review.comments[0].comment_id
              ? { ...evaluation, verdict: "SECURITY_RISK" }
              : evaluation
          ),
          core_points: data.core_points.map((point) =>
            point.id === 2 ? { ...point, kind: "PERFORMANCE" } : point
          )
        })
      )
    );
    renderReport(interviewId);
    await screen.findByRole("table");

    const comment = within(screen.getByRole("article", { name: "L23 코멘트" }));
    expect(comment.getByText("SECURITY_RISK")).toBeInTheDocument();
    // 아는 판정은 그대로 문구로 보인다
    expect(
      within(screen.getByRole("article", { name: "L28 코멘트" })).getByText(
        "유효한 추가 지적"
      )
    ).toBeInTheDocument();
    const second = within(
      screen.getByRole("region", { name: "핵심 포인트" })
    ).getAllByRole("listitem")[1];
    expect(within(second).getByText("PERFORMANCE")).toBeInTheDocument();
    // 아는 종류는 그대로 문구로 보인다
    expect(
      within(
        within(
          screen.getByRole("region", { name: "핵심 포인트" })
        ).getAllByRole("listitem")[0]
      ).getByText("버그")
    ).toBeInTheDocument();
  });

  it("찾은 핵심 포인트의 코멘트 이동 버튼을 누르면 그 코멘트로 스크롤한다", async () => {
    const scrollIntoView = mockScrollIntoView();
    renderReport(await finishInterview());

    const found = within(
      await screen.findByRole("region", { name: "핵심 포인트" })
    ).getAllByRole("listitem")[0];
    fireEvent.click(
      within(found).getByRole("button", { name: "L23 코멘트로 이동" })
    );

    const comment = screen.getByRole("article", { name: "L23 코멘트" });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(comment);
    expect(comment).toHaveFocus();
    // 놓친 핵심 포인트에는 이동할 코멘트가 없다
    const missed = within(
      screen.getByRole("region", { name: "핵심 포인트" })
    ).getAllByRole("listitem")[1];
    expect(within(missed).queryByRole("button")).not.toBeInTheDocument();
  });

  it("코멘트로 이동하면 그 코멘트를 2초 동안 강조하고, 다시 누르면 2초를 새로 센다", async () => {
    mockScrollIntoView();
    renderReport(await finishInterview());
    const found = within(
      await screen.findByRole("region", { name: "핵심 포인트" })
    ).getAllByRole("listitem")[0];
    const comment = screen.getByRole("article", { name: "L23 코멘트" });
    const other = screen.getByRole("article", { name: "L28 코멘트" });
    expect(comment).not.toHaveAttribute("data-highlighted");

    jest.useFakeTimers();
    try {
      // 마우스로 눌러도 초점 표시(focus-visible)와 상관없이 강조가 보여야 한다
      fireEvent.click(
        within(found).getByRole("button", { name: "L23 코멘트로 이동" })
      );
      expect(comment).toHaveAttribute("data-highlighted");
      expect(other).not.toHaveAttribute("data-highlighted");

      act(() => {
        jest.advanceTimersByTime(1500);
      });
      fireEvent.click(
        within(found).getByRole("button", { name: "L23 코멘트로 이동" })
      );
      act(() => {
        jest.advanceTimersByTime(1500);
      });
      expect(comment).toHaveAttribute("data-highlighted");

      act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(comment).not.toHaveAttribute("data-highlighted");
    } finally {
      jest.useRealTimers();
    }
  });

  it("총평 원문과 리뷰 피드백, 꼬리질문별 질문 · 답변 · 등급 · 피드백을 보여 준다", async () => {
    renderReport(await finishInterview());

    const review = within(
      await screen.findByRole("region", { name: "내 총평" })
    );
    expect(review.getByText(EXAMPLE_SUMMARY)).toBeInTheDocument();
    expect(
      review.getByText(/핵심 포인트 3개 중 1개를 찾았어요/)
    ).toBeInTheDocument();

    const items = within(region("꼬리질문")).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    const expected = [
      ["A등급", /근거와 해결 방법을 함께 설명했어요/],
      ["B등급", /문제를 정확히 이해하고 설명했어요/],
      ["C등급", /방향은 맞지만 근거가 짧아요/]
    ] as const;
    items.forEach((item, index) => {
      const [rank, feedback] = expected[index];
      expect(
        within(item).getByText(CODE_REVIEW_PROBLEM.follow_up_questions[index])
      ).toBeInTheDocument();
      expect(within(item).getByText(ANSWERS[index])).toBeInTheDocument();
      expect(within(item).getByText(new RegExp(rank))).toBeInTheDocument();
      expect(within(item).getByText(feedback)).toBeInTheDocument();
    });
  });

  it("총평에서만 지적한 핵심 포인트는 코멘트 이동 대신 안내하고 줄도 강조하지 않으며, 총평이 비어 있으면 안내한다", async () => {
    const interviewId = await finishInterview();
    const { data } = await client.get<CodeReviewReport>(
      `/${interviewId}/report`
    );
    server.use(
      http.get(`${BASE_URL}/:interviewId/report`, () =>
        HttpResponse.json({
          ...data,
          review: { ...data.review, summary: "" },
          core_points: data.core_points.map((point) =>
            point.id === 2
              ? { ...point, is_found: true, matched_comment_ids: [] }
              : point
          )
        })
      )
    );
    renderReport(interviewId);

    const second = within(
      await screen.findByRole("region", { name: "핵심 포인트" })
    ).getAllByRole("listitem")[1];
    expect(second).toHaveTextContent("발견");
    expect(
      within(second).getByText("총평에서 지적했어요.")
    ).toBeInTheDocument();
    expect(within(second).queryByRole("button")).not.toBeInTheDocument();
    expect(missedLines()).toEqual(range(41, 45));
    expect(
      within(region("내 총평")).getByText("총평을 적지 않았어요.")
    ).toBeInTheDocument();
  });

  it("찾은 코멘트의 ID 는 있는데 코멘트를 못 찾으면 총평에서 지적했다고 하지 않고 이동 버튼 없이 범위만 보여 준다", async () => {
    const interviewId = await finishInterview();
    const { data } = await client.get<CodeReviewReport>(
      `/${interviewId}/report`
    );
    server.use(
      http.get(`${BASE_URL}/:interviewId/report`, () =>
        HttpResponse.json({
          ...data,
          core_points: data.core_points.map((point) =>
            point.id === 1 ? { ...point, matched_comment_ids: [999] } : point
          )
        })
      )
    );
    renderReport(interviewId);

    const first = within(
      await screen.findByRole("region", { name: "핵심 포인트" })
    ).getAllByRole("listitem")[0];
    expect(first).toHaveTextContent("발견");
    expect(first).toHaveTextContent("L23");
    expect(
      within(first).queryByText("총평에서 지적했어요.")
    ).not.toBeInTheDocument();
    expect(within(first).queryByRole("button")).not.toBeInTheDocument();
  });

  it("랭킹 점수가 내려가면 마이너스로 보여 준다", async () => {
    const interviewId = await finishInterview();
    const { data } = await client.get<CodeReviewReport>(
      `/${interviewId}/report`
    );
    server.use(
      http.get(`${BASE_URL}/:interviewId/report`, () =>
        HttpResponse.json({
          ...data,
          user_prev_score: 1300,
          user_cur_score: 1280
        })
      )
    );
    renderReport(interviewId);

    expect(await screen.findByText("랭킹 점수 -20점")).toBeInTheDocument();
  });

  it("리포트를 그린 뒤 다시 조회가 실패해도 리포트를 그대로 보여 준다", async () => {
    const interviewId = await finishInterview();
    const { queryClient } = renderReport(interviewId);
    await screen.findByText(
      "핵심 포인트 3개 중 1개 발견, 추가로 유효한 지적 2개"
    );

    // 4xx 는 재시도하지 않아서 실패가 바로 확정된다
    server.use(
      http.get(`${BASE_URL}/:interviewId/report`, () =>
        HttpResponse.json(
          { message: "면접을 찾을 수 없어요." },
          { status: 404 }
        )
      )
    );
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: codeReviewKeys.reportByInterviewId(interviewId)
      });
      // 조회 상태 변화는 다음 매크로태스크에 화면에 반영된다
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(
      queryClient.getQueryState(codeReviewKeys.reportByInterviewId(interviewId))
        ?.status
    ).toBe("error");

    expect(
      screen.getByText("핵심 포인트 3개 중 1개 발견, 추가로 유효한 지적 2개")
    ).toBeInTheDocument();
    expect(
      screen.queryByText("리포트를 불러오지 못했어요.")
    ).not.toBeInTheDocument();
  });

  it("리포트를 한 번 받은 뒤 화면을 다시 열어도 다시 조회하지 않는다", async () => {
    const interviewId = await finishInterview();
    const { data } = await client.get<CodeReviewReport>(
      `/${interviewId}/report`
    );
    const reportRequests = jest.fn();
    server.use(
      http.get(`${BASE_URL}/:interviewId/report`, () => {
        reportRequests();
        return HttpResponse.json(data);
      })
    );
    const first = renderReport(interviewId);
    await screen.findByText(
      "핵심 포인트 3개 중 1개 발견, 추가로 유효한 지적 2개"
    );
    first.unmount();

    renderWithProviders(<CodeReviewReportView interviewId={interviewId} />, {
      queryClient: first.queryClient
    });
    // 다시 조회를 한다면 시작할 시간을 준다
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(
      screen.getByText("핵심 포인트 3개 중 1개 발견, 추가로 유효한 지적 2개")
    ).toBeInTheDocument();
    expect(reportRequests).toHaveBeenCalledTimes(1);
  });

  it("면접이 끝나지 않았으면(409) 서버가 준 message 와 면접실로 돌아가는 링크를 보여 준다", async () => {
    const { interview_id } = await startCodeReviewInterview();
    await submitReview(interview_id, EXAMPLE_COMMENTS, EXAMPLE_SUMMARY);
    renderReport(interview_id);

    expect(
      await screen.findByText("면접이 끝나야 리포트를 볼 수 있어요.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "면접실로 돌아가기" })
    ).toHaveAttribute(
      "href",
      `/interviews/${interview_id}?mode=TEXT&type=CODE_REVIEW`
    );
    expect(
      screen.queryByText("리포트를 불러오지 못했어요.")
    ).not.toBeInTheDocument();
  });

  it("409 에 message 가 없으면 리포트를 만드는 중일 수 있다는 기본 문구를 보여 준다", async () => {
    const { interview_id } = await startCodeReviewInterview();
    server.use(
      http.get(`${BASE_URL}/:interviewId/report`, () =>
        HttpResponse.json(null, { status: 409 })
      )
    );
    renderReport(interview_id);

    expect(
      await screen.findByText(
        "아직 리포트를 만드는 중이거나 면접이 끝나지 않았어요."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "면접실로 돌아가기" })
    ).toBeInTheDocument();
  });

  it("없는 면접처럼 그 밖의 오류는 시스템 설계 리포트와 같은 안내와 면접 메인 링크를 보여 준다", async () => {
    renderReport(999999);

    expect(
      await screen.findByText("리포트를 불러오지 못했어요.")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "면접 메인으로" })).toHaveAttribute(
      "href",
      "/interviews"
    );
  });
});
