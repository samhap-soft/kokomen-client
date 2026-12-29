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

  // Figma 1198:2468 의 부모 FAB(60px 원): yellow/600 → red/200 그라데이션 위에
  // 캐릭터(62x64)를 6px 아래로 내려 두고 원 밖은 자른다
  return (
    <button
      type="button"
      onClick={handleFeedbackButtonClick}
      aria-label="문의하기"
      className="fixed bottom-5 right-5 z-50 size-15 cursor-pointer overflow-hidden rounded-full bg-linear-[125deg] from-yellow-6 from-0% to-red-2 to-89% shadow-[0_2px_4px_rgba(89,89,89,0.36)] transition-transform hover:scale-105 animate-bounce"
    >
      <Image
        src="/kokobot/inquiry.png"
        alt=""
        width={62}
        height={64}
        className="absolute top-1.5 left-[-0.5px] h-16 w-[62px] max-w-none"
      />
    </button>
  );
};

export default FeedbackButton;
