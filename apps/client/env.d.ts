declare const process: {
  env: {
    ANALYZE: string;
    NODE_ENV?: string;
    CI: string;
    SENTRY_AUTH_TOKEN: string;
    NEXT_PUBLIC_POSTHOG_KEY: string;
    NEXT_PUBLIC_POSTHOG_HOST: string;
    NEXT_PUBLIC_BASE_URL: string;
    NEXT_PUBLIC_NOTIFICATION_API_BASE_URL: string;
    NEXT_PUBLIC_GRAPHQL_URL: string;
    NEXT_PUBLIC_API_BASE_URL: string;
    NEXT_PUBLIC_V2_API_BASE_URL: string;
    NEXT_PUBLIC_V3_API_BASE_URL: string;
    NEXT_PUBLIC_CDN_BASE_URL: string;
    NEXT_PUBLIC_GOOGLE_CLIENT_ID: string;
    NEXT_PUBLIC_TOSS_PAYMENTS_CLIENT_KEY: string;
    /** "enabled" 이면 개발 서버에서 MSW 브라우저 목을 켠다 (yarn dev:mock) */
    NEXT_PUBLIC_API_MOCKING?: string;
    /** "enabled" 이면 코드 리뷰 면접 목만 켠다. 시스템 설계는 실제 API 를 쓴다. 지금은 어느 배포에도 넣지 않는다 */
    NEXT_PUBLIC_CODE_REVIEW_MOCK?: string;
    /** "true" 이면 코드 리뷰 면접을 연다. 면접 메인의 노출 여부는 이 값으로 제어한다. 지금은 어느 배포에도 넣지 않아서 "준비 중"으로 막혀 있다 */
    NEXT_PUBLIC_CODE_REVIEW_ENABLED?: string;
    /** "true" 이면 시스템 설계 면접을 연다. API 가 있는 dev 배포에서만 켠다 */
    NEXT_PUBLIC_SYSTEM_DESIGN_ENABLED?: string;
  };
};
