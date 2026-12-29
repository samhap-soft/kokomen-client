import { JSX, ReactNode } from "react";
import { Button } from "../../button";
import { RoundSpinner } from "../../spinner";
import { Textarea } from "../../textarea";
import { CurrentQuestion } from "../interviews/room/currentQuestion";

/**
 * 답변 입력 아래에 보이는 단계이다. 단계마다 쓰는 값만 갖는다. 제출 버튼은 면접실 조작 바에 있다.
 * - ANSWERING: 답변을 작성하는 중이다. 마지막 제출이 거절됐다면 error 에 안내 문구를 둔다.
 * - EVALUATING: 제출한 답변을 평가하는 중이라 입력창을 잠근다.
 * - FAILED: 평가에 실패했다. 입력창을 열어 두고, 같은 답변(또는 고친 답변)을 다시 제출하게 한다.
 * - STALLED: 평가 결과를 기다리지 못했다. 서버가 평가를 이어 가고 있어서 입력창을 잠그고 결과만 다시 확인한다.
 * - FINISHED: 면접이 끝났다. 질문을 보여 주는 대신 완료 안내와 리포트 이동 버튼을 보여 준다.
 */
export type FollowUpPanelStatus =
  | { kind: "ANSWERING"; error?: string }
  | { kind: "EVALUATING" }
  | {
      kind: "FAILED";
      message: string;
      canResubmit: boolean;
      onResubmit: () => void;
    }
  | { kind: "STALLED"; message: string; onRecheck: () => void }
  | { kind: "FINISHED"; questionCount: number; onViewReport: () => void };

/** 끝난 질문과 내 답변이다. number 는 리뷰가 1번인 질문 번호이다 */
export interface FollowUpHistoryItem {
  id: number;
  number: number;
  question: string;
  answer: string;
}

export interface FollowUpPanelProps {
  /** 지금 답할 질문이다. 면접이 끝나면 없다 */
  question?: { number: number; text: string };
  /** 직전 리뷰나 답변의 등급 배지이다. 이 화면에서 평가를 기다렸을 때만 알 수 있다 */
  rank?: ReactNode;
  answer: string;
  maxAnswerLength: number;
  // eslint-disable-next-line no-unused-vars
  onAnswerChange: (answer: string) => void;
  /** "초안 자동 저장됨" 같은 저장 상태 문구이다. 없으면 숨긴다 */
  draftStatus?: string;
  /** 제출한 리뷰이다. 총평은 접어 두고, 열면 볼 수 있다 */
  review: { commentCount: number; summary: string };
  history: FollowUpHistoryItem[];
  status: FollowUpPanelStatus;
}

/**
 * 리뷰 평가가 끝난 뒤 오른쪽에 놓는 꼬리질문 패널이다.
 * 면접관의 질문, 답변 입력, 평가 상태를 위쪽에 두고, 지금까지의 질문과 답변은 아래에 모은다.
 */
