/* Email picker: any mailto: link on the page opens a small menu of mail
   services instead of jumping straight to the system mail app. Without
   JavaScript the plain mailto: link still works. */
(function () {
  var menu, last;
  function parse(href) {
    var u = href.replace(/^mailto:/i, ""), q = "", i = u.indexOf("?");
    if (i > -1) { q = u.slice(i + 1); u = u.slice(0, i); }
    var p = {}; q.split("&").forEach(function (kv) {
      if (!kv) return; var j = kv.indexOf("=");
      p[decodeURIComponent(kv.slice(0, j)).toLowerCase()] = decodeURIComponent((kv.slice(j + 1) || "").replace(/\+/g, " "));
    });
    return { to: decodeURIComponent(u), subject: p.subject || "", body: p.body || "" };
  }
  function e(s) { return encodeURIComponent(s); }
  function options(m, href) {
    return [
      ["Gmail", "https://mail.google.com/mail/?view=cm&fs=1&to=" + e(m.to) + "&su=" + e(m.subject) + "&body=" + e(m.body)],
      ["Outlook", "https://outlook.live.com/mail/0/deeplink/compose?to=" + e(m.to) + "&subject=" + e(m.subject) + "&body=" + e(m.body)],
      ["Yahoo Mail", "https://compose.mail.yahoo.com/?to=" + e(m.to) + "&subject=" + e(m.subject) + "&body=" + e(m.body)],
      ["Your mail app", href]
    ];
  }
  function close(focusBack) {
    if (!menu) return; menu.remove(); menu = null;
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("click", onOutside, true);
    if (focusBack && last) last.focus();
  }
  function onKey(ev) {
    if (ev.key === "Escape") { ev.preventDefault(); close(true); return; }
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      var items = Array.prototype.slice.call(menu.querySelectorAll("a,button"));
      var k = items.indexOf(document.activeElement);
      k = ev.key === "ArrowDown" ? (k + 1) % items.length : (k - 1 + items.length) % items.length;
      items[k].focus();
    }
  }
  function onOutside(ev) { if (menu && !menu.contains(ev.target)) close(false); }
  function open(a) {
    close(false); last = a;
    var href = a.getAttribute("href"), m = parse(href);
    menu = document.createElement("div");
    menu.className = "mailpick"; menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Email " + m.to);
    var head = document.createElement("p"); head.className = "mailpick-to"; head.textContent = m.to;
    menu.appendChild(head);
    options(m, href).forEach(function (o, n) {
      var l = document.createElement("a"); l.href = o[1]; l.textContent = o[0];
      l.setAttribute("role", "menuitem");
      if (n < 3) { l.target = "_blank"; l.rel = "noopener"; }
      l.addEventListener("click", function () { setTimeout(function () { close(false); }, 0); });
      menu.appendChild(l);
    });
    var c = document.createElement("button"); c.type = "button"; c.textContent = "Copy address";
    c.setAttribute("role", "menuitem");
    c.addEventListener("click", function () {
      var done = function () { c.textContent = "Copied"; setTimeout(function () { close(true); }, 900); };
      if (navigator.clipboard) navigator.clipboard.writeText(m.to).then(done, done); else done();
    });
    menu.appendChild(c);
    document.body.appendChild(menu);
    var r = a.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    var left = Math.min(Math.max(8, r.left + window.scrollX), window.scrollX + document.documentElement.clientWidth - w - 8);
    var top = r.bottom + window.scrollY + 6;
    if (r.bottom + h + 12 > window.innerHeight && r.top > h + 12) top = r.top + window.scrollY - h - 6;
    menu.style.left = left + "px"; menu.style.top = top + "px";
    menu.querySelector("a").focus();
    document.addEventListener("keydown", onKey, true);
    setTimeout(function () { document.addEventListener("click", onOutside, true); }, 0);
  }
  document.addEventListener("click", function (ev) {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    var a = ev.target.closest && ev.target.closest('a[href^="mailto:" i]');
    if (!a || (menu && menu.contains(a))) return;
    ev.preventDefault(); open(a);
  });
})();
