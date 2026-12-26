#!/usr/bin/env node
// santa_sim.mjs — HOW MUCH HARDER IS SANTA BOT? (12-26, Nathan: "do a bunch of simulated runs of the astronaut vs Santa").
// Real jousts in the PUBLIC build, nothing changed in the game. Like the game's own physics lab (tools/physlab), the page's
// loop is held (__physHold) and each bout, built with the game's own Bout class, is stepped here at 60 Hz, nothing drawn.
// Every opponent is built the same way (the ladder's: base kit both sides, the same skill), so the only difference is the
// rider himself: his body, his size, his mount, his mind. The player is KESS, the astronaut (vanguard, nothing bought); the
// game's own demo hand rides him (launch, burn and couch on the beat, the lean at the crossing), and the thumb holds the
// rival's HELM every frame of the charge, solved through the lance as the game's solver does, within the lance's range (±1.2).
// Each pass also records the aim the helm would have needed with no limit, so a miss can be put down to reach or not.
//   node tools/sim/santa_sim.mjs --chrome <chrome-headless-shell> --vs santa|VANCE|MIRA|RONIN --n 25 --seed 1
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn } from "node:child_process";
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const CHROME = arg("--chrome", process.env.CHROME), VS = arg("--vs", "santa"), N = +arg("--n", 25), SEED = +arg("--seed", 1);
const BASE = arg("--base", "https://n8cox.github.io/jetbike-play/");
const FOES = { VANCE: ["wisp", "VANCE"], MIRA: ["surge", "MIRA"], RONIN: ["bastion", "RONIN"], santa: ["santa", "SANTA BOT"] };
const SKILL = +arg("--skill", 0.95);   // the boss's own: tourney.ts fieldSkill(0.95, won) at the full field
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const SAVE = { credits: 1450, owned: [], bikesOwned: [], chassis: "", bike: "vanguard", unlocked: ["vanguard", "wisp", "surge", "bastion"], equipped: {},
  wins: 26, losses: 9, rung: 3, openWon: true, drilled: true, looted: true };
