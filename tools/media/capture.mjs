#!/usr/bin/env node
// capture.mjs — records JetBike Jousting from its PUBLIC build, frame by frame, for the portfolio's footage.
//
// Why frame by frame: the recorder runs on a GitHub runner with no GPU, so the game renders slowly. A plain screen
// recording would stutter. Instead the page's clock is virtual: every frame advances the game exactly 1/60 s
// (timers, requestAnimationFrame, performance.now, Date) and Chrome's compositor is driven the same step at a time
// (HeadlessExperimental.beginFrame), so CSS animations in the HUD keep time too. However slow each frame is to draw,
// the footage plays back perfectly smooth at the real speed of the game.
//
//   node tools/media/capture.mjs --chrome <chrome-headless-shell> --out <dir> [--base URL] [--shots a,b] [--fps 60]
//
// Writes <out>/<shot>/NNNNNN.jpg plus <out>/<shot>/log.json (per-frame game state: bout phase, blows, modes, the shop).
// cut.mjs turns those into the site's clips. Nothing here is specific to a runner: any Linux box with Chrome works.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CHROME = opt("--chrome", process.env.CHROME);
const BASE = opt("--base", "https://n8cox.github.io/jetbike-play/");
const OUT = path.resolve(opt("--out", "media-frames"));
const FPS = +opt("--fps", 60), DT = 1000 / FPS;
const ONLY = opt("--shots", "");
const QUALITY = +opt("--quality", 92);
const MAXF = +opt("--max-frames", 0);
const BUDGET = +opt("--minutes", 0) * 60000;   // wall-clock cap: stop and keep what's recorded rather than lose it all to a job timeout   // a quick look: stop a shot after this many recorded frames
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ── the views ──
const WIDE = { w: 1920, h: 1080, dpr: 1, mobile: false, touch: false, pad: true };
const PHONE = { w: 432, h: 768, dpr: 2.5, mobile: true, touch: true, pad: false };   // 1080×1920, the game's own phone shape
const IPHONE = { w: 390, h: 844, dpr: 2.5, mobile: true, touch: true, pad: false };  // an iPhone held upright
const IPAD = { w: 820, h: 1180, dpr: 1.5, mobile: true, touch: true, pad: false };   // an iPad held upright

// ── the shots: where to start, what to record, when to stop (all in game time) ──
// rec(s): record this frame?  done(s, t): enough?  t = ms of game time since the page was ready
// hot(s, k): draw this frame at full size. A software renderer takes seconds a frame at 1080p, so between the moments
// the cut can use (the launch, the run-in to each blow, the result) the game plays on in a small window, and grows back
// to full size half a second before it matters. Only full-size frames are recorded.
// THE BIG HIT (12-18, Nathan: "for the hero I want the player to get a massive hit and a replay of the unhorsing").
// A square blow on the helm is the one that unseats a rider, and the game then plays its own instant replay of it.
// The public build is the PURE game (pure.ts): no aim magnet, the lance goes exactly where the hand puts it. The demo
// rider's hand is a fixed point (main.ts), so in the pure game its lance went wide every pass. This hand tracks the
// rival's helm instead, the way a player's thumb does: the game's own solver turns the helm's position into the aim.
const HELM = "const b = window.__jbj && __jbj.bout; if (b && b.input && b.input.aim && !b.input.aim.__helm) { const a = b.input.aim, s0 = a.set.bind(a); a.__helm = 1; a.set = (x, y) => { s0(x, y); try { if (b.phase === 'CHARGE' && b.input.aimTouched) { const o = b.rival, c = b.zoneAt(o, 'helm', o.lean), r = b.solveAim(b.player, c.x, c.y, b.player.aim.x, b.player.aim.y); a.x = r[0]; a.y = r[1]; } } catch (e) {} return a; }; }";
// THE CHOREOGRAPHY (12-26, Nathan: "like the riders are actually playing the game"): the rival rides his line and doesn't dodge late, and he goes for
// the body, not the head, so the pass is lined up and it's the player's helm blow that unseats him. Everything still moves by the game's own physics.
const CHOREO = HELM + "; if (b && b.phase === 'CHARGE') { if (b.rival) b.rival.dodgeAt = 0; if (b.intent) b.intent.zone = 'torso'; }";
// THE STRONG HAND'S LEAN (12-27; tools/critic/bot_ladder.mjs, the hand yesterday's 2,400 simulated bouts rode): hold the line near the rail on the charge, then
// lean into the blow 0.65 s out. The demo's own hand rides wider (2.1 to 2.6 m apart today), where a helm sits past the lance's reach. Only the player's lean is set.
const LEAN = "; { const J = window.__jbj, b0 = J && J.bout; if (b0 && b0.input && !b0.input.__lean) { const I = b0.input; let v = I.lean || 0; I.__lean = 1; Object.defineProperty(I, 'lean', { configurable: true, get() { try { const b = window.__jbj.bout; if (b && b.input === I && b.phase === 'CHARGE' && !b.player.thrown) { const t = b.tti(), P = b.player; if (t < 0.65) return 1; const u = P.x * (P.dir > 0 ? -1 : 1); return Math.max(-0.45, Math.min(0.45, (u - 1.1) * 0.5)); } } catch (e) {} return v; }, set(x) { v = x; } }); } }";
// THE STRONG HAND'S AIM (12-27): yesterday's simulated bouts laid the lance on the helm's centre every frame of the last 2.2 s (bot_ladder.mjs lay), where the
// demo's hand only moves it now and then. Same solver, same clamp: if the helm is out of reach, the lance still goes wide.
const LAY = "; { const J = window.__jbj, b = J && J.bout; if (b && b.phase === 'CHARGE' && b.player && !b.player.thrown && b.rival && b.tti() < 2.2) { try { const p = b.player, z = b.rival.zones().find((q) => q.name === 'helm'); const mk = (x, y) => { const sx = p.aim.x, sy = p.aim.y; p.aim.set(x, y); const t = p.tip().sub(p.root.position); p.aim.set(sx, sy); return [p.x + t.x, t.y]; }; let x = b.input.aim.x, y = b.input.aim.y; for (let i = 0; i < 4; i++) { const e = 0.1, f = y > 0.5 ? -0.1 : 0.1; const [x0, y0] = mk(x, y), [x1, y1] = mk(x + e, y), [x2, y2] = mk(x, y + f), A = (x1 - x0) / e, B = (x2 - x0) / f, C = (y1 - y0) / e, D = (y2 - y0) / f, det = A * D - B * C; if (Math.abs(det) < 1e-6) break; x = Math.max(-1, Math.min(1, x + (D * (z.c.x - x0) - B * (z.c.y - y0)) / det)); y = Math.max(-1, Math.min(1, y + (-C * (z.c.x - x0) + A * (z.c.y - y0)) / det)); } b.input.aim.x = x; b.input.aim.y = y; b.input.aimTouched = true; } catch (e) {} } }";
const bigHot = (s, k) => joustHot(s, k) || !!s.unh || !!s.rp;
const afterReplay = (s, t, k) => (k.rpEnd && k.now - k.rpEnd > 1500) || (k.unhAt && !k.rpAt && k.now - k.unhAt > 9000) || t > 360000;
const joustHot = (s, k) => s.phase === "READY" || (s.phase === "CHARGE" && (k.now - (k.goAt ?? -1e9) < 2800 || (s.tti ?? 99) < 3.6))
  || s.phase === "RESOLVED" || s.momT < 2.6;
