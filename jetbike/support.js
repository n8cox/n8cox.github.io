/* JetBike Jousting: support buttons.
   ONE SWITCH: while LIVE is false, every support press opens the "coming soon" dialog and nothing leaves this page:
   no Stripe call, no charge. Every button, tier and the dialog work end to end, so the whole flow can be dry-run.
   To go live after the Stripe account recovery: make a Payment Link for each tier in Stripe (Dashboard → Payment Links),
   paste each link below, and set LIVE to true. A tier without a link keeps showing the dialog, even when LIVE is true. */
(function () {
  var LIVE = false;
  var LINKS = {
    squire: "",     // $5 once
    lancer: "",     // $15 once
    champion: "",   // $40 once
    monthly: "",    // $5 a month
    custom: ""      // any amount (a Payment Link that lets the customer choose what to pay)
  };
  var OK = /^https:\/\/(buy|donate)\.stripe\.com\/[\w-]+$/;   // only Stripe's own checkout pages are ever opened

  var box = document.getElementById("support-soon");
  var buttons = [].slice.call(document.querySelectorAll("[data-tier]"));
  if (!buttons.length) return;
  var picked = box && box.querySelector("[data-soon-pick]");

  function soon(btn) {
    if (!box) return;
    if (picked) picked.textContent = btn.getAttribute("data-label") || "";
    box.showModal();
  }
  buttons.forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      var url = LINKS[btn.getAttribute("data-tier")] || "";
      if (LIVE && OK.test(url)) { location.href = url; return; }
      e.preventDefault(); soon(btn);
    });
  });
  if (box) {
    [].slice.call(box.querySelectorAll("[data-soon-close]")).forEach(function (b) { b.addEventListener("click", function () { box.close(); }); });
    box.addEventListener("click", function (e) { if (e.target === box) box.close(); });
  }
  document.documentElement.setAttribute("data-support", LIVE ? "live" : "soon");
})();
