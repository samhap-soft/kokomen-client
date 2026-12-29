import { setupWorker } from "msw/browser";
import { getBrowserHandlers } from "@/mocks/browserHandlers";

/**
 * 개발용 브라우저 목. 백엔드가 아직 없는 API만 가로챈다.
 * 다른 요청은 그대로 실제 서버로 보낸다(onUnhandledRequest: "bypass").
 * 어떤 API 를 가로챌지는 getBrowserHandlers 가 환경 변수로 정한다.
 */
export const createWorker = async (): Promise<
  ReturnType<typeof setupWorker>
> => setupWorker(...(await getBrowserHandlers()));