// click a control inside the Node Driver outline row whose text starts with `text` (rows re-render after each click)
const ND_ROW = (text, act) => `(() => { const r = [...document.querySelectorAll('.item')].find((e) => (e.querySelector('.txt')?.textContent || '').startsWith(${JSON.stringify(text)})); r?.querySelector('[data-act=${act}]')?.click(); })()`;
// press the H-Space button whose label starts with `label`
const HS_PICK = (want) => `(() => { const txt = (e) => ((e.tagName.toLowerCase() === 'title' ? e.textContent : e.getAttribute('aria-label') || e.getAttribute('title') || '')).replace(/\\s+/g, ' '); const all = [...document.querySelectorAll('title,[aria-label],[title]')].filter((e) => /terminal/.test(txt(e))); const t = all.find((e) => txt(e).includes(${JSON.stringify(want)})) || all[all.length - 1]; const g = t && (t.tagName.toLowerCase() === 'title' ? t.parentElement : t); const el = g && (g.querySelector('circle,ellipse,rect,path') || g); for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el?.dispatchEvent(new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, view: window })); return 'hs-pick ' + all.length + ' ' + (t ? txt(t) : '-') + ' ' + (el && el.tagName) + ' svgs ' + document.querySelectorAll('aside svg, svg').length; })()`;
const HS_BTN = (label) => `(() => { const b = [...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.trim().toLowerCase().startsWith(${JSON.stringify(label)})); b?.click(); })()`;
// THE CLEAN UP CUP'S FINAL (12-26, Nathan: "I would love to see the astronaut land a massive hit on Santa bot", "Make it your best capture").
// Santa Bot waits in the final of the Holidays tournament (tournaments.ts), so the page opens on that final: santa-final.json is a real draw of
// the cup, played by the game's own tourney rules (tourney.ts, bundled for node) to the final with KESS through every round. The game then
// rides it as it would for anyone: the bracket's JOUST SANTA BOT, his face-off, the lists dressed for Christmas, the launch, the pass, the replay.
// KESS wears the astronaut set: nothing bought, every part the base one the game draws when nothing is worn.
// a take is over once the replay has played, or once it can no longer be the one: two passes missed, or the joust over without an unseating
const cupDone = (s, t, k) => { if (s.telN && s.telN !== k.lastTel) { k.lastTel = s.telN; if (!s.tel?.hitP) k.missed = (k.missed || 0) + 1; }
  return afterReplay(s, t, k) || (k.missed || 0) >= 2 || (k.overAt && !k.unhAt && k.now - k.overAt > 2500); };
const SANTA_FINAL = JSON.parse(fs.readFileSync(new URL("./santa-final.json", import.meta.url), "utf8"));
const BASE_KIT = Object.fromEntries(["engine", "thruster", "plating", "bars", "helm", "cuirass", "lance"].map((s) => [s, `${s}_1`]));
const CUP = { q: "capture&demo&q=high&santa", human: true, save: { bike: "vanguard", equipped: BASE_KIT }, ls: { "jbj.tourney.holidays.v1": JSON.stringify(SANTA_FINAL), "jbj.tourney.on": "holidays" },
  act: [{ at: 2600, js: "__jbj.enter('holidays'), 'cup'" }, { at: 4200, js: "(document.querySelector('#bk-lists')?.click(), document.querySelector('#bk-lists') ? 'ride' : 'no ride: ' + (document.getElementById('ui')?.innerText || '').slice(0, 160))" }],
  mark: "(() => { const b = __jbj.bout; return b ? b.rivalName : 'screen: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 80); })()" };
