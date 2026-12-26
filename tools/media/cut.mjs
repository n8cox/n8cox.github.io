#!/usr/bin/env node
// cut.mjs — turns capture.mjs's frames into the portfolio's clips.
//
//   node tools/media/cut.mjs --frames <capture out dir> [--site .] [--only name,name] [--reel-parts DIR] [--report file]
//   node tools/media/cut.mjs --reel-join DIR [--site .]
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
const PARTS = opt("--reel-parts", ""), JOIN = opt("--reel-join", "");
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const shots = {};
function shot(name) {
  if (shots[name] !== undefined) return shots[name];
  const f = path.join(FR, name, "log.json");
  return (shots[name] = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);
}
// frame index at game time t (ms); the recording is contiguous, so states[i].t rises with i
function frameAt(L, t) { const s = L.states; let lo = 0, hi = s.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m].t < t) lo = m + 1; else hi = m; } return lo; }
const ev = (L, kind, where, v) => L.events.filter((e) => e.kind === kind && (!where || e.where === where) && (v === undefined || e.v === v));

// pick a window [a, b] (ms of game time) around the chosen moment, kept inside the recording
function windowOf(L, c) {
  let at;
  if (c.at === "start") at = L.states[0].t;
  else {
    const list = ev(L, c.at, c.where, c.v);
    if (!list.length) return null;
    at = (c.pick === "last" ? list[list.length - 1] : list[Math.min(c.pick || 0, list.length - 1)]).t;
  }
  // frames are only recorded around the moments that matter, so keep the window inside the run of frames holding `at`
  const gap = 1.5 * 1000 / L.fps, i = frameAt(L, at), S = L.states;
  let lo = i, hi = i;
  while (lo > 0 && S[lo].t - S[lo - 1].t <= gap) lo--;
  while (hi < S.length - 1 && S[hi + 1].t - S[hi].t <= gap) hi++;
  const first = S[lo].t, last = S[hi].t;
  let a = at + c.from * 1000, b = at + c.to * 1000;
  if (c.until) {   // run to a later event (the end of the instant replay), however long the moment before it took
    const end = ev(L, c.until, c.where).find((e) => e.t > at);
    if (!end) return null;
    b = end.t + (c.after ?? 0) * 1000; c = { ...c, to: (b - at) / 1000 };
  }
  if (a < first) { b += first - a; a = first; }
  if (b > last) { a -= b - last; b = last; }
  return a < first || b - a < 0.6 * (c.to - c.from) * 1000 ? null : [a, b];
}

