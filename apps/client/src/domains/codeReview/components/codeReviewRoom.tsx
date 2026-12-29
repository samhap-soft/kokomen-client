import {
  CODE_REVIEW_LIMITS,
  getCodeReviewReportPath
} from "@/domains/codeReview/constants";
import { ReviewSubmitModal } from "@/domains/codeReview/components/reviewSubmitModal";
import {
  getReviewPhase,
  useCodeReviewInterview
} from "@/domains/codeReview/hooks/useCodeReviewInterview";
import { useFollowUpDraft } from "@/domains/codeReview/hooks/useFollowUpDraft";
import {
  clearReviewDraft,
  useReviewDraft
} from "@/domains/codeReview/hooks/useReviewDraft";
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
  InterviewControlBar,
  InterviewRoomHeader,
  InterviewRoomLayout
} from "@kokomen/ui/domains";
import {
  CodeReviewViewer,
  CodeReviewWorkspace,
  FollowUpPanel,
  type FollowUpPanelStatus,
  PullRequestHeader,
  type ReviewPanelStatus,
  ReviewSidePanel,
  ViewerComment
} from "@kokomen/ui/codeReview";
import { getEmotion, useModal } from "@kokomen/utils";
import { useRouter } from "next/router";
import { JSX, ReactNode, useEffect, useMemo, useState } from "react";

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
  const {
    evaluateMutation,
    answerMutation,
    lastResult,
    resumeEvaluation,
    resumeAnswer
  } = controller;
  const router = useRouter();
  const {
    emotion: interviewerEmotion,
    reactionKey,
    setEmotion: setInterviewerEmotion
  } = useInterviewerReaction();
  const media = useRoomMedia();
  const { interviewerId, selectInterviewer } = useSelectedInterviewer();
  const exitModal = useModal();
  const submitModal = useModal();

  const phase = getReviewPhase(data, {
    review: evaluateMutation,
    answer: answerMutation
  });
  const isWriting = phase.name === "WRITING";
  const isEvaluating = phase.name === "EVALUATING";
  const isFinished = phase.name === "FINISHED";
  const followUpQuestion = "question" in phase ? phase.question : null;
  // 답변을 쓰거나 고칠 수 있는 단계이다. 평가 중이거나 결과를 기다리지 못했을 때는 입력창을 잠근다
  const isAnswerEditable =
    phase.name === "ANSWERING" || phase.name === "ANSWER_FAILED";
  const isAnswerEvaluating = phase.name === "ANSWER_EVALUATING";
  const draft = useReviewDraft({ interviewId, enabled: isJoined && isWriting });
  const followUpDraft = useFollowUpDraft({
    interviewId,
    questionId: followUpQuestion?.id ?? null,
    enabled: isJoined && followUpQuestion !== null
  });
  // 열린 입력창에 쓴 본문은 추가하기 전까지 제출과 초안에 들어가지 않는다
  const [hasUnsavedComment, setHasUnsavedComment] = useState<boolean>(false);
  useInterviewDraftGuard(
    isJoined &&
      ((isWriting && (draft.canSubmit || hasUnsavedComment)) ||
        (isAnswerEditable && followUpDraft.canSubmit))
  );
  const { problem, review: submittedReview } = data;
  const lines = useMemo(() => splitCodeLines(problem.code), [problem.code]);

  // 서버에 리뷰가 있으면 그것이 기준이다. 남은 리뷰 초안은 되살릴 일이 없으므로 지우고, 꼬리질문 답변 초안은 남긴다
  const hasSubmittedReview = submittedReview !== null;
  useEffect(() => {
    if (hasSubmittedReview) clearReviewDraft(interviewId);
  }, [hasSubmittedReview, interviewId]);

  // 면접이 끝났다면 남은 답변 초안은 되살릴 일이 없다
  useEffect(() => {
    if (isFinished) clearAnswerDraft(interviewId);
  }, [isFinished, interviewId]);

  // 등급을 받을 때마다 면접관이 반응한다. 같은 등급이 이어져도 lastResult 가 새로 만들어져서 다시 반응한다
  useEffect(() => {
    if (lastResult) setInterviewerEmotion(getEmotion(lastResult.rank));
  }, [lastResult, setInterviewerEmotion]);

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

  const submitAnswer = (): void => {
    if (
      (phase.name !== "ANSWERING" && phase.name !== "ANSWER_FAILED") ||
      !followUpDraft.canSubmit
    ) {
      return;
    }
    answerMutation.mutate({
      questionId: phase.question.id,
      isLast: phase.question.isLast,
      answer: followUpDraft.answer.trim()
    });
  };

  // 새로고침한 뒤나, 대기 초과 뒤 재조회로 등급을 받지 못한 질문까지 넘어온 뒤에는
  // 직전 등급을 알 수 없어서 배지를 그리지 않는다
  const isLastResultCurrent =
    lastResult !== null &&
    lastResult.nextQuestionId === (followUpQuestion?.id ?? null);
  const lastRank: ReactNode = isLastResultCurrent && (
    <div className="flex items-center gap-2">
      <span className="text-sm font-semibold text-text-secondary">
        {lastResult.target === "REVIEW" ? "리뷰 등급" : "직전 답변 등급"}
      </span>
      <RankLabel rank={lastResult.rank} />
    </div>
  );

  const reviewPanel = (status: ReviewPanelStatus): JSX.Element => (
    <ReviewSidePanel
      commentCount={comments.length}
      maxCommentCount={CODE_REVIEW_LIMITS.maxCommentCount}
      summary={summary}
      maxSummaryLength={CODE_REVIEW_LIMITS.maxSummaryLength}
      onSummaryChange={draft.setSummary}
      draftStatus={draft.isSaved ? "초안 자동 저장됨" : undefined}
      status={status}
    />
  );

  const followUpPanel = (status: FollowUpPanelStatus): JSX.Element => (
    <FollowUpPanel
      question={
        followUpQuestion
          ? { number: followUpQuestion.number, text: followUpQuestion.text }
          : undefined
      }
      rank={lastRank}
      answer={followUpDraft.answer}
      maxAnswerLength={CODE_REVIEW_LIMITS.maxAnswerLength}
      onAnswerChange={followUpDraft.setAnswer}
      draftStatus={followUpDraft.isSaved ? "초안 자동 저장됨" : undefined}
      review={{ commentCount: comments.length, summary }}
      // 리뷰가 1번이라 첫 꼬리질문은 2번이다
      history={data.prev_questions_and_answers.map((item, index) => ({
        id: item.question_id,
        number: index + 2,
        question: item.question,
        answer: item.answer
      }))}
      status={status}
    />
  );

  const getSidePanel = (): JSX.Element => {
    switch (phase.name) {
      case "WRITING":
        return reviewPanel({ kind: "WRITING", error: phase.error });
      case "EVALUATING":
        return reviewPanel({ kind: "EVALUATING" });
      case "STALLED":
        return reviewPanel({
          kind: "FAILED",
          message: phase.message,
          actionLabel: "결과 다시 확인하기",
          onAction: resumeEvaluation
        });
      case "FAILED":
        return reviewPanel({
          kind: "FAILED",
          message: phase.message,
          actionLabel: "다시 제출하기",
          onAction: resubmitReview
        });
      case "ANSWERING":
        return followUpPanel({ kind: "ANSWERING", error: phase.error });
      case "ANSWER_EVALUATING":
        return followUpPanel({ kind: "EVALUATING" });
      case "ANSWER_STALLED":
        return followUpPanel({
          kind: "STALLED",
          message: phase.message,
          onRecheck: resumeAnswer
        });
      case "ANSWER_FAILED":
        return followUpPanel({
          kind: "FAILED",
          message: phase.message,
          canResubmit: followUpDraft.canSubmit,
          onResubmit: submitAnswer
        });
      case "FINISHED":
        return followUpPanel({
          kind: "FINISHED",
          questionCount: data.cur_question_count,
          // 시스템 설계처럼 replace 로 보내서, 뒤로 가기로 끝난 면접실에 돌아오지 않게 한다
          onViewReport: () =>
            router.replace(getCodeReviewReportPath(interviewId))
        });
    }
  };

  const getPrimaryAction = (): ReactNode => {
    if (isWriting || isEvaluating) {
      return (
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
      );
    }
    if (phase.name === "ANSWERING" || isAnswerEvaluating) {
      return (
        <Button
          type="button"
          variant="primary"
          size="large"
          onClick={submitAnswer}
          disabled={!followUpDraft.canSubmit || isAnswerEvaluating}
          pendingSpinner={isAnswerEvaluating}
          pendingText="평가 중.."
          className="min-w-32 md:min-w-48"
        >
          답변 제출
        </Button>
      );
    }
    return undefined;
  };

  const currentNumber = followUpQuestion
    ? followUpQuestion.number
    : isFinished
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
            sidePanel={getSidePanel()}
          />
        }
        controls={
          <InterviewControlBar
            actions={actions}
            primaryAction={getPrimaryAction()}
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
