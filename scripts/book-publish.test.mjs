/**
 * The copy step as it is run: it reads the published data file beside itself, and a refused switch day leaves
 * that file byte for byte. It runs on a copy, so the committed file is never touched.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { newYorkDay } from "../src/book/trading-days.mjs";

const repo = fileURLToPath(new URL("..", import.meta.url));

function copy() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "book-publish-")));
  for (const dir of ["scripts", "src/book", "src/data"]) mkdirSync(join(root, dir), { recursive: true });
  for (const f of ["scripts/book-publish.mjs", "src/book/record.mjs", "src/book/rule.mjs", "src/book/trading-days.mjs"]) copyFileSync(join(repo, f), join(root, f));
  symlinkSync(join(repo, "node_modules"), join(root, "node_modules"));
  const out = join(root, "src/data/book.json");
  writeFileSync(out, JSON.stringify({ opened: "2026-12-02", asOf: "2026-12-02", waiting: [], rows: [] }));
  const publish = (sameDayFrom) => {
    writeFileSync(join(root, "ledger.json"), JSON.stringify({ opened: "2026-12-02", sameDayFrom, rows: [] }));
    return spawnSync(process.execPath, [join(root, "scripts/book-publish.mjs"), "--ledger", join(root, "ledger.json")], { encoding: "utf8", timeout: 20000 });
  };
  return { publish, file: () => readFileSync(out, "utf8") };
}

describe("scripts/book-publish.mjs and the switch day", () => {
  it("writes nothing on a past day, takes today's, and then holds it", () => {
    const x = copy();
    const untouched = x.file();
    const past = x.publish("2026-12-03");
    expect(past.status).not.toBe(0);
    expect(past.stderr).toContain("before today");
    expect(x.file()).toBe(untouched);

    const today = newYorkDay(new Date());
    expect(x.publish(today).status).toBe(0);
    expect(JSON.parse(x.file()).sameDayFrom).toBe(today);

    const switched = x.file();
    expect(x.publish("2026-12-03").stderr).toContain("does not change once published");
    expect(x.file()).toBe(switched);
  });
});
