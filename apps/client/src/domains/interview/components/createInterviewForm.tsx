import { Category } from "@/api/category";
import useInterviewCreateMutation from "@/domains/interview/hooks/useInterviewCreateMutation";
import {
  InterviewMode,
  InterviewQuestion
} from "@kokomen/types";
import { useModal } from "@kokomen/utils";
import {
  AddIcon,
  AlertIcon,
  Button,
  Chip,
  Modal,
  Skeleton,
  SubtractionIcon,
  Tab,
  Tooltip
} from "@kokomen/ui";
import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import {
  FC,
  FormEvent,
  JSX,
  memo,
  MemoExoticComponent,
  useCallback,
  useState
} from "react";
import QuestionList from "@/domains/interview/components/questionList";
import {
  CATEGORY_GROUPS,
  ETC_CATEGORY_GROUP_TITLE,
  IS_VOICE_MODE_DISABLED,
  MINUTES_PER_QUESTION,
  SAMPLE_QUESTION_COUNT,
  VOICE_MODE_DISABLED_MESSAGE
} from "@/domains/interview/constants";
import { getQuestions } from "@/domains/interview/api/questions";
import { interviewQuestionKeys } from "@/utils/querykeys";
import {
  CODE_REVIEW_MAX_QUESTION_COUNT,
  CODE_REVIEW_MAX_TOKEN_COUNT,
  IS_CODE_REVIEW_AVAILABLE
} from "@/domains/codeReview/constants";
import {
  IS_SYSTEM_DESIGN_AVAILABLE,
  SYSTEM_DESIGN_ESTIMATED_MINUTES,
  SYSTEM_DESIGN_MAX_QUESTION_COUNT,
  SYSTEM_DESIGN_MAX_REQUIREMENT_QUESTION_COUNT,
  SYSTEM_DESIGN_MAX_TOKEN_COUNT
} from "@/domains/systemDesign/constants";

type InterviewKindOption = "BASIC" | "SYSTEM_DESIGN" | "CODE_REVIEW";
/** 분야와 문제 수를 고르지 않고 텍스트로만 진행하는 면접 유형이다 */
type FixedInterviewKind = Exclude<InterviewKindOption, "BASIC">;

type QuestionCountSelectorProps = {
  questionCount: number;
  // eslint-disable-next-line no-unused-vars
  handleQuestionCountChange: (event: "plus" | "minus") => void;
};
const QuestionCountSelector: MemoExoticComponent<
  FC<QuestionCountSelectorProps>
> = memo(
  ({
    questionCount,
    handleQuestionCountChange
  }: QuestionCountSelectorProps) => {
    return (
      <div className="flex flex-col gap-2">
        <h3 className="text-base font-medium text-text-secondary">문제 개수</h3>
        <div className="flex items-center justify-between rounded-xl bg-bg-elevated px-4 py-2">
          <Button
            type="button"
            aria-label="문제 수 줄이기"
            onClick={() => handleQuestionCountChange("minus")}
            className="p-3"
            variant="primary-soft"
          >
            <SubtractionIcon />
          </Button>
          <span
            className="text-2xl font-semibold text-text-primary tabular-nums"
            data-testid="question-count"
          >
            {questionCount}문제
          </span>
          <Button
            type="button"
            aria-label="문제 수 늘리기"
            onClick={() => handleQuestionCountChange("plus")}
            className="p-3"
            variant="primary-soft"
          >
            <AddIcon />
          </Button>
        </div>
      </div>
    );
  }
);
QuestionCountSelector.displayName = "QuestionCountSelector";

type InterviewTypeSelectorProps = {
  selectedInterviewType: InterviewMode;
  // eslint-disable-next-line no-unused-vars
  handleInterviewTypeChange: (type: InterviewMode) => void;
};
const InterviewTypeSelector: MemoExoticComponent<
  FC<InterviewTypeSelectorProps>
