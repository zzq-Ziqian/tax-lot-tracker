# Syncing Webull Accounts (Read-Only Cloud MCP)

**Tax-Lot Tracker** syncs directly with **Webull Cloud MCP** (`https://api.webull.com/mcp`) using OAuth 2.1 PKCE—no manual CSV exports and no tradable App Key/Secret required.

## 1. First-Time Authorization & Full History Sync

```bash
npm run sync:webull -- --full
```

1. Open the printed Webull OAuth authorization URL in your browser.
2. Log in to Webull and set each account's permission to **Non-Trading** (read-only) before approving.
   - This restricts **only** this app's OAuth connection—your own manual trading in Webull Mobile/Desktop/Web is unaffected.
3. The script receives the callback on `http://127.0.0.1:5179/callback`, verifies `Non-Trading (Read-Only OK)` via `get_account_authorization`, pulls all accounts, live positions, live prices, and multi-year order history, auto-reconciles exact-match option assignments, and writes `data/ledger.json`.

## 2. Incremental Sync After New Trades

Click **Sync Webull** in the app's top bar, or run:

```bash
npm run sync:webull
```

- Automatically refreshes your OAuth session (stored locally in git-ignored `data/.webull_mcp_oauth.json` with `chmod 600` permissions).
- Fetches recent orders (last 14 days onward), deduplicates against existing transactions, updates live prices, and reconciles open share counts against Webull.
- To re-run the browser consent screen (for example, to update account permissions or re-authorize after the 30-day refresh token expires):

```bash
npm run sync:webull -- --login
```

## Security & Read-Only Safeguards

- **Server-side enforcement:** Selecting **Non-Trading** on Webull's consent screen blocks trading on Webull's servers for this OAuth token. Every sync logs the live `get_account_authorization` status per account.
- **Local tool allowlist:** `scripts/sync-webull.mjs` hard-codes a 4-tool read-only allowlist (`get_account_authorization`, `get_account_list`, `get_account_positions`, `get_order_history`) and blocks all other MCP tools.
- **Pre-history / ACAT lots:** For any open shares acquired before Webull's API order history window or transferred in via ACAT, add them once as **Transfer In** lots under **Ledger → Transactions** (they are preserved across future syncs).