export function FollowUpPanel({
  question,
  rank,
  answer,
  maxAnswerLength,
  onAnswerChange,
  draftStatus,
  review,
  history,
  status
}: FollowUpPanelProps): JSX.Element {
  const isFinished = status.kind === "FINISHED";
  const isAnswerLocked =
    status.kind === "EVALUATING" ||
    status.kind === "STALLED" ||
    status.kind === "FINISHED";

  return (
    <section aria-label="꼬리질문" className="flex flex-col gap-3">
      {status.kind === "FINISHED" ? (
        <div className="flex flex-col gap-3 rounded-xl bg-bg-base p-4 md:p-5">
          <h2 className="text-lg font-bold text-text-primary md:text-2xl">
            수고했어요
          </h2>
          <p className="text-base text-text-secondary">
            질문 {status.questionCount}개를 모두 마쳤어요. 리포트에서 리뷰와
            답변의 평가를 확인해 보세요.
          </p>
          {rank}
          <Button
            type="button"
            variant="primary"
            size="large"
            onClick={status.onViewReport}
          >
            리포트 보기
          </Button>
        </div>
      ) : (
        <>
          {rank}
          {question && (
            <CurrentQuestion number={question.number}>
              <span className="text-base md:text-lg">{question.text}</span>
            </CurrentQuestion>
          )}
        </>
      )}

      {!isFinished && (
        <div className="flex flex-col gap-3 rounded-xl bg-bg-base p-4">
          {/* 평가 상태는 질문 바로 아래에 둬서 짧은 화면에서도 입력창 아래로 밀려나지 않게 한다 */}
          {status.kind === "ANSWERING" && status.error && (
            <p
              role="alert"
              className="rounded-xl bg-error-bg p-3 text-sm font-semibold text-error-text"
            >
              {status.error}
            </p>
          )}
          {status.kind === "EVALUATING" && (
            <div
              role="status"
              className="flex items-center gap-3 rounded-xl bg-primary-bg-light p-4"
            >
              <RoundSpinner size="lg" />
              <div className="flex flex-col gap-0.5">
                <p className="font-semibold text-text-primary">
                  면접관이 답변을 읽고 있어요
                </p>
                <p className="text-sm text-text-secondary">
                  평가가 끝나면 등급과 다음 질문이 보여요.
                </p>
              </div>
            </div>
          )}
          {status.kind === "FAILED" && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-xl bg-error-bg p-4"
            >
              <p className="text-sm font-semibold text-error-text">
                {status.message}
              </p>
              <Button
                type="button"
                variant="primary"
                size="large"
                disabled={!status.canResubmit}
                onClick={status.onResubmit}
              >
                다시 제출하기
              </Button>
            </div>
          )}
          {status.kind === "STALLED" && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-xl bg-error-bg p-4"
            >
              <p className="text-sm font-semibold text-error-text">
                {status.message}
              </p>
              <Button
                type="button"
                variant="primary"
                size="large"
                onClick={status.onRecheck}
              >
                결과 다시 확인하기
              </Button>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="follow-up-answer"
              className="text-base font-semibold text-text-primary"
            >
              나의 답변
            </label>
            {draftStatus && (
              <span aria-live="polite" className="text-xs text-text-secondary">
                {draftStatus}
              </span>
            )}
          </div>
          <Textarea
            id="follow-up-answer"
            name="follow-up-answer"
            value={answer}
            maxLength={maxAnswerLength}
            disabled={isAnswerLocked}
            onChange={(event) => onAnswerChange(event.target.value)}
            size="sm"
            placeholder="코드의 어느 줄에서 어떤 문제가 생기는지, 왜 그렇게 생각하는지 적어 주세요."
            className="min-h-40 w-full resize-y"
          />
          <span className="self-end text-xs text-text-tertiary tabular-nums">
            {answer.length} / {maxAnswerLength}
          </span>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl bg-bg-base p-4">
        <h3 className="text-base font-semibold text-text-primary">
          지금까지의 질문과 답변
        </h3>
        <details className="rounded-xl bg-bg-layout p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-text-primary">
            제출한 리뷰 · 코멘트 {review.commentCount}개
          </summary>
          <p className="mt-2 break-words whitespace-pre-wrap text-text-secondary">
            {review.summary === "" ? "총평은 적지 않았어요." : review.summary}
          </p>
        </details>
        {history.length === 0 ? (
          <p className="text-sm text-text-tertiary">
            답변을 제출하면 여기에 쌓여요.
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {history.map((item) => (
              <li key={item.id} className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-text-secondary">
                  질문 {String(item.number).padStart(2, "0")}
                </span>
                <p className="text-sm font-semibold break-keep text-text-primary">
                  {item.question}
                </p>
                <p className="rounded-xl bg-bg-layout p-3 text-sm break-words whitespace-pre-wrap text-text-primary">
                  {item.answer}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
