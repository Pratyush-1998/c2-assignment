import { defineConfig } from "vitest/config";

// Tests use their own fake keys so they never depend on (or print) the real .env values.
export default defineConfig({
  test: {
    env: {
      NODE_ENV: "test",
      API_KEY_HR: "test-hr-key-aaaaaaaaaaaaaaaa",
      API_KEY_FINANCE: "test-finance-key-bbbbbbbbbbbb",
      API_KEY_ENGINEERING: "test-engineering-key-cccccc",
    },
  },
});
