// Copies the RNNoise AudioWorklet and its WebAssembly from @sapphi-red/web-noise-suppressor
// into public/voice/, where the browser loads them by URL (worklets and wasm can't be bundled
// into the page's JS). Runs before `next dev` / `next build`, so the served files always match
// the installed library; the copies are committed too, so a bare `next build` still has them.
// Writes only when the bytes differ, so it is quiet and cheap on every run.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "@sapphi-red/web-noise-suppressor";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "voice");
const require = createRequire(import.meta.url);
const pkgDir = join(dirname(require.resolve(PKG)), "..");

/** Vendor JS: keep it out of the app's lint run and drop the link to a source map we don't ship. */
const vendorJs = (buf) =>
  Buffer.from(
    "/* eslint-disable */\n" + buf.toString("utf8").replace(/\n?\/\/# sourceMappingURL=.*\s*$/, "\n"),
    "utf8",
  );

const files = [
  { from: require.resolve(`${PKG}/rnnoiseWorklet.js`), to: "rnnoise-worklet.js", transform: vendorJs },
  { from: require.resolve(`${PKG}/rnnoise.wasm`), to: "rnnoise.wasm" },
  { from: require.resolve(`${PKG}/rnnoise_simd.wasm`), to: "rnnoise_simd.wasm" },
];

const version = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).version;
const notices = Buffer.from(
  [
    `Voice cleanup assets in this folder (rnnoise-worklet.js, rnnoise.wasm, rnnoise_simd.wasm) come from`,
    `${PKG} ${version} (MIT), which bundles @shiguredo/rnnoise-wasm (Apache-2.0),`,
    `a WebAssembly build of xiph/rnnoise (BSD-3-Clause). voice-dynamics.js is part of this app.`,
    ``,
    `https://github.com/sapphi-red/web-noise-suppressor`,
    `https://github.com/shiguredo/rnnoise-wasm (https://www.apache.org/licenses/LICENSE-2.0)`,
    `https://github.com/xiph/rnnoise/blob/main/COPYING`,
    ``,
    `---- ${PKG} ----`,
    readFileSync(join(pkgDir, "LICENSE"), "utf8").trim(),
    ``,
  ].join("\n"),
  "utf8",
);

mkdirSync(outDir, { recursive: true });
let changed = 0;
const write = (name, data) => {
  const target = join(outDir, name);
  let current = null;
  try {
    current = readFileSync(target);
  } catch {
    /* first run */
  }
  if (current && current.equals(data)) return;
  writeFileSync(target, data);
  changed++;
};

for (const f of files) {
  const data = readFileSync(f.from);
  write(f.to, f.transform ? f.transform(data) : data);
}
write("THIRD-PARTY-NOTICES.txt", notices);

if (changed) console.log(`voice assets: updated ${changed} file(s) in public/voice from ${PKG} ${version}`);
