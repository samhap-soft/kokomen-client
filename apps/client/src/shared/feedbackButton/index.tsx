import Image from "next/image";
import { useRouter } from "next/router";

const FeedbackButton = () => {
  const router = useRouter();
  const handleFeedbackButtonClick = () => {
    window.open("https://open.kakao.com/o/sE3WgnNh", "_blank");
  };

  if (router.pathname.startsWith("/interviews/")) {
    return null;
  }

  // 배경이 투명한 캐릭터 이미지라서 원으로 자르지 않고 그림자만 준다(Figma 1198:2468)
  return (
    <button
      type="button"
      onClick={handleFeedbackButtonClick}
      aria-label="문의하기"
      className="fixed bottom-5 right-5 z-50 cursor-pointer drop-shadow-lg transition-transform hover:scale-105 animate-bounce"
    >
      <Image
        src="/kokobot/inquiry.png"
        alt=""
        width={62}
        height={64}
        className="h-16 w-auto"
      />
    </button>
  );
};

export default FeedbackButton;
