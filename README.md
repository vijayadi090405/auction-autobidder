<div align="center">

# ⚡ Auction AutoBidder

**A Chrome extension that runs parallel, timed bidding on the AuctionTiger e-auction hall, so you can configure it once and watch the results.**

![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=111)
![Version](https://img.shields.io/badge/version-1.3.0-6E56CF?style=flat-square)

[Features](#-features) · [Install](#-install-in-60-seconds) · [How to use](#-how-to-use) · [How it works](#-how-it-works)

> **Live Demo (Mock Environment):** [Mock Auction Server with Autobidder](https://auction-autobidder-mock.onrender.com)
>
> This is a publicly hosted demonstration of the Auction AutoBidder extension using a simulated AuctionTiger bidding environment. It is intended solely for testing and showcasing the extension's functionality. No real auctions, bids, transactions, or AuctionTiger accounts are involved. The mock server reproduces selected auction workflows for demonstration purposes only.


<img width="357" alt="Auction AutoBidder control panel" src="https://github.com/user-attachments/assets/839a97d8-e483-4e04-a992-43170dd650db" />

</div>

---

## 💡 Why I built it

In live e-auctions with dozens of lots, bidding by hand means clicking through each lot, confirming two popups every time and racing the clock at the end. AutoBidder moves that work into a small floating panel. You pick which lots to bid on, when to start and how many tabs to split the work across, and it handles the rest.

## ✨ Features

| | |
|---|---|
| 🎯 **Lot targeting** | Bid on **all lots**, or only lots you've **already bid on** but aren't ranked #1 for |
| 🚫 **Skip list** | Exclude specific serial numbers (e.g. `6,7,8,9,11`) |
| ⏱️ **Timed start** | Start a set time (hr/min/sec) before the auction's end time, read from the page |
| 🔁 **Iterations** | Run one pass, or keep going until the auction ends or you press Stop |
| 🪟 **Multi-tab split** | Split the lots across up to **12 worker windows**, tiled automatically across your screen |
| 🚀 **Fast engine** *(beta)* | Skips the confirmation popups, sends bids in parallel and re-sends any that fail on token or network errors |
| 📊 **Live dashboard** | Shows bids accepted, bids failed, lots skipped, time left and a log of failed bids |
| 🌗 **Themes** | Light/dark mode and colour palettes |

## 🧰 Tech stack

`JavaScript` · `Chrome Extensions (Manifest V3)` · `Service worker` · `Content scripts + MAIN-world injection` · `chrome.storage` · `chrome.system.display` · `chrome.power`

## 🚀 Install in 60 seconds

> No build step and no dependencies. It's plain JavaScript.

1. **Download** this repo: `git clone https://github.com/vijayadi090405/auction-autobidder.git` (or **Code → Download ZIP** and unzip it).
2. Open **`chrome://extensions`** in Chrome (Edge and Brave work too).
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `auction-autobidder` folder (the one containing `manifest.json`).
5. Open your AuctionTiger bidding hall. The panel appears automatically on any page under `/EPROC/`.

To update after pulling new code, click the **↻ reload** icon on the extension card.

## 🕹️ How to use

1. Sign in to the auction portal and open the bidding hall.
2. In the **Auction AutoBidder** panel:
   1. **Bid for:** *Already bid* or *All lots*
   2. **Iterations:** *One iteration* or *Continuous until end / Stop*
   3. **Start before auction end:** e.g. `0 hr 2 min 30 sec` (leave blank to start now)
   4. **Options:** fast engine, number of tabs, serial numbers to ignore
3. Press **▶ Run** and keep an eye on the live stats.
4. Press **■ Stop** at any time to stop every worker.

## ⚙️ How it works

```mermaid
flowchart LR
    A[content.js<br/>panel + page parsing] -- start / split lots --> B[background.js<br/>service worker]
    B -- opens & tiles --> C1[Worker tab 1]
    B -- opens & tiles --> C2[Worker tab 2]
    B -- opens & tiles --> Cn[Worker tab n]
    C1 & C2 & Cn --> D[inject.js<br/>page-world bid calls]
    D -- AJAX responses --> A
```

1. **`content.js`** draws the control panel, reads the lot table, current rank and the auction's end time, and splits lots between workers.
2. **`background.js`** (service worker) duplicates the bidding tab into worker windows and tiles them using the display work area.
3. **`inject.js`** runs inside the page so it can call the portal's own bid function and watch its AJAX responses for success, token mismatch or session expiry.
4. Results go back to the main panel. Retryable failures are re-sent and fatal ones stop the run.

## 📁 Project structure

```text
auction-autobidder/
├── manifest.json   # MV3 config, permissions, content-script matches
├── background.js   # worker-window creation, tiling, coordination
├── content.js      # floating UI, page parsing, bidding workflow
└── inject.js       # MAIN-world bridge to the page's bid function
```

## ⚠️ Responsible use

This extension places **real bids**. Use it only on accounts and auctions where automation is allowed, check your lot selection before pressing Run, and stay at the screen while it runs. The fast engine bypasses the site's confirmation popups. The extension is not affiliated with AuctionTiger and may stop working if the portal changes its page structure.

## 🗺️ Roadmap

- [ ] Per-lot maximum-bid cap and a dry-run mode
- [ ] Narrow host permissions to a single configurable domain
- [ ] Unit tests for lot parsing and retry decisions
