import { CODE_REVIEW_LIMITS } from "@/domains/codeReview/constants";
import { ReviewSubmitModal } from "@/domains/codeReview/components/reviewSubmitModal";
import {
  getReviewPhase,
  useCodeReviewInterview
} from "@/domains/codeReview/hooks/useCodeReviewInterview";
import { useReviewDraft } from "@/domains/codeReview/hooks/useReviewDraft";
import { splitCodeLines } from "@/domains/codeReview/utils/splitCodeLines";
import { InterviewExitModal } from "@/domains/interview/components/interviewExitModal";
import { InterviewNotFoundError } from "@/domains/interview/components/interviewNotFoundError";
import { InterviewLobbyScreen } from "@/domains/interview/components/room/interviewLobbyScreen";
import {
  InterviewerTile,
  SelfCameraTile
} from "@/domains/interview/components/room/roomTiles";
import { useRoomMedia } from "@/domains/interview/components/room/useRoomMedia";
import { clearAnswerDraft } from "@/domains/interview/hooks/useAnswerDraft";
import { useInterviewDraftGuard } from "@/domains/interview/hooks/useInterviewDraftGuard";
import { useInterviewerReaction } from "@/domains/interview/hooks/useInterviewerReaction";
import { useSelectedInterviewer } from "@/domains/interview/hooks/useSelectedInterviewer";
import { RankLabel } from "@/domains/interviewReport/components/rankLabel";
import type { CodeReviewInterview } from "@kokomen/types";
import { Button, LoadingFullScreen } from "@kokomen/ui";
import {
  CurrentQuestion,
  InterviewControlBar,
  InterviewRoomHeader,
  InterviewRoomLayout
} from "@kokomen/ui/domains";
import {
  CodeReviewViewer,
  CodeReviewWorkspace,
  PullRequestHeader,
  ReviewPanelStatus,
  ReviewSidePanel,
  ViewerComment
} from "@kokomen/ui/codeReview";
import { getEmotion, useModal } from "@kokomen/utils";
import { JSX, useEffect, useMemo, useState } from "react";

export function CodeReviewInterviewRoom({
  interviewId
}: {
  interviewId: number;
}): JSX.Element {
  const [isJoined, setIsJoined] = useState<boolean>(false);
  const controller = useCodeReviewInterview(interviewId, isJoined);
  const { data, isPending } = controller.query;

  if (isPending) return <LoadingFullScreen className="h-screen w-screen" />;
  // 이미 받은 면접이 있으면 백그라운드 재조회가 실패해도 면접실을 유지한다
  if (!data) return <InterviewNotFoundError />;
  return (
    <CodeReviewRoomContent
      interviewId={interviewId}
      data={data}
      controller={controller}
      isJoined={isJoined}
      onJoin={() => setIsJoined(true)}
    />
  );
}

