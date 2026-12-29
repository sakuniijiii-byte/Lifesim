import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev server is often reached through a tunnel or sandbox preview on another host.
  allowedDevOrigins: ["*.e2b.app", "localhost", "127.0.0.1"],
  async headers() {
    // Scanned models and textures are versioned by filename, so let browsers keep them.
    return [
      {
        source: "/:dir(models|textures|sky|photos)/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
