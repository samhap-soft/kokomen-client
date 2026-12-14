import type { Meta, StoryObj } from "@storybook/react";
import { fn } from "@storybook/test";
import type { LineRange } from "@kokomen/types";
import { JSX, useState } from "react";
import { Badge } from "../../badge";
import { CameraIcon, SettingIcon } from "../../icon";
import { Button } from "../../button";
import { CurrentQuestion } from "../interviews/room/currentQuestion";
import { InterviewControlBar } from "../interviews/room/interviewControlBar";
import { InterviewRoomHeader } from "../interviews/room/interviewRoomHeader";
import { InterviewRoomLayout } from "../interviews/room/interviewRoomLayout";
import { VideoTile } from "../interviews/room/videoTile";
import {
  StoryInterviewerPanel,
  StoryInterviewerTile,
  useStoryInterviewer
} from "../interviews/room/storyInterviewers";
import { CodeReviewViewer } from "./codeReviewViewer";
import { CodeReviewWorkspace } from "./codeReviewWorkspace";
import { PullRequestHeader } from "./pullRequestHeader";
import type { ViewerComment } from "./reviewCommentItem";
import { ReviewSidePanel, ReviewPanelStatus } from "./reviewSidePanel";

const meta: Meta<typeof CodeReviewViewer> = {
  title: "Domains/CodeReview",
  component: CodeReviewViewer,
  parameters: { layout: "fullscreen" }
};
export default meta;
type Story = StoryObj<typeof CodeReviewViewer>;

const SAMPLE_CODE: string = `public Order createOrder(Long memberId, List<OrderItemRequest> items, Long couponId) {
    List<OrderItem> orderItems = new ArrayList<>();
    int totalPrice = 0;

    for (OrderItemRequest item : items) {
        Product product = productRepository.findById(item.getProductId()).get();

        if (product.getStock() < item.getQuantity()) {
            throw new IllegalStateException("재고가 부족합니다.");
        }
        product.setStock(product.getStock() - item.getQuantity());
        productRepository.save(product);

        totalPrice += product.getPrice() * item.getQuantity();
    }

    Order order = new Order(memberId, orderItems, totalPrice);
    try {
        return orderRepository.save(order);
    } catch (Exception e) {
        e.printStackTrace();
        return null;
    }
}`;
const SAMPLE_LINES: string[] = SAMPLE_CODE.split("\n");

const SAMPLE_DESCRIPTION: string = `회원이 여러 상품을 한 번에 주문하는 기능을 추가했습니다.

요구사항
- 재고보다 많이 주문할 수 없습니다.
- 주문 저장 중 문제가 생기면 재고는 주문 전 상태로 돌아가야 합니다.`;

const SAMPLE_COMMENTS: ViewerComment[] = [
  {
    id: 1,
    start_line: 6,
    end_line: 6,
    body: "상품이 없으면 `NoSuchElementException` 이 그대로 올라가요. 요구사항의 안내 문구가 필요해 보입니다."
  },
  {
    id: 2,
    start_line: 11,
    end_line: 12,
    body: "재고 차감이 저장되고 나서 주문 저장이 실패하면 재고만 줄어든 채로 남아요."
  },
  {
    id: 3,
    start_line: 17,
    end_line: 22,
    body: "예외를 삼키고 `null` 을 돌려줘서 호출한 쪽이 실패를 알 수 없어요.\n\n```java\nthrow new OrderFailedException(e);\n```"
  }
];

function InteractiveViewer({
  initialComments,
  readOnly = false
}: {
  initialComments: ViewerComment[];
  readOnly?: boolean;
}): JSX.Element {
  const [comments, setComments] = useState<ViewerComment[]>(initialComments);
  return (
    <div className="mx-auto max-w-4xl bg-bg-layout p-4">
      <CodeReviewViewer
        fileName="OrderService.java"
        lines={SAMPLE_LINES}
        comments={comments}
        readOnly={readOnly}
        maxCommentLength={1000}
        onAddComment={(comment: LineRange & { body: string }) =>
          setComments((prev) => [
            ...prev,
            { ...comment, id: Math.max(0, ...prev.map(({ id }) => id)) + 1 }
          ])
        }
        onUpdateComment={(id, body) =>
          setComments((prev) =>
            prev.map((comment) =>
              comment.id === id ? { ...comment, body } : comment
            )
          )
        }
        onDeleteComment={(id) =>
          setComments((prev) => prev.filter((comment) => comment.id !== id))
        }
      />
    </div>
  );
}

/** 줄 번호를 누르거나 Shift+클릭, 드래그로 범위를 골라 코멘트를 달아 볼 수 있다 */
export const Viewer: Story = {
  render: () => <InteractiveViewer initialComments={[]} />
};

export const ViewerWithComments: Story = {
  render: () => <InteractiveViewer initialComments={SAMPLE_COMMENTS} />
};

/** 제출한 뒤에는 코드와 코멘트만 보인다 */
export const ViewerReadOnly: Story = {
  render: () => <InteractiveViewer initialComments={SAMPLE_COMMENTS} readOnly />
};