> = memo(
  ({
    selectedInterviewType,
    handleInterviewTypeChange
  }: InterviewTypeSelectorProps) => {
    return (
      <div className="flex flex-col gap-2">
        <h3 className="text-base font-medium text-text-secondary">면접 방식</h3>
        <Tab aria-label="면접 방식">
          <Tab.Item
            selected={selectedInterviewType === "TEXT"}
            onClick={() => handleInterviewTypeChange("TEXT")}
          >
            텍스트
          </Tab.Item>
          <Tooltip
            className="flex flex-1"
            tabIndex={IS_VOICE_MODE_DISABLED ? 0 : undefined}
          >
            <Tab.Item
              disabled={IS_VOICE_MODE_DISABLED}
              selected={selectedInterviewType === "VOICE"}
              onClick={() => handleInterviewTypeChange("VOICE")}
            >
              음성
            </Tab.Item>
            {IS_VOICE_MODE_DISABLED && (
              // 오른쪽 끝 탭이라 좁은 화면에서는 가운데 정렬 시 화면 밖으로 넘친다.
              <Tooltip.Content className="max-sm:right-0 max-sm:left-auto max-sm:translate-x-0">
                {VOICE_MODE_DISABLED_MESSAGE}
              </Tooltip.Content>
            )}
          </Tooltip>
        </Tab>
      </div>
    );
  }
);
InterviewTypeSelector.displayName = "InterviewTypeSelector";

type KindIntroStep = { title: string; description: string };

/** 면접 유형을 고르면 왼쪽 분야 선택 자리에 진행 방식을 보여준다 */
const KindIntro = ({
  title,
  description,
  steps,
  notes
}: {
  title: string;
  description: string;
  steps: KindIntroStep[];
  notes: string[];
}): JSX.Element => (
  <div className="flex flex-col gap-8 break-keep rounded-[20px] border border-border bg-bg-elevated px-6 py-8 sm:px-[30px] sm:py-10">
    <div className="flex flex-col gap-2.5">
      <h1 className="text-3xl font-bold text-text-primary">{title}</h1>
      <p className="text-lg text-text-tertiary">{description}</p>
    </div>
    <ol className="flex flex-col gap-4">
      {steps.map((step, index) => (
        <li key={step.title} className="flex gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-bg-light text-sm font-semibold text-primary-text">
            {index + 1}
          </span>
          <div className="flex flex-col gap-1">
            <p className="text-lg font-semibold text-text-primary">{step.title}</p>
            <p className="text-base text-text-secondary">{step.description}</p>
          </div>
        </li>
      ))}
    </ol>
    <div className="flex flex-col gap-1">
      {notes.map((note) => (
        <p key={note} className="text-sm text-text-tertiary">
          {note}
        </p>
      ))}
    </div>
  </div>
);

const SystemDesignIntro = (): JSX.Element => (
  <KindIntro
    title="시스템 설계"
    description="주제를 받고 면접관에게 요구사항을 물어본 뒤, 다이어그램과 설명으로 설계를 제출해요."
    steps={[
      {
        title: "요구사항 확인",
        description: `트래픽 · 데이터 크기 같은 조건을 최대 ${SYSTEM_DESIGN_MAX_REQUIREMENT_QUESTION_COUNT}번 물어봐요. 역질문 1개당 토큰 1개를 써요.`
      },
      {
        title: "개략 설계",
        description: "블록과 연결선으로 전체 구조를 그리고 설명해요. 꼬리질문이 최대 3개 이어져요."
      },
      {
        title: "심화",
        description: "확장성 · 장애 대응 같은 꼬리질문에 답해요. 최대 3개예요."
      }
    ]}
    notes={["다이어그램은 화면이 넓은 태블릿이나 PC에서 그릴 수 있어요."]}
  />
);

const CODE_REVIEW_FOLLOW_UP_COUNT: number = CODE_REVIEW_MAX_QUESTION_COUNT - 1;

