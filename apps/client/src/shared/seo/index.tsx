import Head from "next/head";
import Script from "next/script";
import { JSX, ReactNode } from "react";

// og 이미지를 교체하면 숫자를 올려서 공유 미리보기 캐시를 무효화합니다.
const OG_IMAGE_VERSION: number = 2;

type SEOprops = {
  title?: string;
  description?: string;
  image?: string;
  pathname: string;
  children?: ReactNode;
  robots:
    | "noindex"
    | "index"
    | "noindex, nofollow"
    | "index, follow"
    | "noindex, follow"
    | "noindex, nofollow, noarchive"
    | "index, nofollow";
};

export const SEO = ({
  title,
  description,
  image,
  pathname,
  children,
  robots
}: SEOprops): JSX.Element => {
  return (
    <>
      <Script
        async
        src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9998347148036420"
        crossOrigin="anonymous"
        strategy="lazyOnload"
      />
      <Head>
        <title>
          {title
            ? `꼬꼬면 | ${title}`
            : "꼬꼬면 - 개발자를 위한 AI 모의면접 서비스"}
        </title>
        <meta
          name="description"
          content={description ?? "개발자를 위한 AI 모의면접 서비스"}
        />
        <meta
          property="og:title"
          content={title ? `꼬꼬면 | ${title}` : "꼬꼬면"}
        />
        <meta
          property="og:description"
          content={description ?? "개발자를 위한 AI 모의면접 서비스"}
        />
        <meta
          property="og:image"
          content={`${process.env.NEXT_PUBLIC_BASE_URL}/og${image ?? "/main.png"}?v=${OG_IMAGE_VERSION}`}
        />
        <meta
          property="og:url"
          content={`${process.env.NEXT_PUBLIC_BASE_URL}${pathname}`}
        />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="ko_KR" />
        <meta property="og:site_name" content="꼬꼬면" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-touch-fullscreen" content="yes" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content={robots ?? "noindex, nofollow"} />
        <meta name="theme-color" content="#000000" />
        <link
          rel="apple-touch-icon"
          sizes="180x180"
          href="/apple-touch-icon.png"
        />
        <link rel="icon" href="/favicon.ico" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="manifest" href="/site.webmanifest" />
        <meta
          name="google-site-verification"
          content="mexmU538xwEq2CneNjUio6wcbAOL5Z3Ld0IyDaoR-9s"
        />

        {children}
      </Head>
    </>
  );
};
