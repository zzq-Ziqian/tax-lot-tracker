# Webull Tax-Lot Tracker

A 100% local, privacy-first multi-account Webull tax-lot tracker and **Pre-Sell Tax Simulator** built to help minimize short-term capital gains across multiple brokerage accounts.

## Features

- **Multi-Account Lot Buckets (Short-Term vs Long-Term):** See exact shares in Long-Term (`> 1 year`, calendar-exact IRS rule including leap years) vs Short-Term (`≤ 1 year`) per ticker and per Webull account, plus **60-day countdowns** for lots about to turn Long-Term.
- **Pre-Sell Multi-Account Tax Simulator:** Enter a ticker, share count, price, and planned sell date to compare selling from each Webull account side-by-side, compute the **optimal multi-account split**, get **"Wait & Save"** alerts when a lot is close to turning Long-Term, and detect **cross-account 61-day wash sales** (including IRA wash-sale traps).
- **Default FIFO (plus LIFO / HIFO / MinTax):** Matches Webull's default FIFO tax-lot accounting per account, with optional overrides if you change an account's setting in Webull.
- **Chronological Stock Splits:** Includes 1-click presets (NVDA 10:1, AVGO 10:1, TSLA 3:1, AMZN 20:1, GOOGL 20:1, WMT 3:1, etc.) plus custom forward/reverse splits. Pre-split sells remain pre-split; surviving open lots scale cleanly while preserving original acquisition dates.
- **Options Assignments & Exercises (IRS Pub 550):**
  - **Short Put Assigned:** Acquires shares on assignment date with adjusted cost basis = `Strike − Premium`.
  - **Short Call (Covered Call) Assigned:** Sells FIFO shares on assignment date with proceeds = `Strike + Premium`, preserving the underlying stock lot's ST/LT holding period.
  - **Long Call / Put Exercised:** Adjusts basis / proceeds automatically.
  - **1-Click Conversion:** Imported OCC option fills appear in **Ledger → Options** with a button to convert directly into a stock assignment lot.
- **Read-Only Webull Cloud MCP Sync:** Connects directly to Webull's official Cloud MCP server (`https://api.webull.com/mcp`) via OAuth 2.1 PKCE with **Non-Trading (Read-Only)** authorization — no tradable App Key/Secret needed. Automatically pulls accounts, live positions, live prices, and multi-year order history, deduplicates fills, and reconciles option assignments.
- **Local Disk Persistence:** Saves automatically to `data/ledger.json` (git-ignored) with full JSON backup/restore.

## Running Locally

```bash
cd ~/codespace/webull-tax-lot-tracker
npm install
npm run dev
```

Then open **http://localhost:5175** in your browser.

## Running Unit Tests

```bash
npm test
```

## Syncing Your Webull Accounts (Read-Only Cloud MCP)

This project syncs directly with **Webull Cloud MCP** (`https://api.webull.com/mcp`) using OAuth 2.1 PKCE—no manual CSV exports and no tradable App Key/Secret required.

### 1. First-Time Authorization & Full History Sync

```bash
npm run sync:webull -- --full
```

1. Open the printed Webull OAuth authorization URL in your browser.
2. Log in to Webull and set each account's permission to **Non-Trading** (read-only) before approving.
   - This restricts **only** this app's OAuth connection—your own manual trading in Webull Mobile/Desktop/Web is unaffected.
3. The script automatically receives the callback on `http://127.0.0.1:5179/callback`, verifies `Non-Trading (Read-Only OK)` via `get_account_authorization`, pulls all accounts, live positions, and multi-year order history, reconciles option assignments, and saves everything to `data/ledger.json`.

### 2. Incremental Sync After New Trades

```bash
npm run sync:webull
```

- Automatically refreshes your OAuth session (saved locally in git-ignored `data/.webull_mcp_oauth.json` with `chmod 600` permissions).
- Fetches recent orders (last 14 days onward), deduplicates against existing transactions, updates live prices, and reconciles open share counts against Webull.
- To re-run the browser consent screen (for example, to change account permissions or re-authorize after the 30-day refresh token expires):
  ```bash
  npm run sync:webull -- --login
  ```

### Security & Read-Only Safeguards

- **Server-side enforcement:** Selecting **Non-Trading** on Webull's consent screen blocks trading on Webull's servers for this OAuth token. Every sync logs the live `get_account_authorization` status per account.
- **Local tool allowlist:** `scripts/sync-webull.mjs` hard-codes a 4-tool read-only allowlist (`get_account_authorization`, `get_account_list`, `get_account_positions`, `get_order_history`) and blocks all other MCP tools.
- **Pre-history / ACAT lots:** For any open shares acquired before Webull's API order history window or transferred in via ACAT, add them once as **Transfer In** lots under **Ledger → Transactions** (they are preserved across future syncs).

> *Disclaimer: For personal tax-lot planning and estimation only — not formal tax advice. Always reconcile against your official Webull Consolidated Form 1099-B.*
