import type {
  AnswerScore,
  CodeReviewAnswerProceedState,
  CodeReviewFollowUp,
  CodeReviewInterview,
  CodeReviewReport,
  CodeReviewStepResult,
  CodeReviewSubmitRequest,
  CodeReviewSubmittedReview,
  ReviewComment,
  ReviewCommentInput
} from "@kokomen/types";
import { delay, http, HttpResponse, type RequestHandler } from "msw";
import {
  CODE_REVIEW_LIMITS,
  CODE_REVIEW_MAX_QUESTION_COUNT
} from "@/domains/codeReview/constants";
import { splitCodeLines } from "@/domains/codeReview/utils/splitCodeLines";
import { evaluateReview, rankFollowUpAnswer } from "@/mocks/codeReviewJudge";
import { CODE_REVIEW_PROBLEM } from "@/mocks/fixtures/codeReview";

/**
 * 코드 리뷰 면접 MSW 목이다(API 초안).
 *
 * 브라우저에서는 NEXT_PUBLIC_API_MOCKING 이나 NEXT_PUBLIC_CODE_REVIEW_MOCK 이 enabled 일 때 켜진다(src/mocks/browser.ts).
 * jest 에서는 server.use(...codeReviewHandlers) 로 같은 핸들러를 쓴다.
 * 새로고침해도 이어서 볼 수 있도록 상태를 sessionStorage 에 함께 둔다.
 */

const FOLLOW_UP_COUNT: number = CODE_REVIEW_MAX_QUESTION_COUNT - 1;
const CODE_LINE_COUNT: number = splitCodeLines(CODE_REVIEW_PROBLEM.problem.code).length;
/** 평가를 요청한 뒤 처음 이 횟수만큼의 조회에는 LLM_PENDING 을 돌려준다 */
const LLM_PENDING_POLL_COUNT: number = 2;
/**
 * 이 문구가 들어 있는 리뷰(코멘트 본문이나 총평)와 꼬리질문 답변은 평가에 실패한다.
 * 평가 실패와 재제출 흐름을 화면에서 시연하고 테스트할 때만 쓴다.
 */
export const CODE_REVIEW_FAILURE_PHRASE: string = "[평가 실패 시연]";
const STORAGE_KEY: string = "kokomen:mock:code-review";
/** 실제 면접 id 와 시스템 설계 목 id 에 겹치지 않도록 큰 수에서 시작한다 */
const MOCK_ID_START: number = 910001;
const RANK_POINTS: Record<AnswerScore, number> = {
  A: 100,
  B: 80,
  C: 60,
  D: 40,
  F: 20
};
const FOLLOW_UP_FEEDBACK: Record<AnswerScore, string> = {
  A: "코드의 어느 줄에서 어떤 문제가 생기는지 근거와 해결 방법을 함께 설명했어요.",
  B: "문제를 정확히 이해하고 설명했어요. 해결 방법을 코드 수준으로 더하면 더 좋아요.",
  C: "방향은 맞지만 근거가 짧아요. 어떤 상황에서 문제가 생기는지 예를 들어 보세요.",
  D: "결론만 있고 이유가 부족해요. 코드를 다시 보면서 문제가 생기는 경로를 따라가 보세요.",
  F: "질문과 관련된 설명이 거의 없어요. 해당 부분의 코드를 다시 읽어 보세요."
};

/**
 * 평가를 요청한 뒤 조회를 받은 횟수를 함께 둔다. LLM_PENDING_POLL_COUNT 를 넘으면 평가가 끝나고,
 * will_fail 이면 완료 대신 실패로 끝난다.
 */
type Evaluable = { poll_count: number; will_fail: boolean };
type Submitted<T> = T & Evaluable;
/** 평가가 끝나지 않은 제출의 상태이다. 폴링 응답의 proceed_state 와 같은 값이다 */
type Unfinished = Exclude<CodeReviewAnswerProceedState, "NONE">;

type MockReview = Submitted<CodeReviewSubmittedReview>;
type MockAnswer = Submitted<{ question_id: number; answer: string }>;

type MockState = {
  interview_id: number;
  review: MockReview | null;
  answers: MockAnswer[];
};

/**
 * 면접은 리뷰 작성 중, 리뷰 평가 중, 꼬리질문, 끝 순서로 진행한다. 단계마다 쓰는 값만 갖는다.
 * 평가에 실패한 리뷰는 REVIEW_EVALUATING 에, 실패한 답변은 FOLLOW_UP 에 머물러서 같은 내용을 다시 제출할 수 있다.
 */
