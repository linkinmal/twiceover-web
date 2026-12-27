/**
 * The made-up stock's captures, for tests. A stream is the app's own server code's work (scripts/analysis/streams), and
 * its screen is what the live app printed for it (scripts/analysis/rehearse.mjs --live). Nothing in them is licensed.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EXMP, STREAMS, streamOf } from "../../scripts/analysis/rehearse.mjs";
import { trim } from "../../src/analysis/trim.mjs";

export { EXMP, streamOf };
export const screenOf = (name) => JSON.parse(readFileSync(join(STREAMS, `${name}.screen.json`), "utf8"));

/** One case through the real trim. */
export const trimmed = (name, more = {}) => trim({ body: streamOf(name), screen: screenOf(name), stock: EXMP, projectionOn: true, hashes: { admission: "sha256:a", screen: "sha256:b" }, ...more });