export const SHOTS = {
  // diagnostics: plays small and records nothing, logs each pass's telemetry (who hit what, the aim error, the gap)
    "probe-helm":   { view: WIDE,  q: "capture&demo&q=high", every: CHOREO, hot: () => false, rec: () => false, done: (s, t, k) => (k.bouts >= 2 && !s.rp) || t > 150000 },
  // THE CUP FINAL, recorded: drawn full size from Santa's face-off to the end of the game's replay of the blow that unseats him (the bout before it is the demo's own)
  "santa-final-wide": { view: WIDE, ...CUP, every: CHOREO, hot: (s, k) => s.mark === "SANTA BOT" && bigHot(s, k), rec: (s) => s.inBout && s.mark === "SANTA BOT", done: cupDone },
  // three takes at once (12-26: the first wide take missed every pass; the game's own dice decide each one), the best is kept
  // (12-26) every wide take with the controller view missed every pass, while the touch view hit: the same wide frame with touch controls (t), with a mouse (m), and the controller again (p)
  // (12-26) the touch view missed too. What every take that hit had in common: the window never changed size during the charge (the probe stayed small,
  // the vertical take's small window has its own shape). So these stay full size from Santa's face-off to the end
  ...Object.fromEntries(["w1", "w2"].map((x) => [`santa-final-wide-${x}`, { view: WIDE, ...CUP, every: CHOREO, hot: (s, k) => (k.cup ||= s.mark === "SANTA BOT"),
    rec: (s) => s.inBout && s.mark === "SANTA BOT", done: cupDone }])),
  ...Object.fromEntries([["t", { ...WIDE, mobile: true, touch: true, pad: false }], ["m", { ...WIDE, mobile: false, touch: false, pad: false }], ["p", WIDE]].map(([x, view]) => [`santa-final-wide-${x}`,
    { view, ...CUP, every: CHOREO, hot: (s, k) => s.mark === "SANTA BOT" && bigHot(s, k), rec: (s) => s.inBout && s.mark === "SANTA BOT", done: cupDone }])),
  ...Object.fromEntries(["a", "b", "c"].map((x) => [`santa-final-wide-${x}`, { view: WIDE, ...CUP, every: CHOREO, hot: (s, k) => s.mark === "SANTA BOT" && bigHot(s, k), rec: (s) => s.inBout && s.mark === "SANTA BOT", done: cupDone }])),
  "santa-final-vert": { view: { w: 1080, h: 1920, dpr: 1, mobile: true, touch: true, pad: false }, ...CUP, every: CHOREO, hot: (s, k) => s.mark === "SANTA BOT" && bigHot(s, k), rec: (s) => s.inBout && s.mark === "SANTA BOT", done: cupDone },
  // THE CLEAN UP CUP SET FOR MUSE (12-27, Nathan: "a high quality capture set of all the After Christmas Clean Up tourney assets and promotions", "Gameplay is king").
  // The final again on today's build, upright, played on past the replay to the cup's own cards (the champion's, "Christmas is cleaned up.")
  // (12-27) the first take today went wide twice: Santa braced both passes, which lifts and turns his helm past the lance's reach (aim wanted 1.4 of 1).
  // He rides these unbraced, as a rival does on the passes he doesn't brace for (bout.ts: half of them)
  ...Object.fromEntries([["v1", BASE_KIT], ["v2", BASE_KIT], ["candy", BASE_KIT], ["v3", BASE_KIT], ["v4", BASE_KIT], ["candy2", BASE_KIT]].map(([x, eq]) => [`cup-santa-${x}`, { view: { w: 1080, h: 1920, dpr: 1, mobile: true, touch: true, pad: false }, ...CUP,
    // the candy take rides Santa Bot's own Candy Cane Lance, the gift for sharing the game (gifts.ts): worn over the base lance, it changes nothing a joust measures
    save: { ...CUP.save, ...(/candy/.test(x) ? { gifts: ["gift_candy_lance"], looks: { lance: "gift_candy_lance" } } : {}) },
    // once the joust is over and its replay played, the cup's cards are pressed on twice (each card's own go button), to reach the champion's
    every: CHOREO + (/^v[34]|candy2/.test(x) ? "; if (b && b.rival && b.phase === 'CHARGE') b.rival.braced = false" : "") + "; { const J = window.__jbj, bb = J && J.bout, now = window.__vt ? __vt.now : 0; if (bb && bb.phase === 'OVER' && !window.__ov) window.__ov = now; const w = window.__ov ? now - window.__ov : 0, go = () => [...document.querySelectorAll('#ui .btn.go')].find((e) => e.offsetParent)?.click(); if (w > 11000 && !window.__g1) { window.__g1 = 1; go(); } if (w > 16000 && !window.__g2) { window.__g2 = 1; go(); } }",
    hot: (s, k) => (s.mark === "SANTA BOT" && bigHot(s, k)) || !!(k.rpEnd && k.now > k.rpEnd),
    rec: (s, k) => (s.inBout && s.mark === "SANTA BOT") || !!(k.rpEnd && k.now > k.rpEnd),
    done: (s, t, k) => { return (k.rpEnd && k.now - k.rpEnd > 19000) || (!k.rpEnd && cupDone(s, t, k)) || t > 420000; } }])),
  // (12-27) five takes went wide with the demo's own hand: these ride the strong hand's lean (LEAN), upright, with the Candy Cane Lance, and wide
  ...Object.fromEntries([["s1", false, false], ["s2", false, false], ["candy3", true, false], ["wide-s1", false, true], ["wide-s2", false, true], ["k1", false, false], ["k2", false, false], ["candy-k", true, false], ["wide-k", false, true], ["s2b", false, false]].map(([x, candy, wide]) => [`cup-santa-${x}`, {
    view: wide ? WIDE : { w: 1080, h: 1920, dpr: 1, mobile: true, touch: true, pad: false }, ...CUP,
    save: { ...CUP.save, ...(candy ? { gifts: ["gift_candy_lance"], looks: { lance: "gift_candy_lance" } } : {}) },
    every: CHOREO + LEAN + (/k$/.test(x) || /^k/.test(x) ? LAY : "") + "; { const J = window.__jbj, bb = J && J.bout, now = window.__vt ? __vt.now : 0; if (bb && bb.phase === 'OVER' && !window.__ov) window.__ov = now; const w = window.__ov ? now - window.__ov : 0, go = () => [...document.querySelectorAll('#ui .btn.go')].find((e) => e.offsetParent)?.click(); if (w > 11000 && !window.__g1) { window.__g1 = 1; go(); } if (w > 16000 && !window.__g2) { window.__g2 = 1; go(); } if (x === 's2b') for (const [n, at] of [[3, 21000], [4, 26000]]) if (w > at && !window['__g' + n]) { window['__g' + n] = 1; const h = [...document.querySelectorAll('#ui .btn')].find((e) => e.offsetParent && /HOW IT ENDS/.test(e.textContent)); (h || [...document.querySelectorAll('#ui .btn.go')].find((e) => e.offsetParent))?.click(); } }".replace("x === 's2b'", x === "s2b" ? "true" : "false"),
    hot: (s, k) => (s.mark === "SANTA BOT" && bigHot(s, k)) || !!(k.rpEnd && k.now > k.rpEnd),
    rec: (s, k) => (s.inBout && s.mark === "SANTA BOT") || !!(k.rpEnd && k.now > k.rpEnd),
    done: (s, t, k) => (k.rpEnd && k.now - k.rpEnd > (x === "s2b" ? 32000 : 19000)) || (!k.rpEnd && cupDone(s, t, k)) || t > 420000 }])),
  ...Object.fromEntries([["wide2", WIDE], ["vert2", { w: 1080, h: 1920, dpr: 1, mobile: true, touch: true, pad: false }]].map(([x, view]) => [`cup-r1-${x}`, { view, q: "capture&demo&q=high&santa", human: true,
    save: { bike: "vanguard", equipped: BASE_KIT }, ls: { "jbj.tourney.on": "holidays" }, every: CHOREO + LEAN,
    act: [{ at: 2600, js: "(__jbj.enter('holidays'), 'story')" }, { at: 6600, js: "(document.querySelector('#bk-in')?.click(), 'bracket')" },
      { at: 11600, js: "(document.querySelector('#bk-lists')?.click(), document.querySelector('#bk-lists') ? 'ride' : 'no ride: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 200))" }],
    mark: "(() => { const b = __jbj.bout; return b ? b.rivalName : 'screen: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 80); })()",
    hot: (s, k) => (k.sinceReady > 3000 && k.sinceReady < 11500) || (s.inBout && s.mark !== "VANCE" && bigHot(s, k)),
    rec: (s, k) => (k.sinceReady > 3200 && k.sinceReady < 11500) || (s.inBout && s.mark !== "VANCE"), done: cupDone }])),
  // an early round of the cup, from nothing saved: the story card, the bracket, then the round-one joust under the Christmas night lists
  ...Object.fromEntries([["wide", WIDE], ["vert", { w: 1080, h: 1920, dpr: 1, mobile: true, touch: true, pad: false }]].map(([x, view]) => [`cup-r1-${x}`, { view, q: "capture&demo&q=high&santa", human: true,
    save: { bike: "vanguard", equipped: BASE_KIT }, ls: { "jbj.tourney.on": "holidays" }, every: CHOREO,
    act: [{ at: 2600, js: "(__jbj.enter('holidays'), 'story: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 120))" },
      { at: 6600, js: "(document.querySelector('#bk-in')?.click(), 'bracket: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 160))" },
      { at: 11600, js: "(document.querySelector('#bk-lists')?.click(), document.querySelector('#bk-lists') ? 'ride' : 'no ride: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 200))" }],
    mark: "(() => { const b = __jbj.bout; return b ? b.rivalName : 'screen: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 80); })()",
    hot: (s, k) => (k.sinceReady > 3000 && k.sinceReady < 11500) || (s.inBout && bigHot(s, k)),
    rec: (s, k) => (k.sinceReady > 3200 && k.sinceReady < 11500) || s.inBout, done: cupDone }])),
  // Santa Bot, all the way round: the joust held at his face-off, the camera circling him at three distances, to choose a front-on portrait from
  "santa-portrait": { view: { w: 1600, h: 1600, dpr: 1, mobile: false, touch: false, pad: false }, ...CUP,
    every: "{ const J = window.__jbj, b = J && J.bout; if (b && b.rivalName === 'SANTA BOT' && (b.phase === 'READY' || window.__orb)) { window.__physHold = true; const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; if (!window.__orb) { window.__orb = { n: 0 }; const T = J.THREE, cam = J.camera, R = J.composer, r0 = R.render.bind(R); R.render = (...a) => { const o = window.__orb, m = b.rival.model, p = new T.Vector3(); m.getWorldPosition(p); const ring = [[3.2, 2.1, 1.9], [2.2, 2.3, 2.2], [5.5, 1.9, 1.6]][Math.min(2, Math.floor(o.n / 72))], a1 = (o.n % 72) * Math.PI / 36; cam.position.set(p.x + Math.sin(a1) * ring[0], p.y + ring[1], p.z + Math.cos(a1) * ring[0]); cam.lookAt(p.x, p.y + ring[2], p.z); cam.updateMatrixWorld(); return r0(...a); }; } else window.__orb.n++; } }",
    mark: "(() => { const b = __jbj.bout; return window.__orb ? 'orbit ' + window.__orb.n : b ? b.rivalName + ' ' + b.phase : 'screen'; })()",
    hot: (s) => /^orbit/.test(s.mark || ""), rec: (s) => /^orbit/.test(s.mark || ""), done: (s, t, k) => /^orbit (2[2-9][0-9])$/.test(s.mark || "") || t > 300000 },
  // (12-27) the first circle aimed at the bike's root, below his face: this one frames him by his own bounds (the lance left out), head height, near and nearer
  "santa-portrait2": { view: { w: 1600, h: 1600, dpr: 1, mobile: false, touch: false, pad: false }, ...CUP,
    every: "{ const J = window.__jbj, b = J && J.bout; if (b && b.rivalName === 'SANTA BOT' && (b.phase === 'READY' || window.__orb)) { window.__physHold = true; const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; if (!window.__orb) { window.__orb = { n: 0 }; const T = J.THREE, cam = J.camera, R = J.composer, r0 = R.render.bind(R); R.render = (...a) => { const o = window.__orb, m = b.rival.model; if (!o.box) { m.updateMatrixWorld(true); const bx = new T.Box3(); m.traverse((q) => { if (!q.isMesh) return; for (let x = q; x; x = x.parent) if (/lance/i.test(x.name || '')) return; bx.expandByObject(q); }); o.box = bx; o.c = bx.getCenter(new T.Vector3()); o.h = bx.max.y - bx.min.y; } const c = o.c, H = o.h, top = o.box.max.y; const ring = [[0.75, top - 0.12 * H, top - 0.2 * H], [1.1, top - 0.1 * H, top - 0.3 * H], [1.7, top, c.y + 0.1 * H]][Math.min(2, Math.floor(o.n / 90))], a1 = (o.n % 90) * Math.PI / 45; cam.position.set(c.x + Math.sin(a1) * ring[0] * H, ring[1], c.z + Math.cos(a1) * ring[0] * H); cam.lookAt(c.x, ring[2], c.z); cam.updateMatrixWorld(); return r0(...a); }; } else window.__orb.n++; } }",
    mark: "(() => { const b = __jbj.bout; return window.__orb ? 'orbit ' + window.__orb.n : b ? b.rivalName + ' ' + b.phase : 'screen'; })()",
    hot: (s) => /^orbit/.test(s.mark || ""), rec: (s) => /^orbit/.test(s.mark || ""), done: (s, t, k) => /^orbit (2[89][0-9])$/.test(s.mark || "") || t > 300000 },
  // THE RPG SIDE (12-27, Nathan: "give players a taste of the rpg side"): a champion lance tried on and bought on the garage's lift, then ridden in a joust of the cup
  "gear-lance": { view: PHONE, q: "capture&q=high&santa", fps: 30, smallUntilReady: true, ls: { "jbj.reset.1129": "1" }, save: { bike: "vanguard", equipped: BASE_KIT, owned: Object.values(BASE_KIT), credits: 8200 },
    act: [{ at: 5000, js: "(__jbj.home && __jbj.home.go('lift'), 'lift')" },
      { at: 9500, js: "(window.__jbjGarage ? (__jbjGarage.select('lance'), 'lance: ' + [...document.querySelectorAll('[data-buy]')].map((b) => b.dataset.buy).join(' ')) : 'no garage')" },
      { at: 13000, js: "(() => { const ids = [...document.querySelectorAll('[data-buy]:not(.poor)')].map((b) => b.dataset.buy); const id = ids.find((x) => x === 'lance_4') || ids.find((x) => /champion|lance_3|purple/.test(x)) || ids[0]; if (!id) return 'nothing to buy'; window.__buyId = id; document.querySelector('[data-try=\"' + id + '\"]')?.click(); return 'try ' + id; })()" },
      { at: 18000, js: "(() => { const b = document.querySelector('[data-buy=\"' + window.__buyId + '\"]'); if (!b) return 'no button for ' + window.__buyId; b.click(); return 'buy ' + window.__buyId; })()" }],
    rec: (s, k) => k.sinceReady > 3500, done: (s, t) => t > 27000 },
  "gear-joust": { view: { w: 1080, h: 1920, dpr: 1, mobile: true, touch: true, pad: false }, q: "capture&demo&q=high&santa", human: true,
    save: { bike: "vanguard", equipped: { ...BASE_KIT, lance: "lance_4" }, owned: [...Object.values(BASE_KIT), "lance_4"] }, ls: { "jbj.tourney.on": "holidays" }, every: CHOREO,
    act: [{ at: 2600, js: "(__jbj.enter('holidays'), 'story')" }, { at: 4600, js: "(document.querySelector('#bk-in')?.click(), 'bracket')" },
      { at: 7600, js: "(document.querySelector('#bk-lists')?.click(), document.querySelector('#bk-lists') ? 'ride' : 'no ride: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 200))" }],
    mark: "(() => { const b = __jbj.bout; return b ? b.rivalName : 'screen'; })()", hot: (s, k) => s.inBout && bigHot(s, k), rec: (s) => s.inBout, done: cupDone },
  // (12-27) the gear the garage sells goes to your rider in the cup (garage3d buys into the tourney's own rider), so the loop in one take: on the lift, a better lance
  // tried on, bought and fitted, then into the Clean Up Cup to ride it. The DEMO box (jbj.demo) gives the joust its hands; there is no attract bout at load
  "gear-ride": { view: { w: 1080, h: 1920, dpr: 1, mobile: true, touch: true, pad: false }, q: "capture&q=high&santa", fps: 60, human: true,
    ls: { "jbj.reset.1129": "1", "jbj.demo": "1", "jbj.tourney.on": "holidays" }, save: { bike: "vanguard", equipped: BASE_KIT, owned: Object.values(BASE_KIT), credits: 8200 },
    act: [{ at: 4000, js: "(__jbj.home && __jbj.home.go('lift'), 'lift')" },
      { at: 8500, js: "(window.__jbjGarage ? (__jbjGarage.select('lance'), 'lance: ' + [...document.querySelectorAll('[data-buy]')].map((b) => b.dataset.buy).join(' ')) : 'no garage')" },
      { at: 11500, js: "(() => { const ids = [...document.querySelectorAll('[data-buy]:not(.poor)')].map((b) => b.dataset.buy); const id = ids.find((x) => /heavy/.test(x)) || ids[0]; if (!id) return 'nothing to buy'; window.__buyId = id; document.querySelector('[data-try=\"' + id + '\"]')?.click(); return 'try ' + id; })()" },
      { at: 15500, js: "(() => { const b = document.querySelector('[data-buy=\"' + window.__buyId + '\"]'); if (!b) return 'no button for ' + window.__buyId; b.click(); return 'buy ' + window.__buyId; })()" },
      { at: 20500, js: "(__jbj.enter('holidays'), 'cup: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 120))" },
      { at: 22500, js: "(document.querySelector('#bk-in')?.click(), 'in')" },
      { at: 25000, js: "(document.querySelector('#bk-lists')?.click(), document.querySelector('#bk-lists') ? 'ride' : 'no ride: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 200))" }],
    every: CHOREO + LEAN, mark: "(() => { const b = __jbj.bout; return b ? b.rivalName : 'screen'; })()",
    hot: (s, k) => (k.sinceReady > 2500 && k.sinceReady < 20400) || (s.inBout && bigHot(s, k)),
    rec: (s, k) => (k.sinceReady > 3000 && k.sinceReady < 20400) || s.inBout, done: (s, t, k) => (k.rpEnd && k.now - k.rpEnd > 1500) || cupDone(s, t, k) || t > 400000 },
  // the title on a phone in December: the cup's own button and the FREE GIFT card, then the Candy Cane Lance offer it opens
  "title-gift": { view: PHONE, q: "capture&q=high&santa", fps: 30, smallUntilReady: true, ls: { "jbj.reset.1129": "1" }, save: { bike: "vanguard", equipped: BASE_KIT },
    act: [{ at: 2500, js: "(__jbj.startScreen(), 'title: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 200))" },
      // a phone can share straight to an app, so its offer reads SHARE THE GAME (the headless browser has no share sheet of its own)
      { at: 8400, js: "(navigator.share = navigator.share || (() => Promise.resolve()), 'share')" },
      { at: 8500, js: "(document.querySelector('#b-gift')?.click(), document.querySelector('#b-gift') ? 'gift' : 'no gift card')" }],
    rec: (s, k) => k.sinceReady > 3000, done: (s, t) => t > 14000 },
  // THE THREE HELD PICTURES, RETAKEN (12-26, Nathan: "Yes, queue them"). The astronaut set throughout.
  // the garage on an upright phone: KESS's rocket bike on its arm, then up on the lift, a better engine tried on and bought, and fitted
  "ipad-garage": { view: IPAD, q: "capture&q=high", fps: 30, smallUntilReady: true, ls: { "jbj.reset.1129": "1" }, save: { bike: "vanguard", equipped: BASE_KIT, owned: Object.values(BASE_KIT), credits: 1450 },
    act: [{ at: 6000, js: "(__jbj.home && __jbj.home.go('lift'), 'lift')" },
      { at: 11000, js: "(() => { const b = [...document.querySelectorAll('[data-buy]:not(.poor)')][0]; if (!b) return 'no buy: ' + (document.getElementById('ui')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 120); const id = b.dataset.buy; window.__buyId = id; document.querySelector('[data-try=\"' + id + '\"]')?.click(); return 'try ' + id; })()" },
      { at: 15000, js: "(() => { const b = document.querySelector('[data-buy=\"' + window.__buyId + '\"]'); if (!b) return 'no button for ' + window.__buyId; b.click(); return 'buy ' + window.__buyId; })()" }],
    mark: "(() => { const g = document.querySelector('.gr-sheet'); return g ? 'sheet' : (document.querySelector('#b-arm') ? 'garage' : 'other'); })()",
    rec: (s, k) => k.sinceReady > 500, done: (s, t) => t > 24000 },
  // Infinite 8 plays the same every time (the mode is seeded): the first crossing is the mayhem, and it takes the astronaut and a rival off their bikes together.
  // Drawn full size only for those seconds; mark again finds the moment he goes down
  "wide-inf8c": { view: WIDE, q: "capture&q=high&mode=inf8", ls: { "jbj.demo": "1" }, save: { bike: "vanguard", equipped: BASE_KIT },
    mark: "(() => { const m = __jbj.mode; return m && m.player ? (m.youUnhorsed || 0) + '|' + (m.player.thrown ? 'down' : 'up') : null; })()",
    hot: (s, k) => !!s.mode && k.now >= 5000 && k.now <= 10400, rec: (s, k) => !!s.mode && k.now >= 5600 && k.now <= 10300, done: (s, t, k) => k.now > 10400 },
  // the Copperhead: KESS in the astronaut set on it, in the garage with the screen's buttons hidden, and on the lists in a joust
  "wide-copperhead-garage": { view: WIDE, q: "capture&q=high", fps: 30, smallUntilReady: true, save: { bike: "vanguard", equipped: BASE_KIT, chassis: "copperhead", bikesOwned: ["copperhead"] },
    every: "{ const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; }", rec: (s, k) => k.sinceReady > 7000, done: (s, t) => t > 13000 },
  // the Copperhead up on the lift, and in its own advert on the arm (the screen's buttons hidden)
  "wide-copperhead-lift": { view: WIDE, q: "capture&q=high", fps: 30, smallUntilReady: true, ls: { "jbj.reset.1129": "1" }, save: { bike: "vanguard", equipped: BASE_KIT, chassis: "copperhead", bikesOwned: ["copperhead"] },
    act: [{ at: 6000, js: "(__jbj.home && __jbj.home.go('lift'), 'lift')" }], every: "{ const u = document.getElementById('ui'); if (u && window.__vt && __vt.now > 0) u.style.visibility = document.querySelector('.gr-sheet') ? 'hidden' : u.style.visibility; }",
    rec: (s, k) => k.sinceReady > 9000, done: (s, t) => t > 15000 },
  "wide-copperhead-ad": { view: WIDE, q: "capture&q=high", fps: 30, smallUntilReady: true, ls: { "jbj.reset.1129": "1" }, save: { bike: "vanguard", equipped: BASE_KIT },
    act: [{ at: 6000, js: "(__jbj.bikeAd('copperhead'), 'ad')" }, { at: 9000, js: "(document.getElementById('ui').style.visibility = 'hidden', 'hide')" }],
    rec: (s, k) => k.sinceReady > 10000, done: (s, t) => t > 15000 },
  "wide-copperhead-ad2": { view: { ...WIDE, dpr: 1.5 }, hot: (s, k) => k.sinceReady > 9500, q: "capture&q=high", fps: 30, smallUntilReady: true, ls: { "jbj.reset.1129": "1" }, save: { bike: "vanguard", equipped: BASE_KIT },
    act: [{ at: 6000, js: "(__jbj.bikeAd('copperhead'), 'ad')" }, { at: 9000, js: "(document.getElementById('ui').style.visibility = 'hidden', 'hide')" }],
    rec: (s, k) => k.sinceReady > 10000, done: (s, t) => t > 15000 },
  "wide-copperhead-joust": { view: WIDE, q: "capture&demo&q=high", save: { bike: "vanguard", equipped: BASE_KIT, chassis: "copperhead", bikesOwned: ["copperhead"] }, every: CHOREO, hot: bigHot,
    rec: (s) => s.inBout, done: (s, t, k) => (k.blows >= 1 && k.now - k.lastBlow > 2500) || t > 150000 },
  "probe-santa":  { view: WIDE, ...CUP, every: CHOREO, hot: () => false, rec: () => false, done: (s, t, k) => (k.unhAt && k.now - k.unhAt > 9000) || (s.phase === "OVER") || t > 200000 },
  "wide-joust":   { view: WIDE,  q: "capture&demo&q=high", every: CHOREO, hot: bigHot, rec: (s) => s.inBout, done: afterReplay },
  "wide-inf8":    { view: WIDE,  q: "capture&q=high&mode=inf8", ls: { "jbj.demo": "1" }, rec: (s) => !!s.mode, done: (s, t, k) => (k.recFor > 22000) || t > 150000 },
  // JOURNEY'S BIG MOMENT (12-26): the Cauldron. The game's own ?jz starts the ride near the end of the road, the rider climbs the volcano's flank
  // and takes the jump over the crater. Drawn full size only on the flank and in the air; mark logs where the rider is so the cut finds the lip.
  "wide-journey": { view: WIDE,  q: "capture&q=high&mode=journey&jz=-2950", ls: { "jbj.demo": "1" },
    mark: "(() => { const p = __jbj.mode && __jbj.mode.player && __jbj.mode.player.pos; return p ? (p.y > 160 ? 'lip' : p.y > 100 ? 'flank' : 'plain') : null; })()",
    hot: (s) => s.mark === "flank" || s.mark === "lip", rec: (s) => !!s.mode && (s.mark === "flank" || s.mark === "lip"),
    done: (s, t, k) => (s.mark === "lip" && (k.lipAt ??= k.now), (k.lipAt && k.now - k.lipAt > 6000) || t > 240000) },
  "phone-joust":  { view: PHONE, q: "capture&demo&q=high", every: CHOREO, hot: (s, k) => !k.unhAt && joustHot(s, k) && s.phase !== "READY" || (k.unhAt && k.now - k.unhAt < 2200), rec: (s) => s.inBout, done: (s, t, k) => (k.unhAt && k.now - k.unhAt > 2500) || t > 360000 },
  "phone-garage": { view: PHONE, q: "capture&q=high&autoplay=new", fps: 30, hot: (s) => s.shop, rec: (s, k) => s.shop || (k.shopAt && k.now - k.shopAt < 12000), done: (s, t, k) => (k.shopAt && k.now - k.shopAt > 12000) || t > 240000 },
  // the same bout on real device shapes: the launch on an iPhone, a blow landing on an iPad
  "iphone-joust": { view: IPHONE, q: "capture&demo&q=high", every: CHOREO, hot: (s, k) => (!k.unhAt && (s.phase === "READY" || (k.goAt && k.now - k.goAt < 4200) || (s.phase === "CHARGE" && (s.tti ?? 99) < 3.6) || s.phase === "RESOLVED" || s.momT < 2.6)) || (k.unhAt && k.now - k.unhAt < 2200),
    rec: (s) => s.inBout, done: (s, t, k) => (k.unhAt && k.now - k.unhAt > 2500) || (k.blows >= 1 && !k.unhAt && k.now - k.lastBlow > 3000) || t > 120000 },
  "ipad-joust": { view: IPAD, q: "capture&demo&q=high", every: CHOREO, hot: (s, k) => !k.unhAt && joustHot(s, k) && s.phase !== "READY" || (k.unhAt && k.now - k.unhAt < 2200),
    rec: (s) => s.inBout, done: (s, t, k) => (k.unhAt && k.now - k.unhAt > 2500) || t > 360000 },
  // THE COPPERHEAD, on the garage lift (12-24, Nathan: nothing on the site that needs a manual update): the still in "Built in public"
  // and the "Now with friends" pop-up. The game's own ?bike= puts it on the lift; the menus are hidden so the picture is the bike.
  "wide-copperhead": { view: WIDE, q: "capture&q=high&viewer=vanguard&chassis=copperhead", fps: 30,
    // (12-26) the garage's ad pose came out an empty floor after the garage changed, so: the game's model viewer with the astronaut on the
    // Copperhead, the viewer's stage, panels and the rest of the world hidden, on the game's own ink black, from a low three-quarter front
    every: "document.querySelectorAll('.mv').forEach((e) => e.style.visibility = 'hidden'); const v = __jbj.viewer, T = __jbj.THREE; if (v && v.model) { const sc = __jbj.scene; sc.background = new T.Color('#0b0806'); sc.fog = null; for (const o of sc.children) o.visible = o === v.stage || o.isLight; for (const o of v.stage.children) o.visible = o === v.model || o.isLight; v.controls.autoRotate = false; const t = v.center, d = new T.Vector3(-0.85, 0.16, -0.7).normalize(); v.camera.position.copy(t).addScaledVector(d, 3.6); v.controls.target.copy(t); v.camera.lookAt(t); v.controls.update(); }",
    rec: (s, k) => k.sinceReady > 6000, done: (s, t) => t > 7000 },
  // the portfolio's other live demos: plain pages, recorded the same frame-exact way, each driven through the moments
  // that show what it does. mark: an expression read every frame; each change is logged so the cut can find the beat.
  "rva": { view: { w: 1024, h: 640, dpr: 2, mobile: false, touch: false, pad: false }, page: true, url: "https://n8cox.github.io/rva-demo/", fps: 30, mark: "window.__demo && __demo.state().beat",
    act: [{ at: 1500, js: "document.getElementById('goBtn').click()" },
          // the human's signature: approve route B three seconds after the choice appears (beat 5 opens at story 58 s)
          { at: 62500, js: "window.__demo && __demo.state().choiceOpen && document.getElementById('btnB').click()" }],
    rec: (s, k) => k.sinceReady > 1000, done: (s, t) => t > 126000 },
  "node-driver": { view: { w: 1024, h: 640, dpr: 2, mobile: false, touch: false, pad: false }, page: true, url: "https://n8cox.github.io/node-driver-demo/", fps: 30,
    act: [{ at: 1200, js: "document.getElementById('aiBtn').click()" },
          { at: 4200, js: ND_ROW("What each member said", "fold") },
          ...[7000, 7600, 8200, 8800, 9400].map((at) => ({ at, js: ND_ROW("What should a team check", "phase") })),
          { at: 10800, js: "document.querySelector('[data-view=linear]').click()" }],
    rec: (s, k) => k.sinceReady > 500, done: (s, t) => t > 14500 },
  "h-space": { view: { w: 1424, h: 800, dpr: 2, mobile: false, touch: false, pad: false }, page: true, url: "https://n8cox.github.io/h-space/", fps: 30,
    // ask the ensemble (pending tokens, c2 frays) -> multiway lattice -> adopt the 2^10 = 1024 history -> admit tokens one by one -> run to the verdicts
    act: [{ at: 1500, js: HS_BTN("ask the ensemble") }, { at: 4300, js: HS_BTN("multiway") }, { at: 7800, js: HS_PICK("k6") },
          ...[9400, 9900, 10400, 10900].map((at) => ({ at, js: HS_BTN("step") })), { at: 11800, js: HS_BTN("run") }],
    rec: (s, k) => k.sinceReady > 500, done: (s, t) => t > 16200 },
};

