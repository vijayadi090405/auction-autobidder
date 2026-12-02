const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

chrome.action.onClicked.addListener((tab) => {
  chrome.tabs.sendMessage(tab.id, { abx: "toggle" }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.abx) return;
  if (msg.abx === "launch" && sender.tab) {
    launch(msg, sender.tab)
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;                                   // async reply
  }
  if (msg.abx === "awake") { try { chrome.power.requestKeepAwake("system"); } catch (_) {} }     // PC must not sleep mid-run
  if (msg.abx === "awakeOff") { try { chrome.power.releaseKeepAwake(); } catch (_) {} }
  if (msg.abx === "report") {                      // worker tab -> main tab
    chrome.tabs.sendMessage(msg.to, msg).catch(() => {});
  }
  if (msg.abx === "stopAll") {                     // main tab -> every worker tab
    (msg.ids || []).forEach((id) => chrome.tabs.sendMessage(id, { abx: "stop" }).catch(() => {}));
  }
});

// Opens one duplicate of the bidding page per slot, each in its own tiled window, checks every one is ready,
// and only then tells them all to start. If any tab fails, the windows opened here are closed and nothing starts.
async function launch(msg, tab) {
  const created = [];
  const closeAll = async () => { for (const c of created) { try { await chrome.tabs.remove(c.tabId); } catch (_) {} } };
  try {
    const total = msg.slots.length + 1;
    const layout = await computeLayout(total, tab.windowId);      // null => let Chrome place the windows
    if (layout) {
      try {                                        // put this window in its own tile too
        await chrome.windows.update(tab.windowId, { state: "normal" });
        await chrome.windows.update(tab.windowId, layout[0]);
      } catch (_) {}
    }
    let untiled = !layout;

    for (const sl of msg.slots) {
      const dup = await chrome.tabs.duplicate(tab.id);
      let win;
      try {
        win = layout
          ? await chrome.windows.create({ tabId: dup.id, ...layout[sl.no - 1], focused: false })
          : await chrome.windows.create({ tabId: dup.id, focused: false });
      } catch (_) {                                // position refused -> open it without bounds rather than fail the launch
        untiled = true;
        win = await chrome.windows.create({ tabId: dup.id, focused: false });
      }
      created.push({ ...sl, tabId: dup.id, windowId: win.id });
    }

    const results = await Promise.all(created.map((c) => prepare(c, msg, tab.id)));
    const bad = results.filter((r) => !r.ok);
    if (bad.length) {
      await closeAll();
      return { ok: false, error: bad.map((b) => "Tab " + b.no + ": " + b.reason).join("; ") };
    }
    created.forEach((c) => chrome.tabs.sendMessage(c.tabId, { abx: "start" }).catch(() => {}));
    return { ok: true, untiled, workers: created.map((c) => ({ no: c.no, tabId: c.tabId, from: c.from, to: c.to })) };
  } catch (e) {
    await closeAll();
    return { ok: false, error: String((e && e.message) || e) };
  }
}

// Tiles the work area of the display the main window is on (real screen size, not affected by page zoom).
async function computeLayout(n, windowId) {
  try {
    const w = await chrome.windows.get(windowId);
    const cx = (w.left || 0) + (w.width || 0) / 2, cy = (w.top || 0) + (w.height || 0) / 2;
    const ds = await chrome.system.display.getInfo();
    const d = ds.find((x) => cx >= x.bounds.left && cx < x.bounds.left + x.bounds.width && cy >= x.bounds.top && cy < x.bounds.top + x.bounds.height)
      || ds.find((x) => x.isPrimary) || ds[0];
    const a = d.workArea;
    const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
    const wd = Math.floor(a.width / cols), ht = Math.floor(a.height / rows);
    return Array.from({ length: n }, (_, i) => ({ left: a.left + (i % cols) * wd, top: a.top + Math.floor(i / cols) * ht, width: wd, height: ht }));
  } catch (_) { return null; }
}

async function waitComplete(tabId) {
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    try { const t = await chrome.tabs.get(tabId); if (t.status === "complete") return true; }
    catch (_) { return false; }
    await sleep(300);
  }
  return true;
}

async function prepare(c, msg, primaryTabId) {
  if (!(await waitComplete(c.tabId))) return { ok: false, no: c.no, reason: "the window was closed" };
  const job = { cfg: { ...msg.cfg, rangeOn: true, from: c.from, to: c.to, tabsOn: false }, no: c.no, of: msg.of, primaryTabId, clock: msg.clock };
  let lastErr = "the page script did not respond", reloaded = false;
  for (let k = 0; k < 24; k++) {                   // content script may need a moment to attach
    try {
      const r = await chrome.tabs.sendMessage(c.tabId, { abx: "prepare", job });
      if (r && r.stale && !reloaded) {             // stale cached copy: fetch it fresh once
        reloaded = true; job.fresh = true;         // after one fresh load, a lagging clock is tolerated (tab is timed from the main clock)
        await chrome.tabs.reload(c.tabId, { bypassCache: true });
        await sleep(800);
        if (!(await waitComplete(c.tabId))) return { ok: false, no: c.no, reason: "the window was closed" };
        continue;
      }
      if (r) return { ...r, no: c.no };
    } catch (e) { lastErr = String((e && e.message) || e); }
    await sleep(500);
  }
  return { ok: false, no: c.no, reason: lastErr };
}
