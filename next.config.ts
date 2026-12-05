import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
        // Google profile photos come from this host
        remotePatterns: [{ protocol: "https", hostname: "lh3.googleusercontent.com" }],
    },
};

export default nextConfig;
