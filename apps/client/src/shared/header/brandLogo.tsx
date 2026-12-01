import Image from "next/image";
import { JSX } from "react";

/**
 * Figma: Component/GNB (505:186) 의 로고 묶음(1252:729).
 * 캐릭터 마크(32x36)와 "꼬꼬면" 워드마크(63x21)를 5px 간격으로 나란히 둔다.
 */
const BrandLogo = (): JSX.Element => (
  <span className="flex items-center gap-[5px]">
    <Image src="/logo-mark.png" alt="" width={32} height={36} priority />
    <Image
      src="/logo-text.svg"
      alt="꼬꼬면"
      width={63}
      height={21}
      priority
    />
  </span>
);

export default BrandLogo;
