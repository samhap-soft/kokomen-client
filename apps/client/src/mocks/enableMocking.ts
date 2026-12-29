/**
 * MSW 브라우저 목은 두 환경 변수 중 하나가 "enabled" 일 때만 켠다.
 * - NEXT_PUBLIC_API_MOCKING: 개발 서버(yarn dev:mock). 시스템 설계와 코드 리뷰 목을 모두 등록한다.
 * - NEXT_PUBLIC_CODE_REVIEW_MOCK: 지금은 어느 배포에도 넣지 않는다. 켜면 코드 리뷰 목만 등록하고, 시스템 설계는 실제 API 로 보낸다.
 *
 * 이 값들은 빌드할 때 문자열로 박힌다. import() 를 그 비교식 if 블록 안에 둬야
 * webpack 이 운영 빌드에서 목 코드 청크를 아예 만들지 않는다.
 * 목이 준비되기 전에 나간 요청은 실제 서버로 가 버리므로, 목 대상 API 는 요청 전에 이 함수를 기다린다.
 */
let mockingPromise: Promise<void> | null = null;

export const isApiMockingEnabled = (): boolean =>
  (process.env.NEXT_PUBLIC_API_MOCKING === "enabled" ||
    process.env.NEXT_PUBLIC_CODE_REVIEW_MOCK === "enabled") &&
  typeof window !== "undefined";

/**
 * 시스템 설계 목은 NEXT_PUBLIC_API_MOCKING 일 때만 등록된다.
 * 그래서 시스템 설계 API 는 이 값이 true 일 때만 워커를 기다린다.
 * 코드 리뷰 목만 켠 빌드에서는 워커 시작 여부와 무관하게 실제 API 로 바로 요청한다.
 */
export const isSystemDesignMockingEnabled = (): boolean =>
  process.env.NEXT_PUBLIC_API_MOCKING === "enabled" &&
  typeof window !== "undefined";

export const enableMocking = (): Promise<void> => {
  if (
    process.env.NEXT_PUBLIC_API_MOCKING === "enabled" ||
    process.env.NEXT_PUBLIC_CODE_REVIEW_MOCK === "enabled"
  ) {
    if (typeof window === "undefined") return Promise.resolve();
    mockingPromise ??= import("@/mocks/browser")
      .then(({ createWorker }) => createWorker())
      .then((worker) =>
        worker.start({ onUnhandledRequest: "bypass", quiet: true })
      )
      .then(() => undefined);
    return mockingPromise;
  }
  return Promise.resolve();
};
