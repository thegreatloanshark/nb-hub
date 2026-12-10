import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@convex": fileURLToPath(new URL("./convex", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environmentMatchGlobs: [["tests/convex/**", "edge-runtime"]],
    server: { deps: { inline: ["convex-test"] } },
  },
});
