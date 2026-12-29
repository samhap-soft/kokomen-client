# 코딩 컨벤션 & 개발 가이드

## 새 기능 추가 시

### 새 도메인 추가

1. `src/domains/{domain}/` 디렉토리 생성
2. 필요에 따라 `api/`, `components/`, `hooks/`, `utils/` 하위 디렉토리 추가
3. 해당 도메인의 query key를 `src/utils/querykeys.ts`에 추가
4. 페이지는 `src/pages/`에 Next.js 라우팅 규칙에 따라 생성

### 새 API 엔드포인트 추가

1. 해당 도메인의 `api/` 디렉토리에 함수 추가
2. 인증이 필요하면 `withCredentials: true` 설정
3. API 버전에 맞는 base URL 사용:
   - 기본: `NEXT_PUBLIC_API_BASE_URL`
   - v2 (폴링 필요): `NEXT_PUBLIC_V2_API_BASE_URL`
   - v3 (최신): `NEXT_PUBLIC_V3_API_BASE_URL`

### 새 페이지 추가

1. `src/pages/` 하위에 파일 생성 (Pages Router)
2. 보호가 필요한 경로는 `src/middleware.ts`의 `PROTECTED_PATHS`에 추가
3. SEO가 필요하면 `src/shared/seo` 컴포넌트 사용
4. 공통 레이아웃은 `src/pages/layout.tsx` 참고

## API 호출 패턴

### 기본 조회

```typescript
import { serverInstance } from "@/api";

export const getSomething = async (): Promise<SomeType> => {
  const { data } = await serverInstance.get("/endpoint", {
    withCredentials: true,
  });
  return data;
};
```

### 폴링이 필요한 비동기 작업

`src/domains/interview/api/interviewAnswer.ts` 패턴 참고:
- 별도 Axios 인스턴스 생성
- interceptor에서 `proceed_state` 확인 후 재요청
- retry 상태는 요청별 Map으로 관리

## React Query 사용

### Query Key 추가

`src/utils/querykeys.ts`에 `QueryKeyFactory` 패턴으로 추가:

```typescript
type NewDomainMethods = {
  byId: (id: number) => QueryKey;
};
const newDomainKeys: QueryKeyFactory<NewDomainMethods> = {
  all: ["newDomain"] as const,
  byId: (id: number): QueryKey => [...newDomainKeys.all, id] as const,
};
```

## 컴포넌트 간 통신

- 동일 도메인 내 느슨한 결합이 필요할 때: EventEmitter 패턴 (`utils/eventEmitter.ts`)
- 전역 상태가 필요할 때: React Context (`domains/{domain}/context/`)
- 서버 상태: React Query

## 환경 변수

`env.d.ts`에 타입 선언 추가 필수. 클라이언트 노출이 필요하면 `NEXT_PUBLIC_` 접두사 사용.

## 테스트

- `__tests__/` 디렉토리에 페이지 단위 테스트
- MSW로 API 모킹 (`src/mocks/`)
- 실행: `yarn test` (jest --runInBand). 로컬에서는 CI 처럼 `NEXT_PUBLIC_API_BASE_URL` 을 줘야 MSW 핸들러 주소가 맞는다

## 로컬 API 목 (MSW 브라우저)

- `yarn dev:mock` 으로 띄우면(`NEXT_PUBLIC_API_MOCKING=enabled`) 시스템 설계와 코드 리뷰 핸들러(`src/mocks/browserHandlers.ts` 가 고른다)만 응답하고 나머지 요청은 실제 서버로 간다.
- `NEXT_PUBLIC_CODE_REVIEW_MOCK=enabled` 만 있으면 코드 리뷰 핸들러만 등록한다. 시스템 설계 핸들러는 `import()` 도 하지 않아서 빌드 결과에도 들어가지 않는다. 두 값이 모두 없으면 워커도, 목 코드 청크도 없다.
- 목 대상 API 는 요청 전에 `enableMocking()` 을 기다린다(예: `domains/systemDesign/api`). 워커가 켜지기 전 요청이 실서버로 새지 않게 하기 위해서다.
- 운영 빌드에는 목 코드가 들어가지 않는다. `next.config.ts` 의 `env.NEXT_PUBLIC_API_MOCKING` 과 `env.NEXT_PUBLIC_CODE_REVIEW_MOCK` 을 빈 문자열로라도 정의해야 webpack 이 `import()` 를 빼낸다. 비교식은 `process.env.NEXT_PUBLIC_X === "enabled"` 형태로 `if` 안에 직접 적어야 한다. 변수에 담아 쓰면 webpack 이 `import()` 를 빼지 못한다.
- 같은 핸들러를 jest 에서 `server.use(...handlers)` 로 다시 쓴다.
- dev 배포(`deploy-dev.yml`)는 `NEXT_PUBLIC_API_MOCKING` 을 켜지 않고 실제 dev API 를 쓴다. 시스템 설계 면접은 `NEXT_PUBLIC_SYSTEM_DESIGN_ENABLED=true` 로만 열고, 실제 API 로 요청한다. 운영 배포(`deploy.yml`)에는 넣지 않으므로 운영에서는 시스템 설계 탭이 "준비 중"으로 막힌다(`IS_SYSTEM_DESIGN_AVAILABLE`).
- 코드 리뷰 면접(`/interviews/code-review`)은 백엔드가 없어서 목만 응답한다. `NEXT_PUBLIC_CODE_REVIEW_MOCK=enabled` 를 넣으면 코드 리뷰 목만 켜지고 시스템 설계는 위처럼 실제 API 를 유지한다. 지금은 어느 배포에도 이 값을 넣지 않는다. 면접 메인의 "코드 리뷰" 탭을 여는 조건은 목과 따로 둔다. `IS_CODE_REVIEW_AVAILABLE` 은 `NEXT_PUBLIC_CODE_REVIEW_ENABLED=true` 인 빌드나 `NEXT_PUBLIC_API_MOCKING` 이 켜진 개발 서버(`yarn dev:mock`)에서만 true 이다. 지금은 어느 배포에도 `NEXT_PUBLIC_CODE_REVIEW_ENABLED` 를 넣지 않아서, dev 배포와 운영 배포 모두 "준비 중"으로 막힌다. 다시 열 때는 `deploy-dev.yml` 의 build-args 에 `NEXT_PUBLIC_CODE_REVIEW_ENABLED=true` 를 넣고, 백엔드가 없으면 `NEXT_PUBLIC_CODE_REVIEW_MOCK=enabled` 도 함께 넣는다.

## 빌드 & 배포

- `yarn build` → Next.js 빌드 (ESLint/TypeScript 에러 무시 설정됨)
- Docker 이미지: `Dockerfile` (멀티스테이지)
- Blue-Green 배포: `/scripts/blue-green-deploy.sh`
- ATS(Apache Traffic Server)가 리버스 프록시로 트래픽 라우팅
