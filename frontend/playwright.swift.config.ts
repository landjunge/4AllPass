import { defineConfig } from "@playwright/test";
import { isolatedWatchServer } from "./e2e/watch/config.ts";
const port = "18796";
export default defineConfig({
  testDir: "./e2e/swift", testMatch: "swift-desktop.spec.ts",
  timeout: 180000, expect: {timeout: 15000},
  use: {baseURL: "http://127.0.0.1:" + port, headless: true},
  webServer: isolatedWatchServer({ port, dataPrefix: "ap4-swift-test-" }),
});