type Phase =
  | { name: "WRITING" }
  | { name: "REVIEW_EVALUATING"; review: MockReview; evaluation: Unfinished }
  | {
      name: "FOLLOW_UP";
      review: MockReview;
      question_id: number;
      /** 현재 질문에 제출한 답변의 상태이며, 제출한 답변이 없으면 NONE 이다 */
      answer_state: CodeReviewAnswerProceedState;
    }
  | { name: "FINISHED"; review: MockReview };

const store: Map<number, MockState> = new Map();

/** 화면에서 로딩 상태가 보이도록 응답을 조금 늦춘다. jest 에서는 기다리지 않는다 */
const respondAfter = (ms: number): Promise<void> =>
  delay(process.env.NODE_ENV === "test" ? 0 : ms);

const persist = (): void => {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...store.entries()]));
  } catch {
    // jest 등 sessionStorage 가 없으면 메모리에만 둔다
  }
};

const restore = (): void => {
  if (store.size > 0) return;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    for (const [id, state] of JSON.parse(raw) as [number, MockState][]) {
      store.set(id, state);
    }
  } catch {
    // 깨진 값이면 새로 시작한다
  }
};

export const resetCodeReviewMock = (): void => {
  store.clear();
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // 무시한다
  }
};

const evaluationOf = ({
  poll_count,
  will_fail
}: Evaluable): Unfinished | "COMPLETED" => {
  if (poll_count <= LLM_PENDING_POLL_COUNT) return "LLM_PENDING";
  return will_fail ? "LLM_FAILED" : "COMPLETED";
};

const isCompleted = (item: Evaluable): boolean =>
  evaluationOf(item) === "COMPLETED";

/** 제출한 답변이 없거나 평가가 끝났으면 NONE 으로 바꾼다 */
const answerStateOf = (item: Evaluable | undefined): CodeReviewAnswerProceedState => {
  if (!item) return "NONE";
  const evaluation = evaluationOf(item);
  return evaluation === "COMPLETED" ? "NONE" : evaluation;
};

const getPhase = (state: MockState): Phase => {
  if (!state.review) return { name: "WRITING" };
  const reviewEvaluation = evaluationOf(state.review);
  if (reviewEvaluation !== "COMPLETED") {
    return {
      name: "REVIEW_EVALUATING",
      review: state.review,
      evaluation: reviewEvaluation
    };
  }
  const answeredCount = state.answers.filter(isCompleted).length;
  const questionId = answeredCount + 1;
  return answeredCount >= FOLLOW_UP_COUNT
    ? { name: "FINISHED", review: state.review }
    : {
        name: "FOLLOW_UP",
        review: state.review,
        question_id: questionId,
        answer_state: answerStateOf(
          state.answers.find((item) => item.question_id === questionId)
        )
      };
};

const getQuestion = (questionId: number): string =>
  CODE_REVIEW_PROBLEM.follow_up_questions[questionId - 1];

const toSubmittedReview = ({
  comments,
  summary
}: MockReview): CodeReviewSubmittedReview => ({ comments, summary });

const toFollowUp = ({ question_id, answer }: MockAnswer): CodeReviewFollowUp => ({
  question_id,
  question: getQuestion(question_id),
  answer
});

/** core_points 와 poll_count 같은 내부 값은 응답에서 뺀다 */
const toInterview = (state: MockState): CodeReviewInterview => {
  const phase = getPhase(state);
  const base = {
    interview_id: state.interview_id,
    interview_type: "CODE_REVIEW" as const,
    difficulty: CODE_REVIEW_PROBLEM.difficulty,
    problem: CODE_REVIEW_PROBLEM.problem,
    prev_questions_and_answers: state.answers
      .filter(isCompleted)
      .map(toFollowUp),
    // 제출한 수라서 평가 중이거나 실패한 제출도 센다. 같은 내용을 다시 제출하면 이전 제출을 대신하므로 늘지 않는다
    cur_question_count: (state.review ? 1 : 0) + state.answers.length,
    max_question_count: CODE_REVIEW_MAX_QUESTION_COUNT
  };
  switch (phase.name) {
    case "WRITING":
      return {
        ...base,
        interview_state: "IN_PROGRESS",
        stage: "REVIEW",
        review: null,
        cur_question_id: null,
        cur_question: null,
        cur_answer_proceed_state: "NONE"
      };
    case "REVIEW_EVALUATING":
      return {
        ...base,
        interview_state: "IN_PROGRESS",
        stage: "REVIEW",
        review: toSubmittedReview(phase.review),
        cur_question_id: null,
        cur_question: null,
        cur_answer_proceed_state: phase.evaluation
      };
    case "FOLLOW_UP":
      return {
        ...base,
        interview_state: "IN_PROGRESS",
        stage: "FOLLOW_UP",
        review: toSubmittedReview(phase.review),
        cur_question_id: phase.question_id,
        cur_question: getQuestion(phase.question_id),
        cur_answer_proceed_state: phase.answer_state
      };
    case "FINISHED":
      return {
        ...base,
        interview_state: "FINISHED",
        stage: "FOLLOW_UP",
        review: toSubmittedReview(phase.review),
        cur_question_id: null,
        cur_question: null
      };
  }
};

