import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { BaseSequencer, type TestSpecification } from "vitest/node";

// The bootstrap suite must see the fresh disposable database before other
// workflow suites provision their independent administrator fixtures.
class IntegrationSequencer extends BaseSequencer {
  async sort(files: TestSpecification[]) {
    return [...files].sort(
      (a, b) =>
        Number(b.moduleId.endsWith("/auth.test.ts")) -
          Number(a.moduleId.endsWith("/auth.test.ts")) ||
        a.moduleId.localeCompare(b.moduleId),
    );
  }
}

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    fileParallelism: false,
    sequence: { sequencer: IntegrationSequencer },
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