// a rider partway into a career: the garage is open and the tutorial is behind them.
// THE ASTRONAUT, ALWAYS (12-26, Nathan: "Use the astronaut set as the player's riders"): KESS on his own rocket jetbike, in his launch
// suit and its own helmet, with the rocket lance. Nothing bought is worn (equipped: {}), so no shop helm ever sits on the player's head.
const SAVE = {
  credits: 1450, owned: [], bikesOwned: [], chassis: "", bike: "vanguard", unlocked: ["vanguard", "wisp", "surge", "bastion"],
  equipped: {},
  wins: 26, losses: 9, rung: 3, openWon: true, drilled: true, looted: true,
};
for (const s of ["engine", "thruster", "plating", "bars", "helm", "cuirass", "lance"]) for (let t = 1; t <= 3; t++) SAVE.owned.push(`${s}_${t}`);

// ── the page's clock, made virtual (installed before any of the game's code runs) ──
const SHIM = (pad, save, ls = {}, human = false) => `(() => {
  if (window.__vt) return;
  const P = performance, realNow = P.now.bind(P), RealDate = Date;
  const t0 = realNow(), d0 = RealDate.now();
  const vt = window.__vt = { now: t0, timers: new Map(), seq: 1, raf: new Map(), rseq: 1, errors: [] };
  P.now = () => vt.now;
  function VDate(...a) { if (!new.target) return new RealDate(d0 + (vt.now - t0)).toString(); return a.length ? new RealDate(...a) : new RealDate(d0 + (vt.now - t0)); }
  VDate.prototype = RealDate.prototype; VDate.now = () => d0 + (vt.now - t0); VDate.parse = RealDate.parse; VDate.UTC = RealDate.UTC;
  window.Date = VDate;
  window.setTimeout = (fn, ms, ...a) => { const id = vt.seq++; vt.timers.set(id, { at: vt.now + Math.max(0, +ms || 0), fn, a, every: 0 }); return id; };
  window.setInterval = (fn, ms, ...a) => { const id = vt.seq++, e = Math.max(4, +ms || 0); vt.timers.set(id, { at: vt.now + e, fn, a, every: e }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { vt.timers.delete(id); };
  window.requestAnimationFrame = (fn) => { const id = vt.rseq++; vt.raf.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { vt.raf.delete(id); };
  addEventListener("error", (e) => vt.errors.push(String(e.message).slice(0, 200)));
  addEventListener("unhandledrejection", (e) => vt.errors.push(String(e.reason).slice(0, 200)));
  vt.step = (dt) => {
    vt.now += dt;
    for (let guard = 0; guard < 2000; guard++) {
      let best = null, bid = 0;
      for (const [id, t] of vt.timers) if (t.at <= vt.now && (!best || t.at < best.at || (t.at === best.at && id < bid))) { best = t; bid = id; }
      if (!best) break;
      if (best.every) best.at += best.every; else vt.timers.delete(bid);
      try { typeof best.fn === "function" ? best.fn(...best.a) : (0, eval)(String(best.fn)); } catch (e) { vt.errors.push(String(e).slice(0, 200)); }
    }
    const cbs = [...vt.raf.values()]; vt.raf.clear();
    for (const cb of cbs) try { cb(vt.now); } catch (e) { vt.errors.push(String(e).slice(0, 200)); }
  };
  vt.probe = () => {
    let J = null, b = null, m = null; try { J = window.__jbj; b = J && J.bout; m = J && J.mode; } catch (e) {}
    const mom = b ? b.moment : m && m.kit && m.kit.moment, launch = (b && b.launch) || (m && m.launch);
    const boot = document.getElementById("boot");
    return { ready: !!J && (!boot || boot.classList.contains("gone")), inBout: !!b, phase: (b && b.phase) || null,
      mode: m ? (m.racers ? "inf8" : "journey") : null, momT: mom ? mom.t : 99, went: !!(launch && launch.went), grade: (launch && launch.grade) || null,
      result: !!document.querySelector(".result"), shop: !!document.querySelector(".gr-sheet"),
      score: b && b.score ? b.score.p + "-" + b.score.r : null, doc: document.readyState, tti: b && b.tti ? Math.min(99, b.tti()) : null, step: (document.querySelector("#ap-txt") || {}).textContent || "", errors: vt.errors.length,
      unh: (b && b.unhorsed) || "", rp: document.body.dataset.replay || "", pass: (b && b.pass) || 0,
      telN: (b && b.tel && b.tel.length) || 0, tel: (() => { try { const x = b && b.tel && b.tel[b.tel.length - 1]; if (!x) return null; const { moment, blows, armor0, maxArmor, ...r } = x; return { ...r, blows: (blows || []).map((q) => q.by + ":" + q.zone + "@" + q.off + "/m" + q.margin).join(" "), couchNow: b.player.couched, lanceIn: b.input.lance, aimIn: [b.input.aim.x, b.input.aim.y], pick: b.pick }; } catch (e) { return String(e); } })() };
  };
  // the tiny version stamp in the corner is for testers; the site's caption dates the footage instead
  addEventListener("DOMContentLoaded", () => { const st = document.createElement("style");
    st.textContent = 'div[style*="left: 6px; bottom: 2px"]{visibility:hidden!important}'; document.head.appendChild(st); });
  // scripted runs: no telemetry, no tester prompts, no cold open (the game's own rules for a driven browser)
  // human: a shot that needs what a person sees (the face-off film) tells the page it is not driven
  try { Object.defineProperty(Navigator.prototype, "webdriver", { get: () => !${human}, configurable: true }); } catch (e) {}
  try { if (!localStorage.getItem("jbj.save.v1")) localStorage.setItem("jbj.save.v1", ${JSON.stringify(JSON.stringify(save))}); } catch (e) {}
  try { const ls = ${JSON.stringify(ls)}; for (const k in ls) localStorage.setItem(k, ls[k]); } catch (e) {}
  ${pad ? `
  // a Switch Pro pad, plugged in and at rest, so the HUD shows the controller's prompts (demo play ignores its input)
  const btn = () => ({ pressed: false, touched: false, value: 0 });
  const pad = { id: "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)", index: 0, connected: true, mapping: "standard",
    timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, btn), vibrationActuator: null };
  pad.buttons[6].value = 0.06;
  navigator.getGamepads = () => { pad.timestamp = vt.now; return [pad, null, null, null]; };` : ""}
})();`;

