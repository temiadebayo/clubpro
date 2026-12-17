import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'xlsx'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
