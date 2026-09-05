/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  reactStrictMode: true,
  eslint: {
    // Non-tech deploy flow: never block production builds on lint.
    // Run lint locally when needed.
    ignoreDuringBuilds: true,
  },
  typescript: {
    // Type safety is enforced via `npm run typecheck` in future CI.
    // Never block production builds on type errors during migration.
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
