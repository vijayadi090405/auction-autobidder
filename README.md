<div align="center">

# Auction AutoBidder

**A configurable Chrome extension for parallel AuctionTiger bidding workflows.**

![Chrome Extension](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?logo=javascript&logoColor=111)
![Status](https://img.shields.io/badge/Status-Project%20Showcase-informational)

[Demo Video](#demo) · [Installation](#installation) · [Usage](#usage)

</div>

## Overview

Auction AutoBidder is a browser extension prototype designed to automate repetitive bidding workflows on the AuctionTiger bidding interface. It lets an operator configure bidding preferences and run multiple auction tabs/windows in parallel, with the extension coordinating the worker tabs and reporting bid outcomes.

The project focuses on user-configurable bidding behaviour, parallel execution, page-state reading, bid-response handling, and a compact browser-based workflow.

## Key capabilities

- Configurable bidding preferences and execution mode.
- Parallel bidding across multiple tabs/windows, with each worker assigned a configured range/slot.
- Window tiling based on the available display work area.
- Preparation checks before workers are instructed to start.
- Bid-response monitoring, including detection of token-mismatch and session-expiry responses.
- Retry handling for selected transient/token-related responses.
- Stop controls and worker coordination through the extension background service worker.
- Uses the target page's existing bid submission function and request flow.

> **Important:** This software can submit real bids. It is not a guarantee of successful or failure-free bidding. Network delays, session expiry, auction state changes, site changes, and server-side rejection can affect results. Use only where you are authorised to automate the workflow, comply with the platform's terms, set conservative limits, and supervise all activity. The current implementation also changes the page's confirmation-popup behaviour; confirm that this is permitted before using or distributing it.

## Demo

- **Walkthrough:** `<!-- Add demo video URL -->`
- **Screenshots:** add images under `assets/screenshots/` and embed them here.
- **Release package:** add a tested extension ZIP under GitHub Releases when publication is authorised.

## Technology

- JavaScript
- Chrome Extensions Manifest V3
- Chrome Tabs, Windows, Storage, System Display, and Power APIs
- Content scripts and page-world injection

## Repository structure

```text
auction-autobidder/
├── manifest.json       # Manifest V3 configuration and permissions
├── background.js       # Worker-window creation and coordination
├── content.js          # Configuration UI, page parsing and bidding workflow
├── inject.js           # Integration with page-world auction functions
├── assets/
│   └── screenshots/
├── README.md
└── .gitignore
```

## Installation

### Load unpacked in Chrome

1. Clone or download this repository.
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Choose the folder containing `manifest.json`.
6. Sign in to the authorised AuctionTiger account and open the relevant bidding page.
7. Confirm the extension is enabled and inspect the extension's permissions before use.

For a distributable build, package the extension folder (the folder containing `manifest.json`) as a ZIP. A Chrome Web Store release requires the applicable store review and policy compliance.

## Usage

1. Sign in to the auction portal normally.
2. Open the required auction page(s) and verify the lots, current values, and session status.
3. Open the extension interface and configure the bidding preferences, ranges/slots, and timing.
4. Review all settings and ensure the intended lots and limits are correct.
5. Start the run and monitor the main tab and worker windows.
6. Stop the run immediately if the auction page behaves unexpectedly.

Never leave unattended automation running without an explicit operational procedure and appropriate authorisation.

## How it works

1. The content script reads relevant lot and bid-state information from the page.
2. The background service worker duplicates the bidding tab and creates worker windows for configured slots.
3. Worker tabs are prepared and checked before the run is started.
4. The injected page-world script interfaces with the page's own bid submission routine and observes AJAX responses.
5. The extension reports success, retryable responses, or fatal/session errors to the coordinating tab.

## Permissions

The current Manifest V3 configuration requests storage, display information, and keep-awake capability, and declares access to pages matching the configured EPROC URL pattern. Review and narrow host permissions to the exact authorised domain before public distribution.

## Development notes

- This is a site-specific integration; changes to the auction portal's DOM, JavaScript functions, token flow, or response format may break compatibility.
- Test only in an authorised test environment or with bids/amounts that you are permitted to submit.
- Do not store account passwords, cookies, or authentication tokens in the repository.
- Do not describe retries as eliminating all bid failures.

## Roadmap

- [ ] Restrict host permissions to the exact authorised portal domain.
- [ ] Add a clear maximum-bid / per-lot safety limit and a prominent dry-run mode.
- [ ] Add automated tests for parsing, retry decisions, and stop behaviour.
- [ ] Add screenshots and a short walkthrough.
- [ ] Validate compatibility against the currently supported portal version.

## Disclaimer

This project is provided for demonstration and educational purposes. The user is responsible for complying with applicable laws, platform terms, and auction rules. No affiliation with or endorsement by AuctionTiger is implied.
