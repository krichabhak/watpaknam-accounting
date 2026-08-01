/** @type {import('next').Next.js').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true, // ปิดการเช็ค error typescript ตอน build
  },
  eslint: {
    ignoreDuringBuilds: true, // ปิดการเช็ค eslint ตอน build
  },
};

export default nextConfig;
