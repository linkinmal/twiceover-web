import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP, QUESTION, isTheQuestion, verdict } from "./admitted.mjs";

const url = `${APP}/api/public/admission`;

describe("the one request that may leave the browser", () => {
  it("names no stock", () => {
    expect(QUESTION).toBe('{"ticker":""}');
    expect(isTheQuestion({ method: "POST", url, postData: QUESTION })).toBe(true);
  });

  it.each([
    ["a real stock", { postData: '{"ticker":"JPM"}' }],
    ["an extra field", { postData: '{"ticker":"","utm":{}}' }],
    ["no body", { postData: undefined }],
    ["another route", { url: `${APP}/api/consumer/admission` }],
    ["a query", { url: `${url}?ticker=JPM` }],
    ["another host", { url: "https://example.com/api/public/admission" }],
    ["a GET", { method: "GET" }],
  ])("is never %s", (_name, more) => {
    expect(isTheQuestion({ method: "POST", url, postData: QUESTION, ...more })).toBe(false);
  });
});

describe("the verdict", () => {
  const ours = { status: 400, type: "application/json", mitigated: null, ray: "r", body: '{"ok":false,"error":"invalid-ticker"}' };

  it("is yes only for our server's own refusal", () => {
    expect(verdict(ours).admitted).toBe(true);
  });

  it.each([
    ["a challenge page", { status: 403, type: "text/html", mitigated: "challenge", body: "<html>Just a moment</html>" }],
    ["a block page that answers 400", { type: "text/html", body: "<html>invalid-ticker</html>" }],
    ["a rate limit", { status: 429, body: "error code: 1015" }],
    ["another refusal of ours", { body: '{"ok":false,"error":"payload-too-large"}' }],
    ["the same words with another status", { status: 200 }],
    ["JSON null", { body: "null" }],
  ])("is no for %s", (_name, more) => {
    expect(verdict({ ...ours, ...more }).admitted).toBe(false);
  });

  it("says what came instead, without its text", () => {
    const { line } = verdict({ ...ours, status: 403, type: "text/html", mitigated: "challenge", body: "<html>SECRET</html>" });
    expect(line).toContain("status 403, type text/html, cf-mitigated challenge");
    expect(line).not.toContain("SECRET");
  });
});

describe("app-admits-runner.yml", () => {
  const workflow = readFileSync(new URL("../../.github/workflows/app-admits-runner.yml", import.meta.url), "utf8").replace(/^\s*#.*$/gm, "");

  it("starts by hand only, takes no input, holds no secret and only reads the code", () => {
    expect.soft(workflow).toMatch(/\non:\n  workflow_dispatch:\n\npermissions:\n  contents: read\n/);
    expect.soft(workflow).not.toMatch(/inputs|secrets|github\.token|GITHUB_TOKEN|environment:/);
    expect.soft(workflow.match(/permissions:/g)).toHaveLength(1);
    expect.soft(workflow).toContain("persist-credentials: false");
  });

  it("runs the rehearsal and the question, and never the capture", () => {
    const runs = [...workflow.matchAll(/^\s+run: (.*)$/gm)].map((m) => m[1]);
    expect(runs).toEqual([
      'node scripts/analysis/rehearse.mjs --live --chrome "$(command -v google-chrome)"',
      'node scripts/analysis/admitted.mjs --chrome "$(command -v google-chrome)"',
    ]);
  });
});
