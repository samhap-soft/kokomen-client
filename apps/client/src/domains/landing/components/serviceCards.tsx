import Image from "next/image";
import Link from "next/link";
import { JSX, ReactNode } from "react";
import { buttonVariants, ChevronRightIcon } from "@kokomen/ui";
import { captureButtonEvent } from "@/utils/analytics";

const CardText = ({
  title,
  description
}: {
  title: string;
  description: ReactNode;
}): JSX.Element => (
  <div className="relative z-10 flex flex-col gap-4 text-text-primary">
    <p className="text-[28px] leading-9 font-bold lg:text-4xl">{title}</p>
    <p className="max-w-[60%] text-lg font-medium sm:max-w-none lg:text-xl">
      {description}
    </p>
  </div>
);

/** 카드 전체가 링크라서 버튼 모양의 라벨만 그린다(링크 안 버튼 중첩 방지). */
const StartLabel = (): JSX.Element => (
  <span
    className={buttonVariants({
      variant: "primary",
      size: "small",
      className: "relative z-10"
    })}
  >
    시작하기
    <ChevronRightIcon />
  </span>
);

/** Figma: 홈 / Frame 4 (1252:4416) · 서류 분석 · 모의 면접 진입 카드 */
const ServiceCards = (): JSX.Element => (
  <section className="bg-orange-1 px-4 py-[60px]">
    <div className="mx-auto grid max-w-[1182px] grid-cols-1 gap-6 md:grid-cols-2">
      <Link
        href="/resume"
        onClick={() => captureButtonEvent({ name: "LandingResumeCTAClicked" })}
        className="group relative flex h-[240px] flex-col items-start gap-4 overflow-hidden rounded-[20px] bg-bg-base p-8 lg:p-[60px]"
      >
        <CardText
          title="서류 분석하기"
          description={
            <>
              이력서와 포트폴리오를
              <br />
              분석받고 개선점을 받아봐요
            </>
          }
        />
        <StartLabel />
        <div
          aria-hidden
          className="absolute top-[19px] right-[10px] flex size-[215px] items-center justify-center"
        >
          <Image
            src="/landing/card-resume.png"
            alt=""
            width={204}
            height={204}
            className="rotate-[3.12deg] transition-transform duration-300 group-hover:scale-105"
          />
        </div>
      </Link>

      <Link
        href="/interviews"
        onClick={() =>
          captureButtonEvent({ name: "LandingInterviewCTAClicked" })
        }
        className="group relative flex h-[240px] flex-col items-start gap-11 overflow-hidden rounded-[20px] bg-bg-base p-8 lg:p-[60px]"
      >
        <CardText
          title="모의 면접 보기"
          description="꼬리질문으로 실전처럼 연습하세요"
        />
        <StartLabel />
        <Image
          src="/landing/card-interview.png"
          alt=""
          aria-hidden
          width={268}
          height={268}
          className="absolute top-[15px] -right-[9px] transition-transform duration-300 group-hover:scale-105"
        />
      </Link>
    </div>
  </section>
);

export default ServiceCards;
