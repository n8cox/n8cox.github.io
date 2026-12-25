// pads.mjs — the controller pictures on the JetBike page, drawn by the game's own code.
// The game's Controls screen draws each pad in its ink style (web/src/padart.ts) and inks a line from each
// control to its label (web/src/controls.ts), with the default buttons from web/src/gamepad.ts. This script
// runs that same code and writes one SVG per way of playing into img/pads/, plus img/pads/controls.json
// (the button names and the keyboard line), so the site always shows the game's current layout.
//
// Run from the site's root, with a checkout of the game beside it (or pass its path):
//   node tools/media/pads.mjs ../jetbike-jousting      (esbuild comes from the game's web/node_modules, or ESBUILD_FROM=<folder>)
// Bangers (SIL Open Font License, the game's own lettering) is embedded so the labels read the same anywhere.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), site = resolve(here, "../.."), game = resolve(process.argv[2] ?? resolve(site, "../jetbike-jousting")), src = resolve(game, "web/src");
const req = createRequire(import.meta.url), esb = [resolve(game, "web"), process.cwd(), ...(process.env.ESBUILD_FROM ? [process.env.ESBUILD_FROM] : [])].map((p) => { try { return req.resolve("esbuild", { paths: [p] }); } catch { return null; } }).find(Boolean);
if (!esb) { console.error("esbuild not found: run `npm install` in the game's web/ folder, or set ESBUILD_FROM to a folder that has it"); process.exit(1); }
const { build } = req(esb);
const mem = {}; globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
for (const [k, v] of Object.entries({ navigator: { userAgent: "node", getGamepads: () => [], maxTouchPoints: 0 }, window: globalThis, addEventListener: () => {}, removeEventListener: () => {}, matchMedia: () => ({ matches: false, addEventListener() {} }), innerWidth: 1280, innerHeight: 800, requestAnimationFrame: () => 0 })) if (!(k in globalThis)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

const expose = { name: "expose", setup(b) { b.onLoad({ filter: /controls\.ts$/ }, (a) => ({ contents: readFileSync(a.path, "utf8") + "\nexport { inkLine, phoneArt, padLabels, NAME };", loader: "ts" })); } };
const out = await build({ stdin: { contents: `export { padArt } from "${src}/padart"; export { PAD, GLYPH, DEFAULT_BINDS, srcName } from "${src}/gamepad"; export * from "${src}/controls";`, resolveDir: src, loader: "ts" },
  bundle: true, format: "esm", platform: "neutral", write: false, plugins: [expose], logLevel: "error", loader: { ".css": "empty", ".svg": "text", ".png": "empty", ".glb": "empty", ".json": "json" }, mainFields: ["module", "main"] });
const tmp = resolve(here, ".pads.bundle.mjs"); writeFileSync(tmp, out.outputFiles[0].text);
const G = await import(tmp + "?" + Date.now());

const INK = "#0b0806", FONT = readFileSync(resolve(here, "bangers-latin.woff2")).toString("base64");
const COL = { aim: "#0a6bff", steer: "#148a8a", boost: "#d9590f", brake: "#b3261e", couch: "#c2386f", "": "#2b2520" };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** a label's html from the game ("<small>RS</small>AIM", "<small>LEFT THUMB</small><b>…</b>…") as lines of text */
function lines(html) {
  const small = (html.match(/<small>(.*?)<\/small>/) || [, ""])[1].replace(/<[^>]+>/g, "");
  const rest = html.replace(/<small>.*?<\/small>/, ""), parts = rest.split(/<\/?b[^>]*>|<i>.*?<\/i>/).map((t) => t.replace(/<[^>]+>/g, "").trim()).filter(Boolean), note = (rest.match(/<i>(.*?)<\/i>/) || [, ""])[1];
  return { small, big: parts, note };
}
/** the picture, its labels down both sides, a line inked from each control to its label (the game's lay(), side by side, sized by rule of thumb) */
function compose(art, labels, file) {
  const LW = 220, gap = 14, pad = 14, k = Math.min(560 / art.w, 430 / art.h), aw = art.w * k, ah = art.h * k, W = 2 * (LW + pad) + 60 + aw, H0 = Math.max(ah + 40, 300), ox = (W - aw) / 2;
  const spots = [], sizes = (l) => { const t = lines(l.html); return 28 + 38 * t.big.length + (t.note ? 22 : 0) + 6; };
  let H = H0;
  for (const side of ["l", "r"]) {
    const c = labels.filter((l) => (art.at[l.at][0] < art.w / 2) === (side === "l")).sort((a, b) => art.at[a.at][1] - art.at[b.at][1]); if (!c.length) continue;
    const hs = c.map(sizes), tot = hs.reduce((a, b) => a + b, 0) + gap * (c.length - 1); H = Math.max(H, tot + 2 * pad);
    spots.push(...c.map((l, i) => ({ l, side, h: hs[i] })));
  }
  const oy = (H - ah) / 2;
  for (const side of ["l", "r"]) {
    const c = spots.filter((s) => s.side === side); const ys = [];
    c.forEach((s, i) => ys.push(Math.max(i ? ys[i - 1] + c[i - 1].h + gap : pad, oy + art.at[s.l.at][1] * k - s.h / 2)));
    for (let i = c.length - 1, lim = H - pad; i >= 0; i--) { ys[i] = Math.min(ys[i], lim - c[i].h); lim = ys[i] - gap; }
    c.forEach((s, i) => { s.x = side === "l" ? pad : W - pad - LW; s.y = ys[i]; });
  }
  let ink = "", boxes = "";
  for (const s of spots) {
    const a = [ox + art.at[s.l.at][0] * k, oy + art.at[s.l.at][1] * k], b = s.side === "l" ? [s.x + LW - 14, s.y + s.h / 2] : [s.x + 14, s.y + s.h / 2];
    ink += G.inkLine(a, b, s.side);
    const t = lines(s.l.html), fill = COL[s.l.cls.split(" ")[0]] ?? COL[""], cx = s.x + LW / 2;
    boxes += `<g><rect x="${s.x + 4}" y="${s.y + 5}" width="${LW}" height="${s.h}" rx="6" fill="${INK}"/><rect x="${s.x}" y="${s.y}" width="${LW}" height="${s.h}" rx="6" fill="${fill}" stroke="${INK}" stroke-width="4"/>`
      + `<text x="${cx}" y="${s.y + 26}" font-size="20" fill="${fill === COL[""] ? "#ffd34d" : "#fff3d6"}" text-anchor="middle" letter-spacing="1">${esc(t.small)}</text>`
      + t.big.map((g, i) => `<text x="${cx}" y="${s.y + 62 + 38 * i}" font-size="${t.big.length > 1 ? 27 : 36}" fill="#fff3d6" stroke="${INK}" stroke-width="1.2" paint-order="stroke" text-anchor="middle" letter-spacing="1">${esc(g)}</text>`).join("")
      + (t.note ? `<text x="${cx}" y="${s.y + s.h - 10}" font-size="15" font-family="system-ui, sans-serif" fill="#f4e7cf" text-anchor="middle">${esc(t.note)}</text>` : "") + `</g>`;
  }
  const css = `@font-face{font-family:Bangers;src:url(data:font/woff2;base64,${FONT}) format("woff2")}text{font-family:Bangers,Impact,"Arial Narrow",sans-serif}.ck .cf{fill:#2a2f35;stroke:${INK};stroke-width:4;stroke-linejoin:round}.ck text{fill:#cfd6dc}.ck.use .cf{fill:#ffd34d}.ck.use text{fill:${INK}}.ck.well .cf{fill:#14171b}.ck.well.use .cf{fill:#ff8fc0}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(W)} ${Math.round(H)}" width="${Math.round(W)}" height="${Math.round(H)}" role="img"><style>${css}</style>`
    + `<g transform="translate(${ox.toFixed(1)} ${oy.toFixed(1)}) scale(${k.toFixed(4)})">${art.svg.replace(/id="pa-ink"/g, `id="pa-ink-${file}"`).replace(/url\(#pa-ink\)/g, `url(#pa-ink-${file})`)}</g>${ink}${boxes}</svg>`;
  mkdirSync(resolve(site, "img/pads"), { recursive: true }); writeFileSync(resolve(site, `img/pads/${file}.svg`), svg);
  return { w: Math.round(W), h: Math.round(H) };
}

const FAMS = [["nintendo", "switch-pro"], ["xbox", "xbox"], ["sony", "playstation"], ["steam", "steam-deck"]], data = { from: "the game's Controls screen (web/src/controls.ts, padart.ts, gamepad.ts)", defaults: G.DEFAULT_BINDS, pads: {} };
for (const [fam, file] of FAMS) {
  G.PAD.family = fam; G.PAD.connected = true;
  const L = G.padLabels(null), used = new Set(L.map((l) => l.at)), art = G.padArt(fam, (k) => (["a", "b", "x", "y", "lb", "rb", "lt", "rt"].includes(k) ? G.srcName(k) : ""), (k) => used.has(k));
  const size = compose(art, L, file);
  data.pads[file] = { name: G.NAME[fam], ...size, boost: G.srcName(G.DEFAULT_BINDS.boost[0]), brake: G.srcName(G.DEFAULT_BINDS.brake[0]), couch: G.srcName(G.DEFAULT_BINDS.couch[0]), pause: G.GLYPH[fam].start, select: G.GLYPH[fam].a, back: G.GLYPH[fam].b };
}
// the phone, held sideways, ridden with the thumb stick (how a touch screen starts since 12-25; tilt is the other choice: leanstick.ts)
const ctl = readFileSync(resolve(src, "controls.ts"), "utf8"), m = ctl.match(/lay\(stage, phoneArt\(tall, stick\), \[([\s\S]*?)\], Math\.min\(room, 600\)/);
const stick = true, phone = G.phoneArt(false, stick), tl = new Function("stick", `return [${m[1]}];`)(stick).flat();
data.pads.phone = { name: "TOUCH", ...compose(phone, tl, "phone") };
const kb = ctl.match(/On the keyboard: ([^"`]+?)\./); data.keyboard = kb ? kb[1] : "";
data.pads.phone.labels = tl.map((l) => ({ act: l.id, ...lines(l.html) }));
writeFileSync(resolve(site, "img/pads/controls.json"), JSON.stringify(data, null, 2) + "\n");

// ── small icons, the device alone (no labels), for the platform chips under the JetBike page's key art ──
const icon = (file, svg, vb) => writeFileSync(resolve(site, `img/pads/icon-${file}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img"><style>.ck .cf{fill:#2a2f35;stroke:${INK};stroke-width:4;stroke-linejoin:round}.ck text{display:none}.ck.use .cf{fill:#ffd34d}.ck.well .cf{fill:#14171b}.ck.well.use .cf{fill:#ff8fc0}</style>${svg}</svg>`);
for (const [fam, file] of [["generic", "controller"], ["nintendo", "switch-pro"], ["xbox", "xbox"], ["sony", "playstation"], ["steam", "steam-deck"]]) {
  G.PAD.family = fam; const L = G.padLabels(null), used = new Set(L.map((l) => l.at)), art = G.padArt(fam, () => "", (k) => used.has(k));
  icon(file, art.svg.replace(/id="pa-ink"/g, `id="pi-${file}"`).replace(/url\(#pa-ink\)/g, `url(#pi-${file})`), `40 0 570 ${art.h + 16}`);
}
{ const ph = G.phoneArt(true, false); icon("phone", ph.svg.replace(/id="pa-ink"/g, 'id="pi-phone"').replace(/url\(#pa-ink\)/g, "url(#pi-phone)"), `-4 -4 ${ph.w + 14} ${ph.h + 18}`); }
// the keyboard and mouse, as the game's tutorial draws them (web/src/tutorial.ts, kbmSvg), in the tutorial's own colours
{ const tut = readFileSync(resolve(src, "tutorial.ts"), "utf8"), defs = tut.match(/const DEFS = (`[^`]*`);/), fn = tut.match(/function kbmSvg\(\) \{[\s\S]*?\n\}\n/);
  if (!defs || !fn) console.log("(no kbmSvg in tutorial.ts: keyboard icon left as it was)");
  else {
    const js = req(esb).transformSync(`const DEFS = ${defs[1]};\n${fn[0]}`, { loader: "ts" }).code, svg = new Function(`${js}; return kbmSvg();`)().replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/id="tut-g"/g, 'id="pi-kbm"').replace(/url\(#tut-g\)/g, "url(#pi-kbm)");
    const css = `.body{fill:url(#pi-kbm);stroke:#fff3d6;stroke-width:2;stroke-linejoin:round}.sheen{fill:none;stroke:rgba(255,243,214,.22);stroke-width:1.4;stroke-linecap:round}.well{fill:rgba(11,8,6,.55);stroke:rgba(255,243,214,.35);stroke-width:1}.k{fill:rgba(42,34,28,.9);stroke:rgba(255,243,214,.85);stroke-width:1.6}text,.arrow{display:none}`;
    writeFileSync(resolve(site, "img/pads/icon-keyboard-mouse.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 6 172 96" role="img"><style>${css}</style>${svg}</svg>`);
  }
}

// ── the words on the pages, from the same data: between <!-- pads:cards --> … <!-- /pads:cards --> (the JetBike page) and <!-- pads:text --> … <!-- /pads:text --> (anywhere a short version fits)
const D = G.DEFAULT_BINDS, stk = (s) => `${s} stick`, press = (s, name) => (s === "r3" ? "click the right stick" : s === "l3" ? "click the left stick" : name), cap = (t) => t[0].toUpperCase() + t.slice(1);
const padLine = (p) => `${cap(stk(D.lean))} steers, ${stk(D.aim)} aims. ${p.boost} boosts and launches, ${p.brake} brakes; ${press(D.couch[0], p.couch)} to couch. ${p.pause} pauses.`;
const touch = Object.fromEntries(data.pads.phone.labels.map((l) => [l.act, l])), lc = (t) => t.toLowerCase();
const thumbDoes = touch.thumb.big.map((t) => lc(t.replace(/[▼▲◀▶]/g, "").replace(":", " to").trim()));   // the stick's jobs, in the order the game lists them: steer, boost, brake
const touchLine = `${cap(lc(touch.thumb.small))} on the stick: side to side to ${thumbDoes[0]}, up to ${thumbDoes[1]}, back to ${thumbDoes[2]}. ${cap(lc(touch.aim.note || "slide"))} with your ${lc(touch.aim.small)} to aim; ${lc(touch.couch.small)} to couch. Prefer to tilt the device? Pick TILT in CONTROLS.`;
const keyLine = data.keyboard ? `${data.keyboard}.` : "";
const NICE = { "switch-pro": "Switch Pro", xbox: "Xbox", playstation: "PlayStation", "steam-deck": "Steam Deck", phone: "Phone or tablet" };
const card = (file, h3, sub, line) => { const p = data.pads[file]; return `        <figure class="pad-pic">
          <img src="../img/pads/${file}.svg" width="${p.w}" height="${p.h}" loading="lazy" decoding="async" alt="The ${h3} as the game draws it, a line from each control to its job. ${esc(file === "phone" ? touchLine : padLine(p))}">
          <figcaption><h3>${h3}</h3><span class="when">${sub}</span><p>${esc(line)}</p></figcaption>
        </figure>`; };
const cards = [card("switch-pro", NICE["switch-pro"], "Controller", padLine(data.pads["switch-pro"])), card("xbox", NICE.xbox, "Controller", padLine(data.pads.xbox)), card("playstation", NICE.playstation, "Controller", padLine(data.pads.playstation)), card("steam-deck", NICE["steam-deck"], "Its own controls", padLine(data.pads["steam-deck"])), card("phone", NICE.phone, "Touch, upright or sideways", touchLine)].join("\n");
const sel = (f) => `${data.pads[f].select} on ${NICE[f]}`, menus = `In menus the d-pad or left stick moves, and the bottom button selects (${sel("xbox")}, ${sel("playstation")}, ${sel("switch-pro")}). Every button can be remapped from CONTROLS in the garage, and the game shows your own pad's button names.`;
const block = `<!-- pads:cards (written by tools/media/pads.mjs from the game's Controls screen; edit the game, then run it again) -->
      <div class="pad-pics">
${cards}
      </div>
      <p class="pad-more"><b>Keyboard and mouse:</b> ${esc(keyLine)} ${esc(menus)}</p>
      <!-- /pads:cards -->`;
const text = `<!-- pads:text (written by tools/media/pads.mjs) -->
            <dl>
              <div><dt>Controller</dt><dd>${esc(padLine(data.pads.xbox))} The names follow your pad: ${["switch-pro", "playstation", "steam-deck"].map((f) => `${data.pads[f].boost}, ${data.pads[f].brake} and ${data.pads[f].couch} on ${NICE[f]}`).join("; ")}.</dd></div>
              <div><dt>Touch</dt><dd>${esc(touchLine)}</dd></div>
              <div><dt>Keys</dt><dd>${esc(keyLine)}</dd></div>
            </dl>
            <p>${esc(menus)}</p>
            <!-- /pads:text -->`;
for (const [file, re, body] of [["jetbike/index.html", /<!-- pads:cards[\s\S]*?<!-- \/pads:cards -->/, block], ["coaching/index.html", /<!-- pads:text[\s\S]*?<!-- \/pads:text -->/, text]]) {
  const f = resolve(site, file); const h = readFileSync(f, "utf8"); if (re.test(h)) writeFileSync(f, h.replace(re, body)); else console.log(`(no pads markers in ${file})`);
}
(await import("node:fs")).rmSync(tmp);
console.log("wrote img/pads:", Object.keys(data.pads).join(", "), "| keyboard:", data.keyboard);
