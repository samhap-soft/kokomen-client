/* eslint-disable @typescript-eslint/typedef */
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { server } from "@/mocks";
import {
  CODE_REVIEW_FAILURE_PHRASE,
  codeReviewHandlers,
  resetCodeReviewMock
} from "@/mocks/handlers/codeReview";
import {
  calculateReviewRank,
  evaluateReview,
  rankFollowUpAnswer
} from "@/mocks/codeReviewJudge";
import { CODE_REVIEW_PROBLEM } from "@/mocks/fixtures/codeReview";
import {
  CodeReviewEvaluationError,
  getCodeReviewInterview,
  getCodeReviewReport,
  pollCodeReviewAnswer,
  pollCodeReviewResult,
  startCodeReviewInterview,
  submitCodeReview,
  submitCodeReviewAnswer
} from "@/domains/codeReview/api";
import {
  CODE_REVIEW_LIMITS,
  CODE_REVIEW_MAX_QUESTION_COUNT,
  CODE_REVIEW_MAX_TOKEN_COUNT
} from "@/domains/codeReview/constants";
import { splitCodeLines } from "@/domains/codeReview/utils/splitCodeLines";
import { http, HttpResponse } from "msw";
import type {
  CodeReviewReport,
  CodeReviewSubmitRequest,
  ReviewComment
} from "@kokomen/types";

const CODE_LINE_COUNT = 63;
const BASE_URL = `${process.env.NEXT_PUBLIC_API_BASE_URL}/interviews/code-review`;

/** 예시 문제 문서 7절의 지원자 리뷰이다. 제출 순서를 섞어서 comment_id 와 정렬이 따로 움직이게 한다 */
const EXAMPLE_REVIEW: CodeReviewSubmitRequest = {
  comments: [
    { start_line: 49, end_line: 53, body: "50000, 3000은 상수로 빼 주세요. totalPrice -= 0은 지워도 될 것 같습니다." },
    { start_line: 23, end_line: 23, body: "트랜잭션이 없어서 중간에 예외가 나면 재고만 줄어든 상태로 남을 것 같습니다." },
    { start_line: 43, end_line: 43, body: "할인 금액이 더 크면 음수 결제가 됩니다. Math.max(0, ...)가 필요해 보여요." },
    { start_line: 28, end_line: 28, body: "상품이 없으면 get()에서 예외가 나요. orElseThrow로 안내 문구를 던져 주세요." }
  ],
  summary: "전반적으로 예외 처리가 약합니다. 쿠폰 검증도 더 필요해 보입니다."
};

/** 판정 테스트에서 줄 범위만 다른 코멘트를 만든다 */
const comment = (start_line: number, end_line: number = start_line): ReviewComment => ({
  comment_id: start_line * 100 + end_line,
  start_line,
  end_line,
  body: "리뷰 의견"
});

const longAnswer = (seed: string) => `${seed} `.repeat(40);

/** 화면이 아니라 네트워크에서 보이는 응답을 그대로 확인할 때 쓴다 */
const call = async (method: string, path: string, body?: unknown) => {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
};

const startInterview = async (): Promise<number> => {
  const { interview_id } = await startCodeReviewInterview();
  return interview_id;
};

/** 평가 대기를 1초씩 기다리지 않도록 네트워크로 직접 조회해서 평가를 끝낸다 */
const finishEvaluation = async (path: string): Promise<void> => {
  for (let count = 0; count < 3; count += 1) {
    await call("GET", path);
  }
};

/** 폴링 사이의 1초 대기를 건너뛰어서 조회 횟수만 센다. 돌려받은 함수로 되돌린다 */
const skipPollingWaits = (): (() => void) => {
  const spy = jest.spyOn(global, "setTimeout").mockImplementation(((callback: () => void) => {
    callback();
    return 0;
  }) as unknown as typeof setTimeout);
  return () => spy.mockRestore();
};