// The site's clips. size = output width; posters reuse the old animated-WebP names so every page link stays valid.
const CLIPS = [
  { name: "contact", shot: "wide-joust", at: "unhorse", where: "joust", from: -2.6, to: 1.6, width: 1280, fps: 60, crf: 28,
    out: "img/jb-ctl-contact-loop.mp4", poster: "img/jb-ctl-contact-loop.webp" },
  // Infinite 8: the astronaut hard on a rival's tail into the clash, cut just before the blow (in this mode the blow can throw either rider)
  { name: "inf8", shot: "wide-inf8", at: "blow", where: "inf8", from: -5.4, to: -0.15, width: 1120, fps: 60, crf: 28,
    fallback: { at: "start", from: 8, to: 14 }, out: "img/jb-ctl-inf8-loop.mp4", poster: "img/jb-ctl-inf8-loop.webp" },
  // Journey: the rider up the Cauldron's flank and off the lip over the crater (capture.mjs logs the lip as a mark)
  { name: "journey", shot: "wide-journey", at: "mark", v: "lip", from: -1.6, to: 4.6, width: 1120, fps: 60, crf: 28,
    fallback: { at: "start", from: 2, to: 8 }, out: "img/jb-ctl-mode-loop.mp4", poster: "img/jb-ctl-mode-loop.webp" },
  { name: "phone-contact", shot: "phone-joust", at: "unhorse", where: "joust", from: -3.0, to: 1.6, width: 540, fps: 60, crf: 28,
    out: "img/jb-contact-loop.mp4", poster: "img/jb-contact-loop.webp" },
  // the garage's arm computer (16th release): the autoplay rider picks, buys and fits in about six seconds, then rides out
  { name: "phone-garage", shot: "phone-garage", at: "shop", from: 0.5, to: 6.6, width: 540, fps: 30, crf: 27,
    out: "img/jb-garage-loop.mp4", poster: "img/jb-garage-loop.webp" },
  // the same bout on device shapes (the "How it's built" row): the launch on an iPhone, a blow landing on an iPad
  { name: "iphone", shot: "iphone-joust", width: 540, fps: 60, crf: 28, xf: 0.3, parts: [
      { at: "go", where: "joust", from: -1.4, to: 1.6 },          // the launch, boost held through GO
      { at: "blow", where: "joust", from: -2.2, to: 1.4 } ],      // the run-in and the first blow landing (the helm blow that throws him)
    out: "img/jb-iphone-loop.mp4", poster: "img/jb-iphone-loop.webp" },
  { name: "ipad", shot: "ipad-joust", at: "unhorse", where: "joust", from: -3.0, to: 1.6, width: 720, fps: 60, crf: 28,
    out: "img/jb-ipad-loop.mp4", poster: "img/jb-ipad-loop.webp" },
  // (12-26 retakes) the garage on an upright phone, the astronaut's rocket bike: the garage with the bike on its arm, up on the lift, the Paper Hornet
  // engine tried on, then bought and fitted (each part found by the capture's own steps: the lift, the try-on, the buy)
  { name: "garage2", shot: "phone-garage2", width: 540, fps: 30, crf: 27, xf: 0.35, parts: [
      { at: "act", pick: 0, from: -3.0, to: 1.8 }, { at: "act", pick: 1, from: -0.3, to: 3.0 }, { at: "act", pick: 2, from: -0.3, to: 3.4 } ],
    out: "img/jb-garage-loop.mp4", poster: "img/jb-garage-loop.webp" },
  { name: "garage-ipad", shot: "ipad-garage", width: 720, fps: 30, crf: 27, xf: 0.35, parts: [
      { at: "act", pick: 0, from: -3.0, to: 1.8 }, { at: "act", pick: 1, from: -0.3, to: 3.0 }, { at: "act", pick: 2, from: -0.3, to: 3.4 } ],
    out: "img/jb-garage-ipad-loop.mp4", poster: "img/jb-garage-ipad-loop.webp" },
  // Infinite 8: the run-in to the astronaut's own blow that knocks a rival off (capture.mjs marks his count of riders knocked off)
  { name: "inf8b", shot: "wide-inf8b", at: "mark", v: "1|up", from: -4.8, to: 1.4, width: 1120, fps: 60, crf: 28,
    out: "img/jb-ctl-inf8-loop.mp4", poster: "img/jb-ctl-inf8-loop.webp" },
  { name: "inf8c", shot: "wide-inf8c", at: "mark", v: "0|down", from: -2.4, to: 1.5, width: 1120, fps: 60, crf: 28,
    out: "img/jb-ctl-inf8-loop.mp4", poster: "img/jb-ctl-inf8-loop.webp" },
  // Supply Chain: a montage of its turning points, each found by the story beat the page reports (mark)
  { name: "rva", shot: "rva", width: 1440, fps: 30, crf: 26, demo: true, xf: 0.4, parts: [
      { at: "mark", v: "2", from: -0.2, to: 3.4 },    // fire at the copper supplier: the link dies, risk goes red
      { at: "mark", v: "4", from: 0.0, to: 4.0 },     // the forecaster objects: the world dims to the exposed lane
      { at: "mark", v: "5", from: -0.3, to: 5.2 },    // the human approves route B and it goes live
      { at: "mark", v: "8", from: -0.2, to: 3.8 },    // the cull: four import tiers collapse to one domestic edge
      { at: "mark", v: "9", from: 0.0, to: 4.0 } ],   // the first robot cell wakes
    out: "img/rva-decision-loop.mp4", poster: "img/rva-decision-loop.webp" },
  // Node Driver: ask the ensemble, open what each member said, take the question to done, switch to the linear view
  { name: "node-driver", shot: "node-driver", at: "start", from: 0.3, to: 13.4, width: 1600, fps: 30, crf: 26, demo: true,
    out: "img/nd-outline-loop.mp4", poster: "img/nd-outline-loop.webp" },
  // H-Space: ask, the branch point, the multiway tree, stepping events, then the run settling it (graph and tree, cropped)
  { name: "h-space", shot: "h-space", at: "start", from: 0.6, to: 15.6, width: 1360, fps: 30, crf: 26, demo: true, crop: "iw*1280/1424:ih:iw*144/1424:0",
    out: "img/hs-branch-loop.mp4", poster: "img/hs-branch-loop.webp" },
];

