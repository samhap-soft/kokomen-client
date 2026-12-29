/* eslint-disable @typescript-eslint/typedef */
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { server } from "@/mocks";
import { getBrowserHandlers } from "@/mocks/browserHandlers";
import { startCodeReviewInterview } from "@/domains/codeReview/api";
import { startSystemDesignInterview } from "@/domains/systemDesign/api";
import { http, HttpResponse } from "msw";

const ORIGINAL_API_MOCKING = process.env.NEXT_PUBLIC_API_MOCKING;
const ORIGINAL_CODE_REVIEW_MOCK = process.env.NEXT_PUBLIC_CODE_REVIEW_MOCK;

/** 브라우저 워커가 고른 핸들러만 응답하고, 나머지 요청은 404 로 막아 실제 서버로 나가지 않게 한다 */
const useBrowserHandlers = async () => {
  server.use(
    ...(await getBrowserHandlers()),
    http.all("*", () =>
      HttpResponse.json({ message: "목이 없는 요청" }, { status: 404 })
    )
  );
};

describe("브라우저 목 핸들러", () => {
  afterEach(() => {
    process.env.NEXT_PUBLIC_API_MOCKING = ORIGINAL_API_MOCKING;
    process.env.NEXT_PUBLIC_CODE_REVIEW_MOCK = ORIGINAL_CODE_REVIEW_MOCK;
  });

  it("코드 리뷰 목만 켜면 코드 리뷰 요청에만 응답하고 시스템 설계 요청은 가로채지 않는다", async () => {
    process.env.NEXT_PUBLIC_API_MOCKING = "";
    process.env.NEXT_PUBLIC_CODE_REVIEW_MOCK = "enabled";
    await useBrowserHandlers();

    await expect(startCodeReviewInterview()).resolves.toEqual({
      interview_id: expect.any(Number)
    });
    await expect(startSystemDesignInterview()).rejects.toMatchObject({
      response: { status: 404 }
    });
  });

  it("전체 목을 켜면 코드 리뷰와 시스템 설계 요청에 모두 응답한다", async () => {
    process.env.NEXT_PUBLIC_API_MOCKING = "enabled";
    process.env.NEXT_PUBLIC_CODE_REVIEW_MOCK = "";
    await useBrowserHandlers();

    await expect(startCodeReviewInterview()).resolves.toEqual({
      interview_id: expect.any(Number)
    });
    await expect(startSystemDesignInterview()).resolves.toEqual({
      interview_id: expect.any(Number)
    });
  });
});
