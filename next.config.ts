import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  serverExternalPackages: ['mongoose', 'socket.io'],
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