// ── a bare CDP client ──
async function launch(dpr = 0) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jbj-cap-"));
  const args = [
    "--deterministic-mode", "--enable-begin-frame-control", "--disable-new-content-rendering-timeout", "--run-all-compositor-stages-before-draw",
    "--disable-threaded-animation", "--disable-threaded-scrolling", "--disable-checker-imaging", "--disable-image-animation-resync", "--enable-surface-synchronization",
    "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--mute-audio", "--hide-scrollbars",
    "--no-first-run", "--no-default-browser-check", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
    // screenshots taken through beginFrame come out at the window's own scale, so a page shot that wants its device
    // pixels (a sharp 2x page) sets the scale for the whole browser. The game shots stay at 1x: SwiftShader pays per pixel.
    ...(dpr ? [`--force-device-scale-factor=${dpr}`] : []),
    "--autoplay-policy=no-user-gesture-required", `--user-data-dir=${dir}`, "--remote-debugging-port=0", "about:blank",
  ];
  const proc = spawn(CHROME, args, { stdio: ["ignore", "ignore", "pipe"] });
  const url = await new Promise((res, rej) => {
    let buf = ""; const t = setTimeout(() => rej(new Error("chrome did not start: " + buf.slice(-800))), 30000);
    proc.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); res(m[1]); } });
    proc.on("exit", (c) => rej(new Error("chrome exited " + c + ": " + buf.slice(-800))));
  });
  const ws = new WebSocket(url);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(), handlers = new Set();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); clearTimeout(p.t); m.error ? p.rej(new Error(`${p.method}: ${m.error.message}`)) : p.res(m.result); }
    else for (const h of handlers) h(m);
  };
  const send = (method, params = {}, sessionId, ms = 180000) => new Promise((res, rej) => {
    const i = ++id; const t = setTimeout(() => { pending.delete(i); rej(new Error(`${method}: timed out`)); }, ms);
    pending.set(i, { res, rej, method, t }); ws.send(JSON.stringify({ id: i, method, params, sessionId }));
  });
  return { send, on: (h) => handlers.add(h), close: () => { try { ws.close(); } catch {} proc.kill("SIGKILL");
    // Chrome can still be writing its profile for a moment after the kill; a leftover temp folder is harmless
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} } };
}

