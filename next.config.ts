import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_LOBBY_SCHEMA: process.env.VERCEL_ENV === 'preview' ? 'mnn_staging' : 'public',
  },
};

export default nextConfig;
