# Tax Rules & Features

Detailed breakdown of how **Tax-Lot Tracker** models holding periods, lot accounting, splits, options, and pre-sell tax planning.

## Multi-Account Lot Buckets (Short-Term vs Long-Term)

- Tracks exact shares in **Long-Term** (`> 1 year`, calendar-exact IRS rule including leap years) vs **Short-Term** (`≤ 1 year`) per ticker and per brokerage account.
- Highlights **60-day countdowns** for short-term lots approaching Long-Term eligibility.

## Pre-Sell Multi-Account Tax Simulator

Enter a ticker, share count, price, and planned sell date to:

- Compare selling from each account side-by-side.
- Compute the **optimal multi-account split** to minimize estimated taxes.
- Surface **"Wait & Save"** alerts when a lot is close to turning Long-Term.
- Detect **cross-account 61-day wash sales**, including IRA/Roth IRA wash-sale traps.

## Lot Accounting Methods

- Defaults to **FIFO** per account (matching brokerage default tax-lot accounting).
- Supports per-account overrides for **LIFO**, **HIFO**, and **MinTax** if configured differently at your broker.

## Chronological Stock Splits

- Includes 1-click presets (`NVDA 10:1`, `AVGO 10:1`, `TSLA 3:1`, `AMZN 20:1`, `GOOGL 20:1`, `WMT 3:1`, etc.) plus custom forward and reverse splits.
- Pre-split disposals remain pre-split; surviving open lots scale cleanly while preserving original acquisition dates and total cost basis.

## Options Assignments & Exercises (IRS Pub 550)

- **Short Put Assigned:** Acquires shares on assignment date with adjusted cost basis = `Strike − Premium`.
- **Short Call (Covered Call) Assigned:** Sells lots (per account method) on assignment date with proceeds = `Strike + Premium`, preserving the underlying stock lot's ST/LT holding period.
- **Long Call / Put Exercised:** Adjusts basis / proceeds automatically.
- **1-Click Conversion:** Imported OCC option fills appear in **Ledger → Options** with a button to convert directly into a stock assignment lot (and exact-match expired short option assignments are auto-reconciled during sync).

## Local Disk Persistence

- Automatically saves all accounts, transactions, splits, and price overrides locally to `data/ledger.json` (git-ignored).
