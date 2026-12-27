import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Integration tests run against a real Postgres (DATABASE_URL, default: the
// local `pnpm db:up` database) with the migrations applied.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 20000,
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5442/nomnom",
      BETTER_AUTH_URL: "http://localhost:3060",
      BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-32",
      ADMIN_EMAILS: "admin@test.nomnom",
      REVIEWER_EMAIL: "reviewer@test.nomnom",
      REVIEWER_CODE: "246810",
      APPLE_BUNDLE_ID: "se.joelsanden.nomnom",
      RESEND_API_KEY: "",
      OPENAI_API_KEY: "",
      S3_ENDPOINT: process.env.S3_ENDPOINT ?? "http://127.0.0.1:9442",
      S3_BUCKET: "nomnom-files",
      S3_ACCESS_KEY_ID: "minio",
      S3_SECRET_ACCESS_KEY: "minio-secret",
    },
  },
});