const SHIM = `(() => { if (window.__vt) return;
  let a = ${SEED >>> 0} || 1; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), a | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const P = performance, realNow = P.now.bind(P), RealDate = Date, t0 = realNow(), d0 = RealDate.now();
  const vt = window.__vt = { now: t0, timers: new Map(), seq: 1, raf: new Map(), rseq: 1, errors: [] };
  P.now = () => vt.now;
  function VDate(...a) { if (!new.target) return new RealDate(d0 + (vt.now - t0)).toString(); return a.length ? new RealDate(...a) : new RealDate(d0 + (vt.now - t0)); }
  VDate.prototype = RealDate.prototype; VDate.now = () => d0 + (vt.now - t0); VDate.parse = RealDate.parse; VDate.UTC = RealDate.UTC; window.Date = VDate;
  window.setTimeout = (fn, ms, ...a) => { const id = vt.seq++; vt.timers.set(id, { at: vt.now + Math.max(0, +ms || 0), fn, a, every: 0 }); return id; };
  window.setInterval = (fn, ms, ...a) => { const id = vt.seq++, e = Math.max(4, +ms || 0); vt.timers.set(id, { at: vt.now + e, fn, a, every: e }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { vt.timers.delete(id); };
  window.requestAnimationFrame = (fn) => { const id = vt.rseq++; vt.raf.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { vt.raf.delete(id); };
  addEventListener("error", (e) => vt.errors.push(String(e.message).slice(0, 200)));
  vt.step = (dt) => { vt.now += dt;
    for (let g = 0; g < 2000; g++) { let best = null, bid = 0; for (const [id, t] of vt.timers) if (t.at <= vt.now && (!best || t.at < best.at)) { best = t; bid = id; } if (!best) break;
      if (best.every) best.at += best.every; else vt.timers.delete(bid); try { typeof best.fn === "function" ? best.fn(...best.a) : (0, eval)(String(best.fn)); } catch (e) { vt.errors.push(String(e).slice(0, 200)); } }
    const cbs = [...vt.raf.values()]; vt.raf.clear(); for (const cb of cbs) try { cb(vt.now); } catch (e) { vt.errors.push(String(e).slice(0, 200)); } };
  try { Object.defineProperty(Navigator.prototype, "webdriver", { get: () => true, configurable: true }); } catch (e) {}
  try { localStorage.setItem("jbj.save.v1", ${JSON.stringify(JSON.stringify(SAVE))}); localStorage.setItem("jbj.demo", "1"); } catch (e) {}
})();`;
async function launch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sim-")), proc = spawn(CHROME, ["--headless", "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio", "--no-first-run",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", `--user-data-dir=${dir}`, "--remote-debugging-port=0", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const url = await new Promise((res, rej) => { let buf = ""; const t = setTimeout(() => rej(new Error("chrome: " + buf.slice(-400))), 30000);
    proc.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); res(m[1]); } }); });
  const ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.j(new Error(m.error.message)) : p.r(m.result); } };
  const send = (method, params = {}, sessionId) => new Promise((r, j) => { const i = ++id; pend.set(i, { r, j }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  return { send, close: () => { try { ws.close(); } catch {} proc.kill("SIGKILL"); } };
}
const c = await launch();
const { targetId } = await c.send("Target.createTarget", { url: "about:blank", width: 640, height: 360 });
const { sessionId: s } = await c.send("Target.attachToTarget", { targetId, flatten: true });
const send = (m, p) => c.send(m, p, s);
await send("Page.enable"); await send("Runtime.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: SHIM });
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); return r.result?.value; };
await send("Page.navigate", { url: `${BASE}?demo&nocrowd&q=low` });
const t0 = Date.now();
for (;;) { await new Promise((r) => setTimeout(r, 50)); let ok = null; try { ok = await ev(`window.__vt ? ((() => { for (let i = 0; i < 6; i++) __vt.step(16.667); })(), !!(window.__jbj && __jbj.bout && __jbj.bout.player && __jbj.bout.rival && __jbj.bout.crowd)) : false`); } catch {}
  if (ok) break; if (Date.now() - t0 > 300000) { log("never ready"); process.exit(1); } }
log("ready", ((Date.now() - t0) / 1000).toFixed(0), "s");
const DEADLINE = Date.now() + +arg("--minutes", 60) * 60000;
const [bike, name] = FOES[VS];
// one bout in the page: built, ridden and measured; returns what it came to
const RIDE = `(async ([bike, name, skill]) => {
  window.__physHold = true;
  const J = window.__jbj, d = J.bout; if (!d) return { err: "no demo bout" };
  const Bout = d.constructor, scene = d.scene, cam = d.cam, crowd = d.crowd, sun = d.sun;
  if (!window.__simDemoGone) { try { d.dispose(); } catch (e) {} window.__simDemoGone = 1; }
  const b = new Bout(scene, cam, crowd, sun, "vanguard", bike, name, skill);
  let end = null; b.onEnd = (r) => { end = r; };
  // a real yield (the page's timers are virtual: they fire only when stepped); the models load while the clock is stepped
  const y = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  { let ok = false, bad = null; b.start().then(() => { ok = true; }, (e) => { bad = e; }); const w0 = Date.now(); while (!ok && !bad && Date.now() - w0 < 120000) { __vt.step(16.667); await y(); } if (!ok) return { err: "start: " + (bad ? String(bad).slice(0, 200) : "timed out") }; }
  const P = b.player, I = b.input, LIM = 1.2, COUCH_IDEAL = 0.25 + 1.05 * 1.3, BOOST_IDEAL = 0.25 + 2 * 1.05 * 1.3;
  const mark = (x, y) => { const sx = P.aim.x, sy = P.aim.y; P.aim.set(x, y); const t = P.tip().sub(P.root.position); P.aim.set(sx, sy); return [P.x + t.x, t.y]; };
  const solve = (tx, ty, ax, ay, lim) => { const e = 0.1; for (let i = 0; i < 6; i++) { const f = ay > 0.5 ? -e : e, [x0, y0] = mark(ax, ay), [x1, y1] = mark(ax + e, ay), [x2, y2] = mark(ax, ay + f);
    const A = (x1 - x0) / e, B = (x2 - x0) / f, C = (y1 - y0) / e, D = (y2 - y0) / f, det = A * D - B * C; if (Math.abs(det) < 1e-6) break;
    ax = Math.max(-lim, Math.min(lim, ax + (D * (tx - x0) - B * (ty - y0)) / det)); ay = Math.max(-lim, Math.min(lim, ay + (-C * (tx - x0) + A * (ty - y0)) / det)); } return [ax, ay]; };
  const reach = {}; let T = 0;
  for (let f = 0; f < 60 * 240 && !end; f++) {
    // the demo hand (main.ts DEMO), as the game rides it in attract mode
    I.lance = false; I.lean = 0;
    if (b.phase === "CHARGE") { const tt = b.tti(), shortL = b.lanceFrac(P) < 0.65; if (tt < 0.3 && tt > 0.08) I.lean = shortL ? -1 : 1; if (tt < COUCH_IDEAL + 0.02 && !shortL) I.lance = true; }
    { const g = P.beam; if (g && g.sgn) I.lean = -g.sgn; }
    I.boost = b.launch && !b.launch.went ? b.launch.charge < 0.6 * b.launch.edge && b.launch.rel > -2 : b.phase === "CHARGE" && b.tti() < BOOST_IDEAL + 0.02;
    I.brake = 0;
    // the thumb: on his helm
    if (b.phase === "CHARGE" && b.t > 0.6) { try { const z = b.rival.zones().find((q) => q.name === "helm"); const r = solve(z.c.x, z.c.y, P.aim.x, P.aim.y, LIM); I.aimTouched = true; I.aim.set(r[0], r[1]);
      if (b.tti() < 0.25 && !reach[b.pass]) { const free = solve(z.c.x, z.c.y, P.aim.x, P.aim.y, 4), top = mark(r[0], LIM)[1];
        const res = (q) => { const m = mark(q[0], q[1]); return +Math.hypot(m[0] - z.c.x, m[1] - z.c.y).toFixed(3); }, one = solve(z.c.x, z.c.y, P.aim.x, P.aim.y, 1);
        reach[b.pass] = { miss12: res(r), miss10: res(one), missFree: res(free), helmY: +z.c.y.toFixed(3), helmR: +z.r.toFixed(3), tipTop: +top.toFixed(3), needX: +free[0].toFixed(2), needY: +free[1].toFixed(2), gap: +Math.abs(b.rival.x - P.x).toFixed(2), rivalLean: +b.rival.lean.toFixed(2) }; } } catch (e) { reach.err = String(e).slice(0, 120); } }
    else if (b.phase !== "CHARGE") { I.aimTouched = false; I.aim.set(-0.2, 0); }
    b.burnSlow = 1; b.aimHelp = 0; b.homeK = b.roadK = 1;
    b.update(1 / 60, T); T += 1 / 60;
    if (f % 900 === 899) await y();
  }
  const tel = (b.tel || []).map((q) => ({ pass: q.pass, couch: q.couch, boost: q.boost, hitP: q.hitP, hitR: q.hitR, ptsP: q.ptsP, ptsR: q.ptsR, aimErr: q.aimErr, rivalDodged: q.rivalDodged, intent: q.intent, unh: q.unhorsed, blows: (q.blows || []).map((w) => ({ by: w.by, zone: w.zone })), reach: reach[q.pass] || null }));
  const out = { rival: b.rivalName, size: { seatY: +(b.rival.seatY || 0).toFixed(3) }, end: end && { won: end.won, draw: end.draw, unhorsedBy: end.unhorsedBy, points: end.points, passes: end.passes, decidedBy: end.decidedBy, armour: end.armour }, phase: b.phase, secs: +T.toFixed(1), tel, err: reach.err };
  try { b.dispose(); } catch (e) {}
  return out;
})`;
await ev(`(window.__simRide = ${RIDE}, 1)`);
const out = [];
for (let k = 0, tries = 0; k < N && tries < N + 5 && Date.now() < DEADLINE; tries++) {
  const t1 = Date.now();
  let r; try { r = await ev(`window.__simRide(${JSON.stringify([bike, name, SKILL])})`); } catch (e) { log("err", String(e).slice(0, 200)); continue; }
  if (!r || !r.end) { log("skip", JSON.stringify(r).slice(0, 300)); continue; }
  out.push(r); k++; console.log("SIMBOUT " + JSON.stringify({ vs: VS, seed: SEED, skill: SKILL, bout: r }));
  log(`${k}/${N} ${r.rival} ${r.end.points.join("-")} ${r.end.won ? "WIN" : r.end.draw ? "DRAW" : "LOSS"} unhorsed:${r.end.unhorsedBy || "-"} passes:${r.tel.map((p) => (p.hitP || "-") + "/" + (p.hitR || "-")).join(" ")} need:${r.tel.map((p) => p.reach ? p.reach.needY : "?").join(",")} (${((Date.now() - t1) / 1000).toFixed(0)}s)`);
}
log("done", out.length);
c.close(); process.exit(out.length ? 0 : 1);
