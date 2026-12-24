/* Pulse bar: the latest JetBike Jousting release and the last three weeks of releases, read live each time the page loads.
   Two sources, both public: the game's own release stamp (jetbike-play/release.json) and the "build …" commits of the
   n8cox/jetbike-play repo (the same feed the Pulse Board reads). Nothing here is typed by hand, so nothing goes stale.
   If either is out of reach, the bar keeps its plain text and the link to the Pulse Board. */
(function () {
  var bars = [].slice.call(document.querySelectorAll("[data-pulse]"));
  if (!bars.length || !window.fetch) return;
  var PLAY = "https://n8cox.github.io/jetbike-play/";
  var API = "https://api.github.com/repos/n8cox/jetbike-play/commits";
  var DAYS = 21, TZ = "America/New_York";

  function put(name, text) { [].forEach.call(document.querySelectorAll('[data-pb="' + name + '"]'), function (el) { el.textContent = text; }); }   // the bar, and any figure the page shows elsewhere
  function dayOf(when) { return new Date(when).toLocaleDateString("en-CA", { timeZone: TZ }); }
  function ago(iso) {
    var s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    var d = Math.round(s / 86400); return d + (d === 1 ? " day ago" : " days ago");
  }
  function clean(s) {   // the Pulse Board's own rule: no branch names, no bracketed asides
    s = String(s || "").replace(/^Merge [\w-]+: /, "").replace(/\s*\([^)]*\)?/g, "").trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function num(n) { return typeof n === "number" ? n.toLocaleString("en-US") : "–"; }
  // Cached for 10 minutes in this tab, so moving between pages doesn't spend the visitor's GitHub allowance.
  function get(url, key) {
    try { var c = JSON.parse(sessionStorage.getItem(key) || "null"); if (c && Date.now() - c.t < 600000) return Promise.resolve(c.v); } catch (e) {}
    return fetch(url, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (v) { try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), v: v })); } catch (e) {} return v; });
  }

  get(PLAY + "release.json", "pb-release").then(function (r) {
    if (!r || !r.released) return;
    put("version", "Release " + num(r.releases) + (r.version ? " · " + r.version : ""));
    put("ago", ago(r.released));
    put("subject", clean(r.subject));
    put("releases", num(r.releases));
    put("builds", num(r.builds));
    bars.forEach(function (b) { b.classList.add("is-live"); var t = b.querySelector('[data-pb="ago"]'); if (t) t.setAttribute("title", new Date(r.released).toLocaleString("en-US", { timeZone: TZ }) + " Eastern"); });
  }).catch(function () {});

  var since = new Date(Date.now() - DAYS * 86400000).toISOString();
  function page(n, rows) {
    return get(API + "?per_page=100&page=" + n + "&since=" + since, "pb-commits-" + n).then(function (got) {
      rows = rows.concat(got || []);
      return got && got.length === 100 && n < 4 ? page(n + 1, rows) : rows;
    });
  }
  page(1, []).then(function (rows) {
    var count = {}, total = 0;
    rows.forEach(function (row) {
      if (!/^build \w+: /.test(row.commit.message)) return;
      var d = dayOf(row.commit.committer.date); count[d] = (count[d] || 0) + 1; total++;
    });
    var days = [], max = 1;
    for (var i = DAYS - 1; i >= 0; i--) { var d = dayOf(Date.now() - i * 86400000); days.push(d); max = Math.max(max, count[d] || 0); }
    bars.forEach(function (b) {
      var ol = b.querySelector('[data-pb="days"]'); if (!ol) return;
      ol.textContent = "";
      days.forEach(function (d) {
        var li = document.createElement("li"), n = count[d] || 0;
        li.style.setProperty("--h", (n ? Math.max(8, Math.round(n / max * 100)) : 0) + "%");
        li.title = new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) + ": " + n + (n === 1 ? " release" : " releases");
        ol.appendChild(li);
      });
    });
    put("cap", total + (total === 1 ? " release" : " releases") + " in the last " + DAYS + " days");
  }).catch(function () {});
})();
