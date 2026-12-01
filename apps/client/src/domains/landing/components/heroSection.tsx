import Image from "next/image";
import Link from "next/link";
import { CSSProperties, JSX } from "react";
import { buttonVariants } from "@kokomen/ui";
import { captureButtonEvent } from "@/utils/analytics";

/** Figma gradient-bg(1252:4370): 1920x860 프레임 중앙에서 퍼지는 주황 radial gradient */
const HERO_GRADIENT: CSSProperties = {
  backgroundImage:
    "radial-gradient(1440px 1511px at 50% 50%, #fff7e6 0%, #ffd6ad 50%, #ffc587 62.5%, #ffb360 75%, #ffa23a 87.5%, #ff9926 93.75%, #ff9013 100%)"
};

/**
 * Figma: 홈 / Frame 20 (1252:4369)
 *
 * 공용 Header 는 sticky 라서 히어로 안에 넣을 수 없다. 대신 섹션을 헤더 높이만큼
 * 끌어올려(모바일 65 · 데스크톱 90) 그라데이션이 헤더 뒤까지 깔리게 한다.
 * 장식 이미지는 1920 폭 기준 좌표를 그대로 쓰고, 화면 중앙에 맞춰 잘라낸다.
 */
const HeroSection = (): JSX.Element => (
  <section className="relative -mt-[65px] overflow-hidden md:-mt-[90px] lg:h-[860px]">
    <div aria-hidden className="absolute inset-0" style={HERO_GRADIENT} />
    <Image
      src="/landing/hero-grid.svg"
      alt=""
      aria-hidden
      fill
      priority
      className="pointer-events-none"
    />

    <div
      aria-hidden
      className="pointer-events-none absolute top-0 left-1/2 hidden h-[860px] w-[1920px] -translate-x-1/2 lg:block"
    >
      {/* image 17 · 박수 */}
      <div className="absolute top-[400px] left-[134px] flex size-[570px] items-center justify-center">
        <Image
          src="/landing/hero-clap.png"
          alt=""
          width={453}
          height={453}
          className="rotate-[17.88deg]"
        />
      </div>
      {/* image 18 · 과녁 */}
      <div className="absolute top-[234px] left-[528px] flex size-[112.5px] items-center justify-center">
        <Image
          src="/landing/hero-target.png"
          alt=""
          width={94}
          height={94}
          className="rotate-[13.25deg]"
        />
      </div>
      {/* image 16 · 커서 */}
      <div className="absolute top-[445px] left-[1305px] flex size-[99px] items-center justify-center">
        <Image
          src="/landing/hero-cursor.png"
          alt=""
          width={82}
          height={82}
          className="rotate-[-14.03deg]"
        />
      </div>
      {/* image 13 · 마이크 (좌우 반전) */}
      <div className="absolute top-[214px] left-[1283px] flex size-[541px] items-center justify-center">
        <Image
          src="/landing/hero-mic.png"
          alt=""
          width={458}
          height={458}
          priority
          className="-scale-x-100 rotate-[-11.59deg]"
        />
      </div>
    </div>

    <div className="relative flex flex-col items-center gap-10 px-4 pt-[145px] pb-20 text-center md:pt-[170px] lg:gap-[70px] lg:pt-[302px] lg:pb-0">
      <div className="flex flex-col items-center gap-5">
        <h1 className="flex flex-col gap-2 text-4xl font-semibold text-[#101828] sm:text-6xl lg:gap-4 lg:text-[90px] lg:leading-[94px]">
          <span>막히지 않을 때까지</span>
          <span>
            <span className="relative isolate">
              <span
                aria-hidden
                className="absolute inset-0 -z-10 bg-yellow-5/60"
              />
              꼬꼬면
            </span>
            과 함께해봐요
          </span>
        </h1>
        <p className="text-base font-semibold text-primary-text sm:text-xl lg:text-2xl">
          빅테크 면접관 출신이 설계한 질문과 실시간 AI 피드백으로 완성하는 기술
          면접
        </p>
      </div>
      <Link
        href="/interviews"
        onClick={() =>
          captureButtonEvent({ name: "LandingInterviewCTAClicked" })
        }
        className={buttonVariants({ variant: "primary", size: "xl" })}
      >
        꼬리질문 받아보기
      </Link>
    </div>
  </section>
);

export default HeroSection;