const reviewStepResult = (review: MockReview): CodeReviewStepResult => ({
  interview_state: "IN_PROGRESS",
  stage: "FOLLOW_UP",
  cur_answer_rank: evaluateReview(CODE_REVIEW_PROBLEM, review.comments).answer_rank,
  next_question_id: 1,
  next_question: getQuestion(1)
});

const answerStepResult = ({
  question_id,
  answer
}: MockAnswer): CodeReviewStepResult => {
  const cur_answer_rank = rankFollowUpAnswer(answer);
  return question_id >= FOLLOW_UP_COUNT
    ? {
        interview_state: "FINISHED",
        stage: "FOLLOW_UP",
        cur_answer_rank,
        next_question_id: null,
        next_question: null
      }
    : {
        interview_state: "IN_PROGRESS",
        stage: "FOLLOW_UP",
        cur_answer_rank,
        next_question_id: question_id + 1,
        next_question: getQuestion(question_id + 1)
      };
};

const buildReport = (state: MockState, review: MockReview): CodeReviewReport => {
  const evaluation = evaluateReview(CODE_REVIEW_PROBLEM, review.comments);
  const invalidCount = evaluation.comment_evaluations.filter(
    ({ verdict }) => verdict === "INVALID"
  ).length;
  const missedCount = evaluation.core_total_count - evaluation.core_found_count;
  const feedbacks = state.answers.map((item) => {
    const answerRank = rankFollowUpAnswer(item.answer);
    return {
      ...toFollowUp(item),
      answer_rank: answerRank,
      answer_feedback: FOLLOW_UP_FEEDBACK[answerRank]
    };
  });
  const ranks = [evaluation.answer_rank, ...feedbacks.map((item) => item.answer_rank)];
  const totalScore = Math.round(
    ranks.reduce((sum, rank) => sum + RANK_POINTS[rank], 0) / ranks.length
  );
  return {
    interview_id: state.interview_id,
    difficulty: CODE_REVIEW_PROBLEM.difficulty,
    problem: CODE_REVIEW_PROBLEM.problem,
    total_score: totalScore,
    total_feedback:
      totalScore >= 80
        ? "핵심 문제를 대부분 짚었고 꼬리질문에도 근거를 들어 답했어요. 동시성처럼 놓치기 쉬운 문제까지 확인해 보세요."
        : totalScore >= 60
          ? "리뷰의 방향은 좋지만 놓친 핵심 문제가 있어요. 요구사항과 코드를 한 줄씩 비교해 보세요."
          : "핵심 문제를 거의 찾지 못했어요. 요구사항을 하나씩 짚으면서 코드가 지키는지 확인해 보세요.",
    difficulty_comment: CODE_REVIEW_PROBLEM.difficulty_comment,
    review: {
      ...toSubmittedReview(review),
      answer_rank: evaluation.answer_rank,
      answer_feedback: [
        `핵심 포인트 ${evaluation.core_total_count}개 중 ${evaluation.core_found_count}개를 찾았어요.`,
        evaluation.extra_valid_count > 0 &&
          `추가로 유효한 지적이 ${evaluation.extra_valid_count}개 있어요.`,
        missedCount > 0 && "놓친 부분은 꼬리질문으로 다시 확인했어요.",
        invalidCount > 0 && `근거를 찾기 어려운 지적이 ${invalidCount}개 있어요.`
      ]
        .filter(Boolean)
        .join(" ")
    },
    core_points: evaluation.core_points,
    comment_evaluations: evaluation.comment_evaluations,
    core_found_count: evaluation.core_found_count,
    core_total_count: evaluation.core_total_count,
    extra_valid_count: evaluation.extra_valid_count,
    feedbacks,
    // 목에서는 이번 점수만큼 오른 것으로 보여 준다
    user_prev_score: 1200,
    user_cur_score: 1200 + totalScore,
    user_prev_rank: "C",
    user_cur_rank: "C"
  };
};

