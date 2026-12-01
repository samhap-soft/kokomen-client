import Link from "next/link";
import { JSX, useState } from "react";
import { Badge, buttonVariants, Chip } from "@kokomen/ui";
import { captureButtonEvent } from "@/utils/analytics";

interface PracticeField {
  name: string;
  question: string;
}

const FIELD_GROUPS: { label: string; rows: PracticeField[][] }[] = [
  {
    label: "CS 기초",
    rows: [
      [
        { name: "알고리즘/자료구조", question: "스택과 큐의 차이를 설명해 주세요." },
        { name: "데이터베이스", question: "인덱스가 조회 성능을 높이는 원리를 설명해 주세요." },
        { name: "네트워크", question: "TCP와 UDP의 차이를 설명해 주세요." },
        { name: "운영체제", question: "프로세스와 스레드의 차이를 설명해 주세요." }
      ]
    ]
  },
  {
    label: "기술 스택",
    rows: [
      [
        { name: "자바/스프링", question: "스프링의 의존성 주입이 필요한 이유를 설명해 주세요." },
        { name: "자바스크립트/타입스크립트", question: "자바스크립트의 이벤트 루프 동작 방식을 설명해 주세요." },
        { name: "리액트", question: "리액트가 리렌더링을 결정하는 기준을 설명해 주세요." }
      ],
      [
        { name: "프론트엔드", question: "브라우저 렌더링 과정을 설명해 주세요." },
        { name: "인프라", question: "컨테이너와 가상 머신의 차이를 설명해 주세요." }
      ]
    ]
  }
];

/**
 * Figma: 홈 / 연습 분야 선택 (1252:4815)
 *
 * Figma 는 "알고리즘/자료구조"가 선택된 한 장면만 그렸다. 칩을 누르면 오른쪽
 * 미리보기 카드가 해당 분야의 대표 질문으로 바뀐다.
 * 칩은 Figma 에서 상하 padding 4(높이 28~30)로 그려져 있어 Chip default 의
 * padding 8 을 py-1 로 덮는다.
 */
const PracticeFieldSection = (): JSX.Element => {
  const [selected, setSelected] = useState<PracticeField>(
    FIELD_GROUPS[0].rows[0][0]
  );

  return (
    <section
      id="practice-fields"
      className="scroll-mt-24 bg-gray-1 px-4 py-[100px]"
    >
      <div className="mx-auto flex max-w-[1182px] flex-col gap-10">
        <div className="flex flex-col gap-[14px]">
          <p className="text-base font-semibold text-primary-text">
            나에게 필요한 질문부터
          </p>
          <h2 className="text-2xl leading-[1.5] font-bold text-text-primary lg:text-3xl lg:leading-[45px]">
            오늘은 어떤 분야를 연습해볼까요?
          </h2>
          <p className="text-[15px] leading-[23px] text-text-secondary">
            CS 기초부터 나의 기술 스택까지. 관심 분야를 선택해 질문을 미리
            확인해보세요.
          </p>
        </div>

        <div className="flex flex-col gap-10 lg:flex-row lg:items-center lg:gap-[50px]">
          <div className="flex flex-col gap-3 lg:w-[566px] lg:shrink-0">
            {FIELD_GROUPS.map((group) => (
              <div key={group.label} className="flex flex-col gap-3">
                <p className="text-xs leading-[19px] font-medium text-text-secondary">
                  {group.label}
                </p>
                {group.rows.map((row, rowIndex) => (
                  <div key={rowIndex} className="flex flex-wrap gap-2">
                    {row.map((field) => (
                      <Chip
                        key={field.name}
                        active={selected.name === field.name}
                        onClick={() => setSelected(field)}
                        className="py-1"
                      >
                        {field.name}
                      </Chip>
                    ))}
                  </div>
                ))}
              </div>
            ))}
            <p className="text-sm leading-[22px] text-text-secondary">
              ✦ 현직 면접관이 설계한 질문으로 실전에서 필요한 개념을 연습해요.
            </p>
          </div>

          <div
            aria-live="polite"
            className="flex flex-col items-start gap-[18px] rounded-[20px] bg-bg-base p-[30px] lg:w-[566px] lg:shrink-0"
          >
            <Badge appearance="weak" type="brand">
              질문 미리보기
            </Badge>
            <p className="text-2xl leading-9 font-bold text-text-primary">
              {selected.name}
            </p>
            <p className="text-xl leading-[30px] text-text-primary">
              {selected.question}
            </p>
            <p className="text-[13px] leading-5 text-text-secondary">
              이 질문에서 시작해, 꼬리질문까지.
            </p>
            <Link
              href="/interviews"
              onClick={() =>
                captureButtonEvent({ name: "LandingInterviewCTAClicked" })
              }
              className={buttonVariants({ variant: "primary", size: "large" })}
            >
              모의 면접 시작하기
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};

export default PracticeFieldSection;
