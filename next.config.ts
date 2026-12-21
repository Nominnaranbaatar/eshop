import type { NextConfig } from "next";
import path from "node:path";
import { fromNetlifyContext } from "./src/lib/deploy-env";

// Admin uploads live on ImageKit; only that endpoint may be optimized by next/image.
const imagekit = process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT?.trim();

const nextConfig: NextConfig = {
  images: {
    remotePatterns: imagekit ? [new URL(`${imagekit.replace(/\/?$/, "/")}**`)] : [],
  },
  // Netlify exposes CONTEXT (production / deploy-preview / branch-deploy) only at build time:
  // bake it in so production guards still hold inside functions. See src/lib/deploy-env.ts.
  env: { DEPLOY_ENV_BUILD: fromNetlifyContext(process.env.CONTEXT) ?? "" },
  cacheComponents: true,
  poweredByHeader: false,
  // Baseline hardening. No CSP yet: the Fingerprint CDN agent, QPay data: images and Next inline
  // scripts need a nonce-based policy (listed in docs/PRODUCTION_CHECKLIST.md as a follow-up).
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    // Pin the root: a stray lockfile in the user's home dir otherwise confuses detection.
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
