/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The rules engine ships TypeScript source so both apps compile against one definition.
  transpilePackages: ['@skru/rules-engine'],
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
