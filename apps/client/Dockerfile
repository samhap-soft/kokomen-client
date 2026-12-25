# ✅ 빌드 단계
FROM node:22-alpine AS builder

WORKDIR /app

COPY .yarnrc.yml package.json yarn.lock ./
COPY .yarn .yarn
COPY .pnp.cjs .pnp.cjs
COPY .pnp.loader.mjs .pnp.loader.mjs
COPY tsconfig.base.json tsconfig.base.json

COPY apps apps
COPY packages packages

RUN corepack enable && corepack prepare yarn@4.14.1 --activate
RUN yarn install --immutable

ARG NEXT_PUBLIC_BASE_URL
ARG NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_V2_API_BASE_URL
ARG NEXT_PUBLIC_NOTIFICATION_API_BASE_URL
ARG NEXT_PUBLIC_V3_API_BASE_URL
ARG NEXT_PUBLIC_GRAPHQL_URL
ARG NEXT_PUBLIC_POSTHOG_KEY
ARG NEXT_PUBLIC_POSTHOG_HOST
ARG NEXT_PUBLIC_CDN_BASE_URL
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ARG NEXT_PUBLIC_TOSS_PAYMENTS_CLIENT_KEY
ARG SENTRY_AUTH_TOKEN
ARG NODE_ENV
# dev 배포에서만 "true". 시스템 설계 면접 API 가 있는 환경에서만 면접 유형을 연다
ARG NEXT_PUBLIC_SYSTEM_DESIGN_ENABLED
# "enabled" 이면 코드 리뷰 면접 MSW 목만 켜고, 시스템 설계는 실제 API 를 쓴다. 지금은 어느 배포에도 넣지 않는다
ARG NEXT_PUBLIC_CODE_REVIEW_MOCK
# "true" 이면 코드 리뷰 면접 유형을 연다. 면접 메인의 노출 여부는 이 값으로 제어한다. 지금은 어느 배포에도 넣지 않아서 "준비 중"으로 막혀 있다
ARG NEXT_PUBLIC_CODE_REVIEW_ENABLED

RUN yarn workspace @kokomen/client build


# ✅ 실행(런타임) 단계
FROM node:22-alpine AS runner

WORKDIR /app
RUN corepack enable && corepack prepare yarn@4.14.1 --activate

# ✅ Yarn PnP 환경 그대로 가져오기
COPY --from=builder /app/.yarn .yarn
COPY --from=builder /app/.pnp.cjs .pnp.cjs
COPY --from=builder /app/.pnp.loader.mjs .pnp.loader.mjs
COPY --from=builder /app/yarn.lock yarn.lock
COPY --from=builder /app/package.json package.json

# ✅ monorepo workspace도 가져와야 PnP dependency graph 유지됨
COPY --from=builder /app/apps apps
COPY --from=builder /app/packages packages

EXPOSE 3000

# ✅ Next.js 일반 실행
CMD ["yarn", "workspace", "@kokomen/client", "start"]
