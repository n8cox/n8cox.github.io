#!/usr/bin/env node
// cut.mjs — turns capture.mjs's frames into the portfolio's clips.
//
//   node tools/media/cut.mjs --frames <capture out dir> [--site .] [--only name,name]
//
// Each clip below names a recorded shot and a moment in it (from the game's own events: the launch, each blow
// landing, the result, the shop opening), so the cut follows the action even when a bout plays out differently.
// Writes the clips and their posters straight into the site, then media.json (what was cut, from which build).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { loop } from "./loop.mjs";

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const FR = path.resolve(opt("--frames", "media-frames"));
const SITE = path.resolve(opt("--site", "."));
const ONLY = opt("--only", "");
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const shots = {};
function shot(name) {
  if (shots[name] !== undefined) return shots[name];
  const f = path.join(FR, name, "log.json");
  return (shots[name] = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);
}
// frame index at game time t (ms); the recording is contiguous, so states[i].t rises with i
function frameAt(L, t) { const s = L.states; let lo = 0, hi = s.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m].t < t) lo = m + 1; else hi = m; } return lo; }
const ev = (L, kind, where) => L.events.filter((e) => e.kind === kind && (!where || e.where === where));

// pick a window [a, b] (ms of game time) around the chosen moment, kept inside the recording
function windowOf(L, c) {
  const first = L.states[0].t, last = L.states[L.states.length - 1].t;
  let at;
  if (c.at === "start") at = first;
  else {
    const list = ev(L, c.at, c.where);
    if (!list.length) return null;
    at = (c.pick === "last" ? list[list.length - 1] : list[Math.min(c.pick || 0, list.length - 1)]).t;
  }
  let a = at + c.from * 1000, b = at + c.to * 1000;
  if (a < first) { b += first - a; a = first; }
  if (b > last) { a -= b - last; b = last; }
  return a < first ? null : [a, b];
}

// The site's clips. size = output width; posters reuse the old animated-WebP names so every page link stays valid.
const CLIPS = [
  { name: "contact", shot: "wide-joust", at: "blow", where: "joust", pick: 1, from: -2.6, to: 1.6, width: 1920, fps: 60, crf: 24,
    out: "img/jb-ctl-contact-loop.mp4", poster: "img/jb-ctl-contact-loop.webp" },
  { name: "inf8", shot: "wide-inf8", at: "blow", where: "inf8", from: -3.5, to: 2.0, width: 1280, fps: 60, crf: 24,
    fallback: { at: "start", from: 8, to: 14 }, out: "img/jb-ctl-inf8-loop.mp4", poster: "img/jb-ctl-inf8-loop.webp" },
  { name: "journey", shot: "wide-journey", at: "blow", where: "journey", from: -3.5, to: 2.0, width: 1280, fps: 60, crf: 24,
    fallback: { at: "start", from: 8, to: 14 }, out: "img/jb-ctl-mode-loop.mp4", poster: "img/jb-ctl-mode-loop.webp" },
  { name: "phone-contact", shot: "phone-joust", at: "blow", where: "joust", pick: 1, from: -3.0, to: 1.6, width: 720, fps: 60, crf: 25,
    out: "img/jb-contact-loop.mp4", poster: "img/jb-contact-loop.webp" },
  { name: "phone-garage", shot: "phone-garage", at: "shop", from: 0.8, to: 9.8, width: 720, fps: 30, crf: 25,
    out: "img/jb-garage-loop.mp4", poster: "img/jb-garage-loop.webp" },
  { name: "rva", shot: "rva", at: "start", from: 52, to: 64, width: 1440, fps: 30, crf: 26, demo: true,
    out: "img/rva-decision-loop.mp4", poster: "img/rva-decision-loop.webp" },
  { name: "node-driver", shot: "node-driver", at: "start", from: 1.0, to: 11.5, width: 1600, fps: 30, crf: 26, demo: true,
    out: "img/nd-outline-loop.mp4", poster: "img/nd-outline-loop.webp" },
  { name: "h-space", shot: "h-space", at: "start", from: 4, to: 16, width: 1360, fps: 30, crf: 26, demo: true,
    out: "img/hs-branch-loop.mp4", poster: "img/hs-branch-loop.webp" },
];

// The main widescreen video (controls, click to play): the launch, blows, the result, then the two modes.
const REEL = { out: "img/jb-ctl.mp4", poster: "img/jb-ctl-poster.webp", width: 1920, fps: 60, crf: 23, xf: 0.35, parts: [
  { shot: "wide-joust", at: "go", where: "joust", from: -2.4, to: 2.4 },
  { shot: "wide-joust", at: "blow", where: "joust", pick: 0, from: -2.6, to: 1.8 },
  { shot: "wide-joust", at: "blow", where: "joust", pick: 1, from: -2.6, to: 1.8 },
  { shot: "wide-joust", at: "blow", where: "joust", pick: "last", from: -2.6, to: 1.8 },
  { shot: "wide-joust", at: "result", from: 0.2, to: 3.6 },
  { shot: "wide-inf8", at: "blow", where: "inf8", from: -4.5, to: 2.0, fallback: { at: "start", from: 6, to: 13 } },
  { shot: "wide-journey", at: "blow", where: "journey", from: -4.5, to: 2.0, fallback: { at: "start", from: 6, to: 13 } },
] };

