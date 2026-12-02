(() => {
  if (window.__abxLoaded) return;
  window.__abxLoaded = true;

  const DEFAULTS = { bidFor: "already", mode: "continuous", h: "", m: "5", s: "", tabsOn: false, tabs: "" };
  const $ = (s, r = document) => r.querySelector(s);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const num = (t) => {
    const n = parseFloat(String(t || "").replace(/,/g, "").replace(/[^\d.\-]/g, ""));
    return isNaN(n) ? null : n;
  };
  const fmtIN = (n) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const visible = (el) => !!el && el.getClientRects().length > 0;
  const pad = (n) => String(n).padStart(2, "0");
  const fmtDur = (ms) => {
    const t = Math.max(0, Math.ceil(ms / 1000));
    return `${pad(Math.floor(t / 3600))}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
  };

  // ---------- page clock (uses the site's "Current date and time") ----------
  function parseStamp(str) {
    const m = /(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})/.exec(str || "");
    if (!m) return null;
    return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]).getTime();
  }
  const clock = { last: null, base: 0, t0: 0 };
  function pageNow() {
    const el = $("#currentClockTimer");
    if (!el) return null;
    const txt = el.textContent.trim();
    const v = parseStamp(txt);
    if (v == null) return null;
    const p = performance.now();
    if (txt !== clock.last) { clock.last = txt; clock.base = v; clock.t0 = p; }
    return clock.base + Math.min(p - clock.t0, 999);
  }
  function getEnd() {
    const el = $("#endDate_0");
    return el ? parseStamp(el.textContent) : null;
  }

  // ---------- lots ----------
  function readLot(id) {
    const t = (sel) => ($(sel) ? $(sel).textContent.trim() : "");
    return {
      id,
      serial: t("#txtcell_" + id + "_1") || id,
      account: t("#txtcell_" + id + "_3"),
      rankText: t("#bidRank_" + id),
      next: num(t("#netBidAmt_" + id)),
      cap: num(t("#reserverPrice_" + id)),     // "Maximum Capping Price" (site's own cap)
      h1: num(($("#hidL1H1Amount_" + id) || {}).value) ?? num(t("#h1l1Amount_" + id)),   // current highest bid
      last: num(t("#lastBidAmt_" + id)),       // your last accepted bid
    };
  }
  function readLots() {
    const lots = [];
    document.querySelectorAll('[id^="details_"]').forEach((d) => {
      const m = /^details_(\d+)$/.exec(d.id);
      if (m) lots.push(readLot(m[1]));
    });
    return lots;
  }
  const rankNum = (txt) => { const m = /^[HL]?(\d+)$/i.exec((txt || "").trim()); return m ? +m[1] : null; };

  const myBids = {};   // bids this run placed successfully (the page's rank/H1 can lag behind)
  function evaluate(lot, cfg) {
    const r = rankNum(lot.rankText);
    if (r === 1) return { ok: false, why: "already rank 1" };
    // Rank text refreshes slowly, so also compare my own bid with the current highest bid.
    const mine = Math.max(lot.last || 0, myBids[lot.id] || 0);
    if (mine > 0 && (lot.h1 == null || mine >= lot.h1)) return { ok: false, why: "already highest" };
    if (cfg.bidFor === "already" && r === null) return { ok: false, why: "not bid earlier" };
    if (lot.next == null) return { ok: false, why: "no next bid" };
    if (lot.cap != null && lot.next > lot.cap) return { ok: false, why: "next bid above cap" };
    return { ok: true };
  }

  // Serial-number range filter (inclusive). Applied before evaluate(), so Max price etc. still apply inside the range.
  function inRange(lot, cfg) {
    if (!cfg.rangeOn) return true;
    const n = num(lot.serial);
    return n != null && n >= cfg.from && n <= cfg.to;
  }
  // "Ignore Sr no." list: these serials are never bid, whatever "Bid for" says.
  function isIgnored(lot, cfg) {
    if (!cfg.ignore || !cfg.ignore.length) return false;
    const n = num(lot.serial);
    return n != null && cfg.ignore.indexOf(n) > -1;
  }
  function parseIgnore(str) {
    const t = String(str || "").trim();
    if (!t) return { list: [] };
    const parts = t.split(/[,\s]+/).filter(Boolean);
    if (parts.some((x) => !/^\d+$/.test(x))) return { error: "Ignore Sr no.: use numbers separated by commas (e.g. 6,7,8,9,11)." };
    return { list: [...new Set(parts.map(Number))].sort((a, b) => a - b) };
  }

  const MAX_TABS = 12;
  // Sorted, de-duplicated serial numbers of every lot on this page.
  function pageSerials() {
    const lots = readLots();
    if (!lots.length) return { error: "No lots found on this page." };
    const nums = lots.map((l) => num(l.serial));
    if (nums.some((n) => n == null)) return { error: "Some lots have non-numeric serial numbers, so they can't be split." };
    return { serials: [...new Set(nums)].sort((a, b) => a - b) };
  }
  // Even split into n contiguous blocks (sizes differ by at most 1). Blocks never share a serial, so no lot is bid twice.
  function splitLots(serials, n) {
    const base = Math.floor(serials.length / n), extra = serials.length % n, out = [];
    let i = 0;
    for (let k = 0; k < n; k++) {
      const size = base + (k < extra ? 1 : 0), chunk = serials.slice(i, i + size);
      i += size;
      out.push({ from: chunk[0], to: chunk[chunk.length - 1], count: size });
    }
    return out;
  }
  // "Ignore popup" (beta): flips the site's own showAlertMsg switch in the page world (see inject.js).
  // The switch is only ON for the instant of the click, then restored.
  function setSilent(on) {
    const de = document.documentElement;
    de.removeAttribute("data-abx-silent");
    document.dispatchEvent(new Event(on ? "abx-silent-on" : "abx-silent-off"));
    return de.getAttribute("data-abx-silent") || "no reply from page script";
  }

  // ---------- placing a bid ----------
  async function placeBid(lot, opts = {}) {
    const silent = !!opts.silent;
    const id = lot.id;
    const inp = $("#txtcell_" + id + "_20"), btn = $("#bid_" + id);
    if (!inp || !btn) return { ok: false, reason: "Bid box/button not found" };
    const amt = lot.next;
    const baseMsg = ($("#divmessage_" + id)?.textContent || "").trim();
    const baseRej = ($("#dynamicMarqueeText_" + id)?.textContent || "").trim();
    const prevRank = rankNum($("#bidRank_" + id)?.textContent);

    inp.focus();
    inp.value = amt.toFixed(2);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new Event("change", { bubbles: true }));
    inp.blur();                       // triggers the site's onblur (formula + validation)
    await sleep(silent ? 40 : 60);

    if (silent) {
      const st = setSilent(true);
      if (st !== "ok") { setSilent(false); return { ok: false, fatal: true, reason: "Could not switch popups off (" + st + ")" }; }
    }
    try { btn.click(); } finally { if (silent) setSilent(false); }

    const msgs = [];
    const t0 = Date.now();
    const poll = silent ? 40 : 120;
    while (Date.now() - t0 < 7000) {
      await sleep(poll);
      const ok = $("#popup_ok");      // jQuery alert/confirm used by the site
      if (ok && visible(ok)) {
        const m = ($("#popup_message")?.textContent || "").trim();
        if (m) msgs.push(m);
        ok.click();
        await sleep(200);
        continue;
      }
      const dm = ($("#divmessage_" + id)?.textContent || "").trim();
      const rj = ($("#dynamicMarqueeText_" + id)?.textContent || "").trim();
      const extra = [dm !== baseMsg ? dm : "", rj !== baseRej ? rj : "", ...msgs].filter(Boolean).join(" | ");
      const last = num($("#lastBidAmt_" + id)?.textContent);
      if (last != null && Math.abs(last - amt) < 0.005) return { ok: true };
      const nowRank = rankNum($("#bidRank_" + id)?.textContent);
      if (prevRank === null && nowRank !== null) return { ok: true };
      if (silent) {
        // The site clears this message box when a bid is sent, then fills it (green = success, red = error) when the server replies.
        const cls = $("#divmessage_" + id)?.className || "";
        if (dm) return /success/i.test(cls) ? { ok: true } : { ok: false, reason: dm };
        if (!btn.disabled && Date.now() - t0 > 800)
          return { ok: false, reason: extra || "No reply from the site (its validation may have blocked the bid)" };
      }
      if (extra) {
        if (/not\s+accepted|reject|invalid|fail|error|lower|higher|less than|greater|exceed|cannot|can not|already/i.test(extra))
          return { ok: false, reason: extra };
        if (/accept|success/i.test(extra)) return { ok: true };
      }
    }
    return { ok: false, reason: msgs.length ? msgs.join(" | ") : "No confirmation within 7s" };
  }

  // ---------- UI ----------
  const host = document.createElement("div");
  host.style.cssText = "all:initial;position:fixed;top:12px;right:12px;z-index:2147483647;";
  const root = host.attachShadow({ mode: "open" });
  const PALS = {
    lavender: { l: ["196,181,253", "165,190,252"], d: ["120,100,205", "92,112,200"] },
    mint:     { l: ["167,232,205", "150,215,235"], d: ["62,150,115", "50,130,150"] },
    peach:    { l: ["255,196,168", "255,175,190"], d: ["198,115,80", "190,90,110"] },
    sky:      { l: ["160,210,255", "180,190,255"], d: ["70,125,195", "90,100,195"] },
    rose:     { l: ["255,182,210", "238,175,255"], d: ["195,90,135", "150,85,190"] },
    lemon:    { l: ["250,232,150", "190,235,160"], d: ["170,148,45", "110,150,60"] }
  };
  let palCss = "";
  for (const [k, v] of Object.entries(PALS)) {
    palCss += `.card[data-theme=light][data-pal=${k}],.card[data-theme=light] .dot[data-pal=${k}]{--t1:${v.l[0]};--t2:${v.l[1]}}`;
    palCss += `.card[data-theme=dark][data-pal=${k}],.card[data-theme=dark] .dot[data-pal=${k}]{--t1:${v.d[0]};--t2:${v.d[1]}}`;
  }
  const dotsHtml = Object.keys(PALS).map((k) => `<button class="dot" data-pal="${k}" title="${k}"></button>`).join("");

  root.innerHTML = `
  <style>
    *{box-sizing:border-box;font-family:"Segoe UI",system-ui,Arial,sans-serif;font-size:13px}
    ${palCss}
    .card[data-theme=light]{--tx:#2b2a3d;--mu:#625f7c;--g1:.50;--g2:.20;--bd:.75;--base:rgba(255,255,255,0);
      --field:rgba(255,255,255,.50);--fb:rgba(255,255,255,.80);--blob:.75;--btx:#2b2a3d;--st:255,150,165;
      --ok:rgba(130,215,160,.45);--bad:#c2415a;--badbg:rgba(255,140,150,.40);--line:rgba(255,255,255,.55);
      --sh:0 14px 40px rgba(60,55,110,.28);color-scheme:light}
    .card[data-theme=dark]{--tx:#f1f0fa;--mu:#b6b3d0;--g1:.14;--g2:.05;--bd:.20;--base:rgba(18,18,34,.58);
      --field:rgba(255,255,255,.08);--fb:rgba(255,255,255,.18);--blob:.50;--btx:#ffffff;--st:200,78,92;
      --ok:rgba(70,150,100,.45);--bad:#ff9aa8;--badbg:rgba(200,70,85,.40);--line:rgba(255,255,255,.14);
      --sh:0 14px 44px rgba(0,0,0,.55);color-scheme:dark}
    .card{position:relative;width:340px;color:var(--tx);border-radius:26px;overflow:hidden;
      background-color:var(--base);
      background-image:linear-gradient(145deg,rgba(255,255,255,var(--g1)),rgba(255,255,255,var(--g2)));
      -webkit-backdrop-filter:blur(28px) saturate(190%);backdrop-filter:blur(28px) saturate(190%);
      border:1px solid rgba(255,255,255,var(--bd));
      box-shadow:var(--sh),inset 0 1.5px 1px rgba(255,255,255,.7),inset 0 -1px 2px rgba(255,255,255,.18);
      transition:background-color .3s,color .3s}
    .card::before{content:"";position:absolute;inset:0;pointer-events:none;
      background:radial-gradient(circle at 10% -5%,rgba(var(--t1),var(--blob)),transparent 55%),
                 radial-gradient(circle at 105% 105%,rgba(var(--t2),var(--blob)),transparent 55%)}
    .card::after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;
      background:linear-gradient(115deg,rgba(255,255,255,.35) 0%,rgba(255,255,255,0) 28%)}
    .in{position:relative;z-index:1}
    .hd{display:flex;justify-content:space-between;align-items:center;padding:14px 16px 10px}
    .hd b{font-size:15px;letter-spacing:.2px}
    .hd button{width:26px;height:26px;border-radius:50%;border:1px solid var(--fb);background:var(--field);
      color:var(--tx);cursor:pointer;font-size:12px;line-height:1}
    .body{padding:4px 16px 6px}
    label.t{display:block;font-weight:600;margin:13px 0 6px}
    label.t:first-child{margin-top:2px}
    select,input[type=text]{width:100%;padding:8px 10px;border:1px solid var(--fb);border-radius:12px;
      background:var(--field);color:var(--tx);outline:none;
      -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
    select:focus,input[type=text]:focus{box-shadow:0 0 0 2px rgba(var(--t1),.95)}
    .opt{display:flex;gap:8px;align-items:center;margin:5px 0;cursor:pointer}
    .opt input{accent-color:rgb(var(--t1));accent-color:color-mix(in srgb,rgb(var(--t1)) 65%,#555)}
    .time{display:flex;gap:8px;align-items:flex-end}
    .time div{flex:1;text-align:center;font-size:11px;color:var(--mu)}
    .time input{text-align:center;margin-bottom:3px}
    .hint{font-size:11px;color:var(--mu);margin-top:5px;line-height:1.35}
    .btn{width:100%;padding:11px;border-radius:14px;font-weight:700;font-size:14px;cursor:pointer;margin-top:15px;
      color:var(--btx);border:1px solid rgba(255,255,255,.65);
      background:linear-gradient(135deg,rgba(var(--t1),.95),rgba(var(--t2),.95));
      box-shadow:0 6px 16px rgba(var(--t1),.45),inset 0 1px 1px rgba(255,255,255,.7);transition:transform .1s,filter .15s}
    .btn:hover{filter:brightness(1.05)}.btn:active{transform:scale(.98)}
    .btn.stop{background:linear-gradient(135deg,rgba(var(--st),.95),rgba(var(--st),.75));
      box-shadow:0 6px 16px rgba(var(--st),.4),inset 0 1px 1px rgba(255,255,255,.6)}
    .beta{font-size:10px;font-weight:700;letter-spacing:.4px;padding:1px 7px;border-radius:9px;background:var(--field);border:1px solid var(--fb);color:var(--mu)}
    .scope{font-size:12px;color:var(--mu);margin:-4px 0 9px}
    .tabbox{max-height:118px;overflow:auto;border:1px solid var(--fb);border-radius:12px;background:var(--field);margin-bottom:9px}
    .tabrow{display:flex;justify-content:space-between;gap:8px;padding:5px 9px;border-bottom:1px solid var(--line);font-size:12px}
    .tabrow:last-child{border-bottom:0}
    .err{color:var(--bad);margin-top:8px;font-size:12px;min-height:14px}
    .iter{font-size:22px;font-weight:700;margin:2px 0 8px}
    .status{padding:9px 11px;background:var(--field);border:1px solid var(--fb);border-radius:12px;margin-bottom:9px;line-height:1.4}
    .status.done{background:var(--ok)}.status.bad{background:var(--badbg)}
    .stats div{display:flex;justify-content:space-between;padding:4px 2px;border-bottom:1px dashed var(--line)}
    .logh{font-weight:600;margin:14px 0 6px}
    .log{height:170px;overflow:auto;border:1px solid var(--fb);border-radius:12px;background:var(--field);font-size:12px}
    .log div{padding:7px 10px;border-bottom:1px solid var(--line)}
    .log .s{font-weight:700;color:var(--bad)}.log .tm{color:var(--mu);font-size:11px}
    .empty{color:var(--mu);padding:10px}
    .ft{display:flex;justify-content:space-between;align-items:center;padding:12px 16px 15px;margin-top:4px}
    .dots{display:flex;gap:8px}
    .dot{width:20px;height:20px;border-radius:50%;cursor:pointer;padding:0;border:2px solid rgba(255,255,255,.85);
      background:linear-gradient(135deg,rgb(var(--t1)),rgb(var(--t2)));box-shadow:0 2px 5px rgba(0,0,0,.2);transition:transform .15s}
    .dot:hover{transform:scale(1.15)}
    .dot.on{outline:2px solid var(--tx);outline-offset:2px}
    .tg{position:relative;width:54px;height:26px;border-radius:13px;border:1px solid var(--fb);background:var(--field);
      cursor:pointer;padding:0;color:var(--tx)}
    .tg i{position:absolute;top:4px;font-style:normal;font-size:12px;line-height:16px}
    .tg .a{left:7px}.tg .b{right:7px}
    .tg .kn{position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;
      background:linear-gradient(135deg,rgb(var(--t1)),rgb(var(--t2)));border:1px solid rgba(255,255,255,.8);
      box-shadow:0 2px 5px rgba(0,0,0,.25);transition:transform .25s}
    .card[data-theme=dark] .tg .kn{transform:translateX(28px)}
  </style>
  <div class="card" id="card" data-theme="light" data-pal="lavender"><div class="in">
    <div class="hd"><b>Auction AutoBidder</b><button id="x" title="Hide">✕</button></div>
    <div class="body">
      <div id="form">
        <label class="t">1. Bid for</label>
        <select id="bidFor">
          <option value="already">Already bid (rank is a number, not 1)</option>
          <option value="all">All lots</option>
        </select>
        <div class="hint" id="bidHint"></div>

        <label class="t">2. Iterations</label>
        <label class="opt"><input type="radio" name="mode" value="once"> One iteration</label>
        <label class="opt"><input type="radio" name="mode" value="continuous"> Continuous until end / Stop</label>

        <label class="t">3. Start before auction end</label>
        <div class="time">
          <div><input type="text" id="h" placeholder="0" inputmode="numeric">hr</div>
          <div><input type="text" id="m" placeholder="0" inputmode="numeric">min</div>
          <div><input type="text" id="s" placeholder="0" inputmode="numeric">sec</div>
        </div>
        <div class="hint">Blank = 0. Uses the page's "Current date and time" and "End date and time".</div>

        <label class="t">4. Options</label>
        <label class="opt"><input type="checkbox" id="popupOff"> Ignore popup <span class="beta">BETA</span></label>
        <div class="hint" style="margin:0 0 8px 24px">Skips both "Are you sure?" popups and switches on the FAST engine: bids are sent straight to the server, several at a time, and any that fail on a token / network error are re-sent automatically.</div>
        <label class="opt"><input type="checkbox" id="tabsOn"> Choose number of tabs</label>
        <div id="tabsRow" style="display:none;margin-top:6px">
          <div class="time"><div style="flex:none;width:90px"><input type="text" id="tabs" placeholder="5" inputmode="numeric">tabs</div></div>
          <div class="hint" id="tabsHint" style="white-space:pre-line"></div>
        </div>
        <div class="opt" style="cursor:default;margin-top:9px"><b style="white-space:nowrap">Ignore Sr no.</b><input type="text" id="ignoreSr" placeholder="e.g. 6,7,8,9,11" inputmode="numeric"></div>
        <div class="hint" style="margin:0">Blank = nothing ignored. Listed lots are never bid, even with "Already bid" / "All lots".</div>

        <div class="err" id="err"></div>
        <button class="btn" id="run" style="margin-top:6px">▶ Run</button>
      </div>

      <div id="runview" style="display:none">
        <div class="iter" id="iter">Iteration number: –</div>
        <div class="scope" id="scope"></div>
        <div class="status" id="status">Preparing…</div>
        <div class="stats">
          <div><span>Bids accepted</span><b id="okc">0</b></div>
          <div><span>Bids failed</span><b id="failc">0</b></div>
          <div><span>Lots skipped (last pass)</span><b id="skipc">0</b></div>
          <div><span>Time left</span><b id="left">–</b></div>
        </div>
        <div class="tabbox" id="tabbox" style="display:none"></div>
        <button class="btn stop" id="stop">■ Stop</button>
        <button class="btn" id="back" style="display:none">← Back to settings</button>
        <div class="logh">Failed bids</div>
        <div class="log" id="log"><div class="empty">No failures yet.</div></div>
      </div>
    </div>
    <div class="ft">
      <div class="dots">${dotsHtml}</div>
      <button class="tg" id="tg" title="Light / dark"><i class="a">☀</i><i class="b">☾</i><span class="kn"></span></button>
    </div>
  </div></div>`;
  document.documentElement.appendChild(host);
  const R = (id) => root.getElementById(id);
  const card = R("card");

  function syncBidUI() {
    R("bidHint").textContent = {
      already: "Only lots where you bid before and your rank is a number other than 1.",
      all: "Every lot except those where you are already rank 1."
    }[R("bidFor").value];
  }
  function previewSplit() {
    const el = R("tabsHint");
    const base = "Opens the other tabs in new windows (this one is tab 1), tiles them on screen, splits the lots evenly by serial no. and starts all together. Keep every window visible.";
    const n = parseInt(R("tabs").value, 10);
    if (isNaN(n) || n < 2) { el.textContent = base; return; }
    if (n > MAX_TABS) { el.textContent = "Maximum " + MAX_TABS + " tabs."; return; }
    const sp = pageSerials();
    if (sp.error) { el.textContent = sp.error; return; }
    if (sp.serials.length < n) { el.textContent = "Only " + sp.serials.length + " lots on this page - use " + sp.serials.length + " tabs or fewer."; return; }
    el.textContent = base + "\n" + splitLots(sp.serials, n).map((p, i) => "Tab " + (i + 1) + ": Sr " + p.from + " – " + p.to).join("   ·   ");
  }
  function syncTabsUI() { R("tabsRow").style.display = R("tabsOn").checked ? "block" : "none"; previewSplit(); }
  R("bidFor").addEventListener("change", syncBidUI);
  R("tabsOn").addEventListener("change", syncTabsUI);
  R("ignoreSr").addEventListener("input", () => { R("ignoreSr").value = R("ignoreSr").value.replace(/[^\d,\s]/g, ""); });
  ["h", "m", "s", "tabs"].forEach((k) => R(k).addEventListener("input", () => { R(k).value = R(k).value.replace(/\D/g, ""); }));
  R("tabs").addEventListener("input", previewSplit);
  R("x").addEventListener("click", () => { host.style.display = "none"; });

  function loadSettings(cb) {
    chrome.storage.local.get("abxCfg", (d) => {
      const saved = d.abxCfg || {};
      const c = { ...DEFAULTS, ...saved };
      if (c.bidFor !== "already" && c.bidFor !== "all") c.bidFor = "already";   // old "Max price" choice no longer exists
      cb(c);
    });
  }
  function applySettings(c) {
    R("bidFor").value = c.bidFor;
    root.querySelectorAll('input[name=mode]').forEach((r) => (r.checked = r.value === c.mode));
    R("h").value = c.h; R("m").value = c.m; R("s").value = c.s;
    R("tabsOn").checked = !!c.tabsOn; R("tabs").value = c.tabs;
    R("popupOff").checked = false;      // beta option always starts unticked
    R("ignoreSr").value = "";           // never remembered: a forgotten list could silently skip lots next auction
    syncBidUI(); syncTabsUI();
  }
  loadSettings(applySettings);

  // ---------- theme ----------
  const theme = { pal: "lavender", mode: "light" };
  function applyTheme() {
    card.dataset.pal = theme.pal;
    card.dataset.theme = theme.mode;
    root.querySelectorAll(".dot").forEach((d) => d.classList.toggle("on", d.dataset.pal === theme.pal));
  }
  function saveTheme() { chrome.storage.local.set({ abxTheme: { ...theme } }); }
  chrome.storage.local.get("abxTheme", (d) => {
    if (d.abxTheme && PALS[d.abxTheme.pal]) { theme.pal = d.abxTheme.pal; theme.mode = d.abxTheme.mode === "dark" ? "dark" : "light"; }
    applyTheme();
  });
  root.querySelectorAll(".dot").forEach((d) => d.addEventListener("click", () => { theme.pal = d.dataset.pal; applyTheme(); saveTheme(); }));
  R("tg").addEventListener("click", () => { theme.mode = theme.mode === "dark" ? "light" : "dark"; applyTheme(); saveTheme(); });
  applyTheme();


  // ---------- run ----------
  const state = { running: false, stop: false };
  let okCount = 0, failCount = 0;
  let clockAnchor = null;                      // worker tabs: main window's page time at launch, advanced by the PC clock
  const nowMs = () => (clockAnchor ? clockAnchor.v + (Date.now() - clockAnchor.at) : pageNow());
  let pendingJob = null;                       // job prepared for this (worker) tab, waiting for "start"
  const agg = { on: false, tabs: {}, ids: [], ownDone: false, ownResult: null, watch: null, stopRequested: false };
  const PH = { waiting: "waiting", running: "running", finished: "done ✔", stopped: "stopped", error: "error", lost: "no response" };

  function setStatus(txt, cls = "") { const el = R("status"); el.textContent = txt; el.className = "status " + cls; }
  function addLogEntry(e) {
    const esc = (x) => String(x == null ? "" : x).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const log = R("log");
    if (log.querySelector(".empty")) log.innerHTML = "";
    const d = document.createElement("div");
    d.innerHTML = `<span class="s">Sr ${esc(e.serial)}</span> · ${esc(e.account)}${e.tabNo ? " · Tab " + e.tabNo : ""}<br>Amount: ${e.amt != null ? fmtIN(e.amt) : "-"}<br>${esc(e.reason)}<br><span class="tm">${new Date().toLocaleTimeString()}</span>`;
    log.prepend(d);
  }
  function send(msg) { try { const p = chrome.runtime.sendMessage(msg); if (p && p.catch) p.catch(() => {}); } catch (_) {} }

  // ----- multi-tab: totals + per-tab list (only on the tab that started the run)
  function renderAgg() {
    let ok = 0, fail = 0, skip = 0;
    const rows = [];
    Object.values(agg.tabs).forEach((t) => {
      ok += t.ok; fail += t.fail; skip += t.skip;
      rows.push(`<div class="tabrow"><span>Tab ${t.no} · Sr ${t.from}–${t.to}</span><span>✔${t.ok} ✖${t.fail} · ${PH[t.phase] || t.phase}${t.iter ? " · it " + t.iter : ""}</span></div>`);
    });
    R("okc").textContent = ok; R("failc").textContent = fail; R("skipc").textContent = skip;
    R("tabbox").innerHTML = rows.join("");
  }
  function maybeFinish() {
    if (!agg.on || !agg.ownDone) return;
    const tabs = Object.values(agg.tabs);
    const pending = tabs.filter((t) => !t.done).length;
    if (pending) { setStatus(`This tab finished. Waiting for ${pending} other tab${pending > 1 ? "s" : ""}…`); return; }
    clearInterval(agg.watch);
    const bad = agg.ownResult.cls === "bad" || tabs.some((t) => t.phase === "error" || t.phase === "lost");
    const r = bad ? { text: "Finished with problems - check the tab list and failed bids.", cls: "bad" }
      : agg.stopRequested ? { text: "Stopped by user.", cls: "done" }
      : { text: `Ran successfully ✔ (all ${tabs.length} tabs finished)`, cls: "done" };
    setStatus(r.text, r.cls);
    R("stop").style.display = "none"; R("back").style.display = "block";
  }
  function handleReport(msg) {
    if (!agg.on) return;
    const t = agg.tabs[msg.no];
    if (!t) return;
    t.seen = Date.now();
    if (msg.kind === "fail") { addLogEntry({ serial: msg.serial, account: msg.account, amt: msg.amt, reason: msg.reason, tabNo: msg.no }); return; }
    if (!t.done) { t.ok = msg.ok; t.fail = msg.fail; t.skip = msg.skip; t.iter = msg.iter; t.phase = msg.phase; }
    if (msg.kind === "done") { t.done = true; t.phase = msg.phase; }
    renderAgg();
    if (msg.kind === "done") maybeFinish();
  }

  // ----- worker side: get ready when the extension opens this tab for a split run
  async function prepareWorker(job) {
    const t0 = Date.now();
    while (Date.now() - t0 < 20000 && !(getEnd() != null && pageNow() != null && readLots().length)) await sleep(300);
    if (getEnd() == null || pageNow() == null || !readLots().length)
      return { ok: false, reason: "the bidding hall did not load in the new window (the site may only open it by clicking through from another page)" };
    // A duplicated tab can come from Chrome's cache with an old clock: ask for one fresh reload first (background.js).
    // After that, any remaining lag is handled by timing this tab from the main window's clock instead (see nowMs).
    if (job.clock && !job.fresh) {
      const expected = job.clock.v + (Date.now() - job.clock.at), drift = Math.abs(pageNow() - expected);
      if (drift > 3000) return { ok: false, stale: true, reason: "its page clock is " + Math.round(drift / 1000) + "s out of sync" };
    }
    if (!readLots().some((l) => inRange(l, job.cfg))) return { ok: false, reason: "no lots with Sr " + job.cfg.from + "–" + job.cfg.to + " found" };
    if (job.cfg.popup) { const st = setSilent(true); setSilent(false); if (st !== "ok") return { ok: false, reason: "could not switch popups off (" + st + ")" }; }
    pendingJob = job;
    return { ok: true };
  }

  function readForm() {
    const bidFor = R("bidFor").value;
    const mode = (root.querySelector("input[name=mode]:checked") || {}).value;
    const h = R("h").value.trim(), m = R("m").value.trim(), s = R("s").value.trim();
    const popup = R("popupOff").checked;
    const tabsOn = R("tabsOn").checked;
    if (!mode) return { error: "Choose an iteration option." };
    const ig = parseIgnore(R("ignoreSr").value);
    if (ig.error) return { error: ig.error };
    if (!h && !m && !s) return { error: "Fill the start time (hr / min / sec)." };
    let tabs = null;
    if (tabsOn) {
      tabs = parseInt(R("tabs").value, 10);
      if (isNaN(tabs) || tabs < 2) return { error: "Enter the number of tabs (2 or more)." };
      if (tabs > MAX_TABS) return { error: "Maximum " + MAX_TABS + " tabs." };
    }
    return { cfg: { bidFor, mode, h, m, s, popup, tabsOn, tabs, ignore: ig.list, rangeOn: false, from: null, to: null } };
  }

  R("run").addEventListener("click", async () => {
    R("err").textContent = "";
    const { cfg, error } = readForm();
    if (error) { R("err").textContent = error; return; }
    if (getEnd() == null || pageNow() == null) {
      R("err").textContent = "Open the Bidding hall page first (couldn't read page clock / end time)."; return;
    }
    if (cfg.popup) {                    // dry-run the popup switch so a problem shows up now, not mid-auction
      const st = setSilent(true); setSilent(false);
      if (st !== "ok") { R("err").textContent = "Couldn't switch the popups off on this page (" + st + "). Untick Ignore popup to run normally."; return; }
    }
    let parts = null;
    if (cfg.tabsOn) {
      const sp = pageSerials();
      if (sp.error) { R("err").textContent = sp.error; return; }
      if (sp.serials.length < cfg.tabs) { R("err").textContent = "Only " + sp.serials.length + " lots on this page - use " + sp.serials.length + " tabs or fewer."; return; }
      parts = splitLots(sp.serials, cfg.tabs);
    }
    chrome.storage.local.set({ abxCfg: { bidFor: cfg.bidFor, mode: cfg.mode, h: cfg.h, m: cfg.m, s: cfg.s, tabsOn: cfg.tabsOn, tabs: R("tabs").value } });

    if (!cfg.tabsOn) { run(cfg, { role: "solo" }); return; }

    R("run").disabled = true;
    R("err").textContent = "Opening " + (cfg.tabs - 1) + " more window" + (cfg.tabs > 2 ? "s" : "") + " - please wait…";
    let resp;
    try {
      resp = await chrome.runtime.sendMessage({
        abx: "launch", cfg, of: cfg.tabs, clock: { v: pageNow(), at: Date.now() },
        slots: parts.slice(1).map((p, i) => ({ no: i + 2, from: p.from, to: p.to }))
      });
    } catch (e) { resp = { ok: false, error: String(e && e.message || e) }; }
    R("run").disabled = false;
    if (!resp || !resp.ok) { R("err").textContent = "Could not start the tabs: " + ((resp && resp.error) || "no reply") + ". Nothing was started."; return; }
    R("err").textContent = "";
    run({ ...cfg, rangeOn: true, from: parts[0].from, to: parts[0].to }, { role: "primary", no: 1, of: cfg.tabs, parts, workers: resp.workers });
  });

  R("stop").addEventListener("click", () => {
    state.stop = true; agg.stopRequested = true; setStatus("Stopping…");
    if (agg.on && agg.ids.length) send({ abx: "stopAll", ids: agg.ids });
  });
  R("back").addEventListener("click", () => { R("runview").style.display = "none"; R("form").style.display = "block"; });

  // ---------- timing that Chrome does not throttle in background / covered windows ----------
  // Timers on a hidden page are slowed to 1/sec (1/min after 5 min). A Web Worker's timers are not, so waits are done there.
  const tick = (() => {
    try {
      const w = new Worker(URL.createObjectURL(new Blob(["onmessage=e=>{const i=e.data.i;setTimeout(()=>postMessage(i),e.data.ms)}"])));
      let n = 0, broken = false; const wait = {};
      w.onmessage = (e) => { const f = wait[e.data]; if (f) { delete wait[e.data]; f(); } };
      w.onerror = () => { broken = true; };
      return (ms) => (broken ? sleep(ms) : new Promise((res) => {
        const i = ++n; let done = false;
        const fin = () => { if (!done) { done = true; delete wait[i]; res(); } };
        wait[i] = fin; w.postMessage({ i, ms }); sleep(ms + 2000).then(fin);        // plain timer is only a safety net
      }));
    } catch (_) { return sleep; }
  })();

  // ---------- fast engine client (talks to inject.js in the page world) ----------
  const turbo = { rid: 0, waits: {}, refresh: null };
  document.addEventListener("abx-result", (e) => {
    try { const r = JSON.parse(e.detail), f = turbo.waits[r.rid]; if (f) { delete turbo.waits[r.rid]; f(r); } } catch (_) {}
  });
  document.addEventListener("abx-refreshed", () => { if (turbo.refresh) { const f = turbo.refresh; turbo.refresh = null; f(); } });
  function turboProbe() {
    const de = document.documentElement;
    de.removeAttribute("data-abx-probe");
    document.dispatchEvent(new Event("abx-probe"));
    try { return JSON.parse(de.getAttribute("data-abx-probe")); } catch (_) { return { ok: false, why: "no reply from page script" }; }
  }
  function turboBid(lot) {
    return new Promise((res) => {
      const rid = ++turbo.rid;
      turbo.waits[rid] = res;
      document.dispatchEvent(new CustomEvent("abx-bid", { detail: JSON.stringify({ rid, id: lot.id, amt: lot.next }) }));
      sleep(20000).then(() => { if (turbo.waits[rid]) { delete turbo.waits[rid]; res({ ok: false, retry: true, reason: "Fast engine gave no reply" }); } });
    });
  }
  function turboRefresh() {                       // asks the site to refresh its table and resolves when the reply is in (max 1.5s)
    return new Promise((res) => { turbo.refresh = res; document.dispatchEvent(new Event("abx-refresh2")); sleep(1700).then(() => { if (turbo.refresh === res) { turbo.refresh = null; res(); } }); });
  }
  // runs fn over items with up to getConc() in flight (getConc can shrink while running)
  async function pool(items, getConc, fn) {
    let next = 0;
    const lane = async (k) => {
      while (!state.stop && next < items.length) {
        if (k >= getConc() && k > 0) return;       // this lane was switched off; lane 0 always keeps going
        await fn(items[next++]);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, getConc()) }, (_, k) => lane(k)));
  }

  const PARALLEL = 4;          // bids in flight at once while the server accepts it
  const MAX_ROUNDS = 8;        // how many times a failed (token / network) bid is re-sent

  async function run(cfg, meta) {
    const role = meta.role;
    clockAnchor = role === "worker" && meta.clock ? meta.clock : null;
    state.running = true; state.stop = false; okCount = 0; failCount = 0;
    Object.keys(myBids).forEach((k) => delete myBids[k]);
    clearInterval(agg.watch);
    Object.assign(agg, { on: role === "primary", tabs: {}, ids: [], ownDone: false, ownResult: null, stopRequested: false });
    R("okc").textContent = 0; R("failc").textContent = 0; R("skipc").textContent = 0;
    R("log").innerHTML = '<div class="empty">No failures yet.</div>';
    R("form").style.display = "none"; R("runview").style.display = "block";
    R("stop").style.display = "block"; R("back").style.display = "none";
    R("iter").textContent = "Iteration number: –";
    R("scope").textContent = (role === "solo" ? "Bidding on all lots"
      : `Tab ${meta.no} of ${meta.of} · Bidding on Sr ${cfg.from} – ${cfg.to}`)
      + (cfg.ignore && cfg.ignore.length ? " · Ignoring Sr " + cfg.ignore.join(", ") : "");
    if (role !== "worker") send({ abx: "awake" });        // keep the PC from sleeping during the run
    R("tabbox").style.display = agg.on ? "block" : "none";
    if (agg.on) {
      meta.parts.forEach((p, i) => { agg.tabs[i + 1] = { no: i + 1, from: p.from, to: p.to, ok: 0, fail: 0, skip: 0, iter: 0, phase: "waiting", done: false, seen: Date.now() }; });
      meta.workers.forEach((w) => agg.ids.push(w.tabId));
      renderAgg();
      agg.watch = setInterval(() => {              // a worker tab that goes silent (closed?) must not leave the run hanging
        const now = Date.now(); let changed = false;
        Object.values(agg.tabs).forEach((t) => {
          if (t.no !== 1 && !t.done && now - t.seen > 20000) {
            t.done = true; t.phase = "lost"; changed = true;
            addLogEntry({ serial: "–", account: "Tab " + t.no, amt: null, reason: `Tab ${t.no} (Sr ${t.from}–${t.to}) stopped responding - was it closed?` });
          }
        });
        if (changed) { renderAgg(); maybeFinish(); }
      }, 2000);
    }

    let phase = "waiting", iter = 0, skipped = 0;
    const push = () => {                           // publish this tab's numbers (own panel, or to the main tab)
      if (agg.on) { Object.assign(agg.tabs[1], { ok: okCount, fail: failCount, skip: skipped, iter, phase, seen: Date.now() }); renderAgg(); }
      else { R("okc").textContent = okCount; R("failc").textContent = failCount; R("skipc").textContent = skipped; }
      if (role === "worker") send({ abx: "report", to: meta.primaryTabId, no: meta.no, kind: "progress", ok: okCount, fail: failCount, skip: skipped, iter, phase });
    };
    let hbOn = true;                               // heartbeat on the un-throttled ticker, so a hidden worker tab is not mistaken for a dead one
    (async () => { while (hbOn) { await tick(1000); if (hbOn) push(); } })();

    let end = getEnd();
    const offsetMs = ((+cfg.h || 0) * 3600 + (+cfg.m || 0) * 60 + (+cfg.s || 0)) * 1000;
    let refreshed = false;
    const tag = cfg.popup ? " (popups off)" : "";
    let result = { text: "Ran successfully ✔", cls: "done" };

    // ----- fast engine setup (only with "Ignore popup")
    let useTurbo = false, conc = 1, mismatches = 0;
    if (cfg.popup) {
      const pr = turboProbe();
      if (pr.ok) {
        useTurbo = true;
        conc = pr.pki || !pr.safe ? 1 : PARALLEL;
      } else {
        addLogEntry({ serial: "–", account: "Fast engine", amt: null, reason: "Fast engine unavailable (" + pr.why + ") - using the normal method." });
      }
    }
    const isBlocked = (lot) => isIgnored(lot, cfg);

    // One pass with the fast engine: queue every eligible lot, bid up to `conc` at a time, then re-send the failed ones.
    async function turboPass() {
      let skip = 0;
      const queue = [];
      for (const lot of readLots().filter((l) => inRange(l, cfg))) {
        if (isBlocked(lot)) { skip++; continue; }
        if (evaluate(readLot(lot.id), cfg).ok) queue.push(lot.id); else skip++;
      }
      skipped = skip; push();
      let todo = queue, round = 0;
      const last = {};
      while (todo.length && !state.stop && round < MAX_ROUNDS) {
        round++;
        const retry = [];
        await pool(todo, () => conc, async (id) => {
          if (state.stop) return;
          const now = nowMs();
          if (now != null) { const rem = end - now; R("left").textContent = fmtDur(rem); if (rem <= 0) { state.stop = true; return; } }
          const fresh = document.getElementById("details_" + id) ? readLot(id) : null;
          if (!fresh || !evaluate(fresh, cfg).ok) return;             // state changed since queued (e.g. now rank 1)
          setStatus(`Iteration ${iter}: bidding Sr ${fresh.serial} @ ${fmtIN(fresh.next)}` + (round > 1 ? ` (re-send ${round - 1})` : ""));
          const res = await turboBid(fresh);
          if (res.ok) { okCount++; myBids[fresh.id] = fresh.next; push(); return; }
          if (res.fatal) { result = { text: "Stopped: " + res.reason, cls: "bad" }; state.stop = true; }
          if (res.retry && !state.stop) {
            if (res.token && conc > 1) {            // server wants one bid at a time: drop to sequential for the rest of the run
              conc = 1; mismatches++;
              setStatus("Server needs one bid at a time - switched to sequential, re-sending…" + tag);
            }
            last[id] = { fresh, res }; retry.push(id); return;
          }
          failCount++;
          addLogEntry({ serial: fresh.serial, account: fresh.account, amt: fresh.next, reason: res.reason });
          if (role === "worker") send({ abx: "report", to: meta.primaryTabId, no: meta.no, kind: "fail", serial: fresh.serial, account: fresh.account, amt: fresh.next, reason: res.reason });
          push();
        });
        todo = retry;
        if (todo.length && !state.stop) await tick(60);
      }
      for (const id of todo) {                       // still failing after every re-send
        const { fresh, res } = last[id];
        failCount++;
        addLogEntry({ serial: fresh.serial, account: fresh.account, amt: fresh.next, reason: res.reason + " (after " + MAX_ROUNDS + " tries)" });
        if (role === "worker") send({ abx: "report", to: meta.primaryTabId, no: meta.no, kind: "fail", serial: fresh.serial, account: fresh.account, amt: fresh.next, reason: res.reason });
      }
      push();
    }

    try {
      // wait for start time
      while (!state.stop) {
        const now = nowMs();
        if (now == null) throw new Error("Lost the page clock.");
        const rem = end - now;
        R("left").textContent = fmtDur(rem);
        if (rem <= 0) { result = { text: "Auction already ended.", cls: "bad" }; state.stop = true; break; }
        if (rem <= offsetMs) break;
        if (!refreshed && rem - offsetMs <= 1500) { window.postMessage({ abx: "refresh" }, "*"); refreshed = true; }
        setStatus(`Waiting. Starts in ${fmtDur(rem - offsetMs)} (${fmtDur(offsetMs)} before end)`);
        await tick(rem - offsetMs > 2000 ? 100 : 20);
      }

      while (!state.stop) {
        iter++; phase = "running";
        R("iter").textContent = "Iteration number: " + iter;
        if (iter > 1) {
          if (useTurbo) await turboRefresh(); else { window.postMessage({ abx: "refresh" }, "*"); await sleep(700); }
          const e2 = getEnd(); if (e2 != null) end = e2;              // auction may have been extended: always use the latest end time
        }
        setStatus("Running…" + tag);
        skipped = 0; push();
        if (useTurbo) await turboPass();
        else for (const lot of readLots().filter((l) => inRange(l, cfg))) {
          if (state.stop) break;
          if (isBlocked(lot)) { skipped++; continue; }
          const now = nowMs();
          if (now != null) { const rem = end - now; R("left").textContent = fmtDur(rem); if (rem <= 0) { state.stop = true; break; } }
          const fresh = document.getElementById("details_" + lot.id) ? readLot(lot.id) : lot;   // re-read right before bidding
          const ev = evaluate(fresh, cfg);
          if (!ev.ok) { skipped++; continue; }
          setStatus(`Iteration ${iter}: bidding Sr ${fresh.serial} @ ${fmtIN(fresh.next)}`);
          const res = await placeBid(fresh, { silent: cfg.popup });
          if (res.ok) { okCount++; myBids[fresh.id] = fresh.next; }
          else {
            failCount++;
            addLogEntry({ serial: fresh.serial, account: fresh.account, amt: fresh.next, reason: res.reason });
            if (role === "worker") send({ abx: "report", to: meta.primaryTabId, no: meta.no, kind: "fail", serial: fresh.serial, account: fresh.account, amt: fresh.next, reason: res.reason });
          }
          push();
          if (res.fatal) { result = { text: "Stopped: " + res.reason, cls: "bad" }; state.stop = true; break; }
          await sleep(cfg.popup ? 40 : 150);
        }
        push();
        if (cfg.mode === "once") break;
        const now = nowMs();
        if (now != null && end - now <= 0) break;
        await tick(useTurbo ? 150 : 300);
      }
      if (result.cls !== "bad") {
        result = { text: state.stop && (nowMs() == null || end - nowMs() > 0) ? "Stopped by user." : "Ran successfully ✔ (auction ended / iteration complete)", cls: "done" };
      }
    } catch (e) {
      result = { text: "Error: " + e.message, cls: "bad" };
    }
    hbOn = false;
    clockAnchor = null;
    if (cfg.popup) setSilent(false);
    if (useTurbo) document.dispatchEvent(new Event("abx-turbo-off"));
    if (role !== "worker") send({ abx: "awakeOff" });
    state.running = false;
    phase = result.cls === "bad" ? "error" : result.text.startsWith("Stopped") ? "stopped" : "finished";
    push();
    setStatus(result.text, result.cls);
    if (role === "worker") send({ abx: "report", to: meta.primaryTabId, no: meta.no, kind: "done", ok: okCount, fail: failCount, skip: skipped, iter, phase });
    if (agg.on) { agg.ownDone = true; agg.ownResult = result; agg.tabs[1].done = true; renderAgg(); maybeFinish(); }
    else { R("stop").style.display = "none"; R("back").style.display = "block"; }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.abx) return;
    switch (msg.abx) {
      case "toggle": host.style.display = host.style.display === "none" ? "block" : "none"; break;
      case "prepare": prepareWorker(msg.job).then(sendResponse); return true;      // async reply
      case "start":
        if (pendingJob) {
          const j = pendingJob; pendingJob = null;
          host.style.display = "block";
          run(j.cfg, { role: "worker", no: j.no, of: j.of, primaryTabId: j.primaryTabId, clock: j.clock });
        }
        break;
      case "stop": state.stop = true; if (state.running) setStatus("Stopping…"); break;
      case "report": handleReport(msg); break;
    }
  });
})();