async function shoot(name, shot) {
  const dir = path.join(OUT, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  // phone and tablet shots run the whole browser at the device's own scale, or beginFrame's screenshot comes out at CSS size and the clip is upscaled
  const v = shot.view, c = await launch(shot.page || v.dpr > 1 ? v.dpr : 0);
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank", width: v.w, height: v.h, enableBeginFrameControl: true });
  const { sessionId: s } = await c.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (m, p, ms) => c.send(m, p, s, ms);
  const consoleErr = [];
  c.on((m) => { if (m.sessionId === s && m.method === "Runtime.exceptionThrown") consoleErr.push(String(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text).slice(0, 300)); });
  await send("Page.enable"); await send("Runtime.enable");
  await send("HeadlessExperimental.enable").catch(() => {});
  await send("Emulation.setDeviceMetricsOverride", { width: v.w, height: v.h, deviceScaleFactor: v.dpr, mobile: v.mobile, screenWidth: v.w, screenHeight: v.h });
  if (v.touch) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: SHIM(v.pad, { ...SAVE, ...(shot.save || {}) }, shot.ls, !!shot.human) });
  const url = shot.url || `${BASE}?${shot.q}`;
  const DT = 1000 / (shot.fps || FPS), acts = [...(shot.act || [])];
  log(name, "→", url);
  await send("Page.navigate", { url });

  let ticks = 1000, n = 0, frames = 0, readyAt = null, last = null, prev = {}, full = true, hotFor = 0;
  const k = { now: 0, recFor: 0, blows: 0, lastBlow: 0 }, events = [], states = [];
  const WARM = Math.round(500 / DT);   // frames at full size before recording: the page re-lays itself out
  const size = async (big) => {
    if (big === full) return; full = big;
    const c = big ? v : { ...v, w: Math.round(v.w / 4), h: Math.round(v.h / 4) };
    await send("Emulation.setDeviceMetricsOverride", { width: c.w, height: c.h, deviceScaleFactor: v.dpr, mobile: v.mobile, screenWidth: c.w, screenHeight: c.h });
  };
  if (shot.smallUntilReady) await size(false);   // the garage loads slowly in software: draw it small until it is up
  const wall0 = Date.now(); let wallReady = null, lastNote = 0;
  for (;;) {
    let st = null;
    try {
      const mark = shot.mark ? `, mark: (() => { try { const m = (${shot.mark}); return m == null ? null : String(m); } catch (e) { return null; } })()` : "";
      const r = await send("Runtime.evaluate", { expression: `window.__vt ? (${shot.every ? `(() => { try { ${shot.every} } catch (e) {} })(), ` : ""}__vt.step(${DT}), JSON.stringify({ ...__vt.probe()${mark} })) : null`, returnByValue: true }, 60000);
      st = r.result?.value ? JSON.parse(r.result.value) : null;
    } catch (e) { /* navigating */ }
    // a plain page is ready once it has loaded and its web fonts have had a moment
    if (st && shot.page) st.ready = st.doc === "complete" && n * DT > 1500;
    k.now = n * DT; k.sinceReady = readyAt === null ? -1 : k.now - readyAt;
    while (st && readyAt !== null && acts.length && k.sinceReady >= acts[0].at) {
      const a = acts.shift(); const r = await send("Runtime.evaluate", { expression: a.js, returnByValue: true }).catch((e) => consoleErr.push("act: " + e.message)); if (typeof r?.result?.value === "string") log(name, "act", a.at, r.result.value);
      events.push({ t: Math.round(k.now), kind: "act", js: a.js.slice(0, 60) });
    }
    const hot = !shot.hot || !st || readyAt === null || shot.hot(st, k);
    if (st && readyAt !== null) await size(hot);
    hotFor = hot ? hotFor + 1 : 0;
    const rec = !!(st && st.ready && readyAt !== null && hotFor > WARM && shot.rec(st, k));
    if (st) {
      if (st.ready && readyAt === null) { readyAt = k.now; wallReady = Date.now(); log(name, `ready after ${((Date.now() - wall0) / 1000).toFixed(0)} s`); }
      const t = Math.round(k.now);
      if (st.shop && !prev.shop) { k.shopAt = k.now; events.push({ t, kind: "shop" }); }
      if (st.went && !prev.went) { k.goAt = k.now; events.push({ t, kind: "go", where: st.inBout ? "joust" : st.mode }); }
      if (st.grade && st.grade !== prev.grade) events.push({ t, kind: "launch", grade: st.grade });
      if (st.momT < 0.2 && (prev.momT ?? 99) > 0.2) { k.blows++; k.lastBlow = k.now; events.push({ t, kind: "blow", where: st.inBout ? "joust" : st.mode, score: st.score }); }
      if (st.result && !prev.result) { k.resultAt = k.now - (readyAt ?? 0); events.push({ t, kind: "result", score: st.score }); }
      if (st.mode && st.mode !== prev.mode) events.push({ t, kind: "mode", mode: st.mode });
      if (st.mark != null && st.mark !== prev.mark) { events.push({ t, kind: "mark", v: st.mark }); if (/^probe/.test(name)) log(name, "mark", String(st.mark)); }
      if (st.inBout && !prev.inBout) events.push({ t, kind: "bout" });
      if (st.telN && st.telN !== prev.telN) { events.push({ t, kind: "pass", tel: st.tel }); log(name, "pass", JSON.stringify(st.tel)); }
      if (st.inBout && !prev.inBout) k.bouts = (k.bouts || 0) + 1;
      if (st.unh && !prev.unh) { k.unhAt = k.now; events.push({ t, kind: "unhorse", who: st.unh, where: "joust", score: st.score }); }
      if (st.rp && !prev.rp) { k.rpAt = k.now; events.push({ t, kind: "replay", where: "joust" }); }
      if (st.rp !== prev.rp && st.rp && prev.rp) events.push({ t, kind: "replay-" + st.rp, where: "joust" });
      if (!st.rp && prev.rp) { k.rpEnd = k.now; events.push({ t, kind: "replay-end", where: "joust" }); }
      if (st.phase === "OVER" && prev.phase !== "OVER") { k.overAt = k.now; events.push({ t, kind: "over", score: st.score }); }
      prev = st;
    }
    // before the game is up, keep game time close to real time (assets download in real time)
    if (readyAt === null) { const ahead = k.now - (Date.now() - wall0); if (ahead > 0) await new Promise((r) => setTimeout(r, ahead)); }
    const bf = await send("HeadlessExperimental.beginFrame", { frameTimeTicks: ticks, interval: DT, noDisplayUpdates: false, ...(rec ? { screenshot: { format: "jpeg", quality: QUALITY } } : {}) });
    ticks += DT; n++;
    if (rec) {
      const f = path.join(dir, String(frames).padStart(6, "0") + ".jpg");
      if (bf.screenshotData) { last = Buffer.from(bf.screenshotData, "base64"); }
      if (last) { fs.writeFileSync(f, last); states.push({ i: frames, t: Math.round(k.now), phase: st.phase, mode: st.mode, score: st.score }); frames++; k.recFor += DT; }
    }
    if (Date.now() - lastNote > 30000) { lastNote = Date.now(); log(name, `game ${(k.now / 1000).toFixed(1)} s · ${frames} frames · ${full ? "full" : "small"} · ${st ? `${st.inBout ? "bout " + st.phase : st.mode ?? (st.step || "menu")}` : "loading"}`); }
    if (st && readyAt !== null && (shot.done(st, k.now - readyAt, k) || (MAXF && frames >= MAXF))) break;
    if (BUDGET && Date.now() - wall0 > BUDGET) { log(name, "out of time, keeping what's recorded"); break; }
    if (readyAt === null && Date.now() - wall0 > (shot.readyMs || 240000)) { log(name, "never became ready"); break; }
  }
  const wall = (Date.now() - (wallReady ?? wall0)) / 1000;
  const report = { shot: name, url, fps: shot.fps || FPS, view: v, frames, events, states, errors: consoleErr.slice(0, 20), secsPerFrame: frames ? +(wall / Math.max(1, n)).toFixed(3) : null };
  fs.writeFileSync(path.join(dir, "log.json"), JSON.stringify(report));
  log(name, `done: ${frames} frames, ${events.length} events, ${consoleErr.length} page errors, ${report.secsPerFrame} s a frame`);
  log(name, "events:", JSON.stringify(events.map(({ js, ...e }) => e)), "recorded:", states.length ? `${states[0].t}–${states[states.length - 1].t} ms` : "none");
  c.close();
  return report;
}

if (!CHROME) { console.error("pass --chrome <path to chrome-headless-shell>"); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const want = ONLY ? ONLY.split(",") : Object.keys(SHOTS);
const results = [];
for (const name of want) {
  try { results.push(await shoot(name, SHOTS[name])); }
  catch (e) { log(name, "FAILED", e.message); results.push({ shot: name, failed: e.message }); }
}
fs.writeFileSync(path.join(OUT, "capture.json"), JSON.stringify(results.map(({ states, ...r }) => r), null, 1));
process.exit(results.every((r) => !r.failed) ? 0 : 1);
