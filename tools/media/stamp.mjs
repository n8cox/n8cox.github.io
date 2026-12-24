#!/usr/bin/env node
// stamp.mjs — after a recapture: record what was cut (tools/media/media.json) and put the capture date in every caption
// that carries <time data-media datetime="…">…</time>, so the site never claims footage is newer or older than it is.
//   node tools/media/stamp.mjs --build <release id> --reports a.json,b.json [--date 2026-12-17]
import fs from "node:fs";
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const day = opt("--date", new Date().toISOString().slice(0, 10));
const made = [];
for (const f of (opt("--reports", "") || "").split(",").filter(Boolean)) {
  try { made.push(...JSON.parse(fs.readFileSync(f, "utf8")).made); } catch (e) { console.error("no report", f); }
}
const DEMOS = new Set(["rva", "node-driver", "h-space", "copperhead"]);   // not the game's footage: no new capture date on the captions
const jbj = made.some((m) => !DEMOS.has(m.clip));
const META = "tools/media/media.json";
const old = fs.existsSync(META) ? JSON.parse(fs.readFileSync(META, "utf8")) : { clips: {} };
const clips = { ...old.clips };
for (const m of made) clips[m.clip] = { ...m, captured: day };
fs.writeFileSync(META, JSON.stringify({ captured: jbj ? day : old.captured ?? null, build: jbj ? opt("--build", old.build ?? null) : old.build ?? null, from: "https://n8cox.github.io/jetbike-play/", clips }, null, 1) + "\n");
const words = new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
for (const page of jbj ? ["index.html", "coaching/index.html", "jetbike/index.html"] : []) {
  const s = fs.readFileSync(page, "utf8");
  const t = s.replace(/<time data-media datetime="[^"]*">[^<]*<\/time>/g, `<time data-media datetime="${day}">${words}</time>`);
  if (t !== s) { fs.writeFileSync(page, t); console.log(page, "→", words); }
}