const CodeReviewIntro = (): JSX.Element => (
  <KindIntro
    title="코드 리뷰"
    description="동료가 새 파일을 추가한 PR을 리뷰해요. 코드에서 문제를 찾아 코멘트로 남기고, 면접관의 꼬리질문에 답해요."
    steps={[
      {
        title: "리뷰 작성",
        description:
          "줄을 골라 코멘트를 달고, 마지막에 총평을 써서 제출해요. 제출하면 토큰 1개를 써요."
      },
      {
        title: "꼬리질문",
        description: `리뷰를 바탕으로 한 꼬리질문 ${CODE_REVIEW_FOLLOW_UP_COUNT}개에 답해요. 답변을 낼 때마다 토큰 1개를 써요.`
      },
      {
        title: "리포트",
        description: "찾아낸 핵심 포인트와 코멘트별 판정을 볼 수 있어요."
      }
    ]}
    notes={[
      "답변은 텍스트로만 받아요.",
      "코드를 읽고 줄을 고르는 화면이라 PC에서 하는 것을 권장해요."
    ]}
  />
);

/** 코드 리뷰는 목에만 있어서 시간 기준이 따로 없다. 목 시연용 추정치이다 */
const CODE_REVIEW_ESTIMATED_MINUTES: number = 30;

type FixedKindProfile = {
  label: string;
  isAvailable: boolean;
  Intro: () => JSX.Element;
  estimatedMinutes: number;
  /** 설정 칸의 "사용 토큰" 항목에 보여주는 값이다 */
  tokenSummary: string;
  maxTokenCount: number;
  modalDescription: string;
  /** 시작 모달의 주의사항에 나열하는 문구이다 */
  cautions: string[];
};

const FIXED_KIND_PROFILES: Record<FixedInterviewKind, FixedKindProfile> = {
  CODE_REVIEW: {
    label: "코드 리뷰",
    isAvailable: IS_CODE_REVIEW_AVAILABLE,
    Intro: CodeReviewIntro,
    estimatedMinutes: CODE_REVIEW_ESTIMATED_MINUTES,
    tokenSummary: `최대 ${CODE_REVIEW_MAX_TOKEN_COUNT}개 (리뷰와 답변 제출 수만큼)`,
    maxTokenCount: CODE_REVIEW_MAX_TOKEN_COUNT,
    modalDescription: "동료가 새 파일을 추가한 PR을 리뷰해요",
    cautions: [
      "텍스트로만 진행됩니다",
      `최대 토큰 ${CODE_REVIEW_MAX_TOKEN_COUNT}개, 리뷰 제출과 답변 제출 때마다 1개씩 차감됩니다`,
      `총 ${CODE_REVIEW_MAX_QUESTION_COUNT}개의 질문이 진행됩니다(리뷰 1개, 꼬리질문 ${CODE_REVIEW_FOLLOW_UP_COUNT}개)`
    ]
  },
  SYSTEM_DESIGN: {
    label: "시스템 설계",
    isAvailable: IS_SYSTEM_DESIGN_AVAILABLE,
    Intro: SystemDesignIntro,
    estimatedMinutes: SYSTEM_DESIGN_ESTIMATED_MINUTES,
    tokenSummary: `최대 ${SYSTEM_DESIGN_MAX_TOKEN_COUNT}개 (역질문 + 답변 수만큼)`,
    maxTokenCount: SYSTEM_DESIGN_MAX_TOKEN_COUNT,
    modalDescription: "주제는 무작위로 나와요",
    cautions: [
      "텍스트와 다이어그램으로만 진행됩니다",
      `답변은 최대 ${SYSTEM_DESIGN_MAX_QUESTION_COUNT}개이고, 제출할 때마다 토큰 1개가 차감됩니다`,
      `요구사항 단계의 역질문도 1개당 토큰 1개가 차감됩니다(최대 ${SYSTEM_DESIGN_MAX_REQUIREMENT_QUESTION_COUNT}개)`
    ]
  }
};

/** 면접 유형 탭에 놓는 순서이다 */
const FIXED_INTERVIEW_KINDS: FixedInterviewKind[] = [
  "CODE_REVIEW",
  "SYSTEM_DESIGN"
];

