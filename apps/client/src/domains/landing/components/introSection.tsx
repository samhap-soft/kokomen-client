import { JSX } from "react";

const PREPARATION_STEPS: string[] = ["01  서류 점검", "02  실전 연습", "03  답변 보완"];

/** Figma: 홈 / 면접 준비 흐름 (1252:4430) */
const IntroSection = (): JSX.Element => (
  <section className="bg-bg-base px-4 pt-[60px] pb-[66px]">
    <div className="mx-auto flex max-w-[1182px] flex-col items-center gap-5 text-center">
      <p className="text-base font-semibold text-primary-text">
        면접 준비, 꼬꼬면과 차근차근
      </p>
      <h2 className="text-3xl leading-[1.5] font-bold text-text-primary lg:text-[44px] lg:leading-[66px]">
        서류부터 말하기까지,
        <br />
        막히는 순간을 자신감으로 바꿔요
      </h2>
      <p className="text-base leading-[27px] text-text-secondary lg:text-lg">
        서류에서 내 강점을 찾고, 질문에 직접 답하고, 부족한 부분을 채워요.
        <br />
        혼자 준비해도 다음에 무엇을 해야 할지 알 수 있도록.
      </p>
      {/* Figma 의 Chip 인스턴스지만 선택 기능이 없는 순서 표시라 정적 라벨로 그린다. */}
      <ol className="flex flex-wrap justify-center gap-[30px]">
        {PREPARATION_STEPS.map((step) => (
          <li
            key={step}
            className="rounded-full border border-border bg-fill-quaternary px-4 py-1 text-sm font-medium whitespace-pre text-text-secondary"
          >
            {step}
          </li>
        ))}
      </ol>
    </div>
  </section>
);

export default IntroSection;
