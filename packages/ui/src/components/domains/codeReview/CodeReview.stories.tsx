import type { Meta, StoryObj } from "@storybook/react";
import { fn } from "@storybook/test";
import type { LineRange } from "@kokomen/types";
import { JSX, useState } from "react";
import { Badge } from "../../badge";
import { CameraIcon, SettingIcon } from "../../icon";
import { Button } from "../../button";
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
import {
  FollowUpPanel,
  type FollowUpHistoryItem,
  type FollowUpPanelStatus
} from "./followUpPanel";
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
  readOnly = false,
  missedRanges
}: {
  initialComments: ViewerComment[];
  readOnly?: boolean;
  missedRanges?: LineRange[];
}): JSX.Element {
  const [comments, setComments] = useState<ViewerComment[]>(initialComments);
  return (
    <div className="mx-auto max-w-4xl bg-bg-layout p-4">
      <CodeReviewViewer
        fileName="OrderService.java"
        lines={SAMPLE_LINES}
        comments={comments}
        missedRanges={missedRanges}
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

/** 리포트에서는 코멘트마다 판정 배지와 이유가 붙고, 놓친 핵심 포인트의 줄은 배경색으로 강조한다 */
const SAMPLE_EVALUATED_COMMENTS: ViewerComment[] = [
  {
    ...SAMPLE_COMMENTS[0],
    evaluation: {
      verdict: "VALID_EXTRA",
      reason:
        "없는 상품이면 get() 에서 NoSuchElementException 이 나서 500 오류가 되고, 요구사항의 안내 문구를 보여 주지 못해요."
    }
  },
  {
    ...SAMPLE_COMMENTS[1],
    evaluation: {
      verdict: "MATCHED",
      reason: "요구사항과 코드를 비교해야 찾을 수 있는 핵심 문제를 짚었어요."
    }
  },
  {
    ...SAMPLE_COMMENTS[2],
    evaluation: {
      verdict: "MINOR",
      reason: "맞는 지적이지만 동작에는 영향이 없는 정리 수준이에요."
    }
  },
  {
    id: 4,
    start_line: 15,
    end_line: 15,
    body: "변수 이름을 `price` 로 바꿔 주세요.",
    evaluation: {
      verdict: "INVALID",
      reason: "코드와 요구사항에서 근거를 찾을 수 없는 지적이에요."
    }
  }
];

export const ViewerReport: Story = {
  render: () => (
    <InteractiveViewer
      initialComments={SAMPLE_EVALUATED_COMMENTS}
      readOnly
      missedRanges={[{ start_line: 8, end_line: 10 }]}
    />
  )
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

const SAMPLE_QUESTION: { number: number; text: string } = {
  number: 3,
  text: "같은 상품을 두 사람이 동시에 마지막 1개를 주문하면 어떻게 되나요?"
};

const SAMPLE_HISTORY: FollowUpHistoryItem[] = [
  {
    id: 1,
    number: 2,
    question:
      "쿠폰을 적용하는 부분에서, 회원과 쿠폰 사이의 관계는 어떻게 확인되고 있나요?",
    answer:
      "확인하지 않고 있어요. 다른 회원의 쿠폰 ID 를 보내도 적용될 것 같아서, 쿠폰 소유자와 요청한 회원이 같은지 먼저 검사해야 해요."
  }
];

function FollowUpPreview({
  status,
  initialAnswer = "",
  history = SAMPLE_HISTORY
}: {
  status: FollowUpPanelStatus;
  initialAnswer?: string;
  history?: FollowUpHistoryItem[];
}): JSX.Element {
  const [answer, setAnswer] = useState<string>(initialAnswer);
  return (
    <div className="w-[380px] bg-bg-layout p-4">
      <FollowUpPanel
        question={status.kind === "FINISHED" ? undefined : SAMPLE_QUESTION}
        rank={<Badge type="success">직전 답변 등급 B</Badge>}
        answer={answer}
        maxAnswerLength={3000}
        onAnswerChange={setAnswer}
        draftStatus={
          status.kind === "ANSWERING" && answer !== ""
            ? "초안 자동 저장됨"
            : undefined
        }
        review={{
          commentCount: 3,
          summary: "재고 차감과 주문 저장이 한 트랜잭션이 아니에요."
        }}
        history={history}
        status={status}
      />
    </div>
  );
}

export const FollowUpAnswering: StoryObj<typeof FollowUpPanel> = {
  render: () => <FollowUpPreview status={{ kind: "ANSWERING" }} />
};

export const FollowUpAnsweringWithError: StoryObj<typeof FollowUpPanel> = {
  render: () => (
    <FollowUpPreview
      status={{ kind: "ANSWERING", error: "지금 질문이 아니에요." }}
      initialAnswer="재고를 먼저 확인하고 차감하는 사이에 다른 요청이 끼어들 수 있어요."
    />
  )
};

export const FollowUpEvaluating: StoryObj<typeof FollowUpPanel> = {
  render: () => (
    <FollowUpPreview
      status={{ kind: "EVALUATING" }}
      initialAnswer="재고를 먼저 확인하고 차감하는 사이에 다른 요청이 끼어들 수 있어요."
    />
  )
};

export const FollowUpFailed: StoryObj<typeof FollowUpPanel> = {
  render: () => (
    <FollowUpPreview
      status={{
        kind: "FAILED",
        message: "평가에 실패했어요. 같은 답변을 다시 제출해 주세요.",
        canResubmit: true,
        onResubmit: fn()
      }}
      initialAnswer="재고를 먼저 확인하고 차감하는 사이에 다른 요청이 끼어들 수 있어요."
    />
  )
};

export const FollowUpStalled: StoryObj<typeof FollowUpPanel> = {
  render: () => (
    <FollowUpPreview
      status={{
        kind: "STALLED",
        message:
          "평가가 오래 걸리고 있어요. 잠시 후 면접 상태를 다시 확인해 주세요.",
        onRecheck: fn()
      }}
      initialAnswer="재고를 먼저 확인하고 차감하는 사이에 다른 요청이 끼어들 수 있어요."
    />
  )
};

export const FollowUpFinished: StoryObj<typeof FollowUpPanel> = {
  render: () => (
    <FollowUpPreview
      status={{ kind: "FINISHED", questionCount: 4, onViewReport: fn() }}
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