const InterviewKindSelector = ({
  selectedKind,
  onChange
}: {
  selectedKind: InterviewKindOption;
  // eslint-disable-next-line no-unused-vars
  onChange: (kind: InterviewKindOption) => void;
}): JSX.Element => (
  <div className="flex flex-col gap-2">
    <h3 className="text-base font-medium text-text-secondary">면접 유형</h3>
    <Tab aria-label="면접 유형">
      <Tab.Item
        selected={selectedKind === "BASIC"}
        onClick={() => onChange("BASIC")}
      >
        기본
      </Tab.Item>
      {FIXED_INTERVIEW_KINDS.map((kind) => {
        const { label, isAvailable } = FIXED_KIND_PROFILES[kind];
        return isAvailable ? (
          <Tab.Item
            key={kind}
            selected={selectedKind === kind}
            onClick={() => onChange(kind)}
          >
            {label}
          </Tab.Item>
        ) : (
          <Tooltip key={kind} className="flex flex-1" tabIndex={0}>
            <Tab.Item disabled selected={false}>
              {label}
            </Tab.Item>
            <Tooltip.Content>준비 중이에요</Tooltip.Content>
          </Tooltip>
        );
      })}
    </Tab>
  </div>
);

const InterviewStartModal = ({
  isOpen,
  closeModal,
  onPressStart,
  questionCount,
  categoryTitle,
  interviewType,
  isLiveCoding,
  kind
}: {
  isOpen: boolean;
  closeModal: () => void;
  onPressStart: () => void;
  questionCount: number;
  categoryTitle: string;
  interviewType: InterviewMode;
  isLiveCoding: boolean;
  kind: InterviewKindOption;
}) => {
  const fixedProfile = kind === "BASIC" ? null : FIXED_KIND_PROFILES[kind];
  const effectiveType: InterviewMode =
    isLiveCoding || fixedProfile ? "TEXT" : interviewType;
  const requiredToken = fixedProfile
    ? fixedProfile.maxTokenCount
    : effectiveType === "VOICE"
      ? questionCount * 2
      : questionCount;
  return (
    <Modal isOpen={isOpen} onClose={closeModal} title="면접 시작하기">
      <div className="space-y-6">
        <div className="text-center">
          <h3 className="text-lg font-semibold text-text-heading mb-2">
            {fixedProfile
              ? `${fixedProfile.label} 면접을 시작하시겠습니까?`
              : `${categoryTitle} 면접을 시작하시겠습니까?`}
          </h3>
          <p className="text-sm text-text-description">
            {fixedProfile
              ? fixedProfile.modalDescription
              : `선택한 카테고리의 ${questionCount}개 문제로 면접을 진행합니다`}
          </p>
        </div>
        {isLiveCoding && interviewType === "VOICE" && (
          <div className="flex items-center gap-2 text-sm text-blue-6 text-center justify-center">
            <AlertIcon size={20} />
            라이브 코딩 문제는 텍스트 모드로 진행됩니다.
          </div>
        )}
        {effectiveType === "VOICE" && (
          <div className="flex items-center gap-2 text-sm text-orange-6 text-center justify-center">
            <AlertIcon size={20} />
            음성 면접은 토큰이 1문제당 2개씩 소모됩니다.
          </div>
        )}

        <div className="bg-fill-quaternary rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-text-heading">
              면접 진행 중 주의사항
            </span>
          </div>
          {fixedProfile ? (
            <ul className="text-sm text-text-description space-y-1 ml-5 break-keep">
              {fixedProfile.cautions.map((caution) => (
                <li key={caution}>• {caution}</li>
              ))}
            </ul>
          ) : (
            <ul className="text-sm text-text-description space-y-1 ml-5">
              <li>• 면접 진행 중에는 면접 중단이 불가능합니다</li>
              <li>
                •{" "}
                {isLiveCoding
                  ? "라이브 코딩(텍스트)"
                  : effectiveType === "VOICE"
                    ? "음성"
                    : "텍스트"}{" "}
                방식으로 면접이 진행됩니다
              </li>
              <li>• 총 {questionCount}개의 문제가 출제됩니다</li>
            </ul>
          )}
        </div>

        <div className="flex gap-3">
          <Button
            type="button"
            variant="secondary"
            size={"large"}
            onClick={closeModal}
            className="flex-1"
          >
            취소
          </Button>
          <Button
            type="button"
            size={"large"}
            variant="primary"
            onClick={onPressStart}
            className="flex-1"
          >
            {fixedProfile
              ? `시작하기(토큰 최대 ${requiredToken}개)`
              : `시작하기(토큰 ${requiredToken}개 소모)`}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

const groupCategories = (
  categories: Category[]
): { title: string; categories: Category[] }[] => {
  const groupedKeys = new Set(CATEGORY_GROUPS.flatMap((group) => group.keys));
  const groups = CATEGORY_GROUPS.map((group) => ({
    title: group.title,
    categories: group.keys
      .map((key) => categories.find((category) => category.key === key))
      .filter((category): category is Category => category !== undefined)
  }));
  const etcCategories = categories.filter(
    (category) => !groupedKeys.has(category.key)
  );
  return [
    ...groups,
    { title: ETC_CATEGORY_GROUP_TITLE, categories: etcCategories }
  ].filter((group) => group.categories.length > 0);
};

/**
 * 선택한 분야의 질문 목록에서 앞쪽 몇 개를 예시로 보여준다.
 * "질문 직접 고르기" 모달과 같은 쿼리 키를 써서 캐시를 공유한다.
 */
const SampleQuestions = ({ category }: { category: string }): JSX.Element | null => {
  const { data: questions, isPending } = useQuery({
    queryKey: interviewQuestionKeys.byCategory(category),
    queryFn: () => getQuestions(category),
    staleTime: 1000 * 60 * 60 * 24,
    gcTime: 1000 * 60 * 60 * 24
  });

  // 라이브 코딩 문제는 본문이 마크다운이라 한 줄 예시로 맞지 않는다.
  const sampleQuestions = (questions ?? [])
    .filter((question) => question.question_type !== "CODE")
    .slice(0, SAMPLE_QUESTION_COUNT);

  if (!isPending && sampleQuestions.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-base font-medium text-text-secondary">
        이런 질문이 나와요
      </p>
      <ul className="flex flex-col gap-1.5">
        {isPending
          ? Array.from({ length: SAMPLE_QUESTION_COUNT }, (_, index) => (
              <Skeleton key={index} className="h-7 w-3/4 rounded-md bg-fill-tertiary" />
            ))
          : sampleQuestions.map((question) => (
              <li
                key={question.id}
                className="flex items-center gap-2.5 text-lg font-semibold text-text-primary"
              >
                <span className="size-1 shrink-0 rounded-full bg-text-primary" />
                {question.content}
              </li>
            ))}
      </ul>
    </div>
  );
};

const DEFAULT_INTERVIEW_CONFIGS = {
  MAX_QUESTION_COUNT: 10,
  MIN_QUESTION_COUNT: 3,
  INTERVIEW_TYPE: "TEXT"
};
const CreateInterviewForm = ({
  categories
}: {
  categories: Category[];
}): JSX.Element => {
  const [selectedCategory, setSelectedCategory] = useState<Category>(
    categories[0]
  );
  const [questionCount, setQuestionCount] = useState<number>(
    DEFAULT_INTERVIEW_CONFIGS.MIN_QUESTION_COUNT as number
  );
  const [selectedInterviewType, setSelectedInterviewType] =
    useState<InterviewMode>(
      DEFAULT_INTERVIEW_CONFIGS.INTERVIEW_TYPE as InterviewMode
    );
  const [selectedQuestions, setSelectedQuestions] =
    useState<InterviewQuestion | null>(null);
  const [interviewKind, setInterviewKind] =
    useState<InterviewKindOption>("BASIC");
  const fixedProfile =
    interviewKind === "BASIC" ? null : FIXED_KIND_PROFILES[interviewKind];
  const { isOpen, openModal, closeModal } = useModal();
  const {
    isOpen: isQuestionListOpen,
    openModal: openQuestionListModal,
    closeModal: closeQuestionListModal
  } = useModal();
  const {
    createRandomInterviewMutation,
    createCustomInterviewMutation,
    createSystemDesignInterviewMutation,
    createCodeReviewInterviewMutation
  } = useInterviewCreateMutation({ onMutate: () => closeQuestionListModal() });

  const handleQuestionCountChange = useCallback((event: "plus" | "minus") => {
    setQuestionCount((prev) =>
      event === "plus"
        ? Math.min(DEFAULT_INTERVIEW_CONFIGS.MAX_QUESTION_COUNT, prev + 1)
        : Math.max(DEFAULT_INTERVIEW_CONFIGS.MIN_QUESTION_COUNT, prev - 1)
    );
  }, []);

  const handleInterviewTypeChange = useCallback((type: InterviewMode) => {
    setSelectedInterviewType(type);
  }, []);

  // 다른 유형으로 옮기면 직접 고른 질문을 지운다.
  // 지우지 않으면 기본 탭으로 돌아와 랜덤 질문으로 시작해도 이전 질문으로 면접이 만들어진다.
  const handleInterviewKindChange = useCallback(
    (kind: InterviewKindOption) => {
      if (kind === interviewKind) return;
      setInterviewKind(kind);
      setSelectedQuestions(null);
    },
    [interviewKind]
  );

  const handleNewInterview = useCallback(
    (selectedQuestions: InterviewQuestion | null) => {
      if (selectedQuestions) {
        const isCode = selectedQuestions.question_type === "CODE";
        createCustomInterviewMutation.mutate({
          rootQuestionId: selectedQuestions.id,
          maxQuestionCount: questionCount,
          mode: isCode ? "TEXT" : selectedInterviewType,
          questionType: selectedQuestions.question_type,
          category: selectedCategory.key
        });
      } else {
        createRandomInterviewMutation.mutate({
          category: selectedCategory.key,
          max_question_count: questionCount,
          mode: selectedInterviewType
        });
      }
    },
    [
      selectedCategory,
      questionCount,
      selectedInterviewType,
      createCustomInterviewMutation,
      createRandomInterviewMutation
    ]
  );

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      openModal();
    },
    [openModal]
  );

  const handleConfirmStart = useCallback(() => {
    closeModal();
    if (interviewKind === "SYSTEM_DESIGN") {
      createSystemDesignInterviewMutation.mutate();
      return;
    }
    if (interviewKind === "CODE_REVIEW") {
      createCodeReviewInterviewMutation.mutate();
      return;
    }
    handleNewInterview(selectedQuestions);
  }, [
    closeModal,
    interviewKind,
    createSystemDesignInterviewMutation,
    createCodeReviewInterviewMutation,
    handleNewInterview,
    selectedQuestions
  ]);

  const handleSelectQuestion = (question: InterviewQuestion) =>
    setSelectedQuestions(question);

  const isPending =
    createCustomInterviewMutation.isPending ||
    createRandomInterviewMutation.isPending ||
    createSystemDesignInterviewMutation.isPending ||
    createCodeReviewInterviewMutation.isPending;

  const groupedCategories = groupCategories(categories);
  const requiredToken =
    selectedInterviewType === "VOICE" ? questionCount * 2 : questionCount;

  return (
    <form
      className="flex w-full flex-col gap-6 lg:flex-row lg:items-stretch"
      onSubmit={handleSubmit}
    >
      <div className="flex min-w-0 flex-col gap-[30px] lg:w-[680px] lg:shrink-0">
        {fixedProfile ? (
          <fixedProfile.Intro />
        ) : (
          <>
        {/* 분야 선택 */}
        <nav className="flex flex-col gap-4" aria-label="면접 분야">
          {groupedCategories.map((group) => (
            <div key={group.title} className="flex flex-col gap-1.5">
              <p className="text-lg font-medium text-text-secondary">
                {group.title}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {group.categories.map((category) => (
                  <Chip
                    key={category.key}
                    size="large"
                    role="tab"
                    aria-selected={selectedCategory.key === category.key}
                    active={selectedCategory.key === category.key}
                    onClick={() => setSelectedCategory(category)}
                  >
                    {category.title}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* 카테고리 소개 */}
        <div className="flex flex-col gap-11 rounded-[20px] border border-border bg-bg-elevated px-6 py-8 sm:px-[30px] sm:py-10">
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            {/* 카테고리 이미지는 서버(image_url)가 준다. 높이 84px 기준으로 가운데 둔다 */}
            <div className="flex size-[108px] shrink-0 items-center justify-center overflow-hidden rounded-[30px] bg-primary-1">
              <Image
                src={selectedCategory.image_url}
                alt={selectedCategory.title}
                width={92}
                height={84}
                priority
                className="h-[84px] w-auto max-w-[92px] object-contain"
              />
            </div>
            <div className="flex flex-1 flex-col gap-2.5 text-center sm:text-left">
              <h1 className="text-3xl font-bold text-text-primary">
                {selectedCategory.title}
              </h1>
              <p className="text-lg text-text-tertiary">
                {selectedCategory.description}
              </p>
            </div>
          </div>
          <SampleQuestions category={selectedCategory.key} />
        </div>
          </>
        )}
      </div>

      {/* 설정 */}
      <div className="flex flex-col justify-center gap-7 rounded-[20px] border border-border bg-fill-quaternary px-6 py-10 sm:px-[30px] lg:flex-1 lg:py-[60px]">
        <div className="flex flex-col gap-5">
          <InterviewKindSelector
            selectedKind={interviewKind}
            onChange={handleInterviewKindChange}
          />
          {fixedProfile ? (
            <p className="text-sm text-text-tertiary">
              {fixedProfile.label} 면접은 텍스트로만 진행돼요.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <p className="text-base font-medium text-text-secondary">
                  출제 분야
                </p>
                <p className="text-3xl font-bold text-text-primary">
                  {selectedCategory.title}
                </p>
              </div>
              <QuestionCountSelector
                questionCount={questionCount}
                handleQuestionCountChange={handleQuestionCountChange}
              />
              <InterviewTypeSelector
                selectedInterviewType={selectedInterviewType}
                handleInterviewTypeChange={handleInterviewTypeChange}
              />
            </>
          )}
        </div>
        <hr className="border-gray-3" />
        <dl className="flex flex-col gap-2 text-base font-medium text-text-secondary">
          <div className="flex justify-between">
            <dt>예상 소요</dt>
            <dd>
              약{" "}
              {fixedProfile
                ? fixedProfile.estimatedMinutes
                : questionCount * MINUTES_PER_QUESTION}
              분
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>사용 토큰</dt>
            <dd>
              {fixedProfile ? fixedProfile.tokenSummary : `${requiredToken}개`}
            </dd>
          </div>
        </dl>
        <div className="flex flex-col gap-2">
          <Button
            type="submit"
            disabled={isPending}
            size={"xl"}
            className="w-full"
            variant="primary"
          >
            {isPending
              ? "면접 시작 중..."
              : fixedProfile
                ? `${fixedProfile.label} 면접 시작하기`
                : "랜덤 질문으로 시작하기"}
          </Button>
          {!fixedProfile && (
            <Button
              type="button"
              variant={"secondary"}
              disabled={isPending}
              size={"xl"}
              className="w-full bg-bg-elevated"
              onClick={openQuestionListModal}
            >
              질문 직접 고르기
            </Button>
          )}
        </div>
      </div>

      <QuestionList
        isOpen={isQuestionListOpen}
        closeModal={closeQuestionListModal}
        category={selectedCategory.key}
        onSelectQuestion={handleSelectQuestion}
      />
      <InterviewStartModal
        isOpen={isOpen}
        closeModal={closeModal}
        onPressStart={handleConfirmStart}
        questionCount={questionCount}
        categoryTitle={selectedCategory.title}
        interviewType={selectedInterviewType}
        isLiveCoding={selectedQuestions?.question_type === "CODE"}
        kind={interviewKind}
      />
    </form>
  );
};

export default CreateInterviewForm;
