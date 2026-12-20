import type { RequestHandler } from "msw";
import { codeReviewHandlers } from "@/mocks/handlers/codeReview";

/**
 * 브라우저 목에 등록할 핸들러를 고른다. 코드 리뷰 핸들러는 항상 등록한다.
 * 시스템 설계 핸들러는 NEXT_PUBLIC_API_MOCKING=enabled 일 때만 등록한다. dev 배포는 실제 시스템 설계 API 를 쓰기 때문이다.
 *
 * 시스템 설계 핸들러는 그 비교식 if 블록 안에서 import() 해야,
 * 코드 리뷰 목만 켠 빌드에 시스템 설계 목 코드가 들어가지 않는다.
 * msw/browser 를 불러오지 않는 별도 파일이라서 jest 에서도 이 선택을 그대로 검증할 수 있다.
 */
export const getBrowserHandlers = async (): Promise<RequestHandler[]> => {
  const handlers: RequestHandler[] = [];
  if (process.env.NEXT_PUBLIC_API_MOCKING === "enabled") {
    const { systemDesignHandlers } = await import(
      "@/mocks/handlers/systemDesign"
    );
    handlers.push(...systemDesignHandlers);
  }
  handlers.push(...codeReviewHandlers);
  return handlers;
};
