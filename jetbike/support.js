/* JetBike Jousting: "Support the project".
   The page shows no amounts. One button opens the dialog; only there does someone choose once or monthly and how much.
   ONE SWITCH: while LIVE is false, "Continue to secure checkout" never leaves this page: no Stripe call, no charge.
   It shows "Backing opens soon" with what they chose and the share buttons, so the whole flow can be dry-run.

   To go live after the Stripe account recovery:
   1. In Stripe (Dashboard → Payment Links), make one link for each amount below, plus one "customers choose what to pay"
      link for Other. For monthly amounts, make each link a recurring price.
   2. In each link's "After payment" settings, send people to https://n8cox.github.io/jetbike/?thanks=1
      so they land on a thank-you that invites them to share.
   3. Paste each link below and set LIVE to true.
   A choice without a link keeps showing the "opens soon" step, even when LIVE is true. */
(function () {
  var LIVE = false;
  var LINKS = {
    once: { "5": "", "10": "", "25": "", custom: "" },
    monthly: { "3": "", "5": "", "10": "" }
  };
  var OK = /^https:\/\/(buy|donate)\.stripe\.com\/[\w-]+$/;   // only Stripe's own checkout pages are ever opened

  var box = document.getElementById("support-soon");
  if (!box) return;
  var form = box.querySelector('[data-step="pick"]');
  var steps = [].slice.call(box.querySelectorAll("[data-step]"));
  var pickNote = box.querySelector("[data-soon-pick]");
  var customNote = box.querySelector("[data-custom-note]");

  function show(name) {
    steps.forEach(function (s) { s.hidden = s.getAttribute("data-step") !== name; });
    var out = box.querySelector(".copied"); if (out) out.textContent = "";
    var title = box.querySelector("#soon-title");
    if (title) title.textContent = name === "soon" ? "Backing opens soon" : name === "thanks" ? "Thank you" : "Support JetBike Jousting";
  }
  function val(name) { var r = form.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ""; }
  function sync() {
    var often = val("often");
    [].slice.call(form.querySelectorAll(".amts")).forEach(function (f) { f.hidden = f.getAttribute("data-for") !== often; });
    if (customNote) customNote.hidden = !(often === "once" && val("amt-once") === "custom");
  }
  function open(step) { show(step); sync(); box.showModal(); }

  [].slice.call(document.querySelectorAll("[data-support]")).forEach(function (b) {
    b.addEventListener("click", function () { open("pick"); });
  });
  form.addEventListener("change", sync);
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var often = val("often"), amt = val("amt-" + often), url = (LINKS[often] || {})[amt] || "";
    if (LIVE && OK.test(url)) { location.href = url; return; }
    if (pickNote) pickNote.textContent = (amt === "custom" ? "Your own amount" : "$" + amt + (often === "monthly" ? " a month" : "")) + (often === "once" ? ", once" : "");
    show("soon");
  });
  [].slice.call(box.querySelectorAll("[data-soon-close]")).forEach(function (b) { b.addEventListener("click", function () { box.close(); }); });
  box.addEventListener("click", function (e) { if (e.target === box) box.close(); });

  // Back from Stripe's checkout: a thank-you that invites them to share.
  if (/[?&]thanks=1\b/.test(location.search)) open("thanks");
  document.documentElement.setAttribute("data-support", LIVE ? "live" : "soon");
})();
