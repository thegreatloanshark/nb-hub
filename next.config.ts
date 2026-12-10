import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // pdfkit reads its own font data from disk, so it isn't bundled. The catalog change-log PDF uses DejaVu Sans.
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: {
    "/catalog-app/api/catalog-changes": ["./src/server/catalog/fonts/**"],
  },
};

export default nextConfig;
