import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";
import bundleAnalyzer from "@next/bundle-analyzer";

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true"
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: {
    // 값이 없어도 빈 문자열로 박아야 webpack 이 목 코드(src/mocks/enableMocking.ts)를 운영 빌드에서 뺀다
    NEXT_PUBLIC_API_MOCKING: process.env.NEXT_PUBLIC_API_MOCKING ?? "",
    NEXT_PUBLIC_CODE_REVIEW_MOCK: process.env.NEXT_PUBLIC_CODE_REVIEW_MOCK ?? "",
    NEXT_PUBLIC_CODE_REVIEW_ENABLED:
      process.env.NEXT_PUBLIC_CODE_REVIEW_ENABLED ?? "",
    NEXT_PUBLIC_SYSTEM_DESIGN_ENABLED: process.env.NEXT_PUBLIC_SYSTEM_DESIGN_ENABLED ?? ""
  },
  transpilePackages: ["@kokomen/ui", "@kokomen/types", "@kokomen/utils"],
  allowedDevOrigins: ["*.kokomen.kr"],
  eslint: {
    ignoreDuringBuilds: true
  },
  typescript: {
    ignoreBuildErrors: true
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "d2ftfzru2cd49g.cloudfront.net"
      },
      {
        protocol: "https",
        hostname: "dhtg8wzvkbfxr.cloudfront.net"
      }
    ],
    minimumCacheTTL: 31536000
  },
  productionBrowserSourceMaps: false,
  experimental: {
    webpackBuildWorker: true,
    preloadEntriesOnStart: true,
    urlImports: ["https://cdn.jsdelivr.net/"]
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      canvas: false
    };
    config.resolve.fallback = {
      ...config.resolve.fallback,
      canvas: false
    };
    return config
  }
};

export default withSentryConfig(withBundleAnalyzer(nextConfig), {
  // For all available options, see:
  // https://www.npmjs.com/package/@sentry/webpack-plugin#options

  org: "kokomen",
  project: "javascript-nextjs",

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: false,

  // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // side errors will fail.
  tunnelRoute: "/monitoring",

  // Automatically tree-shake Sentry logger statements to reduce bundle size
  disableLogger: true,

  // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
  // See the following for more information:
  // https://docs.sentry.io/product/crons/
  // https://vercel.com/docs/cron-jobs
  automaticVercelMonitors: true
});