// The main widescreen video (controls, click to play), 12-18, Nathan: "for the hero I want the player to get a massive hit
// and a replay of the unhorsing". The launch, then the charge into the helm blow that throws the rival, then the game's own
// instant replay of it, played through to its end.
const REEL = { out: "img/jb-ctl.mp4", poster: "img/jb-ctl-poster.webp", width: 1600, fps: 60, crf: 28, xf: 0.35, parts: [
  { shot: "wide-joust", at: "go", where: "joust", from: -2.0, to: 2.4 },
  { shot: "wide-joust", at: "unhorse", where: "joust", from: -3.2, until: "replay-end", after: 0.5, poster: 3.55 },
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
const ff = (args) => spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" }).status === 0;
// a clip with parts: each window encoded near-losslessly, dissolved into one film, then looped like any other clip
function montage(c) {
  const tmp = fs.mkdtempSync(path.join(FR, `.montage-${c.name}-`)), segs = [];
  for (const [i, p] of c.parts.entries()) {
    const f = framesFor({ shot: c.shot, ...p });
    if (!f || f.n < 30) { log(c.name, "part", i, "not found"); continue; }
    const out = path.join(tmp, `p${i}.mp4`);
    if (ff(["-framerate", String(f.L.fps), "-start_number", String(f.start), "-t", String(f.dur), "-i", path.join(FR, c.shot, "%06d.jpg"),
      "-vf", `${c.crop ? `crop=${c.crop},` : ""}fps=${c.fps},scale=${c.width}:-2:flags=lanczos,format=yuv420p`, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", out]))
      segs.push({ out, dur: f.dur });
  }
  if (segs.length < Math.ceil(c.parts.length / 2)) return null;
  const X = c.xf ?? 0.4, args = [], chain = [];
  segs.forEach((g) => args.push("-i", g.out));
  let acc = "0:v", t = segs[0].dur;
  for (let i = 1; i < segs.length; i++) {
    chain.push(`[${acc}][${i}:v]xfade=transition=fade:duration=${X}:offset=${(t - X).toFixed(4)}[m${i}]`);
    acc = `m${i}`; t += segs[i].dur - X;
  }
  const film = path.join(tmp, "film.mp4");
  const ok = segs.length === 1 ? (fs.copyFileSync(segs[0].out, film), true)
    : ff([...args, "-filter_complex", chain.join(";"), "-map", `[${acc}]`, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", film]);
  return ok ? { film, dur: t, tmp, parts: segs.length } : null;
}
for (const c of CLIPS) {
  if (!want(c.name) || JOIN || !shot(c.shot)) continue;
  let r, dur;
  if (c.parts) {
    const m = montage(c);
    if (!m) { missing.push(c.name); log(c.name, "skipped: too few of its moments in", c.shot); continue; }
    r = loop({ in: m.film, start: 0, end: m.dur, speed: 1, fade: c.fade ?? 0.45, width: c.width, fps: c.fps, crf: c.crf,
      out: path.join(SITE, c.out), poster: path.join(SITE, c.poster) });
    dur = m.dur; fs.rmSync(m.tmp, { recursive: true, force: true });
  } else {
    const f = framesFor(c);
    if (!f || f.n < 30) {
      missing.push(c.name); const L = shot(c.shot), S = L.states, runs = [];
      for (let i = 0; i < S.length; i++) if (!i || S[i].t - S[i - 1].t > 1.5 * 1000 / L.fps) runs.push([S[i].t, S[i].t]); else runs[runs.length - 1][1] = S[i].t;
      log(c.name, "skipped: no such moment in", c.shot, "· events", JSON.stringify(L.events.map((e) => [e.kind, e.t, e.where ?? e.v ?? ""])), "· recorded", JSON.stringify(runs));
      continue;
    }
    const px = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path.join(FR, c.shot, String(f.start).padStart(6, "0") + ".jpg")]);
    log(c.name, "frames are", String(px.stdout).trim());
    r = loop({ in: path.join(FR, c.shot, "%06d.jpg"), rate: f.L.fps, startNumber: f.start, dur: f.dur, speed: 1, crop: c.crop,
      fade: c.fade ?? 0.45, width: c.width, fps: c.fps, crf: c.crf, out: path.join(SITE, c.out), poster: path.join(SITE, c.poster) });
    dur = f.dur;
  }
  made.push({ clip: c.name, file: c.out, poster: c.poster, bytes: r.bytes, seconds: +(dur - (c.fade ?? 0.45)).toFixed(2), demo: !!c.demo });
  log(c.name, `${c.out}: ${(r.bytes / 1e6).toFixed(2)} MB, ${dur.toFixed(1)} s`);
}

// Stills: one frame of a shot, for a picture on the site rather than a clip (the last frame, once the scene has settled).
const STILLS = [{ name: "copperhead", shot: "wide-copperhead", out: "img/jb-copperhead.webp", crop: "1902:1080", width: 960, height: 545 },
  // (12-26) the Copperhead in its advert on the garage's arm, drawn at one and a half times the size and cut close around the bike
  { name: "copperhead-ad", shot: "wide-copperhead-ad2", out: "img/jb-copperhead.webp", crop: "1050:596:548:84", width: 960, height: 545 },
  { name: "copperhead-lift", shot: "wide-copperhead-lift", out: "img/jb-copperhead-lift.webp", crop: "1902:1080", width: 960, height: 545 }];
for (const c of STILLS) {
  if (!want(c.name) || JOIN) continue;
  const L = shot(c.shot); if (!L || !L.states?.length) continue;
  const i = L.states[L.states.length - 1].i, src = path.join(FR, c.shot, String(i).padStart(6, "0") + ".jpg");
  const out = path.join(SITE, c.out);
  if (fs.existsSync(src) && ff(["-i", src, "-vf", `crop=${c.crop},scale=${c.width}:${c.height}:flags=lanczos`, "-c:v", "libwebp", "-quality", "86", out])) {
    made.push({ clip: c.name, file: c.out, bytes: fs.statSync(out).size, still: true }); log(c.name, `${c.out}: ${(fs.statSync(out).size / 1e3).toFixed(0)} kB`);
  } else missing.push(c.name);
}

// The reel is built in two steps so each shot can be recorded on its own machine:
// --reel-parts DIR encodes this machine's parts near-losslessly; --reel-join DIR dissolves all of them into one film.
if (PARTS && want("reel")) {
  fs.mkdirSync(PARTS, { recursive: true });
  REEL.parts.forEach((p, i) => {
    const f = framesFor(p); if (!f || f.n < 30) return;
    const out = path.join(PARTS, `part-${i}.mp4`);
    if (ff(["-framerate", String(f.L.fps), "-start_number", String(f.start), "-t", String(f.dur), "-i", path.join(FR, f.L.shot, "%06d.jpg"),
      "-vf", `fps=${REEL.fps},scale=${REEL.width}:-2:flags=lanczos,format=yuv420p`, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", out])) {
      fs.writeFileSync(out.replace(/\.mp4$/, ".json"), JSON.stringify({ i, dur: f.dur, shot: p.shot, at: p.at, poster: p.poster }));
      log("reel part", i, p.shot, p.at, f.dur.toFixed(1) + " s");
    }
  });
}
if (JOIN) {
  const segs = fs.readdirSync(JOIN).filter((f) => /^part-\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(JOIN, f), "utf8"))).sort((a, b) => a.i - b.i);
  if (segs.length >= REEL.parts.length) {
    const X = REEL.xf, args = [];
    segs.forEach((g) => args.push("-i", path.join(JOIN, `part-${g.i}.mp4`)));
    const pre = segs.map((g, i) => `[${i}:v]setpts=PTS-STARTPTS[s${i}]`);
    const chain = []; let acc = "s0", t = segs[0].dur;
    for (let i = 1; i < segs.length; i++) {
      const o = i === segs.length - 1 ? "x" : `x${i}`;
      chain.push(`[${acc}][s${i}]xfade=transition=fade:duration=${X}:offset=${(t - X).toFixed(4)}[${o}]`);
      acc = o; t += segs[i].dur - X;
    }
    // fade in from black and out to black so the reel starts and ends cleanly
    const g = [...pre, ...chain, `[x]fade=t=in:st=0:d=0.4,fade=t=out:st=${(t - 0.6).toFixed(3)}:d=0.6,format=yuv420p[v]`].join(";");
    const out = path.join(SITE, REEL.out);
    if (ff([...args, "-filter_complex", g, "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", String(REEL.crf), "-profile:v", "high",
      "-pix_fmt", "yuv420p", "-g", String(REEL.fps * 2), "-movflags", "+faststart", out])) {
      // the poster is a moment of contact, not the black first frame
      const b = segs.find((g) => g.poster != null) || segs[1];
      ff(["-ss", String(b.poster ?? 2.6), "-i", path.join(JOIN, `part-${b.i}.mp4`), "-frames:v", "1", "-c:v", "libwebp", "-quality", "84", path.join(SITE, REEL.poster)]);
      made.push({ clip: "reel", file: REEL.out, poster: REEL.poster, bytes: fs.statSync(out).size, seconds: +t.toFixed(1), cuts: segs.length });
      log("reel", `${REEL.out}: ${(fs.statSync(out).size / 1e6).toFixed(2)} MB, ${t.toFixed(1)} s, ${segs.length} cuts`);
    } else missing.push("reel");
  } else missing.push("reel");
}

const meta = { made, missing };
fs.writeFileSync(opt("--report", path.join(FR, "cut.json")), JSON.stringify(meta, null, 1));
console.log(JSON.stringify(meta, null, 1));
