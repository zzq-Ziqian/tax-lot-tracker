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
- **Multi-File Webull CSV Import:** Drop multiple 90-day / 1-year Webull *Export Orders* CSVs at once per account — automatically filters `Filled` orders, separates stock vs OCC option fills, and deduplicates overlapping date ranges.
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

## How to Export 3–4 Years of History from Webull

1. **Webull Desktop:** `Account` → `Orders` widget → `☰` (top-right) → `Export Orders` → select date chunks (e.g., 90 days or 1 year at a time going back 3–4 years) → confirm email. Repeat for each Webull account.
2. **Webull Mobile:** `Account` → pick account → `History` → filter date range → tap the Export icon (top-right) → submit.
3. Drop all emailed `.csv` files for Account #1 into the **Import Webull CSV** tab at once (overlapping rows are automatically deduplicated), then repeat for Account #2, etc.
4. For any open shares bought *before* your earliest CSV export (or transferred in via ACAT), check your earliest **Monthly Account Statement PDF** (`Account` → `Documents` → `Statements`) and add them as **Transfer In** lots under **Ledger → Transactions**.
5. Apply any relevant historical splits under **Ledger → Stock Splits**, and record any assigned short puts or covered calls under **Ledger → Options**.

> *Disclaimer: For personal tax-lot planning and estimation only — not formal tax advice. Always reconcile against your official Webull Consolidated Form 1099-B.*
