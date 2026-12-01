import Header from "@/shared/header";
import { JSX } from "react";
import { getUserInfo } from "@/domains/auth/api";
import { isAxiosError } from "axios";
import { GetServerSideProps, InferGetServerSidePropsType } from "next";
import { SEO } from "@/shared/seo";
import {
  FinalCtaSection,
  HeroSection,
  IntroSection,
  PracticeFieldSection,
  ServiceCards,
  StepSection
} from "@/domains/landing/components";
import { Footer } from "@/shared/footer";
import { captureButtonEvent } from "@/utils/analytics";
import GuestInterviewModal from "@/domains/interview/components/guestInterviewModal";
import { useModal } from "@kokomen/utils";

/** Figma: 꼬꼬면 Design System / 홈 (1252:4368) */
export default function Home({
  user
}: InferGetServerSidePropsType<typeof getServerSideProps>): JSX.Element {
  const {
    isOpen: isGuestModalOpen,
    openModal: openGuestModal,
    closeModal: closeGuestModal
  } = useModal();

  return (
    <>
      <SEO robots="index, follow" pathname="/" />
      <main className="min-h-screen">
        <Header user={user} />
        <HeroSection />
        <ServiceCards />
        <IntroSection />

        <StepSection
          className="bg-bg-base pt-[72px] pb-[109px]"
          badge="STEP 01 · 서류 준비"
          title={["내 이력서의 강점,", "놓치고 있진 않나요?"]}
          description="이력서와 포트폴리오를 5가지 핵심 항목으로 분석해요. 막연한 수정 대신, 어디를 보완해야 할지 구체적으로 확인해보세요."
          checks={[
            "기술 역량부터 프로젝트 경험까지 객관적인 점검",
            "내 경험이 더 잘 드러나는 개선 방향"
          ]}
          cta={{
            label: "서류 분석 시작하기",
            href: "/resume",
            onClick: () =>
              captureButtonEvent({ name: "LandingResumeStartClicked" })
          }}
          image={{
            src: "/landing/step-resume.png",
            alt: "이력서 상세 분석 리포트 화면 - 종합 점수와 영역별 역량 그래프"
          }}
        />
        <StepSection
          className="bg-gray-1 py-[100px]"
          imageFirst
          badge="STEP 02 · 실전 면접"
          title={["한 번 더 묻는 질문에,", "한 단계 더 깊은 답변을."]}
          description="현직 면접관 출신 개발자가 설계한 질문에 답해보세요. 내 답변에서 이어지는 꼬리질문으로, 개념을 얼마나 깊이 이해했는지 확인해요."
          checks={[
            "텍스트와 음성, 나에게 편한 방식으로",
            "암기한 답변을 넘어 생각을 설명하는 연습"
          ]}
          cta={{ label: "연습할 분야 고르기", href: "#practice-fields" }}
          image={{
            src: "/landing/step-interview.png",
            alt: "AI 면접관과 진행하는 음성 모의 면접 화면"
          }}
        />
        <StepSection
          className="bg-bg-base py-[100px]"
          badge="STEP 03 · 피드백과 복습"
          title={["답변하고 끝내지 말고,", "다음 답변을 더 좋게."]}
          description="AI 피드백으로 잘한 점과 놓친 부분을 확인해요. 다른 사용자의 우수 답변도 참고하며, 나만의 답변을 다듬어보세요."
          checks={[
            "내 답변의 강점과 보완점을 함께 확인",
            "우수 답변과 비교하며 설명 방식 익히기"
          ]}
          cta={{ label: "우수 답변 살펴보기", href: "/rank" }}
          image={{
            src: "/landing/step-feedback.png",
            alt: "면접 결과 화면 - 최종 점수와 질문별 AI 피드백"
          }}
        />

        <PracticeFieldSection />
        <FinalCtaSection
          onFreeTrial={openGuestModal}
        />

        <Footer />

        <GuestInterviewModal
          isOpen={isGuestModalOpen}
          onClose={closeGuestModal}
        />
      </main>
    </>
  );
}

export const getServerSideProps: GetServerSideProps = async (context) => {
  try {
    const { data: user } = await getUserInfo(context);
    return {
      props: {
        user
      }
    };
  } catch (error) {
    console.log(error);
    if (isAxiosError(error) && error.response?.status === 401) {
      return {
        props: {
          user: null
        }
      };
    }
    return {
      redirect: {
        destination: "/error",
        permanent: false
      }
    };
  }
};
