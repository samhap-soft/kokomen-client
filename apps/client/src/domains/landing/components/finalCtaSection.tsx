import Image from "next/image";
import { JSX } from "react";
import { Button } from "@kokomen/ui";
import { captureButtonEvent } from "@/utils/analytics";

interface FinalCtaSectionProps {
  onFreeTrial: () => void;
}

/**
 * Figma: 홈 / 마지막 시작 안내 (1252:4844)
 *
 * 캐릭터(425x409)는 275 높이 줄 안에서 세로 가운데 정렬되어 위아래로 67px 씩
 * 넘친다. 바닥 그림자(Ellipse 10)는 캐릭터 기준 (84, 348)에 깔린다.
 */
const FinalCtaSection = ({ onFreeTrial }: FinalCtaSectionProps): JSX.Element => (
  <section className="bg-primary-1 px-4 py-16 lg:py-[108px]">
    <div className="mx-auto flex max-w-[1182px] flex-col items-center gap-10 lg:h-[275px] lg:flex-row lg:justify-between">
      <div className="flex w-full flex-col items-start gap-[18px] lg:w-[580px]">
        <div className="flex flex-col gap-1">
          <p className="text-base font-semibold text-primary-text">
            첫 답변이 막혀도 괜찮아요
          </p>
          <h2 className="text-[28px] leading-[1.5] font-bold text-text-primary lg:text-[40px] lg:leading-[60px]">
            다음 면접에서는, 조금 더 자신 있게.
          </h2>
          <p className="text-base text-text-secondary">
            꼬꼬면과 함께 오늘의 첫 질문에 답해보세요.
          </p>
        </div>
        <div className="flex flex-col items-start gap-2.5">
          <Button
            variant="primary"
            size="large"
            onClick={() => {
              captureButtonEvent({ name: "LandingBottomCTAClicked" });
              onFreeTrial();
            }}
          >
            무료로 체험하기
          </Button>
          <p className="text-xs leading-[19px] text-text-secondary">
            회원가입 없이 먼저 경험해보세요
          </p>
        </div>
      </div>

      <div
        aria-hidden
        className="relative h-[289px] w-[300px] shrink-0 lg:h-[409px] lg:w-[425px]"
      >
        <Image
          src="/landing/cta-shadow.svg"
          alt=""
          width={260}
          height={46}
          className="absolute top-[85%] left-[19.8%] h-auto w-[61%]"
        />
        <Image
          src="/landing/cta-chick.png"
          alt=""
          fill
          sizes="425px"
          className="object-cover"
        />
      </div>
    </div>
  </section>
);

export default FinalCtaSection;
