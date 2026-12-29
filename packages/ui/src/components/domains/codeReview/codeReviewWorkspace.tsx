import { JSX, ReactNode } from "react";

export interface CodeReviewWorkspaceProps {
  /** PR 제목과 설명을 보여 준다 */
  header: ReactNode;
  /** 코드 뷰어를 놓는다 */
  viewer: ReactNode;
  /** 총평과 평가 결과를 보여 주는 패널이다 */
  sidePanel: ReactNode;
}

/**
 * 코드 리뷰 면접의 작업 영역이며, 면접실 레이아웃의 stage 변형 안에 들어간다.
 *
 * lg 이상: 왼쪽에 PR 정보와 코드, 오른쪽 380px 에 총평과 평가 결과를 둔다. 두 열이 따로 스크롤된다.
 * md~lg: 위에서 아래로 PR 정보, 코드, 총평 패널을 쌓는다.
 * md 미만: 코드에 줄마다 코멘트를 달기 어려워 코드는 숨기고 안내만 보여 준다.
 */
export function CodeReviewWorkspace({
  header,
  viewer,
  sidePanel
}: CodeReviewWorkspaceProps): JSX.Element {
  return (
    <div className="flex flex-1 flex-col gap-3 lg:min-h-0 lg:flex-row lg:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-3 lg:min-h-0 lg:overflow-y-auto">
        {header}
        <div className="hidden md:block">{viewer}</div>
        <p className="rounded-xl bg-bg-base p-4 text-sm text-text-secondary md:hidden">
          코드에 코멘트를 다는 일은 화면이 넓은 태블릿이나 PC에서 할 수 있어요.
          지금은 총평만 작성할 수 있어요.
        </p>
      </div>
      <div className="flex shrink-0 flex-col gap-3 lg:min-h-0 lg:w-[380px] lg:overflow-y-auto">
        {sidePanel}
      </div>
    </div>
  );
}
