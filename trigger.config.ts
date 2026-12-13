import { defineConfig } from "@trigger.dev/sdk/v3";

export default defineConfig({
  project: "carecircle-backend",
  runtime: "node",
  logLevel: "info",
  maxDuration: 300,
  dirs: ["./src/jobs"],
});

