/**
 * The suite gates deploys, so it must never turn red because of the calendar. The home page's example drops a
 * projection before its date (src/charts/example.mjs), and tests pin its figures: they run on a fixed day. A test
 * of another day names it (src/charts/example.test.mjs, ci/example-date-build.test.mjs).
 */
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { env: { EXAMPLE_DAY: "2026-12-24" } } });
