#!/usr/bin/env node
// santa_cut.mjs — the Clean Up Cup final's footage (12-26, Nathan: "I would love to see the astronaut land a massive hit on Santa bot", "Make it your best capture").
// From the santa-final-* recordings: a film (Santa's face-off, the launch, each blow, the one that unseats him and the game's own replay), a loop and a GIF of
// the big hit, full-size stills at the moments that matter, and a contact sheet around the hit to choose stills from. Every moment is found by the game's own
// events, so the cut follows however the joust went. Everything is written flat into --site/img as santa-*.
//   node tools/media/santa_cut.mjs --frames <capture out dir> --site <dir>
import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process";
import { loop } from "./loop.mjs";
const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const FR = path.resolve(opt("--frames", "media-frames")), SITE = path.resolve(opt("--site", "."));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), "santa", ...a);
const ff = (args) => spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" }).status === 0;
const made = [];
const IMG = path.join(SITE, "img"); fs.mkdirSync(IMG, { recursive: true });

const tagOf = (n) => (n === "santa-final-wide" ? "" : n === "santa-final-vert" ? "vert-" : n.slice("santa-final-".length) + "-");
const SHOTS = fs.existsSync(FR) ? fs.readdirSync(FR).filter((n) => /^santa-final-/.test(n)).map((n) => [n, tagOf(n), /vert/.test(n) ? 1080 : 1920]) : [];
for (const [shot, tag0, W] of SHOTS) { const tag = tag0, vert = /vert/.test(shot);
  const f = path.join(FR, shot, "log.json"); if (!fs.existsSync(f)) continue;
  const L = JSON.parse(fs.readFileSync(f, "utf8")), S = L.states, fps = L.fps;
  if (!S?.length) { log(shot, "no frames"); continue; }
  const E = L.events, gap = 1.5 * 1000 / fps;
  const idx = (t) => { let lo = 0, hi = S.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (S[m].t < t) lo = m + 1; else hi = m; } return lo; };
  const file = (i) => path.join(FR, shot, String(S[i].i ?? i).padStart(6, "0") + ".jpg");
  // the recorded run of frames around t, and a window [a, b] kept inside it
  const run = (t) => { const i = idx(t); let lo = i, hi = i; while (lo > 0 && S[lo].t - S[lo - 1].t <= gap) lo--; while (hi < S.length - 1 && S[hi + 1].t - S[hi].t <= gap) hi++; return [S[lo].t, S[hi].t]; };
  const win = (t, a, b) => { const [lo, hi] = run(t); a = Math.max(lo, t + a * 1000); b = Math.min(hi, t + b * 1000); return b - a > 600 ? [a, b] : null; };
  const met = E.find((e) => e.kind === "mark" && e.v === "SANTA BOT")?.t ?? S[0].t;
  const after = (k) => E.filter((e) => e.kind === k && e.t >= met);
  const go = after("go")[0], unh = after("unhorse")[0], rpEnd = after("replay-end")[0], blows = after("blow");
  const hit = unh ?? blows[blows.length - 1];
  log(shot, "events", JSON.stringify(E.filter((e) => e.t >= met).map((e) => [e.kind, e.t, e.v ?? e.score ?? ""])));
  if (!hit) { log(shot, "no blow landed: nothing to cut"); continue; }
  const parts = [];
  { const w = go ? win(go.t, (met - go.t) / 1000 + 0.15, 2.2) : null; if (w) parts.push(["face-off and launch", w]); }
  for (const b of blows) if (Math.abs(b.t - hit.t) > 600) { const w = win(b.t, -2.4, 1.5); if (w) parts.push([`blow ${b.score}`, w]); }
  { const end = rpEnd && rpEnd.t > hit.t ? rpEnd.t + 600 : hit.t + 9000, w = win(hit.t, -2.8, (end - hit.t) / 1000); if (w) parts.push(["the big hit and the replay", w]); }
  log(shot, "parts", JSON.stringify(parts.map(([n, [a, b]]) => [n, +((b - a) / 1000).toFixed(2)])));
  // the film: each part near-lossless, dissolved together, in from and out to black
  const tmp = fs.mkdtempSync(path.join(FR, `.santa-${tag}`)), segs = [];
  for (const [i, [, [a, b]]] of parts.entries()) { const i0 = idx(a), i1 = idx(b), out = path.join(tmp, `p${i}.mp4`);
    if (ff(["-framerate", String(fps), "-start_number", String(S[i0].i ?? i0), "-t", String((i1 - i0) / fps), "-i", path.join(FR, shot, "%06d.jpg"), "-vf", `scale=${W}:-2:flags=lanczos,format=yuv420p`, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "10", out]))
      segs.push({ out, dur: (i1 - i0) / fps }); }
  if (segs.length) {
    const X = 0.4, args = []; segs.forEach((g) => args.push("-i", g.out));
    const chain = segs.map((g, i) => `[${i}:v]setpts=PTS-STARTPTS[s${i}]`); let acc = "s0", t = segs[0].dur;
    for (let i = 1; i < segs.length; i++) { chain.push(`[${acc}][s${i}]xfade=transition=fade:duration=${X}:offset=${(t - X).toFixed(4)}[x${i}]`); acc = `x${i}`; t += segs[i].dur - X; }
    chain.push(`[${acc}]fade=t=in:st=0:d=0.35,fade=t=out:st=${(t - 0.6).toFixed(3)}:d=0.6,format=yuv420p[v]`);
    const out = path.join(IMG, `santa-${tag}film.mp4`);
    if (ff([...args, "-filter_complex", chain.join(";"), "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-profile:v", "high", "-pix_fmt", "yuv420p", "-g", String(fps * 2), "-movflags", "+faststart", out]))
      { made.push({ file: out, s: +t.toFixed(1) }); log(shot, "film", (fs.statSync(out).size / 1e6).toFixed(1), "MB", t.toFixed(1), "s"); }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  // the big hit as a loop (MP4) and as a GIF
  { const w = win(hit.t, -2.4, 1.6); if (w) { const i0 = idx(w[0]), i1 = idx(w[1]);
      loop({ in: path.join(FR, shot, "%06d.jpg"), rate: fps, startNumber: S[i0].i ?? i0, dur: (i1 - i0) / fps, speed: 1, fade: 0.4, width: vert ? 720 : 1280, fps: 60, crf: 22,
        out: path.join(IMG, `santa-${tag}hit-loop.mp4`), poster: path.join(IMG, `santa-${tag}hit-loop.webp`) }); made.push({ file: `santa-${tag}hit-loop.mp4` }); } }
  { const w = win(hit.t, -1.7, 1.3); if (w) { const i0 = idx(w[0]), i1 = idx(w[1]), gw = vert ? 480 : 800, out = path.join(IMG, `santa-${tag}hit.gif`);
      if (ff(["-framerate", String(fps), "-start_number", String(S[i0].i ?? i0), "-t", String((i1 - i0) / fps), "-i", path.join(FR, shot, "%06d.jpg"),
        "-vf", `fps=30,scale=${gw}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=192:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle`, "-loop", "0", out]))
        { made.push({ file: out }); log(shot, "gif", (fs.statSync(out).size / 1e6).toFixed(1), "MB"); } } }
  // stills, full size: the face-off, every blow, the hit and the frames just after it, the replay
  const still = (t, name) => { const i = idx(t); if (Math.abs(S[i].t - t) > 100) return; const out = path.join(IMG, `santa-${tag}${name}.jpg`); if (ff(["-i", file(i), "-q:v", "2", out])) made.push({ file: out }); };
  if (go) { still(met + Math.min(1800, (go.t - met) * 0.5), "still-faceoff"); still(go.t + 900, "still-launch"); }
  blows.forEach((b, k) => { still(b.t, `still-blow${k + 1}`); still(b.t + 120, `still-blow${k + 1}b`); });
  for (const d of [-150, -60, 0, 60, 150, 300, 600]) still(hit.t + d, `still-hit${d < 0 ? "m" : "p"}${Math.abs(d)}`);
  { const rp = after("replay")[0]; if (rp) for (const d of [1500, 3000, 4500]) still(rp.t + d, `still-replay${d}`); }
  // a contact sheet around the hit: 24 frames, 0.15 s apart, to pick stills from
  { const pics = []; for (let k = 0; k < 24; k++) { const i = idx(hit.t - 1800 + k * 150); if (!pics.includes(i)) pics.push(i); }
    const list = path.join(FR, `.sheet-${tag}.txt`); fs.writeFileSync(list, pics.map((i) => `file '${file(i)}'\nduration 0.1`).join("\n") + "\n");
    const out = path.join(IMG, `santa-${tag}sheet.jpg`);
    if (ff(["-f", "concat", "-safe", "0", "-i", list, "-vf", `scale=${vert ? 270 : 480}:-1,tile=${vert ? "8x3" : "6x4"}:padding=4`, "-frames:v", "1", "-q:v", "3", out])) made.push({ file: out }); }
}
console.log(JSON.stringify({ santa: made.map((m) => path.basename(m.file)) }));
