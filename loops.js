/* Looping clips: <video data-loop muted loop playsinline preload="none" poster="…"> elements.
   Each plays only while it is on screen and stops when it scrolls away, so a page of them costs
   one clip's worth of decoding. People who ask for reduced motion, or for data saving, get the
   still poster until they press play. Every clip gets a pause button (WCAG 2.2.2). */
(function () {
  var vids = [].slice.call(document.querySelectorAll("video[data-loop]"));
  if (!vids.length) return;
  var still = (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) ||
    (navigator.connection && navigator.connection.saveData);
  var PAUSE = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="3" width="3" height="10" rx="1"/><rect x="9.5" y="3" width="3" height="10" rx="1"/></svg>';
  var PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5z"/></svg>';

  function setBtn(v) {
    var b = v._loopBtn; if (!b) return;
    var on = !v._held;
    b.innerHTML = on ? PAUSE : PLAY;
    b.setAttribute("aria-label", (on ? "Pause" : "Play") + " this clip");
    b.setAttribute("aria-pressed", on ? "false" : "true");
  }
  function go(v) {
    if (v._held || !v._seen) { v.pause(); return; }
    var p = v.play(); if (p && p.catch) p.catch(function () {});
  }

  vids.forEach(function (v) {
    v.muted = true; v.defaultMuted = true; v.playsInline = true;
    v.setAttribute("disablepictureinpicture", ""); v.setAttribute("disableremoteplayback", "");
    v._held = !!still; v._seen = false;
    // The button can't sit inside a link, so a linked clip's button goes beside the link.
    var link = v.closest("a"), host;
    if (link) host = link.parentElement;
    else if (v.parentElement.classList.contains("u-row")) {
      host = document.createElement("span"); host.className = "loop-item";
      if (v.getAttribute("style")) host.setAttribute("style", v.getAttribute("style"));   // the row sizes items by their --r/--g
      v.parentNode.insertBefore(host, v); host.appendChild(v);
    } else host = v.parentElement;
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
    var b = document.createElement("button");
    b.type = "button"; b.className = "loop-btn"; v._loopBtn = b;
    b.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      v._held = !v._held; setBtn(v); go(v);
    });
    host.appendChild(b); setBtn(v);
  });

  if (!("IntersectionObserver" in window)) { vids.forEach(function (v) { v._seen = true; go(v); }); return; }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { e.target._seen = e.isIntersecting; go(e.target); });
  }, { rootMargin: "120px 0px", threshold: 0.15 });
  vids.forEach(function (v) { io.observe(v); });
})();
