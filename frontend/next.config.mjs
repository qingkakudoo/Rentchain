const isStaticExport =
  process.env.STATIC_EXPORT === "true" || process.env.NEXT_OUTPUT === "export";

export default /** @type {import('next').NextConfig} */ ({
  reactStrictMode: true,
  images: { unoptimized: true },
  trailingSlash: true,
  ...(isStaticExport ? { output: "export" } : {}),
  experimental: { typedRoutes: true },
  async headers() {
    if (isStaticExport) {
      // When using static export, Next.js won't apply headers.
      // Configure these headers at the hosting layer instead.
      return [];
    }
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" }
        ]
      },
      {
        source: "/:path*.wasm",
        headers: [
          { key: "Content-Type", value: "application/wasm" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" }
        ]
      }
    ];
  }
});