describe("코드 리뷰 면접 목", () => {
  beforeEach(() => {
    resetCodeReviewMock();
    server.use(...codeReviewHandlers);
  });

  it("시작부터 리포트까지 진행하고, 예시 리뷰는 핵심 3개 중 1개 발견과 최종 B 를 받는다", async () => {
    const interviewId = await startInterview();

    const started = await getCodeReviewInterview(interviewId);
    expect(started).toMatchObject({
      interview_type: "CODE_REVIEW",
      interview_state: "IN_PROGRESS",
      difficulty: "BASIC",
      stage: "REVIEW",
      review: null,
      cur_question_id: null,
      cur_question: null,
      prev_questions_and_answers: [],
      cur_question_count: 0,
      max_question_count: 4
    });
    expect(splitCodeLines(started.problem.code)).toHaveLength(CODE_LINE_COUNT);
    expect(JSON.stringify(started)).not.toContain("core_points");

    const reviewResult = await submitCodeReview({ interviewId, ...EXAMPLE_REVIEW });
    expect(reviewResult).toEqual({
      interview_state: "IN_PROGRESS",
      stage: "FOLLOW_UP",
      cur_answer_rank: "B",
      next_question_id: 1,
      next_question: CODE_REVIEW_PROBLEM.follow_up_questions[0]
    });

    const followUp = await getCodeReviewInterview(interviewId);
    expect(followUp).toMatchObject({
      interview_state: "IN_PROGRESS",
      stage: "FOLLOW_UP",
      cur_question_id: 1,
      cur_question: CODE_REVIEW_PROBLEM.follow_up_questions[0],
      prev_questions_and_answers: [],
      cur_question_count: 1
    });
    // 코멘트는 줄 번호 순으로 돌려주고, comment_id 는 제출 순서를 따른다
    expect(
      followUp.review?.comments.map(({ comment_id, start_line }) => [comment_id, start_line])
    ).toEqual([
      [2, 23],
      [4, 28],
      [3, 43],
      [1, 49]
    ]);
    expect(followUp.review?.summary).toBe(EXAMPLE_REVIEW.summary);
    expect(JSON.stringify(followUp)).not.toContain("core_points");

    const answers = [longAnswer("락"), longAnswer("쿠폰 소유자"), longAnswer("롤백")];
    const results = [];
    for (const [index, answer] of answers.entries()) {
      results.push(
        await submitCodeReviewAnswer({
          interviewId,
          questionId: index + 1,
          isLastQuestion: index === answers.length - 1,
          answer
        })
      );
    }
    expect(results.map(({ interview_state, next_question_id }) => [interview_state, next_question_id])).toEqual([
      ["IN_PROGRESS", 2],
      ["IN_PROGRESS", 3],
      ["FINISHED", null]
    ]);
    expect(results[2]).toMatchObject({ stage: "FOLLOW_UP", next_question: null });

    const finished = await getCodeReviewInterview(interviewId);
    expect(finished).toMatchObject({
      interview_state: "FINISHED",
      cur_question_id: null,
      cur_question: null,
      cur_question_count: CODE_REVIEW_MAX_QUESTION_COUNT
    });
    expect(finished.prev_questions_and_answers.map(({ question_id, answer }) => [question_id, answer])).toEqual(
      answers.map((answer, index) => [index + 1, answer])
    );

    const report = await getCodeReviewReport(interviewId);
    expect(report).toMatchObject({
      interview_id: interviewId,
      core_found_count: 1,
      core_total_count: 3,
      extra_valid_count: 2,
      review: { answer_rank: "B", summary: EXAMPLE_REVIEW.summary }
    });
    expect(report.core_points.map(({ id, is_found, matched_comment_ids }) => [id, is_found, matched_comment_ids])).toEqual([
      [1, true, [2]],
      [2, false, []],
      [3, false, []]
    ]);
    // 코멘트마다 판정이 하나씩 있다. 예시 문서 7절의 기대 판정과 같다
    expect(
      report.comment_evaluations.map(({ comment_id, verdict, matched_point_ids }) => [comment_id, verdict, matched_point_ids])
    ).toEqual([
      [2, "MATCHED", [1]],
      [4, "VALID_EXTRA", []],
      [3, "VALID_EXTRA", []],
      [1, "MINOR", []]
    ]);
    expect(report.comment_evaluations.every(({ reason }) => reason.length > 0)).toBe(true);
    expect(report.feedbacks.map(({ question_id }) => question_id)).toEqual([1, 2, 3]);
    expect(report.total_score).toBeGreaterThanOrEqual(0);
    expect(report.total_score).toBeLessThanOrEqual(100);
    expect(report.user_cur_score - report.user_prev_score).toBe(report.total_score);
  }, 30000);

  describe("평가 대기", () => {
    it("리뷰를 제출하면 평가 중이고, 처음 두 번의 조회는 LLM_PENDING 이다", async () => {
      const id = await startInterview();
      expect((await call("GET", `/${id}/review`)).status).toBe(409);

      const submitted = await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      expect(submitted).toEqual({ status: 202, data: null });

      const evaluating = await call("GET", `/${id}`);
      expect(evaluating.data).toMatchObject({
        stage: "REVIEW",
        cur_question_id: null,
        cur_question_count: 1
      });
      expect(evaluating.data.review.comments).toHaveLength(4);

      const polls = [];
      for (let count = 0; count < 3; count += 1) {
        polls.push((await call("GET", `/${id}/review`)).data);
      }
      expect(polls.map(({ proceed_state }) => proceed_state)).toEqual([
        "LLM_PENDING",
        "LLM_PENDING",
        "COMPLETED"
      ]);
      expect(polls[2]).toMatchObject({ stage: "FOLLOW_UP", cur_answer_rank: "B", next_question_id: 1 });
      expect((await call("GET", `/${id}`)).data).toMatchObject({ stage: "FOLLOW_UP", cur_question_id: 1 });
    });

    it("답변을 제출해도 처음 두 번의 조회는 LLM_PENDING 이고, 끝나기 전에는 다음 질문으로 넘어가지 않는다", async () => {
      const id = await startInterview();
      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      await finishEvaluation(`/${id}/review`);

      expect((await call("POST", `/${id}/questions/1/answers`, { answer: longAnswer("락") })).status).toBe(202);
      expect((await call("GET", `/${id}`)).data).toMatchObject({ cur_question_id: 1, prev_questions_and_answers: [] });

      const polls = [];
      for (let count = 0; count < 3; count += 1) {
        polls.push((await call("GET", `/${id}/questions/1`)).data);
      }
      expect(polls.map(({ proceed_state }) => proceed_state)).toEqual([
        "LLM_PENDING",
        "LLM_PENDING",
        "COMPLETED"
      ]);
      expect(polls[2]).toMatchObject({ interview_state: "IN_PROGRESS", next_question_id: 2 });
      expect((await call("GET", `/${id}`)).data).toMatchObject({ cur_question_id: 2 });
    });

    it("면접 조회가 평가 중인 제출을 알려 줘서 새로고침한 뒤에도 같은 폴링을 이어갈 수 있다", async () => {
      const id = await startInterview();
      const proceedState = async () => (await call("GET", `/${id}`)).data.cur_answer_proceed_state;

      expect(await proceedState()).toBe("NONE");

      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      expect((await call("GET", `/${id}`)).data).toMatchObject({
        stage: "REVIEW",
        cur_answer_proceed_state: "LLM_PENDING"
      });
      await finishEvaluation(`/${id}/review`);
      expect((await call("GET", `/${id}`)).data).toMatchObject({
        stage: "FOLLOW_UP",
        cur_question_id: 1,
        cur_answer_proceed_state: "NONE"
      });

      await call("POST", `/${id}/questions/1/answers`, { answer: longAnswer("락") });
      const pending = (await call("GET", `/${id}`)).data;
      expect(pending).toMatchObject({ cur_question_id: 1, cur_answer_proceed_state: "LLM_PENDING" });
      // 화면은 이 값을 보고 같은 질문의 결과 조회를 다시 시작한다
      const resumed = [];
      for (let count = 0; count < 3; count += 1) {
        resumed.push((await call("GET", `/${id}/questions/${pending.cur_question_id}`)).data.proceed_state);
      }
      expect(resumed).toEqual(["LLM_PENDING", "LLM_PENDING", "COMPLETED"]);
      expect((await call("GET", `/${id}`)).data).toMatchObject({
        cur_question_id: 2,
        cur_answer_proceed_state: "NONE"
      });

      for (const questionId of [2, 3]) {
        await call("POST", `/${id}/questions/${questionId}/answers`, { answer: longAnswer("락") });
        await finishEvaluation(`/${id}/questions/${questionId}`);
      }
      // 끝난 면접에는 현재 질문이 없어서 키가 없다
      const finished = (await call("GET", `/${id}`)).data;
      expect(finished.interview_state).toBe("FINISHED");
      expect(finished).not.toHaveProperty("cur_answer_proceed_state");
    });

    it("평가에 실패하면 오류로 끝낸다", async () => {
      const id = await startInterview();
      server.use(
        http.get(`${BASE_URL}/:interviewId/review`, () =>
          HttpResponse.json({ proceed_state: "LLM_FAILED" })
        ),
        http.get(`${BASE_URL}/:interviewId/questions/:questionId`, () =>
          HttpResponse.json({ proceed_state: "LLM_FAILED" })
        )
      );

      const failure = await pollCodeReviewResult(id).catch((error) => error);
      expect(failure).toBeInstanceOf(CodeReviewEvaluationError);
      expect(failure.kind).toBe("FAILED");
      expect(failure.message).toContain("같은 리뷰를 다시 제출해 주세요");

      const answerFailure = await pollCodeReviewAnswer({ interviewId: id, questionId: 1, isLastQuestion: false }).catch((error) => error);
      expect(answerFailure.message).toContain("같은 답변을 다시 제출해 주세요");
    });

    it("조회 횟수를 다 쓰면 마지막 꼬리질문은 90번, 나머지는 30번까지 기다린다", async () => {
      const id = await startInterview();
      let polls = 0;
      server.use(
        http.get(`${BASE_URL}/:interviewId/questions/:questionId`, () => {
          polls += 1;
          return HttpResponse.json({ proceed_state: "LLM_PENDING" });
        })
      );
      const restoreWaits = skipPollingWaits();
      try {
        const normal = await pollCodeReviewAnswer({ interviewId: id, questionId: 1, isLastQuestion: false }).catch((error) => error);
        expect(normal.kind).toBe("TIMEOUT");
        expect(polls).toBe(30);

        polls = 0;
        const last = await pollCodeReviewAnswer({ interviewId: id, questionId: 3, isLastQuestion: true }).catch((error) => error);
        expect(last.kind).toBe("TIMEOUT");
        expect(polls).toBe(90);
      } finally {
        restoreWaits();
      }
    });
  });

  describe("평가 실패 뒤 재제출", () => {
    const failingReview: CodeReviewSubmitRequest = {
      ...EXAMPLE_REVIEW,
      summary: `${EXAMPLE_REVIEW.summary} ${CODE_REVIEW_FAILURE_PHRASE}`
    };
    const pollStates = async (path: string, count: number) => {
      const states = [];
      for (let index = 0; index < count; index += 1) {
        states.push((await call("GET", path)).data.proceed_state);
      }
      return states;
    };

    it("리뷰 평가가 실패하면 같은 리뷰를 다시 제출할 수 있고, 다시 제출한 리뷰는 끝까지 평가한다", async () => {
      const id = await startInterview();
      await call("POST", `/${id}/review`, failingReview);

      expect(await pollStates(`/${id}/review`, 4)).toEqual([
        "LLM_PENDING",
        "LLM_PENDING",
        "LLM_FAILED",
        "LLM_FAILED"
      ]);
      expect((await call("GET", `/${id}`)).data).toMatchObject({
        stage: "REVIEW",
        cur_answer_proceed_state: "LLM_FAILED",
        cur_question_count: 1
      });
      // 실패한 리뷰는 평가가 끝난 것이 아니라서 답변은 아직 할 수 없다
      expect((await call("POST", `/${id}/questions/1/answers`, { answer: longAnswer("락") })).status).toBe(409);

      expect((await call("POST", `/${id}/review`, EXAMPLE_REVIEW)).status).toBe(202);
      // 다시 제출해도 제출한 수는 늘지 않는다
      expect((await call("GET", `/${id}`)).data).toMatchObject({
        stage: "REVIEW",
        cur_answer_proceed_state: "LLM_PENDING",
        cur_question_count: 1
      });
      expect(await pollStates(`/${id}/review`, 3)).toEqual(["LLM_PENDING", "LLM_PENDING", "COMPLETED"]);
      expect((await call("GET", `/${id}`)).data).toMatchObject({
        stage: "FOLLOW_UP",
        cur_question_id: 1,
        cur_answer_proceed_state: "NONE"
      });
    });

    it("꼬리질문 답변 평가가 실패하면 같은 질문에 다시 답할 수 있고, 다시 낸 답변만 기록에 남는다", async () => {
      const id = await startInterview();
      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      await finishEvaluation(`/${id}/review`);

      const failedAnswer = `${longAnswer("락")} ${CODE_REVIEW_FAILURE_PHRASE}`;
      expect((await call("POST", `/${id}/questions/1/answers`, { answer: failedAnswer })).status).toBe(202);
      expect(await pollStates(`/${id}/questions/1`, 3)).toEqual(["LLM_PENDING", "LLM_PENDING", "LLM_FAILED"]);
      expect((await call("GET", `/${id}`)).data).toMatchObject({
        cur_question_id: 1,
        cur_answer_proceed_state: "LLM_FAILED",
        prev_questions_and_answers: [],
        cur_question_count: 2
      });

      const retried = longAnswer("비관적 락");
      expect((await call("POST", `/${id}/questions/1/answers`, { answer: retried })).status).toBe(202);
      expect((await call("GET", `/${id}`)).data).toMatchObject({
        cur_question_id: 1,
        cur_answer_proceed_state: "LLM_PENDING",
        cur_question_count: 2
      });
      expect(await pollStates(`/${id}/questions/1`, 3)).toEqual(["LLM_PENDING", "LLM_PENDING", "COMPLETED"]);
      const next = (await call("GET", `/${id}`)).data;
      expect(next).toMatchObject({ cur_question_id: 2, cur_answer_proceed_state: "NONE" });
      expect(next.prev_questions_and_answers).toEqual([
        { question_id: 1, question: CODE_REVIEW_PROBLEM.follow_up_questions[0], answer: retried }
      ]);
    });

    it("다시 제출한 내용이 또 실패하면 다시 실패 상태가 된다", async () => {
      const id = await startInterview();
      await call("POST", `/${id}/review`, failingReview);
      await finishEvaluation(`/${id}/review`);

      expect((await call("POST", `/${id}/review`, failingReview)).status).toBe(202);
      expect(await pollStates(`/${id}/review`, 3)).toEqual(["LLM_PENDING", "LLM_PENDING", "LLM_FAILED"]);
    });

    it("API 모듈로도 실패한 리뷰와 답변을 같은 내용으로 다시 제출하면 면접을 끝까지 진행한다", async () => {
      const restoreWaits = skipPollingWaits();
      try {
        const interviewId = await startInterview();

        const failedReview = await submitCodeReview({ interviewId, ...failingReview }).catch((error) => error);
        expect(failedReview).toBeInstanceOf(CodeReviewEvaluationError);
        expect(failedReview.kind).toBe("FAILED");
        expect(failedReview.message).toContain("같은 리뷰를 다시 제출해 주세요");
        const reviewResult = await submitCodeReview({ interviewId, ...EXAMPLE_REVIEW });
        expect(reviewResult).toMatchObject({ cur_answer_rank: "B", next_question_id: 1 });

        const failedAnswer = await submitCodeReviewAnswer({
          interviewId,
          questionId: 1,
          isLastQuestion: false,
          answer: `${longAnswer("락")} ${CODE_REVIEW_FAILURE_PHRASE}`
        }).catch((error) => error);
        expect(failedAnswer.kind).toBe("FAILED");
        expect(failedAnswer.message).toContain("같은 답변을 다시 제출해 주세요");
        const answerResult = await submitCodeReviewAnswer({
          interviewId,
          questionId: 1,
          isLastQuestion: false,
          answer: longAnswer("락")
        });
        expect(answerResult).toMatchObject({ interview_state: "IN_PROGRESS", next_question_id: 2 });
      } finally {
        restoreWaits();
      }
    });
  });

  describe("단계가 맞지 않는 요청은 409", () => {
    it("이미 제출한 리뷰를 평가 중이거나 평가가 끝난 뒤에 다시 제출할 수 없다", async () => {
      const id = await startInterview();
      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      expect((await call("POST", `/${id}/review`, EXAMPLE_REVIEW)).status).toBe(409);

      await finishEvaluation(`/${id}/review`);
      expect((await call("POST", `/${id}/review`, EXAMPLE_REVIEW)).status).toBe(409);
    });

    it("리뷰를 제출하고 평가가 끝나기 전에는 답변할 수 없다", async () => {
      const id = await startInterview();
      const answer = { answer: longAnswer("락") };
      expect((await call("POST", `/${id}/questions/1/answers`, answer)).status).toBe(409);

      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      expect((await call("POST", `/${id}/questions/1/answers`, answer)).status).toBe(409);
    });

    it("현재 질문이 아닌 질문에는 답변할 수 없고, 같은 질문에 두 번 답할 수 없다", async () => {
      const id = await startInterview();
      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      await finishEvaluation(`/${id}/review`);
      const answer = { answer: longAnswer("락") };

      expect((await call("POST", `/${id}/questions/2/answers`, answer)).status).toBe(409);
      expect((await call("POST", `/${id}/questions/99/answers`, answer)).status).toBe(409);
      expect((await call("POST", `/${id}/questions/1/answers`, answer)).status).toBe(202);
      expect((await call("POST", `/${id}/questions/1/answers`, answer)).status).toBe(409);
    });

    it("끝난 면접에는 답변할 수 없고, 리포트는 끝난 뒤에만 볼 수 있다", async () => {
      const id = await startInterview();
      expect((await call("GET", `/${id}/report`)).status).toBe(409);

      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      await finishEvaluation(`/${id}/review`);
      expect((await call("GET", `/${id}/report`)).status).toBe(409);

      for (const questionId of [1, 2, 3]) {
        await call("POST", `/${id}/questions/${questionId}/answers`, { answer: longAnswer("락") });
        // 마지막 답변의 평가가 끝나기 전에는 리포트도 아직 없다
        if (questionId === CODE_REVIEW_MAX_QUESTION_COUNT - 1) {
          expect((await call("GET", `/${id}/report`)).status).toBe(409);
        }
        await finishEvaluation(`/${id}/questions/${questionId}`);
      }

      expect((await call("POST", `/${id}/questions/3/answers`, { answer: longAnswer("락") })).status).toBe(409);
      const report = await call("GET", `/${id}/report`);
      expect(report.status).toBe(200);
      expect((report.data as CodeReviewReport).core_points).toHaveLength(3);
    });

    it("리뷰 제출이 겹치면 하나만 받고 나머지는 409 다", async () => {
      const id = await startInterview();

      const responses = await Promise.all([
        call("POST", `/${id}/review`, EXAMPLE_REVIEW),
        call("POST", `/${id}/review`, EXAMPLE_REVIEW)
      ]);

      expect(responses.map(({ status }) => status).sort()).toEqual([202, 409]);
      expect((await call("GET", `/${id}`)).data).toMatchObject({ cur_question_count: 1 });
    });

    it("같은 꼬리질문의 답변 제출이 겹치면 하나만 받고 나머지는 409 다", async () => {
      const id = await startInterview();
      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      await finishEvaluation(`/${id}/review`);
      const answer = { answer: longAnswer("락") };

      const responses = await Promise.all([
        call("POST", `/${id}/questions/1/answers`, answer),
        call("POST", `/${id}/questions/1/answers`, answer)
      ]);

      expect(responses.map(({ status }) => status).sort()).toEqual([202, 409]);
      // 리뷰 1개와 답변 1개만 제출된 것으로 센다. 겹친 요청이 답변을 한 번 더 쌓지 않는다
      expect((await call("GET", `/${id}`)).data).toMatchObject({ cur_question_count: 2 });
    });

    it("제출하지 않은 질문의 결과는 현재 질문이면 LLM_FAILED, 아직 없는 질문이면 404 다", async () => {
      const id = await startInterview();
      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      await finishEvaluation(`/${id}/review`);

      expect((await call("GET", `/${id}/questions/1`)).data).toEqual({ proceed_state: "LLM_FAILED" });
      expect((await call("GET", `/${id}/questions/3`)).status).toBe(404);
    });
  });

  describe("입력 검증은 400", () => {
    const body = (length: number) => "가".repeat(length);
    const invalidReviews: [string, unknown][] = [
      ["끝 줄이 코드 줄 수를 넘음", { comments: [{ start_line: 1, end_line: CODE_LINE_COUNT + 1, body: "의견" }], summary: "" }],
      ["시작 줄이 0", { comments: [{ start_line: 0, end_line: 1, body: "의견" }], summary: "" }],
      ["시작 줄이 끝 줄보다 뒤", { comments: [{ start_line: 5, end_line: 4, body: "의견" }], summary: "" }],
      ["줄 번호가 정수가 아님", { comments: [{ start_line: 1.5, end_line: 2, body: "의견" }], summary: "" }],
      ["본문이 공백만 있음", { comments: [{ start_line: 1, end_line: 1, body: "   " }], summary: "" }],
      ["본문이 상한을 넘음", { comments: [{ start_line: 1, end_line: 1, body: body(CODE_REVIEW_LIMITS.maxCommentBodyLength + 1) }], summary: "" }],
      [
        "코멘트가 상한보다 많음",
        {
          comments: Array.from({ length: CODE_REVIEW_LIMITS.maxCommentCount + 1 }, () => ({ start_line: 1, end_line: 1, body: "의견" })),
          summary: ""
        }
      ],
      ["총평이 상한을 넘음", { comments: [], summary: body(CODE_REVIEW_LIMITS.maxSummaryLength + 1) }],
      ["코멘트와 총평이 모두 비어 있음", { comments: [], summary: "  " }],
      ["코멘트 목록이 배열이 아님", { comments: "없음", summary: "총평" }]
    ];

    it.each(invalidReviews)("리뷰: %s", async (_name, payload) => {
      const id = await startInterview();
      const rejected = await call("POST", `/${id}/review`, payload);

      expect(rejected.status).toBe(400);
      expect(typeof rejected.data.message).toBe("string");
      // 검증에 실패해도 제출한 것으로 치지 않아서 고쳐서 다시 낼 수 있다
      expect((await call("GET", `/${id}`)).data).toMatchObject({ stage: "REVIEW", review: null, cur_question_count: 0 });
      expect((await call("POST", `/${id}/review`, EXAMPLE_REVIEW)).status).toBe(202);
    });

    it("상한과 하한의 경계값은 통과한다", async () => {
      const limits = CODE_REVIEW_LIMITS;
      const id = await startInterview();
      const comments = Array.from({ length: limits.maxCommentCount }, (_, index) => ({
        start_line: index === 0 ? CODE_LINE_COUNT : 1,
        end_line: CODE_LINE_COUNT,
        body: index === 0 ? body(limits.maxCommentBodyLength) : "의견"
      }));
      const submitted = await call("POST", `/${id}/review`, { comments, summary: body(limits.maxSummaryLength) });
      expect(submitted.status).toBe(202);

      const summaryOnly = await startInterview();
      expect((await call("POST", `/${summaryOnly}/review`, { comments: [], summary: "총평만 적었어요." })).status).toBe(202);
    });

    it.each([
      ["비어 있음", ""],
      ["공백만 있음", "   "],
      ["상한을 넘음", "가".repeat(CODE_REVIEW_LIMITS.maxAnswerLength + 1)]
    ])("꼬리질문 답변: %s", async (_name, answer) => {
      const id = await startInterview();
      await call("POST", `/${id}/review`, EXAMPLE_REVIEW);
      await finishEvaluation(`/${id}/review`);

      expect((await call("POST", `/${id}/questions/1/answers`, { answer })).status).toBe(400);
      const accepted = await call("POST", `/${id}/questions/1/answers`, { answer: "가".repeat(CODE_REVIEW_LIMITS.maxAnswerLength) });
      expect(accepted.status).toBe(202);
    });
  });

  it("없는 면접은 404 다", async () => {
    expect((await call("GET", "/1")).status).toBe(404);
    expect((await call("POST", "/1/review", EXAMPLE_REVIEW)).status).toBe(404);
    expect((await call("GET", "/1/report")).status).toBe(404);
  });
});

