/**
 * 코드 리뷰 탭은 목 모드에서만 열리고, 노출 여부는 모듈을 읽을 때 정해진다.
 * 실행 환경 변수와 상관없이 닫힌 상태를 확인하도록 고정한다.
 * 열린 상태는 interviewKindSelection.test.tsx 에서 확인한다.
 * jest.mock 은 "@/" 별칭을 풀지 못해서 상대 경로로 적는다.
 */
jest.mock("../src/domains/codeReview/constants", () => ({
  ...jest.requireActual("../src/domains/codeReview/constants"),
  IS_CODE_REVIEW_AVAILABLE: false
}));

import "@testing-library/jest-dom";
import InterviewMainPage from "@/pages/interviews";
import { renderWithProviders } from "@/utils/test-utils";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { server } from "@/mocks";
import { delay, http, HttpResponse } from "msw";
import { CamelCasedProperties, Rank } from "@kokomen/types";

const mockRankList: CamelCasedProperties<Rank>[] = [
  {
    id: 1,
    nickname: "test1",
    score: 100,
    finishedInterviewCount: 10
  },
  {
    id: 2,
    nickname: "test2",
    score: 99,
    finishedInterviewCount: 10
  },
  {
    id: 3,
    nickname: "test3",
    score: 98,
    finishedInterviewCount: 10
  },
  {
    id: 4,
    nickname: "test4",
    score: 97,
    finishedInterviewCount: 10
  }
];

describe("면접 메인 페이지 렌더링 테스트", () => {
  it("면접 메인 페이지가 정상적으로 렌더링 되는지 테스트", () => {
    server.use(
      http.get(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/members/ranking`,
        async () => {
          return HttpResponse.json(mockRankList, { status: 200 });
        }
      )
    );
    renderWithProviders(
      <InterviewMainPage
        rankList={mockRankList}
        categories={[
          {
            key: "test",
            title: "test",
            description: "test",
            image_url: "https://test.com/test.png"
          }
        ]}
        userInfo={null}
      />
    );

    expect(screen.getByText("랜덤 질문으로 시작하기")).toBeInTheDocument();
  });
});

describe("면접 메인 페이지 버튼 테스트", () => {
  it("면접 시작 버튼이 활성화되어 있는지 테스트", async () => {
    renderWithProviders(
      <InterviewMainPage
        rankList={mockRankList}
        categories={[
          {
            key: "test",
            title: "test",
            description: "test",
            image_url: "https://test.com/test.png"
          }
        ]}
        userInfo={null}
      />
    );
    const plusButton = screen.getByRole("button", { name: "문제 수 늘리기" });
    expect(plusButton).toBeEnabled();

    fireEvent.click(plusButton);

    expect(screen.getByTestId("question-count")).toHaveTextContent("4");

    fireEvent.click(plusButton);

    expect(screen.getByTestId("question-count")).toHaveTextContent("5");

    fireEvent.click(plusButton);

    expect(screen.getByTestId("question-count")).toHaveTextContent("6");

    const minusButton = screen.getByRole("button", { name: "문제 수 줄이기" });

    expect(minusButton).toBeEnabled();

    fireEvent.click(minusButton);

    expect(screen.getByTestId("question-count")).toHaveTextContent("5");

    fireEvent.click(minusButton);

    expect(screen.getByTestId("question-count")).toHaveTextContent("4");

    fireEvent.click(minusButton);

    expect(screen.getByTestId("question-count")).toHaveTextContent("3");

    //최소 문제 개수 제한 테스트
    fireEvent.click(minusButton);

    expect(screen.getByTestId("question-count")).toHaveTextContent("3");

    fireEvent.click(minusButton);

    expect(screen.getByTestId("question-count")).toHaveTextContent("3");
  });
});

describe("면접 메인 페이지 API 테스트", () => {
  beforeEach(() => {
    // 각 테스트 전에 mock 함수들을 초기화
    jest.clearAllMocks();
    server.use(
      http.get(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/members/ranking`,
        async () => {
          return HttpResponse.json(mockRankList, { status: 200 });
        }
      )
    );
  });

  it("면접 메인 페이지에서 면접 시작 버튼을 클릭하면 면접 페이지로 이동한다.", async () => {
    server.use(
      http.post(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/interviews`,
        async () => {
          await delay(100);
          return HttpResponse.json({
            interview_id: 1,
            question_id: 1,
            root_question: "test"
          });
        }
      )
    );

    renderWithProviders(
      <InterviewMainPage
        categories={[
          {
            key: "test",
            title: "test",
            description: "test",
            image_url: "https://test.com/test.png"
          }
        ]}
        rankList={mockRankList}
        userInfo={null}
      />
    );

    const startButton = screen.getByRole("button", {
      name: "랜덤 질문으로 시작하기"
    });

    expect(startButton).toBeEnabled();

    fireEvent.click(startButton);

    // 로딩 상태 확인
    await waitFor(() => {
      expect(screen.getByText("면접 시작하기")).toBeInTheDocument();
    });
  });

  it("면접 생성 실패 시 에러 처리가 올바르게 동작한다.", async () => {
    server.use(
      http.post(`${process.env.NEXT_PUBLIC_API_BASE_URL}/interviews`, () => {
        return HttpResponse.json(
          { message: "면접 생성에 실패했습니다." },
          { status: 400 }
        );
      })
    );

    renderWithProviders(
      <InterviewMainPage
        rankList={mockRankList}
        categories={[
          {
            key: "test",
            title: "test",
            description: "test",
            image_url: "https://test.com/test.png"
          }
        ]}
        userInfo={null}
      />
    );

    const startButton = screen.getByRole("button", {
      name: "랜덤 질문으로 시작하기"
    });

    fireEvent.click(startButton);

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "시작하기(토큰 3개 소모)"
        })
      ).toBeInTheDocument();
    });

    const startButton2 = screen.getByRole("button", {
      name: "시작하기(토큰 3개 소모)"
    });

    fireEvent.click(startButton2);

    await waitFor(
      () => {
        expect(screen.getByText("면접 생성 실패")).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });
});

describe("면접 유형 탭 (목 모드가 아닐 때)", () => {
  it("코드 리뷰 탭이 막혀 있어서 눌러도 기본 면접 화면이 그대로 남는다", () => {
    renderWithProviders(
      <InterviewMainPage
        rankList={mockRankList}
        categories={[
          {
            key: "test",
            title: "test",
            description: "test",
            image_url: "https://test.com/test.png"
          }
        ]}
        userInfo={null}
      />
    );

    const codeReviewTab = screen.getByRole("tab", { name: "코드 리뷰" });
    expect(codeReviewTab).toBeDisabled();

    fireEvent.click(codeReviewTab);

    expect(codeReviewTab).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tab", { name: "기본" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(
      screen.getByRole("button", { name: "랜덤 질문으로 시작하기" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "코드 리뷰 면접 시작하기" })
    ).not.toBeInTheDocument();
  });
});
