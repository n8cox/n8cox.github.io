#!/usr/bin/env node
// santa_pack.mjs — the Cup final's films made fit to show (12-26): santa_cut.mjs dissolves every pass into one film; here the passes whose lance
// missed are taken out again (a whiff isn't the joust Nathan asked for), and each film is made twice: a master at full quality and a web copy
// small enough for a page. Reads what the capture run left: the santa-* files and log-<shot>.json (the game's own events and the recorded frames).
//   node tools/media/santa_pack.mjs --in <downloaded artifacts> --out <dir>
import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process";
const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const IN = path.resolve(opt("--in", "got")), OUT = path.resolve(opt("--out", "out")); fs.mkdirSync(OUT, { recursive: true });
const ff = (a) => spawnSync("ffmpeg", ["-v", "error", "-y", ...a], { stdio: "inherit" }).status === 0;
const find = (n) => { for (const d of [IN, path.join(IN, "img")]) { const p = path.join(d, n); if (fs.existsSync(p)) return p; } return null; };
const X = 0.4;
const tagOf = (n) => (n === "santa-final-wide" ? "" : n === "santa-final-vert" ? "vert-" : n.slice("santa-final-".length) + "-");
const LOGS = [IN, path.join(IN, "img")].filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d)).filter((f) => /^log-santa-final-.*\.json$/.test(f)).map((f) => f.slice(4, -5));
const keptTags = [];
for (const shot of [...new Set(LOGS)]) { const tag = tagOf(shot), vert = /vert/.test(shot);
  const lf = find(`log-${shot}.json`), film = find(`santa-${tag}film.mp4`); if (!lf || !film) { console.log(shot, "missing", !!lf, !!film); continue; }
  if (!JSON.parse(fs.readFileSync(lf, "utf8")).events.some((e) => e.kind === "unhorse")) { console.log(shot, "never unseated him: left out"); continue; }
  if (tag) keptTags.push(tag);
  const L = JSON.parse(fs.readFileSync(lf, "utf8")), S = L.states, E = L.events, fps = L.fps, gap = 1.5 * 1000 / fps;
  // the same parts santa_cut.mjs made, and how long each ran
  const idx = (t) => { let lo = 0, hi = S.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (S[m].t < t) lo = m + 1; else hi = m; } return lo; };
  const run = (t) => { const i = idx(t); let lo = i, hi = i; while (lo > 0 && S[lo].t - S[lo - 1].t <= gap) lo--; while (hi < S.length - 1 && S[hi + 1].t - S[hi].t <= gap) hi++; return [S[lo].t, S[hi].t]; };
  const win = (t, a, b) => { const [lo, hi] = run(t); a = Math.max(lo, t + a * 1000); b = Math.min(hi, t + b * 1000); return b - a > 600 ? [a, b] : null; };
  const met = E.find((e) => e.kind === "mark" && e.v === "SANTA BOT")?.t ?? S[0].t, after = (k) => E.filter((e) => e.kind === k && e.t >= met);
  const go = after("go")[0], unh = after("unhorse")[0], rpEnd = after("replay-end")[0], blows = after("blow"), hit = unh ?? blows[blows.length - 1];
  const passAt = (t) => after("pass").find((p) => Math.abs(p.t - t) < 400)?.tel;
  const parts = [];
  { const w = go ? win(go.t, (met - go.t) / 1000 + 0.15, 2.2) : null; if (w) parts.push({ n: "face-off and launch", w, keep: true }); }
  for (const b of blows) if (Math.abs(b.t - hit.t) > 600) { const w = win(b.t, -2.4, 1.5), tel = passAt(b.t); if (w) parts.push({ n: `pass ${tel?.pass ?? "?"}: ${tel?.hitP ?? "missed"}`, w, keep: !!tel?.hitP }); }
  { const end = rpEnd && rpEnd.t > hit.t ? rpEnd.t + 600 : hit.t + 9000, w = win(hit.t, -2.8, (end - hit.t) / 1000); if (w) parts.push({ n: "the big hit and the replay", w, keep: true }); }
  let at = 0; parts.forEach((p, i) => { p.d = (idx(p.w[1]) - idx(p.w[0])) / fps; p.s = at; at += p.d - X; });
  console.log(shot, JSON.stringify(parts.map((p) => [p.n, +p.d.toFixed(2), +p.s.toFixed(2), p.keep])));
  // each kept part from the film, without the dissolves it had with its neighbours; then dissolved together again
  const kept = parts.map((p, i) => ({ ...p, a: p.s + (i > 0 ? X : 0), b: p.s + p.d - (i < parts.length - 1 ? X : 0) })).filter((p) => p.keep);
  const tmp = fs.mkdtempSync(path.join(OUT, ".pk-")), segs = [];
  for (const [k, p] of kept.entries()) { const o = path.join(tmp, `k${k}.mp4`); if (ff(["-ss", p.a.toFixed(4), "-to", p.b.toFixed(4), "-i", film, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "8", o])) segs.push({ o, d: p.b - p.a }); }
  const args = []; segs.forEach((g) => args.push("-i", g.o));
  const ch = segs.map((g, i) => `[${i}:v]setpts=PTS-STARTPTS[s${i}]`); let acc = "s0", t = segs[0].d;
  for (let i = 1; i < segs.length; i++) { ch.push(`[${acc}][s${i}]xfade=transition=fade:duration=${X}:offset=${(t - X).toFixed(4)}[x${i}]`); acc = `x${i}`; t += segs[i].d - X; }
  ch.push(`[${acc}]fade=t=in:st=0:d=0.35,fade=t=out:st=${(t - 0.6).toFixed(3)}:d=0.6,format=yuv420p[v]`);
  const master = path.join(OUT, `santa-${tag}film-master.mp4`), web = path.join(OUT, `santa-${tag}film.mp4`), poster = path.join(OUT, `santa-${tag}film-poster.jpg`);
  ff([...args, "-filter_complex", ch.join(";"), "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", master]);
  ff(["-i", master, "-an", "-vf", `scale=${vert ? 1080 : 1920}:-2:flags=lanczos`, "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-maxrate", vert ? "9M" : "10M", "-bufsize", "20M", "-profile:v", "high", "-pix_fmt", "yuv420p", "-g", String(fps * 2), "-movflags", "+faststart", web]);
  // the poster: the frame the big hit lands, in the film's own time
  const hitIn = t - (segs[segs.length - 1].d - (2.8 - X));
  ff(["-ss", hitIn.toFixed(3), "-i", master, "-frames:v", "1", "-q:v", "2", poster]);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(shot, "film", t.toFixed(1), "s · master", (fs.statSync(master).size / 1e6).toFixed(1), "MB · web", (fs.statSync(web).size / 1e6).toFixed(1), "MB");
}
// the rest as it was cut
// (only the takes that unseated him; the first wide take, untagged, missed every pass)
for (const d of [IN, path.join(IN, "img")]) if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (keptTags.some((t) => f.startsWith(`santa-${t}`)) && !/film\.mp4$/.test(f)) fs.copyFileSync(path.join(d, f), path.join(OUT, f));
console.log(fs.readdirSync(OUT).map((f) => `${f} ${(fs.statSync(path.join(OUT, f)).size / 1e6).toFixed(2)} MB`).join("\n"));