describe("리뷰 등급 계산", () => {
  // 각 행은 [핵심 포인트 수, 찾은 수, 추가로 유효한 지적 수, 기대 등급] 이고, 명세 4절 표와 가산점 규칙을 따른다
  it.each([
    [3, 0, 0, "F"],
    [3, 0, 1, "D"],
    [3, 0, 2, "C"],
    [3, 1, 0, "C"],
    [3, 1, 1, "C"],
    [3, 1, 2, "B"],
    [3, 2, 0, "B"],
    [3, 2, 1, "B"],
    [3, 2, 2, "A"],
    [3, 3, 0, "A"],
    [3, 3, 9, "A"],
    [4, 1, 0, "D"],
    [4, 1, 2, "C"]
  ] as const)(
    "핵심 포인트 %i개 중 %i개를 찾고 유효한 추가 지적이 %i개이면 %s",
    (coreTotalCount, coreFoundCount, validExtraCount, expected) => {
      expect(calculateReviewRank({ coreTotalCount, coreFoundCount, validExtraCount })).toBe(expected);
    }
  );
});

describe("코멘트 판정", () => {
  const verdictsOf = (comments: ReviewComment[]) =>
    evaluateReview(CODE_REVIEW_PROBLEM, comments).comment_evaluations.map(({ verdict }) => verdict);

  it("예시 리뷰는 기대 판정과 같다", () => {
    const evaluation = evaluateReview(CODE_REVIEW_PROBLEM, [comment(23), comment(28), comment(43), comment(49, 53)]);

    expect(evaluation.comment_evaluations.map(({ verdict }) => verdict)).toEqual([
      "MATCHED",
      "VALID_EXTRA",
      "VALID_EXTRA",
      "MINOR"
    ]);
    expect([evaluation.core_found_count, evaluation.core_total_count, evaluation.extra_valid_count]).toEqual([1, 3, 2]);
    expect(evaluation.answer_rank).toBe("B");
  });

  it("핵심 포인트의 줄 범위를 지적하면 MATCHED 이고, 모두 찾으면 A 다", () => {
    const evaluation = evaluateReview(CODE_REVIEW_PROBLEM, [comment(23), comment(30, 34), comment(41, 45)]);

    expect(evaluation.comment_evaluations.map(({ matched_point_ids }) => matched_point_ids)).toEqual([[1], [2], [3]]);
    expect(evaluation.answer_rank).toBe("A");
  });

  it("코멘트 하나가 여러 핵심 포인트의 줄 범위를 완전히 덮으면 모두 찾은 것으로 본다", () => {
    const evaluation = evaluateReview(CODE_REVIEW_PROBLEM, [comment(23, 45)]);

    expect(evaluation.comment_evaluations).toMatchObject([{ verdict: "MATCHED", matched_point_ids: [1, 2, 3] }]);
    expect(evaluation.core_points.map(({ is_found, matched_comment_ids }) => [is_found, matched_comment_ids])).toEqual([
      [true, [2345]],
      [true, [2345]],
      [true, [2345]]
    ]);
    expect([evaluation.core_found_count, evaluation.extra_valid_count, evaluation.answer_rank]).toEqual([3, 0, "A"]);
  });

  it("핵심 포인트를 완전히 덮은 것만 찾은 것이고, 덮은 것이 없으면 가장 비슷한 기준을 따른다", () => {
    // 23~34줄은 핵심 1번(23)과 2번(30~34)을 덮고, 3번(41~45)은 건드리지 않는다
    expect(evaluateReview(CODE_REVIEW_PROBLEM, [comment(23, 34)]).comment_evaluations[0]).toMatchObject({
      verdict: "MATCHED",
      matched_point_ids: [1, 2]
    });
    // 30~43줄은 핵심 2번(30~34)을 덮고, 41~45줄에는 걸치기만 한다
    expect(evaluateReview(CODE_REVIEW_PROBLEM, [comment(30, 43)]).comment_evaluations[0]).toMatchObject({
      verdict: "MATCHED",
      matched_point_ids: [2]
    });
    // 31~45줄은 핵심 3번(41~45)만 덮는다. 핵심 2번(30~34)은 30줄이 빠져서 덮지 못한다
    expect(evaluateReview(CODE_REVIEW_PROBLEM, [comment(31, 45)]).comment_evaluations[0]).toMatchObject({
      verdict: "MATCHED",
      matched_point_ids: [3]
    });
    // 24~29줄은 어떤 핵심 포인트도 덮지 못해서 기존 규칙대로 가장 비슷한 기준(27~28줄)의 판정을 받는다
    expect(evaluateReview(CODE_REVIEW_PROBLEM, [comment(24, 29)]).comment_evaluations[0]).toMatchObject({
      verdict: "VALID_EXTRA",
      matched_point_ids: []
    });
  });

  it("핵심 포인트 안의 줄이어도 더 좁게 맞는 유효한 추가 지적이 있으면 VALID_EXTRA 다", () => {
    expect(verdictsOf([comment(41), comment(31), comment(36), comment(37)])).toEqual([
      "VALID_EXTRA",
      "MINOR",
      "VALID_EXTRA",
      "INVALID"
    ]);
  });

  it("목록에 없는 줄의 지적은 MINOR 이고, 아무것도 찾지 못하면 F 다", () => {
    const evaluation = evaluateReview(CODE_REVIEW_PROBLEM, [comment(1, 2)]);

    expect(evaluation.comment_evaluations[0].verdict).toBe("MINOR");
    expect(evaluation.answer_rank).toBe("F");
    expect(evaluateReview(CODE_REVIEW_PROBLEM, []).answer_rank).toBe("F");
  });

  it("유효한 추가 지적이 하나뿐이면 가산점이 없고, 사소한 지적은 등급을 바꾸지 않는다", () => {
    expect(evaluateReview(CODE_REVIEW_PROBLEM, [comment(23), comment(28)]).answer_rank).toBe("C");
    expect(evaluateReview(CODE_REVIEW_PROBLEM, [comment(23), comment(24), comment(31), comment(49, 53)]).answer_rank).toBe("C");
  });

  it("꼬리질문 답변은 길수록 높은 등급을 받는다", () => {
    expect(rankFollowUpAnswer("모르겠어요")).toBe("F");
    expect(rankFollowUpAnswer(longAnswer("재고를 비관적 락으로 보호합니다."))).toBe("A");
  });
});