function framesFor(c) {
  const L = shot(c.shot); if (!L || !L.states?.length) return null;
  let w = windowOf(L, c);
  if (!w && c.fallback) w = windowOf(L, { ...c, ...c.fallback });
  if (!w) return null;
  const i0 = frameAt(L, w[0]), i1 = frameAt(L, w[1]);
  return { L, start: i0, n: i1 - i0, dur: (i1 - i0) / L.fps, from: w[0], to: w[1] };
}

const made = [], missing = [];
const want = (n) => !ONLY || ONLY.split(",").includes(n);
for (const c of CLIPS) {
  if (!want(c.name)) continue;
  const f = framesFor(c);
  if (!f || f.n < 30) { missing.push(c.name); log(c.name, "skipped: no such moment in", c.shot); continue; }
  const r = loop({ in: path.join(FR, c.shot, "%06d.jpg"), rate: f.L.fps, startNumber: f.start, dur: f.dur, speed: 1,
    fade: c.fade ?? 0.45, width: c.width, fps: c.fps, crf: c.crf, out: path.join(SITE, c.out), poster: path.join(SITE, c.poster) });
  made.push({ clip: c.name, file: c.out, poster: c.poster, bytes: r.bytes, seconds: +(f.dur - (c.fade ?? 0.45)).toFixed(2), demo: !!c.demo });
  log(c.name, `${c.out}: ${(r.bytes / 1e6).toFixed(2)} MB, ${f.dur.toFixed(1)} s`);
}

if (want("reel")) {
  const segs = REEL.parts.map(framesFor).filter(Boolean);
  if (segs.length >= 3) {
    const args = [], X = REEL.xf;
    segs.forEach((f, i) => args.push("-framerate", String(f.L.fps), "-start_number", String(f.start), "-t", String(f.dur), "-i", path.join(FR, f.L.shot, "%06d.jpg")));
    const pre = segs.map((f, i) => `[${i}:v]fps=${REEL.fps},scale=${REEL.width}:-2:flags=lanczos,format=yuv420p,setpts=PTS-STARTPTS[s${i}]`);
    let chain = [], acc = "s0", t = segs[0].dur;
    for (let i = 1; i < segs.length; i++) {
      const o = i === segs.length - 1 ? "x" : `x${i}`;
      chain.push(`[${acc}][s${i}]xfade=transition=fade:duration=${X}:offset=${(t - X).toFixed(4)}[${o}]`);
      acc = o; t += segs[i].dur - X;
    }
    // fade in from black and out to black so the reel starts and ends cleanly
    const g = [...pre, ...chain, `[x]fade=t=in:st=0:d=0.4,fade=t=out:st=${(t - 0.6).toFixed(3)}:d=0.6,format=yuv420p[v]`].join(";");
    const out = path.join(SITE, REEL.out);
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, "-filter_complex", g, "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "slow",
      "-crf", String(REEL.crf), "-profile:v", "high", "-pix_fmt", "yuv420p", "-g", String(REEL.fps * 2), "-movflags", "+faststart", out], { stdio: "inherit" });
    if (r.status === 0) {
      // the poster is a moment of contact, not the black first frame
      const b = segs[2] || segs[1];
      spawnSync("ffmpeg", ["-v", "error", "-y", "-start_number", String(b.start + Math.round(b.L.fps * 2.6)), "-i", path.join(FR, b.L.shot, "%06d.jpg"),
        "-frames:v", "1", "-vf", `scale=${REEL.width}:-2:flags=lanczos`, "-c:v", "libwebp", "-quality", "84", path.join(SITE, REEL.poster)], { stdio: "inherit" });
      made.push({ clip: "reel", file: REEL.out, poster: REEL.poster, bytes: fs.statSync(out).size, seconds: +t.toFixed(1) });
      log("reel", `${REEL.out}: ${(fs.statSync(out).size / 1e6).toFixed(2)} MB, ${t.toFixed(1)} s, ${segs.length} cuts`);
    } else missing.push("reel");
  } else missing.push("reel");
}

const meta = { cut: new Date().toISOString(), build: opt("--build", null), made, missing };
fs.writeFileSync(path.join(FR, "cut.json"), JSON.stringify(meta, null, 1));
console.log(JSON.stringify(meta, null, 1));
process.exit(made.length ? 0 : 1);
