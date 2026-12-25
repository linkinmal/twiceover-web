#!/usr/bin/env node
/**
 * Stands in for Chrome in scripts/analysis/browser.test.mjs: it answers as far as openBrowser asks, and starts a child
 * that goes on writing into the profile after its parent is killed, as Chrome's own children do on Linux.
 *
 *   --stuck   also leaves a folder in the profile that cannot be deleted
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const profile = process.argv.find((a) => a.startsWith("--user-data-dir=")).slice("--user-data-dir=".length);
mkdirSync(join(profile, "Default"));
if (process.argv.includes("--stuck")) {
  mkdirSync(join(profile, "stuck"));
  writeFileSync(join(profile, "stuck", "file"), "");
  chmodSync(join(profile, "stuck"), 0o555);
}
// It ends by itself after 20 seconds, so a failed test leaves nothing running.
const child = `const fs = require("node:fs"); const end = Date.now() + 20000; let n = 0;
while (Date.now() < end) { try { fs.mkdirSync(process.argv[1], { recursive: true }); fs.writeFileSync(process.argv[1] + "/" + n++ % 50, ""); } catch {} }`;
spawn(process.execPath, ["-e", child, join(profile, "Default")], { stdio: "ignore" });

const server = createServer((_req, res) => res.end(JSON.stringify([{ type: "page", webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}/` }])));
server.on("upgrade", (req, socket) => {
  const accept = createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
  socket.on("error", () => {});
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
});
server.listen(0, "127.0.0.1", () => writeFileSync(join(profile, "DevToolsActivePort"), `${server.address().port}\n/`));