export const Header: StoryObj<typeof PullRequestHeader> = {
  render: () => (
    <div className="mx-auto max-w-4xl bg-bg-layout p-4">
      <PullRequestHeader
        title="주문 생성 API 추가"
        description={SAMPLE_DESCRIPTION}
        fileName="OrderService.java"
        language="JAVA"
      />
    </div>
  )
};

function PanelPreview({ status }: { status: ReviewPanelStatus }): JSX.Element {
  const [summary, setSummary] = useState<string>(
    status.kind === "WRITING"
      ? ""
      : "재고 차감과 주문 저장이 한 트랜잭션이 아니에요."
  );
  return (
    <div className="w-[380px] bg-bg-layout p-4">
      <ReviewSidePanel
        commentCount={3}
        maxCommentCount={30}
        summary={summary}
        maxSummaryLength={2000}
        onSummaryChange={setSummary}
        draftStatus={status.kind === "WRITING" ? "초안 자동 저장됨" : undefined}
        status={status}
      />
    </div>
  );
}

export const PanelWriting: StoryObj<typeof ReviewSidePanel> = {
  render: () => <PanelPreview status={{ kind: "WRITING" }} />
};

export const PanelEvaluating: StoryObj<typeof ReviewSidePanel> = {
  render: () => <PanelPreview status={{ kind: "EVALUATING" }} />
};

export const PanelFailed: StoryObj<typeof ReviewSidePanel> = {
  render: () => (
    <PanelPreview
      status={{
        kind: "FAILED",
        message: "평가에 실패했어요. 같은 리뷰를 다시 제출해 주세요.",
        actionLabel: "다시 제출하기",
        onAction: fn()
      }}
    />
  )
};

export const PanelResult: StoryObj<typeof ReviewSidePanel> = {
  render: () => (
    <PanelPreview
      status={{
        kind: "RESULT",
        rank: <Badge type="success">리뷰 등급 B</Badge>,
        followUp: (
          <CurrentQuestion number={2}>
            <span className="text-base">
              재고 차감과 주문 저장 중 어느 쪽이 먼저 실패할 수 있는지 설명해
              주세요.
            </span>
          </CurrentQuestion>
        )
      }}
    />
  )
};

function CodeReviewRoom(): JSX.Element {
  const [comments, setComments] = useState<ViewerComment[]>(SAMPLE_COMMENTS);
  const [summary, setSummary] = useState<string>("");
  const interviewer = useStoryInterviewer("manager");

  return (
    <>
      <InterviewRoomLayout
        variant="stage"
        header={
          <InterviewRoomHeader
            title="코드 리뷰 모의면접"
            subtitle="텍스트 면접"
            current={1}
            total={4}
          />
        }
        interviewerTile={<StoryInterviewerTile state={interviewer} />}
        selfTile={<VideoTile label="나" placeholder="카메라가 꺼져 있어요" />}
        workspace={
          <CodeReviewWorkspace
            header={
              <PullRequestHeader
                title="주문 생성 API 추가"
                description={SAMPLE_DESCRIPTION}
                fileName="OrderService.java"
                language="JAVA"
              />
            }
            viewer={
              <CodeReviewViewer
                fileName="OrderService.java"
                lines={SAMPLE_LINES}
                comments={comments}
                maxCommentLength={1000}
                onAddComment={(comment) =>
                  setComments((prev) => [
                    ...prev,
                    {
                      ...comment,
                      id: Math.max(0, ...prev.map(({ id }) => id)) + 1
                    }
                  ])
                }
                onUpdateComment={(id, body) =>
                  setComments((prev) =>
                    prev.map((comment) =>
                      comment.id === id ? { ...comment, body } : comment
                    )
                  )
                }
                onDeleteComment={(id) =>
                  setComments((prev) =>
                    prev.filter((comment) => comment.id !== id)
                  )
                }
              />
            }
            sidePanel={
              <ReviewSidePanel
                commentCount={comments.length}
                maxCommentCount={30}
                summary={summary}
                maxSummaryLength={2000}
                onSummaryChange={setSummary}
                status={{ kind: "WRITING" }}
              />
            }
          />
        }
        controls={
          <InterviewControlBar
            actions={[
              {
                id: "settings",
                label: "면접 설정",
                icon: <SettingIcon />,
                onClick: fn()
              },
              {
                id: "camera",
                label: "카메라 켜기",
                icon: <CameraIcon />,
                pressed: false,
                onClick: fn()
              },
              { id: "exit", label: "면접 중도 종료", onClick: fn() }
            ]}
            primaryAction={
              <Button
                size="large"
                disabled={comments.length === 0 && summary.trim() === ""}
                onClick={fn()}
                className="min-w-32 md:min-w-48"
              >
                리뷰 제출
              </Button>
            }
          />
        }
      />
      <StoryInterviewerPanel state={interviewer} />
    </>
  );
}

export const Room: Story = {
  render: () => <CodeReviewRoom />
};

export const RoomTablet: Story = {
  render: () => <CodeReviewRoom />,
  parameters: { viewport: { defaultViewport: "tablet" } }
};

export const RoomMobile: Story = {
  render: () => <CodeReviewRoom />,
  parameters: { viewport: { defaultViewport: "mobile2" } }
};
