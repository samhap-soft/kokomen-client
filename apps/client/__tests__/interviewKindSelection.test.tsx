/* eslint-disable @typescript-eslint/typedef */
/* eslint-disable @typescript-eslint/explicit-function-return-type */
/**
 * 두 면접 유형은 목 모드(코드 리뷰) 또는 배포 환경 변수(시스템 설계)로 열린다.
 * 노출 여부는 모듈을 읽을 때 정해지므로, 열린 상태를 이 파일 전체에 고정해서 확인한다.
 * 닫힌 상태는 interviewMainPage.test.tsx 에서 확인한다.
 * jest.mock 은 "@/" 별칭을 풀지 못해서 상대 경로로 적는다.
 */
jest.mock("../src/domains/codeReview/constants", () => ({
  ...jest.requireActual("../src/domains/codeReview/constants"),
  IS_CODE_REVIEW_AVAILABLE: true
}));
jest.mock("../src/domains/systemDesign/constants", () => ({
  ...jest.requireActual("../src/domains/systemDesign/constants"),
  IS_SYSTEM_DESIGN_AVAILABLE: true
}));

import "@testing-library/jest-dom";
import InterviewMainPage from "@/pages/interviews";
import { renderWithProviders } from "@/utils/test-utils";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { server } from "@/mocks";
import {
  codeReviewHandlers,
  resetCodeReviewMock
} from "@/mocks/handlers/codeReview";
import { http, HttpResponse } from "msw";
import { mockPush } from "jest.setup";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;

const renderMainPage = () =>
  renderWithProviders(
    <InterviewMainPage
      rankList={[]}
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

const selectKind = (name: string) =>
  fireEvent.click(screen.getByRole("tab", { name }));

beforeEach(() => {
  jest.clearAllMocks();
});

describe("면접 메인의 코드 리뷰 면접 (목 모드)", () => {
  beforeEach(() => {
    resetCodeReviewMock();
    server.use(...codeReviewHandlers);
  });

  it("탭을 누르면 분야와 문제 수 선택 대신 진행 방식 소개가 나온다", () => {
    renderMainPage();
    expect(screen.getByRole("tab", { name: "코드 리뷰" })).toBeEnabled();

    selectKind("코드 리뷰");

    expect(screen.getByRole("tab", { name: "코드 리뷰" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(
      screen.getByRole("heading", { name: "코드 리뷰", level: 1 })
    ).toBeInTheDocument();
    expect(screen.getByText(/동료가 새 파일을 추가한 PR/)).toBeInTheDocument();
    expect(screen.getByText("리뷰 작성")).toBeInTheDocument();
    expect(screen.getByText("꼬리질문")).toBeInTheDocument();
    expect(screen.getByText("리포트")).toBeInTheDocument();
    expect(screen.getByText("답변은 텍스트로만 받아요.")).toBeInTheDocument();
    expect(screen.getByText(/PC에서 하는 것을 권장/)).toBeInTheDocument();

    expect(screen.queryByTestId("question-count")).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "음성" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "면접 분야" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "질문 직접 고르기" })
    ).not.toBeInTheDocument();
    expect(screen.getByText("최대 4개 (리뷰와 답변 제출 수만큼)")).toBeInTheDocument();
  });

  it("시작 모달이 토큰 차감 기준과 질문 수를 안내하고, 시작하면 코드 리뷰 면접실로 이동한다", async () => {
    server.use(
      http.post(`${API_BASE_URL}/interviews/code-review`, () =>
        HttpResponse.json({ interview_id: 42 }, { status: 201 })
      )
    );
    renderMainPage();
    selectKind("코드 리뷰");

    fireEvent.click(
      screen.getByRole("button", { name: "코드 리뷰 면접 시작하기" })
    );

    expect(
      await screen.findByText("코드 리뷰 면접을 시작하시겠습니까?")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /최대 토큰 4개, 리뷰 제출과 답변 제출 때마다 1개씩 차감됩니다/
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/텍스트로만 진행됩니다/)).toBeInTheDocument();
    expect(screen.getByText(/총 4개의 질문이 진행됩니다/)).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: "시작하기(토큰 최대 4개)" })
    );

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(
        "/interviews/42?mode=TEXT&type=CODE_REVIEW"
      )
    );
  });

  it("면접 생성에 실패하면 오류를 안내하고 이동하지 않는다", async () => {
    server.use(
      http.post(`${API_BASE_URL}/interviews/code-review`, () =>
        HttpResponse.json(
          { message: "토큰이 부족합니다." },
          { status: 400 }
        )
      )
    );
    renderMainPage();
    selectKind("코드 리뷰");
    fireEvent.click(
      screen.getByRole("button", { name: "코드 리뷰 면접 시작하기" })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "시작하기(토큰 최대 4개)" })
    );

    expect(await screen.findByText("면접 생성 실패")).toBeInTheDocument();
    expect(screen.getByText("토큰이 부족합니다.")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("목 서버가 응답한 면접 id 로 면접실 주소를 만든다", async () => {
    renderMainPage();
    selectKind("코드 리뷰");
    fireEvent.click(
      screen.getByRole("button", { name: "코드 리뷰 면접 시작하기" })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "시작하기(토큰 최대 4개)" })
    );

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(
        expect.stringMatching(/^\/interviews\/\d+\?mode=TEXT&type=CODE_REVIEW$/)
      )
    );
  });
});

