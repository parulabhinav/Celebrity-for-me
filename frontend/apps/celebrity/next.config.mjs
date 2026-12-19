/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@cfm/api', '@cfm/ui', '@cfm/config'],
  env: {
    NEXT_PUBLIC_APP_KEY: 'celebrity',
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000',
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
    ],
  },
};

export default nextConfig;