const findState = (id: string | readonly string[] | undefined): MockState | null => {
  restore();
  const numericId = Number(Array.isArray(id) ? id[0] : id);
  return store.get(numericId) ?? null;
};

const notFound = (): HttpResponse<{ message: string }> =>
  HttpResponse.json({ message: "면접을 찾을 수 없어요." }, { status: 404 });

const badRequest = (message: string): HttpResponse<{ message: string }> =>
  HttpResponse.json({ message }, { status: 400 });

const conflict = (message: string): HttpResponse<{ message: string }> =>
  HttpResponse.json({ message }, { status: 409 });

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

const invalid = (message: string): { ok: false; message: string } => ({
  ok: false,
  message
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isLine = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= CODE_LINE_COUNT;

const parseComment = (value: unknown): Parsed<ReviewCommentInput> => {
  if (!isRecord(value)) return invalid("코멘트 형식이 맞지 않아요.");
  const { start_line, end_line, body } = value;
  if (!isLine(start_line) || !isLine(end_line) || start_line > end_line) {
    return invalid(
      `코멘트 위치는 1~${CODE_LINE_COUNT}줄 안에서 시작 줄부터 끝 줄 순서로 정해 주세요.`
    );
  }
  if (
    typeof body !== "string" ||
    body.trim() === "" ||
    body.length > CODE_REVIEW_LIMITS.maxCommentBodyLength
  ) {
    return invalid(
      `코멘트 본문은 1~${CODE_REVIEW_LIMITS.maxCommentBodyLength}자로 적어 주세요.`
    );
  }
  return { ok: true, value: { start_line, end_line, body } };
};

const parseReviewRequest = (body: unknown): Parsed<CodeReviewSubmitRequest> => {
  if (
    !isRecord(body) ||
    !Array.isArray(body.comments) ||
    typeof body.summary !== "string"
  ) {
    return invalid("리뷰 형식이 맞지 않아요.");
  }
  const rawComments = body.comments;
  const summary = body.summary;
  if (rawComments.length > CODE_REVIEW_LIMITS.maxCommentCount) {
    return invalid(
      `코멘트는 ${CODE_REVIEW_LIMITS.maxCommentCount}개까지 달 수 있어요.`
    );
  }
  if (summary.length > CODE_REVIEW_LIMITS.maxSummaryLength) {
    return invalid(
      `총평은 ${CODE_REVIEW_LIMITS.maxSummaryLength}자까지 적을 수 있어요.`
    );
  }
  if (rawComments.length === 0 && summary.trim() === "") {
    return invalid("코멘트나 총평 중 하나는 적어 주세요.");
  }
  const comments: ReviewCommentInput[] = [];
  for (const raw of rawComments) {
    const parsed = parseComment(raw);
    if (!parsed.ok) return parsed;
    comments.push(parsed.value);
  }
  return { ok: true, value: { comments, summary } };
};

const parseAnswerRequest = (body: unknown): Parsed<string> => {
  const answer = isRecord(body) ? body.answer : undefined;
  if (
    typeof answer !== "string" ||
    answer.trim() === "" ||
    answer.length > CODE_REVIEW_LIMITS.maxAnswerLength
  ) {
    return invalid(
      `답변은 1~${CODE_REVIEW_LIMITS.maxAnswerLength}자로 적어 주세요.`
    );
  }
  return { ok: true, value: answer };
};

/** comment_id 는 제출 순서대로 붙이고, 목록은 start_line 순(같으면 제출 순)으로 정렬한다 */
const toComments = (inputs: ReviewCommentInput[]): ReviewComment[] =>
  inputs
    .map((input, index) => ({ ...input, comment_id: index + 1 }))
    .sort((a, b) => a.start_line - b.start_line);

const BASE: string = "*/interviews/code-review";

export const codeReviewHandlers: RequestHandler[] = [
  http.post(`${BASE}`, async () => {
    restore();
    const id = Math.max(MOCK_ID_START - 1, ...store.keys()) + 1;
    store.set(id, { interview_id: id, review: null, answers: [] });
    persist();
    await respondAfter(300);
    return HttpResponse.json({ interview_id: id }, { status: 201 });
  }),

  http.get(`${BASE}/:interviewId`, async ({ params }) => {
    const state = findState(params.interviewId);
    if (!state) return notFound();
    await respondAfter(200);
    return HttpResponse.json(toInterview(state));
  }),

  http.post(`${BASE}/:interviewId/review`, async ({ params, request }) => {
    // 본문을 먼저 읽는다. 단계 검사와 상태 변경 사이에 await 가 있으면 겹친 요청이 둘 다 통과한다
    const body = await request.json().catch(() => null);
    const state = findState(params.interviewId);
    if (!state) return notFound();
    // 평가에 실패한 리뷰는 같은 리뷰를 다시 제출할 수 있다
    const phase = getPhase(state);
    const canSubmit =
      phase.name === "WRITING" ||
      (phase.name === "REVIEW_EVALUATING" && phase.evaluation === "LLM_FAILED");
    if (!canSubmit) return conflict("이미 리뷰를 제출했어요.");
    const parsed = parseReviewRequest(body);
    if (!parsed.ok) return badRequest(parsed.message);
    const { comments, summary } = parsed.value;
    state.review = {
      comments: toComments(comments),
      summary,
      poll_count: 0,
      will_fail:
        summary.includes(CODE_REVIEW_FAILURE_PHRASE) ||
        comments.some((item) => item.body.includes(CODE_REVIEW_FAILURE_PHRASE))
    };
    persist();
    await respondAfter(300);
    return new HttpResponse(null, { status: 202 });
  }),

  http.get(`${BASE}/:interviewId/review`, async ({ params }) => {
    const state = findState(params.interviewId);
    if (!state) return notFound();
    if (!state.review) return conflict("아직 리뷰를 제출하지 않았어요.");
    const { review } = state;
    review.poll_count += 1;
    const evaluation = evaluationOf(review);
    persist();
    await respondAfter(200);
    return HttpResponse.json(
      evaluation === "COMPLETED"
        ? { proceed_state: "COMPLETED", ...reviewStepResult(review) }
        : { proceed_state: evaluation }
    );
  }),

  http.post(`${BASE}/:interviewId/questions/:questionId/answers`, async ({ params, request }) => {
    // 리뷰 제출과 같은 이유로 본문을 먼저 읽고, 검사부터 상태 변경까지는 await 없이 잇는다
    const body = await request.json().catch(() => null);
    const state = findState(params.interviewId);
    if (!state) return notFound();
    const phase = getPhase(state);
    if (phase.name === "FINISHED") return conflict("이미 끝난 면접이에요.");
    if (phase.name !== "FOLLOW_UP") return conflict("리뷰를 제출하고 평가가 끝난 뒤에 답할 수 있어요.");
    if (Number(params.questionId) !== phase.question_id) return conflict("지금 질문이 아니에요.");
    // 평가에 실패한 답변은 같은 질문에 다시 답할 수 있다
    if (phase.answer_state === "LLM_PENDING") return conflict("이미 답변을 제출했어요.");
    const parsed = parseAnswerRequest(body);
    if (!parsed.ok) return badRequest(parsed.message);
    state.answers = [
      ...state.answers.filter((item) => item.question_id !== phase.question_id),
      {
        question_id: phase.question_id,
        answer: parsed.value,
        poll_count: 0,
        will_fail: parsed.value.includes(CODE_REVIEW_FAILURE_PHRASE)
      }
    ];
    persist();
    await respondAfter(300);
    return new HttpResponse(null, { status: 202 });
  }),

  http.get(`${BASE}/:interviewId/questions/:questionId`, async ({ params }) => {
    const state = findState(params.interviewId);
    if (!state) return notFound();
    const questionId = Number(params.questionId);
    const answer = state.answers.find((item) => item.question_id === questionId);
    if (!answer) {
      // 지금 질문이면 낸 기록이 없는 것(LLM_FAILED), 아직 없는 질문이면 404 다
      const phase = getPhase(state);
      return phase.name === "FOLLOW_UP" && phase.question_id === questionId
        ? HttpResponse.json({ proceed_state: "LLM_FAILED" })
        : HttpResponse.json({ message: "질문을 찾을 수 없어요." }, { status: 404 });
    }
    answer.poll_count += 1;
    const evaluation = evaluationOf(answer);
    persist();
    await respondAfter(200);
    return HttpResponse.json(
      evaluation === "COMPLETED"
        ? { proceed_state: "COMPLETED", ...answerStepResult(answer) }
        : { proceed_state: evaluation }
    );
  }),

  http.get(`${BASE}/:interviewId/report`, async ({ params }) => {
    const state = findState(params.interviewId);
    if (!state) return notFound();
    const phase = getPhase(state);
    if (phase.name !== "FINISHED") {
      return conflict("면접이 끝나야 리포트를 볼 수 있어요.");
    }
    await respondAfter(300);
    return HttpResponse.json(buildReport(state, phase.review));
  })
];