function CodeReviewRoomContent({
  interviewId,
  data,
  controller,
  isJoined,
  onJoin
}: {
  interviewId: number;
  data: CodeReviewInterview;
  controller: ReturnType<typeof useCodeReviewInterview>;
  isJoined: boolean;
  onJoin: () => void;
}): JSX.Element {
  const { evaluateMutation, resumeEvaluation } = controller;
  const {
    emotion: interviewerEmotion,
    reactionKey,
    setEmotion: setInterviewerEmotion
  } = useInterviewerReaction();
  const media = useRoomMedia();
  const { interviewerId, selectInterviewer } = useSelectedInterviewer();
  const exitModal = useModal();
  const submitModal = useModal();

  const phase = getReviewPhase(data, evaluateMutation);
  const isWriting = phase.name === "WRITING";
  const isEvaluating = phase.name === "EVALUATING";
  const draft = useReviewDraft({ interviewId, enabled: isJoined && isWriting });
  // 열린 입력창에 쓴 본문은 추가하기 전까지 제출과 초안에 들어가지 않는다
  const [hasUnsavedComment, setHasUnsavedComment] = useState<boolean>(false);
  useInterviewDraftGuard(
    isJoined && isWriting && (draft.canSubmit || hasUnsavedComment)
  );
  const { problem, review: submittedReview } = data;
  const lines = useMemo(() => splitCodeLines(problem.code), [problem.code]);

  // 서버에 리뷰가 있으면 그것이 기준이다. 남은 초안은 되살릴 일이 없으므로 지운다
  const hasSubmittedReview = submittedReview !== null;
  useEffect(() => {
    if (hasSubmittedReview) clearAnswerDraft(interviewId);
  }, [hasSubmittedReview, interviewId]);

  // 이번 화면에서 평가를 기다렸을 때만 등급을 안다. 새로고침한 뒤에는 면접 조회에 등급이 없다
  const reviewRank = evaluateMutation.data?.cur_answer_rank;
  useEffect(() => {
    if (reviewRank) setInterviewerEmotion(getEmotion(reviewRank));
  }, [reviewRank, setInterviewerEmotion]);

  if (!isJoined && data.interview_state !== "FINISHED") {
    return (
      <InterviewLobbyScreen
        title="코드 리뷰 모의면접"
        details={[
          problem.title,
          `텍스트 면접 · 리뷰 1번 + 꼬리질문 ${data.max_question_count - 1}개`,
          "PR 을 읽고 줄마다 코멘트를 단 뒤, 총평과 함께 제출해요."
        ]}
        media={media}
        interviewerId={interviewerId}
        onSelectInterviewer={selectInterviewer}
        onJoin={onJoin}
      />
    );
  }

  const comments: ViewerComment[] = submittedReview
    ? submittedReview.comments.map(({ comment_id, ...range }) => ({
        id: comment_id,
        ...range
      }))
    : draft.comments;
  const summary = submittedReview ? submittedReview.summary : draft.summary;

  const submitReview = (): void => {
    submitModal.closeModal();
    if (!draft.canSubmit || !isWriting) return;
    evaluateMutation.mutate(draft.toSubmitRequest());
  };

  // 평가에 실패해도 제출한 리뷰는 서버에 남아 있으므로 같은 내용을 다시 낸다
  const resubmitReview = (): void => {
    if (!submittedReview) return;
    evaluateMutation.mutate({
      comments: submittedReview.comments.map(
        ({ start_line, end_line, body }) => ({
          start_line,
          end_line,
          body
        })
      ),
      summary: submittedReview.summary
    });
  };

  const getPanelStatus = (): ReviewPanelStatus => {
    switch (phase.name) {
      case "WRITING":
        return { kind: "WRITING", error: phase.error };
      case "EVALUATING":
        return { kind: "EVALUATING" };
      case "STALLED":
        return {
          kind: "FAILED",
          message: phase.message,
          actionLabel: "결과 다시 확인하기",
          onAction: resumeEvaluation
        };
      case "FAILED":
        return {
          kind: "FAILED",
          message: phase.message,
          actionLabel: "다시 제출하기",
          onAction: resubmitReview
        };
      case "FOLLOW_UP":
        return {
          kind: "RESULT",
          rank: reviewRank && (
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-text-secondary">
                리뷰 등급
              </span>
              <RankLabel rank={reviewRank} />
            </div>
          ),
          followUp: (
            <>
              <CurrentQuestion number={phase.questionNumber}>
                <span className="text-base md:text-lg">{phase.question}</span>
              </CurrentQuestion>
              <p className="text-sm text-text-secondary">
                꼬리질문에 답하는 화면은 준비 중이에요.
              </p>
            </>
          )
        };
      case "FINISHED":
        return {
          kind: "RESULT",
          followUp: (
            <p className="text-base font-semibold text-text-primary">
              면접이 종료되었습니다. 고생하셨습니다.
            </p>
          )
        };
    }
  };

  const currentNumber =
    phase.name === "FOLLOW_UP"
      ? phase.questionNumber
      : phase.name === "FINISHED"
        ? data.cur_question_count
        : 1;
  const actions = media.buildActions({ onExit: exitModal.openModal });

  return (
    <>
      <InterviewRoomLayout
        variant="stage"
        header={
          <InterviewRoomHeader
            title="코드 리뷰 모의면접"
            subtitle="텍스트 면접"
            current={currentNumber}
            total={data.max_question_count}
          />
        }
        interviewerTile={
          <InterviewerTile
            interviewerId={interviewerId}
            emotion={interviewerEmotion}
            reactionKey={reactionKey}
            isSpeaking={false}
          />
        }
        selfTile={<SelfCameraTile media={media} />}
        workspace={
          <CodeReviewWorkspace
            header={
              <PullRequestHeader
                title={problem.title}
                description={problem.description}
                fileName={problem.file_name}
                language={problem.language}
              />
            }
            viewer={
              <CodeReviewViewer
                fileName={problem.file_name}
                lines={lines}
                comments={comments}
                readOnly={!isWriting}
                canAddComment={draft.canAddComment}
                maxCommentLength={CODE_REVIEW_LIMITS.maxCommentBodyLength}
                onAddComment={draft.addComment}
                onUpdateComment={draft.updateComment}
                onDeleteComment={draft.removeComment}
                onUnsavedCommentChange={setHasUnsavedComment}
              />
            }
            sidePanel={
              <ReviewSidePanel
                commentCount={comments.length}
                maxCommentCount={CODE_REVIEW_LIMITS.maxCommentCount}
                summary={summary}
                maxSummaryLength={CODE_REVIEW_LIMITS.maxSummaryLength}
                onSummaryChange={draft.setSummary}
                draftStatus={draft.isSaved ? "초안 자동 저장됨" : undefined}
                status={getPanelStatus()}
              />
            }
          />
        }
        controls={
          <InterviewControlBar
            actions={actions}
            primaryAction={
              isWriting || isEvaluating ? (
                <Button
                  type="button"
                  variant="primary"
                  size="large"
                  onClick={submitModal.openModal}
                  disabled={!draft.canSubmit || isEvaluating}
                  pendingSpinner={isEvaluating}
                  pendingText="평가 중.."
                  className="min-w-32 md:min-w-48"
                >
                  리뷰 제출
                </Button>
              ) : undefined
            }
          />
        }
      />
      <InterviewExitModal
        isOpen={exitModal.isOpen}
        onClose={exitModal.closeModal}
      />
      <ReviewSubmitModal
        isOpen={submitModal.isOpen}
        commentCount={draft.comments.length}
        hasUnsavedComment={hasUnsavedComment}
        onClose={submitModal.closeModal}
        onConfirm={submitReview}
      />
    </>
  );
}
