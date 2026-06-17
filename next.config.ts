import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the file-tracing root to this project. A stray lockfile in $HOME made
  // Next infer the wrong workspace root during build.
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
