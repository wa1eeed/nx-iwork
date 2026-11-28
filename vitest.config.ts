import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Test-only config: mirror the tsconfig `@/*` → `./*` path alias so Vitest can
// resolve the same module specifiers the Next.js app uses at build time. Without
// this, tests that transitively import `@/lib/...` at runtime fail to resolve.
// No new dependency — Vitest is already a devDependency.
export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: fileURLToPath(new URL("./", import.meta.url)) }],
  },
  test: {
    environment: "node",
  },
});