describe("예시 문제 데이터", () => {
  const { problem, core_points, line_verdicts, follow_up_questions } = CODE_REVIEW_PROBLEM;
  const isInsideCode = ({ start_line, end_line }: { start_line: number; end_line: number }) =>
    start_line >= 1 && start_line <= end_line && end_line <= CODE_LINE_COUNT;

  it("코드는 63줄이고, 줄 번호는 1부터 센다", () => {
    const lines = splitCodeLines(problem.code);

    expect(lines).toHaveLength(CODE_LINE_COUNT);
    expect(lines[22]).toContain("public Order createOrder(");
    expect(lines[62]).toBe("}");
  });

  it("핵심 포인트와 기대 판정의 줄 범위는 모두 코드 안에 있다", () => {
    expect(core_points.map(({ line_range }) => line_range)).toEqual([
      { start_line: 23, end_line: 23 },
      { start_line: 30, end_line: 34 },
      { start_line: 41, end_line: 45 }
    ]);
    expect(core_points.every(({ line_range }) => line_range && isInsideCode(line_range))).toBe(true);
    expect(line_verdicts.every(({ line_range }) => isInsideCode(line_range))).toBe(true);
  });

  it("꼬리질문은 최대 질문 수에서 리뷰 제출 1개를 뺀 수만큼 있고, 토큰은 질문 수와 같다", () => {
    expect(follow_up_questions).toHaveLength(CODE_REVIEW_MAX_QUESTION_COUNT - 1);
    expect(CODE_REVIEW_MAX_TOKEN_COUNT).toBe(CODE_REVIEW_MAX_QUESTION_COUNT);
  });
});

describe("줄 나누기", () => {
  it("줄바꿈 기준으로 나누고, 마지막 줄바꿈 뒤의 빈 줄도 한 줄로 센다", () => {
    expect(splitCodeLines("a\nb")).toEqual(["a", "b"]);
    expect(splitCodeLines("a\nb\n")).toEqual(["a", "b", ""]);
  });
});
