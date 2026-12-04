# Tax-Lot Tracker

A local, privacy-first multi-account tax-lot tracker and **Pre-Sell Tax Simulator** for tracking Short-Term vs Long-Term lots, splits, option assignments, and cross-account wash sales.

## Quick Start

```bash
cd ~/codespace/tax-lot-tracker
npm install
npm run sync:webull -- --full   # One-time read-only OAuth sync
npm run dev                     # Open http://localhost:5175
```

Click **Sync Webull** in the top bar (or run `npm run sync:webull`) anytime you place new trades.

## Commands

| Command | Description |
|---|---|
| `npm run dev` | Start the local app at `http://localhost:5175` |
| `npm run sync:webull` | Incremental read-only sync via Webull Cloud MCP |
| `npm run sync:webull -- --full` | Full historical sync from 2018 |
| `npm run sync:webull -- --login` | Re-run Webull OAuth consent in browser |
| `npm test` | Run unit tests |
| `npm run build` | Type-check and build production bundle |

## Documentation

- [Tax Rules & Features](docs/tax-rules-and-features.md) — Holding periods, Pre-Sell Tax Simulator, FIFO/LIFO/HIFO/MinTax, stock splits, and IRS Pub 550 option assignments.
- [Webull Cloud MCP Sync](docs/webull-mcp-sync.md) — Read-only OAuth 2.1 (`Non-Trading`) setup, incremental syncing, and security safeguards.

> *Disclaimer: For personal tax-lot planning and estimation only — not formal tax advice. Always reconcile against your official brokerage Consolidated Form 1099-B.*
