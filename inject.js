// Runs in the page's own JS world so it can reach the site's own variables/functions.

// 1) Refresh the bid table (used by the timer / iterations)
window.addEventListener("message", (e) => {
  if (e.source !== window || !e.data || e.data.abx !== "refresh") return;
  try { if (typeof getBidDetails === "function") getBidDetails(); } catch (_) {}
});

// 2) "Ignore popup" (beta): the site's submitItemWiseBid() skips both "Are you sure?" popups when showAlertMsg is true.
//    content.js turns it on only for the instant of a click, then restores the original value.
//    Result is reported through a DOM attribute because DOM events are synchronous across worlds.
(() => {
  let saved, have = false;
  const report = (v) => document.documentElement.setAttribute("data-abx-silent", v);

  document.addEventListener("abx-silent-on", () => {
    try {
      if (typeof showAlertMsg === "undefined") return report("site switch showAlertMsg not found");
      if (typeof submitItemWiseBid !== "function") return report("submitItemWiseBid not found");
      if (!have) { saved = showAlertMsg; have = true; }
      showAlertMsg = true;
      report(showAlertMsg === true ? "ok" : "switch did not change");
    } catch (err) { report("blocked: " + (err && err.message)); }
  });

  document.addEventListener("abx-silent-off", () => {
    try { if (have) { showAlertMsg = saved; have = false; } } catch (_) {}
    report("off");
  });
})();