describe("면접 메인의 기본 면접에서 직접 고른 질문", () => {
  const PICKED_QUESTION = {
    id: 9,
    content: "예전에 고른 질문",
    question_type: "GENERAL",
    title: null
  };
  const customRequestBodies: unknown[] = [];
  const randomRequestBodies: unknown[] = [];

  beforeEach(() => {
    customRequestBodies.length = 0;
    randomRequestBodies.length = 0;
    server.use(
      http.get("*/interview/questions", () =>
        HttpResponse.json([PICKED_QUESTION])
      ),
      http.post("*/interview/custom", async ({ request }) => {
        customRequestBodies.push(await request.json());
        return HttpResponse.json({ interview_id: 11 });
      }),
      http.post(`${API_BASE_URL}/interviews`, async ({ request }) => {
        randomRequestBodies.push(await request.json());
        return HttpResponse.json({
          interview_id: 12,
          question_id: 1,
          root_question: "랜덤 질문"
        });
      })
    );
  });

  const pickQuestionThenCloseList = async () => {
    fireEvent.click(screen.getByRole("button", { name: "질문 직접 고르기" }));
    fireEvent.click(
      await screen.findByRole("button", { name: /예전에 고른 질문/ })
    );
    const listHeader = screen.getByRole("heading", { name: "문제 목록" })
      .parentElement as HTMLElement;
    fireEvent.click(within(listHeader).getByRole("button"));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "문제 목록" })
      ).not.toBeInTheDocument()
    );
  };

  const openStartModal = () =>
    fireEvent.click(
      screen.getByRole("button", { name: "랜덤 질문으로 시작하기" })
    );

  const confirmStart = async () =>
    fireEvent.click(
      await screen.findByRole("button", { name: "시작하기(토큰 3개 소모)" })
    );

  it("질문을 고르고 곧바로 시작하면 고른 질문으로 면접을 만든다", async () => {
    renderMainPage();
    await pickQuestionThenCloseList();

    openStartModal();
    await confirmStart();

    await waitFor(() => expect(customRequestBodies).toHaveLength(1));
    expect(customRequestBodies[0]).toMatchObject({ rootQuestionId: 9 });
    expect(randomRequestBodies).toHaveLength(0);
  });

  it("시작 모달을 닫았다가 다시 시작해도 고른 질문이 남아 있다", async () => {
    renderMainPage();
    await pickQuestionThenCloseList();
    openStartModal();
    fireEvent.click(await screen.findByRole("button", { name: "취소" }));

    openStartModal();
    await confirmStart();

    await waitFor(() => expect(customRequestBodies).toHaveLength(1));
    expect(customRequestBodies[0]).toMatchObject({ rootQuestionId: 9 });
  });

  it("다른 면접 유형 탭을 다녀오면 고른 질문이 지워져 랜덤 질문으로 시작한다", async () => {
    renderMainPage();
    await pickQuestionThenCloseList();
    openStartModal();
    fireEvent.click(await screen.findByRole("button", { name: "취소" }));

    selectKind("시스템 설계");
    selectKind("기본");
    openStartModal();
    await confirmStart();

    await waitFor(() => expect(randomRequestBodies).toHaveLength(1));
    expect(customRequestBodies).toHaveLength(0);
  });

  it("이미 선택된 기본 탭을 다시 눌러도 고른 질문은 그대로다", async () => {
    renderMainPage();
    await pickQuestionThenCloseList();

    selectKind("기본");
    openStartModal();
    await confirmStart();

    await waitFor(() => expect(customRequestBodies).toHaveLength(1));
    expect(randomRequestBodies).toHaveLength(0);
  });
});

