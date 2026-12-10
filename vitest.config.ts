import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environmentMatchGlobs: [["tests/convex/**", "edge-runtime"]],
    server: { deps: { inline: ["convex-test"] } },
  },
});