// 3) FAST ENGINE (used when "Ignore popup" is ticked).
//    Calls the site's OWN submitItemWiseBid() (so the request is exactly what the site would send), but:
//      - no waiting / polling of the page: the server reply is read straight from jQuery's ajaxComplete
//      - the result code (success / token mismatch / error text) is reported back to content.js
//      - the site's "token mismatch -> jump to error page" and "ajax error -> reload page" are neutralised during a run,
//        so one bad reply can't kill the run. content.js simply re-sends those bids.
(() => {
  const root = document.documentElement;
  const fire = (name, obj) => document.dispatchEvent(new CustomEvent(name, { detail: JSON.stringify(obj) }));
  const pending = {};                       // lot id -> { timer }
  let hooked = false, refreshWait = null;
  let errSaved, errHave = false;

  const msgText = (code) => { try { const v = window[code]; return typeof v === "string" && v ? v : code; } catch (_) { return code; } };
  const isBidReq = (s) => !!s && typeof s.data === "string" && /hdBidToken=/.test(s.data);

  // closes the site's jAlert box without pressing OK (OK would reload the page)
  function hideAlert() {
    try { if (window.jQuery && jQuery.alerts && jQuery.alerts._hide) { jQuery.alerts._hide(); return; } } catch (_) {}
    try { ["popup_container", "popup_overlay"].forEach((i) => { const el = document.getElementById(i); if (el) el.remove(); }); } catch (_) {}
  }

  // makes "window.location = errorPageUrl" harmless (a hash-only change never reloads the page)
  function neutralise() {
    try {
      if (typeof errorPageUrl === "undefined") return false;
      if (!errHave) { errSaved = errorPageUrl; errHave = true; }
      const v = location.href.split("#")[0] + "#abx";
      errorPageUrl = v;
      return (0, eval)("errorPageUrl") === v;
    } catch (_) { return false; }
  }
  function restore() { try { if (errHave) { errorPageUrl = errSaved; errHave = false; } } catch (_) {} }

  function hook() {
    if (hooked || !window.jQuery) return !!hooked;
    jQuery(document).ajaxComplete(function (ev, xhr, s) {
      try {
        if (!isBidReq(s)) {
          if (refreshWait) { const w = refreshWait; refreshWait = null; clearTimeout(w.timer); setTimeout(() => fire("abx-refreshed", {}), 30); }
          return;
        }
        const m = /txtcell_(\d+)_/.exec(s.data);
        if (!m) return;
        const id = m[1], p = pending[id];
        if (!p) return;                     // a bid this engine did not start (e.g. the user clicked Bid by hand)
        clearTimeout(p.timer); delete pending[id];
        try { if (typeof isDutchAuction !== "undefined" && isDutchAuction == 1) hideAlert(); } catch (_) {}
        const raw = String(xhr.responseText || "");
        if (xhr.status !== 200) { hideAlert(); return fire("abx-result", { rid: p.rid, id, ok: false, retry: true, reason: "Network/server error (HTTP " + xhr.status + ")" }); }
        if (raw.indexOf("SessionExpired") !== -1) return fire("abx-result", { rid: p.rid, id, ok: false, fatal: true, reason: "Session expired - log in again" });
        let code = raw.split("^^")[0].trim();
        if (code.indexOf("@@") !== -1) code = code.split("@@")[0].trim();
        if (code.indexOf("MSG_BIDTOKEN_NOT_MATCHED") !== -1) return fire("abx-result", { rid: p.rid, id, ok: false, retry: true, token: true, reason: "Bid token mismatch (another bid was in flight)" });
        if (code === "msg_aucbid_success") return fire("abx-result", { rid: p.rid, id, ok: true });
        fire("abx-result", { rid: p.rid, id, ok: false, reason: msgText(code) || "Empty reply from server" });
      } catch (_) {}
    });
    hooked = true;
    return true;
  }

  document.addEventListener("abx-probe", () => {
    const r = { ok: true };
    try {
      if (!window.jQuery) { r.ok = false; r.why = "jQuery not found on page"; }
      else if (typeof submitItemWiseBid !== "function") { r.ok = false; r.why = "submitItemWiseBid not found"; }
      else if (typeof showAlertMsg === "undefined") { r.ok = false; r.why = "site switch showAlertMsg not found"; }
      else if (!hook()) { r.ok = false; r.why = "could not watch server replies"; }
      r.pki = !!((typeof isPkiEnabled !== "undefined" && isPkiEnabled == 1) || (typeof isEvenPkiEnabled !== "undefined" && isEvenPkiEnabled == 1));
      r.safe = neutralise();               // false => cannot guard against the redirect, so content.js stays sequential
    } catch (e) { r.ok = false; r.why = "blocked: " + (e && e.message); }
    root.setAttribute("data-abx-probe", JSON.stringify(r));
  });

  document.addEventListener("abx-turbo-off", () => { restore(); });

  document.addEventListener("abx-refresh2", () => {
    if (refreshWait) clearTimeout(refreshWait.timer);
    refreshWait = { timer: setTimeout(() => { refreshWait = null; fire("abx-refreshed", {}); }, 1500) };
    try { if (typeof getBidDetails === "function") getBidDetails(); } catch (_) {}
  });

  document.addEventListener("abx-bid", (e) => {
    let q;
    try { q = JSON.parse(e.detail); } catch (_) { return; }
    const id = String(q.id);
    const done = (o) => fire("abx-result", Object.assign({ rid: q.rid, id }, o));
    try {
      const inp = document.getElementById("txtcell_" + id + "_20"), btn = document.getElementById("bid_" + id);
      if (!inp || !btn) return done({ ok: false, reason: "Bid box/button not found" });
      if (pending[id]) return done({ ok: false, retry: true, reason: "previous bid for this lot still in flight" });

      inp.value = Number(q.amt).toFixed(2);
      try {                                 // the site's own onblur: money check + formula columns (runs synchronously)
        if (typeof inp.onblur === "function") inp.onblur.call(inp, new Event("blur"));
        else { inp.focus(); inp.blur(); }
      } catch (_) {}

      pending[id] = { rid: q.rid, timer: setTimeout(() => { delete pending[id]; done({ ok: false, retry: true, reason: "No reply from server within 15s" }); }, 15000) };

      let launched, prev;
      try { prev = showAlertMsg; showAlertMsg = true; launched = submitItemWiseBid(id, btn); }
      finally { try { showAlertMsg = prev; } catch (_) {} }

      if (launched === false) {            // the site's own validation stopped it before sending
        clearTimeout(pending[id].timer); delete pending[id];
        let why = "";
        document.querySelectorAll(".errcode").forEach((el) => { if (!why && el.id.indexOf("_" + id + "_") > -1) why = (el.textContent || "").trim(); });
        if (!why) why = ((document.getElementById("divmessage_" + id) || {}).textContent || "").trim();
        done({ ok: false, reason: "Site validation blocked the bid" + (why ? ": " + why : "") });
      }
    } catch (err) {
      if (pending[id]) { clearTimeout(pending[id].timer); delete pending[id]; }
      done({ ok: false, reason: "Engine error: " + (err && err.message) });
    }
  });
})();
