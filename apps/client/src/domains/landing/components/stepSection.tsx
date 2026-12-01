import Image from "next/image";
import Link from "next/link";
import { JSX } from "react";
import { Badge, buttonVariants } from "@kokomen/ui";

export interface StepSectionProps {
  badge: string;
  /** 두 줄 제목. Figma 와 같은 위치에서 줄을 바꾼다. */
  title: [string, string];
  description: string;
  checks: [string, string];
  cta: { label: string; href: string; onClick?: () => void };
  image: { src: string; alt: string };
  /** true 면 예시 이미지를 왼쪽에 둔다(STEP 02). */
  imageFirst?: boolean;
  className?: string;
}

/**
 * Figma: 홈 / STEP 01 · 02 · 03 (1252:4439 · 1252:4616 · 1252:4679)
 *
 * 설명(510) + 제품 사용 예시(586) 두 칸이 1182 폭 안에서 양끝 정렬된다.
 * 예시 화면은 Figma 에서 export 한 이미지이며, 바깥쪽 10px 테두리까지 포함해
 * 606px 로 그려져 있어 586 칸보다 사방 10px 씩 넘친다.
 */
const StepSection = ({
  badge,
  title,
  description,
  checks,
  cta,
  image,
  imageFirst = false,
  className
}: StepSectionProps): JSX.Element => (
  <section className={`px-4 ${className ?? ""}`}>
    <div
      className={`mx-auto flex max-w-[1182px] flex-col items-center gap-12 lg:justify-between lg:gap-[86px] ${
        imageFirst ? "lg:flex-row-reverse" : "lg:flex-row"
      }`}
    >
      <div className="flex w-full flex-col items-start gap-[22px] lg:w-[510px] lg:shrink-0">
        <Badge appearance="weak" type="brand">
          {badge}
        </Badge>
        <h2 className="text-[28px] leading-[1.5] font-bold text-text-primary lg:text-4xl lg:leading-[54px]">
          {title[0]}
          <br />
          {title[1]}
        </h2>
        <p className="text-base leading-[27px] text-text-secondary lg:text-lg">
          {description}
        </p>
        <ul className="text-[15px] leading-[23px] text-text-secondary">
          {checks.map((check) => (
            <li key={check} className="whitespace-pre-wrap">
              {`✓  ${check}`}
            </li>
          ))}
        </ul>
        <Link
          href={cta.href}
          onClick={cta.onClick}
          className={buttonVariants({ variant: "primary-soft", size: "xl" })}
        >
          {cta.label}
        </Link>
      </div>

      <div className="relative aspect-square w-full max-w-[586px] shrink-0">
        <Image
          src={image.src}
          alt={image.alt}
          width={606}
          height={606}
          sizes="(min-width: 640px) 606px, 100vw"
          className="absolute -inset-[1.7%] h-[103.4%] w-[103.4%] max-w-none"
        />
      </div>
    </div>
  </section>
);

export default StepSection;
