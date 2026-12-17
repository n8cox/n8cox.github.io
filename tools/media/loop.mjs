#!/usr/bin/env node
// Turn a stretch of footage into a seamless, muted, looping MP4 plus a still poster.
//
//   node tools/media/loop.mjs --in film.mp4 --out img/x.mp4 --poster img/x.webp \
//        [--start 0] [--end <dur>] [--speed 1] [--fade 0.5] [--width 1280] [--fps 30] [--crf 23] [--crop w:h:x:y]
//
// --in may also be a frame pattern such as "frames/%06d.jpg" with --rate <its fps>.
// The loop's last half second dissolves into its first, so it never jumps when it repeats.
// Also exported as loop() for cut.mjs.
import { spawnSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";

function run(args) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: ["ignore", "inherit", "inherit"] });
  if (r.status !== 0) throw new Error("ffmpeg failed: " + args.join(" "));
}

export function loop(o) {
  const speed = +o.speed || 1, fps = +o.fps || 30, crf = +o.crf || 23, width = +o.width || 1280;
  const fade = o.fade === undefined ? 0.5 : +o.fade;
  const start = +o.start || 0, end = +o.end;
  // A frame folder is read from frame startNumber for dur seconds; a film from start to end.
  const input = o.rate ? ["-framerate", String(o.rate), "-start_number", String(o.startNumber || 0), "-t", String(o.dur), "-i", o.in]
    : ["-ss", String(start), ...(end ? ["-to", String(end)] : []), "-i", o.in];
  // Length of the clip once sped up and resampled (seconds of output).
  const span = o.rate ? o.dur / speed : ((end || o.dur) - start) / speed;
  const scale = `${o.crop ? `crop=${o.crop},` : ""}scale=${width}:-2:flags=lanczos`;
  // tmix blends the source frames that fall inside each output frame when footage is sped up,
  // so fast motion reads as motion rather than as a strobe.
  const blend = speed >= 2 && !o.rate ? `tmix=frames=${Math.min(8, Math.round(speed))},` : "";
  const base = `${o.rate ? "" : "setpts=PTS-STARTPTS,"}${blend}setpts=PTS/${speed},fps=${fps},${scale},format=yuv420p`;
  let graph;
  if (fade > 0 && span > fade * 3) {
    const d = span;
    graph = `[0:v]${base},split[a][b];` +
      `[a]trim=start=${fade}:end=${d},setpts=PTS-STARTPTS[body];` +
      `[b]trim=start=0:end=${fade},setpts=PTS-STARTPTS[head];` +
      `[body][head]xfade=transition=fade:duration=${fade}:offset=${(d - 2 * fade).toFixed(4)},format=yuv420p[v]`;
  } else graph = `[0:v]${base}[v]`;
  mkdirSync(dirname(o.out), { recursive: true });
  run([...input, "-filter_complex", graph, "-map", "[v]", "-an",
    "-c:v", "libx264", "-preset", "slow", "-crf", String(crf), "-profile:v", "high", "-pix_fmt", "yuv420p",
    "-g", String(fps * 2), "-movflags", "+faststart", o.out]);
  if (o.poster) {
    // The poster is the loop's own first frame, so the swap from still to motion is invisible.
    run(["-i", o.out, "-frames:v", "1", "-c:v", "libwebp", "-quality", String(o.posterQuality || 82), o.poster]);
  }
  return { out: o.out, bytes: statSync(o.out).size, poster: o.poster && statSync(o.poster).size };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const o = {};
  for (let i = 2; i < process.argv.length; i += 2) o[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
  if (!o.end && !o.rate) {
    const p = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", o.in]);
    o.dur = +String(p.stdout).trim();
  }
  console.log(JSON.stringify(loop(o)));
}