describe("면접 메인의 시스템 설계 면접", () => {
  it("탭을 누르면 소개가 나오고, 시작하면 시스템 설계 면접실로 이동한다", async () => {
    server.use(
      http.post(`${API_BASE_URL}/interviews/system-design`, () =>
        HttpResponse.json({ interview_id: 7 }, { status: 201 })
      )
    );
    renderMainPage();

    selectKind("시스템 설계");

    expect(screen.getByText("요구사항 확인")).toBeInTheDocument();
    expect(screen.getByText("개략 설계")).toBeInTheDocument();
    expect(
      screen.getByText("시스템 설계 면접은 텍스트로만 진행돼요.")
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "시스템 설계 면접 시작하기" })
    );

    expect(
      await screen.findByText("시스템 설계 면접을 시작하시겠습니까?")
    ).toBeInTheDocument();
    expect(screen.getByText(/답변은 최대 6개이고/)).toBeInTheDocument();
    expect(
      screen.getByText(/요구사항 단계의 역질문도 1개당 토큰 1개가 차감됩니다\(최대 5개\)/)
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "시작하기(토큰 최대 11개)" })
    );

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith({
        pathname: "/interviews/7",
        search: "mode=TEXT&type=SYSTEM_DESIGN"
      })
    );
  });
});

describe("면접 메인의 코드 리뷰와 시스템 설계 면접 생성 실패 안내", () => {
  const FALLBACK_DESCRIPTION = "잠시 후 다시 시도해주세요.";
  const KINDS = [
    {
      tab: "코드 리뷰",
      path: "/interviews/code-review",
      openButton: "코드 리뷰 면접 시작하기",
      confirmButton: "시작하기(토큰 최대 4개)"
    },
    {
      tab: "시스템 설계",
      path: "/interviews/system-design",
      openButton: "시스템 설계 면접 시작하기",
      confirmButton: "시작하기(토큰 최대 11개)"
    }
  ];
  const FAILURES = [
    {
      name: "서버가 message 를 주면 그대로 보여준다",
      respond: () =>
        HttpResponse.json({ message: "토큰이 부족합니다." }, { status: 400 }),
      description: "토큰이 부족합니다."
    },
    {
      name: "message 가 없는 오류 응답이면 기본 문구를 보여준다",
      respond: () => HttpResponse.json({}, { status: 500 }),
      description: FALLBACK_DESCRIPTION
    },
    {
      name: "네트워크 오류로 응답이 없으면 기본 문구를 보여준다",
      respond: () => HttpResponse.error(),
      description: FALLBACK_DESCRIPTION
    }
  ];

  describe.each(KINDS)("$tab", ({ tab, path, openButton, confirmButton }) => {
    it.each(FAILURES)("$name", async ({ respond, description }) => {
      server.use(http.post(`${API_BASE_URL}${path}`, respond));
      renderMainPage();
      selectKind(tab);
      fireEvent.click(screen.getByRole("button", { name: openButton }));
      fireEvent.click(
        await screen.findByRole("button", { name: confirmButton })
      );

      expect(await screen.findByText("면접 생성 실패")).toBeInTheDocument();
      expect(screen.getByText(description)).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });
  });
});
