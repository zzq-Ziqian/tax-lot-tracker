#!/usr/bin/env node
/**
 * Local Read-Only Webull Cloud MCP Sync Script (OAuth 2.1 PKCE)
 *
 * Security & Read-Only Guarantees:
 * - Connects to Webull's official Cloud MCP endpoint (https://api.webull.com/mcp)
 *   using OAuth 2.1 Authorization Code + PKCE (S256) — NO App Key or App Secret required.
 * - Requests ONLY read-only scopes: account:read order:read market:read instrument:read
 *   (omits order:write and instruction:all).
 * - Checks Webull's server-side `get_account_authorization` on every sync and reports
 *   whether each account is set to "Non-Trading" (read-only) vs "Trading".
 * - Enforces a strict local MCP tool allowlist (4 read-only tools only):
 *     get_account_authorization, get_account_list, get_account_positions, get_order_history
 * - Stores OAuth tokens strictly in gitignored data/.webull_mcp_oauth.json (chmod 0600)
 *   and never prints tokens to stdout/stderr.
 *
 * Usage:
 *   npm run sync:webull             # Incremental sync via Webull Cloud MCP (auto-refreshes token)
 *   npm run sync:webull -- --login  # Re-run browser OAuth consent (e.g. to switch to Non-Trading)
 *   npm run sync:webull -- --full   # Full historical sync from 2018
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEDGER_FILE = path.join(DATA_DIR, 'ledger.json');
const OAUTH_FILE = path.join(DATA_DIR, '.webull_mcp_oauth.json');

const MCP_ENDPOINT = 'https://api.webull.com/mcp';
const AUTH_ENDPOINT = 'https://passport.webull.com/oauth2/ai-mcp-new/login';
const TOKEN_ENDPOINT = 'https://u1suserauth.webullfintech.com/api/userauth/oauth/token/token';
const REG_ENDPOINT = 'https://u1suserauth.webullfintech.com/api/userauth/oauth/client/register';
const REDIRECT_URI = 'http://127.0.0.1:5179/callback';
const READ_ONLY_SCOPE = 'account:read order:read market:read instrument:read';

// Strict local allowlist — blocks any trade instruction or write tool
const ALLOWED_MCP_TOOLS = new Set([
  'get_account_authorization',
  'get_account_list',
  'get_account_positions',
  'get_order_history',
]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const args = { full: false, login: false, startYear: 2018 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--full') args.full = true;
    else if (argv[i] === '--login') args.login = true;
    else if (argv[i] === '--start-year' && argv[i + 1]) args.startYear = Number(argv[++i]) || 2018;
  }
  return args;
}

function loadOAuthSession() {
  if (!fs.existsSync(OAUTH_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(OAUTH_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function saveOAuthSession(session) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${OAUTH_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(session, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, OAUTH_FILE);
}

async function getOrRegisterClientId() {
  const existing = loadOAuthSession();
  if (existing?.clientId) return existing.clientId;

  const res = await fetch(REG_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'webull-tax-lot-tracker',
      redirect_uris: [REDIRECT_URI],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });
  const json = await res.json();
  if (res.status !== 200 || !json?.client_id) {
    throw new Error(`OAuth client registration failed (HTTP ${res.status})`);
  }
  return json.client_id;
}

async function runBrowserOAuthLogin() {
  const clientId = await getOrRegisterClientId();
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');

  const authUrl = new URL(AUTH_ENDPOINT);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.set('scope', READ_ONLY_SCOPE);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('state', state);

  return new Promise((resolve, reject) => {
    let timeoutId = null;
    const finish = (fn, val) => {
      if (timeoutId) clearTimeout(timeoutId);
      server.close();
      fn(val);
    };

    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1:5179');
        if (url.pathname !== '/callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const errParam = url.searchParams.get('error');
        if (errParam) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<h2>Authorization Declined</h2><p>${errParam}</p>`);
          finish(reject, new Error(`OAuth declined: ${errParam}`));
          return;
        }
        const code = url.searchParams.get('code');
        const returnedState = url.searchParams.get('state');
        if (!code || returnedState !== state) {
          res.writeHead(400);
          res.end('Invalid OAuth callback state.');
          return;
        }

        const form = new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: clientId,
          code,
          redirect_uri: REDIRECT_URI,
          code_verifier: codeVerifier,
        });
        const tokRes = await fetch(TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
        });
        const tok = await tokRes.json();
        if (tokRes.status !== 200 || !tok?.access_token) {
          res.writeHead(500);
          res.end('Token exchange failed.');
          finish(reject, new Error(`Token exchange failed (HTTP ${tokRes.status})`));
          return;
        }

        const nowSec = Math.floor(Date.now() / 1000);
        const session = {
          clientId,
          redirectUri: REDIRECT_URI,
          accessToken: tok.access_token,
          refreshToken: tok.refresh_token || '',
          tokenType: tok.token_type || 'Bearer',
          scope: tok.scope || '',
          region: tok.region || 'us',
          expiresAt: nowSec + Number(tok.expires_in || 3600),
          refreshExpiresAt: nowSec + Number(tok.rt_expires_in || 30 * 86400),
          updatedAt: new Date().toISOString(),
        };
        saveOAuthSession(session);

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<!doctype html><html><body style="font-family:system-ui;max-width:520px;margin:48px auto">' +
            '<h2>Webull Cloud MCP Connected</h2>' +
            '<p>OAuth session saved locally. You can close this tab.</p></body></html>',
        );
        finish(resolve, session);
      } catch (e) {
        finish(reject, e);
      }
    });

    server.listen(5179, '127.0.0.1', () => {
      console.log('\n[webull-mcp] Open this URL in your browser and select Non-Trading (Read-Only):');
      console.log(`  ${authUrl.toString()}\n`);
    });

    timeoutId = setTimeout(() => {
      finish(reject, new Error('Timed out waiting for Webull OAuth browser authorization.'));
    }, 300_000);
    timeoutId.unref();
  });
}

async function refreshOAuthSession(session) {
  if (!session?.clientId || !session?.refreshToken) {
    throw new Error('No OAuth refresh token available. Run `npm run sync:webull -- --login`.');
  }
  const form = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: session.clientId,
    refresh_token: session.refreshToken,
  });
  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const tok = await res.json();
  if (res.status !== 200 || !tok?.access_token) {
    throw new Error(`OAuth token refresh failed (HTTP ${res.status}). Run \`npm run sync:webull -- --login\`.`);
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const updated = {
    ...session,
    accessToken: tok.access_token,
    refreshToken: tok.refresh_token || session.refreshToken,
    scope: tok.scope || session.scope || '',
    expiresAt: nowSec + Number(tok.expires_in || 3600),
    refreshExpiresAt: nowSec + Number(tok.rt_expires_in || 30 * 86400),
    updatedAt: new Date().toISOString(),
  };
  saveOAuthSession(updated);
  return updated;
}

async function ensureSession(forceLogin = false) {
  const existing = loadOAuthSession();
  const nowSec = Math.floor(Date.now() / 1000);
  if (!forceLogin && existing?.accessToken) {
    if (existing.expiresAt && nowSec < existing.expiresAt - 60) {
      return existing;
    }
    if (existing.refreshToken && (!existing.refreshExpiresAt || nowSec < existing.refreshExpiresAt - 60)) {
      console.log('[webull-mcp] Refreshing OAuth access token...');
      return await refreshOAuthSession(existing);
    }
  }
  return await runBrowserOAuthLogin();
}

let rpcSeq = 1;

async function mcpCallReadOnly(sessionRef, toolName, args = {}) {
  if (!ALLOWED_MCP_TOOLS.has(toolName)) {
    throw new Error(`Blocked by read-only policy: MCP tool "${toolName}" is not in the allowlist.`);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt > 0) await sleep(2000 * attempt);
    const res = await fetch(MCP_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${sessionRef.current.accessToken}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: rpcSeq++,
        method: 'tools/call',
        params: { name: toolName, arguments: args },
      }),
    });

    if (res.status === 401 && attempt === 0 && sessionRef.current.refreshToken) {
      sessionRef.current = await refreshOAuthSession(sessionRef.current);
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      console.error(`[webull-mcp] HTTP ${res.status} on ${toolName} (retry ${attempt + 1}/4)...`);
      continue;
    }

    const ct = res.headers.get('content-type') || '';
    const text = await res.text();
    let parsed = null;
    if (ct.includes('text/event-stream')) {
      for (const line of text.split('\n').filter((l) => l.startsWith('data:'))) {
        try { parsed = JSON.parse(line.slice(5).trim()); } catch {}
      }
    } else {
      try { parsed = JSON.parse(text); } catch {}
    }

    if (parsed?.error) {
      throw new Error(`MCP error on ${toolName}: ${parsed.error.message || JSON.stringify(parsed.error)}`);
    }

    const contentText = parsed?.result?.content?.map((c) => c.text).join('\n') || '';
    if (parsed?.result?.isError) {
      if (contentText.includes('TOO_MANY_REQUESTS') || contentText.includes('429')) {
        console.error(`[webull-mcp] Rate limited on ${toolName} (retry ${attempt + 1}/4)...`);
        continue;
      }
      throw new Error(`MCP tool ${toolName} returned error: ${contentText.slice(0, 250)}`);
    }

    try {
      return JSON.parse(contentText);
    } catch {
      return contentText;
    }
  }
  throw new Error(`Webull Cloud MCP call failed after retries: ${toolName}`);
}

function buildHalfYearDateRanges(startDate, endDate) {
  const ranges = [];
  let cur = new Date(startDate.getTime());
  while (cur < endDate) {
    let next = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 6, 1));
    if (next <= cur) next = new Date(cur.getTime() + 180 * 86_400_000);
    if (next > endDate) next = endDate;
    ranges.push([cur.toISOString().slice(0, 10), next.toISOString().slice(0, 10)]);
    cur = next;
  }
  return ranges;
}

async function fetchLiveSnapshot(startDate, forceLogin = false) {
  const sessionRef = { current: await ensureSession(forceLogin) };

  // Check server-side authorization category for each account
  const authInfo = await mcpCallReadOnly(sessionRef, 'get_account_authorization', {});
  const authAccounts = Array.isArray(authInfo?.accounts) ? authInfo.accounts : [];
  console.log('[webull-mcp] Server-side account authorizations:');
  for (const a of authAccounts) {
    const masked = a.accountNumber ? `****${String(a.accountNumber).slice(-4)}` : a.accountId;
    const isReadOnly = a.authorizationCategory === 'Non-Trading';
    console.log(`  - ${masked}: ${a.authorizationCategory} ${isReadOnly ? '(Read-Only OK)' : '(Note: set to Non-Trading in Webull to disable trade instructions)'}`);
  }

  await sleep(1200);
  const accRaw = await mcpCallReadOnly(sessionRef, 'get_account_list', {});
  const accounts = Array.isArray(accRaw) ? accRaw : accRaw?.data || accRaw?.accounts || [];

  const positionsByAccount = {};
  const ordersByAccount = {};
  const now = new Date();
  const ranges = buildHalfYearDateRanges(startDate, now);

  for (const acc of accounts) {
    const id = acc.account_id;
    if (!id) continue;
    console.log(`[webull-mcp] Syncing ${acc.account_label || acc.account_type}...`);
    await sleep(1300);
    const posRaw = await mcpCallReadOnly(sessionRef, 'get_account_positions', { account_id: id });
    positionsByAccount[id] = Array.isArray(posRaw) ? posRaw : posRaw?.data || posRaw?.positions || [];

    const allOrders = [];
    const seen = new Set();

    for (const [start_date, end_date] of ranges) {
      let lastClientOrderId = null;
      let page = 0;
      while (page < 50) {
        page++;
        await sleep(1300);
        const args = { account_id: id, start_date, end_date, page_size: '100' };
        if (lastClientOrderId) args.last_client_order_id = lastClientOrderId;
        const ordRaw = await mcpCallReadOnly(sessionRef, 'get_order_history', args);
        const batch = Array.isArray(ordRaw) ? ordRaw : Array.isArray(ordRaw?.data) ? ordRaw.data : [];
        let added = 0;
        for (const item of batch) {
          const key = item.combo_order_id || item.client_order_id || JSON.stringify(item);
          if (!seen.has(key)) {
            seen.add(key);
            allOrders.push(item);
            added++;
          }
        }
        if (batch.length < 100 || added === 0) break;
        const last = batch[batch.length - 1];
        const nextCursor = last?.client_order_id || null;
        if (!nextCursor || nextCursor === lastClientOrderId) break;
        lastClientOrderId = nextCursor;
      }
    }

    ordersByAccount[id] = allOrders;
    console.log(`[webull-mcp]   Positions: ${positionsByAccount[id].length}, Orders fetched: ${allOrders.length}`);
  }

  return { fetchedAt: now.toISOString(), accounts, positionsByAccount, ordersByAccount };
}

function mapAccountType(wbAcc) {
  const raw = `${wbAcc.account_type || ''} ${wbAcc.account_class || ''} ${wbAcc.account_label || ''}`.toUpperCase();
  if (raw.includes('ROTH')) return 'roth_ira';
  if (raw.includes('IRA')) return 'ira';
  return 'taxable';
}

function buildOccSymbol(underlying, expiryISO, right, strike) {
  const [yyyy, mm, dd] = expiryISO.split('-');
  const yy = yyyy.slice(-2);
  const cp = right === 'CALL' ? 'C' : 'P';
  const strikeStr = String(Math.round(Number(strike) * 1000)).padStart(8, '0');
  return `${underlying.toUpperCase()}${yy}${mm}${dd}${cp}${strikeStr}`;
}

function sumOrderFees(order) {
  let total = 0;
  if (Array.isArray(order.fees)) {
    for (const f of order.fees) {
      const val = Number(f.actual_value ?? f.receivable_value ?? f.amount ?? 0);
      if (Number.isFinite(val)) total += Math.abs(val);
    }
  }
  if (order.commission && typeof order.commission === 'object') {
    const cVal = Number(order.commission.actual_value ?? order.commission.amount ?? 0);
    if (Number.isFinite(cVal)) total += Math.abs(cVal);
  }
  return Number(total.toFixed(4));
}

function buildDedupeKey(accountId, symbol, type, date, timestamp, quantity, price, orderId) {
  if (orderId && orderId.trim()) {
    return `${accountId}|OID:${orderId.trim()}|${symbol}|${type}|${quantity.toFixed(6)}|${price.toFixed(4)}`;
  }
  return `${accountId}|${symbol}|${type}|${date}|${timestamp}|${quantity.toFixed(6)}|${price.toFixed(4)}`;
}

const KNOWN_CORPORATE_SPLITS = [
  { id: 'split_ffie_2024_08_19', symbol: 'FFIE', date: '2024-08-19', numerator: 1, denominator: 40, notes: 'FFIE 1-for-40 reverse stock split (auto-detected)' },
  { id: 'split_nvda_2024_06_10', symbol: 'NVDA', date: '2024-06-10', numerator: 10, denominator: 1, notes: 'NVDA 10-for-1 stock split (auto-detected)' },
  { id: 'split_avgo_2024_07_15', symbol: 'AVGO', date: '2024-07-15', numerator: 10, denominator: 1, notes: 'AVGO 10-for-1 stock split (auto-detected)' },
  { id: 'split_cmg_2024_06_26', symbol: 'CMG', date: '2024-06-26', numerator: 50, denominator: 1, notes: 'CMG 50-for-1 stock split (auto-detected)' },
  { id: 'split_wmt_2024_02_26', symbol: 'WMT', date: '2024-02-26', numerator: 3, denominator: 1, notes: 'WMT 3-for-1 stock split (auto-detected)' },
  { id: 'split_smci_2024_10_01', symbol: 'SMCI', date: '2024-10-01', numerator: 10, denominator: 1, notes: 'SMCI 10-for-1 stock split (auto-detected)' },
  { id: 'split_panw_2024_12_16', symbol: 'PANW', date: '2024-12-16', numerator: 2, denominator: 1, notes: 'PANW 2-for-1 stock split (auto-detected)' },
];

function inferExactOptionAssignments({ accountId, symbol, equityTxs, unlinkedOptionTxs, liveQty, liveCost, todayISO }) {
  const candidates = unlinkedOptionTxs.filter(
    (o) => o.optionSide === 'SELL' && o.optionDetails && o.optionDetails.expiry <= todayISO,
  );
  if (candidates.length === 0 || candidates.length > 14) return [];

  const currentNet = equityTxs.reduce((s, t) => {
    if (t.type === 'BUY' || t.type === 'PUT_ASSIGNED' || t.type === 'CALL_EXERCISED' || t.type === 'TRANSFER_IN') return s + t.quantity;
    if (t.type === 'SELL' || t.type === 'CALL_ASSIGNED' || t.type === 'PUT_EXERCISED') return s - t.quantity;
    return s;
  }, 0);

  if (Math.abs(currentNet - liveQty) < 1e-6) return [];

  const matches = [];
  const N = candidates.length;
  for (let mask = 1; mask < 1 << N; mask++) {
    let delta = 0;
    for (let i = 0; i < N; i++) {
      if (mask & (1 << i)) {
        const opt = candidates[i];
        delta += opt.optionDetails.right === 'PUT' ? opt.quantity * 100 : -opt.quantity * 100;
      }
    }
    if (Math.abs(currentNet + delta - liveQty) > 1e-6) continue;

    const events = equityTxs.map((t) => ({
      date: t.date,
      ts: t.timestamp || `${t.date}T00:00:00Z`,
      isBuy: t.type === 'BUY' || t.type === 'PUT_ASSIGNED' || t.type === 'CALL_EXERCISED' || t.type === 'TRANSFER_IN',
      qty: t.quantity,
      price:
        t.type === 'PUT_ASSIGNED'
          ? t.price - (t.optionPremium || 0)
          : t.type === 'CALL_EXERCISED'
            ? t.price + (t.optionPremium || 0)
            : t.price,
    }));

    for (let i = 0; i < N; i++) {
      if (mask & (1 << i)) {
        const opt = candidates[i];
        const isPut = opt.optionDetails.right === 'PUT';
        events.push({
          date: opt.optionDetails.expiry,
          ts: `${opt.optionDetails.expiry}T23:59:59Z`,
          isBuy: isPut,
          qty: opt.quantity * 100,
          price: isPut ? opt.optionDetails.strike - opt.price : opt.optionDetails.strike + opt.price,
        });
      }
    }

    events.sort((a, b) => a.date.localeCompare(b.date) || a.ts.localeCompare(b.ts));
    let avgQty = 0;
    let avgCost = 0;
    let valid = true;
    for (const ev of events) {
      if (ev.isBuy) {
        avgCost += ev.qty * ev.price;
        avgQty += ev.qty;
      } else {
        if (avgQty < ev.qty - 1e-6) {
          valid = false;
          break;
        }
        const unit = avgCost / avgQty;
        avgCost -= ev.qty * unit;
        avgQty -= ev.qty;
      }
    }
    if (!valid) continue;
    const costDiff = Math.abs(avgCost - liveCost);
    if (costDiff <= 0.05) {
      matches.push({ mask, costDiff });
    }
  }

  if (matches.length !== 1) return [];

  const { mask } = matches[0];
  const inferred = [];
  for (let i = 0; i < N; i++) {
    if (!(mask & (1 << i))) continue;
    const opt = candidates[i];
    const isPut = opt.optionDetails.right === 'PUT';
    const txType = isPut ? 'PUT_ASSIGNED' : 'CALL_ASSIGNED';
    const shares = opt.quantity * 100;
    const date = opt.optionDetails.expiry;
    const timestamp = `${date}T20:00:00Z`;
    const dedupeKey = buildDedupeKey(accountId, symbol, txType, date, timestamp, shares, opt.optionDetails.strike, `ASSIGN_${opt.orderId || opt.id}`);
    inferred.push({
      id: `wb_assign_${opt.orderId || opt.id}`,
      accountId,
      date,
      timestamp,
      symbol,
      type: txType,
      quantity: shares,
      price: opt.optionDetails.strike,
      optionPremium: opt.price,
      optionSymbol: opt.optionSymbol,
      fees: 0,
      orderId: opt.orderId ? `ASSIGN_${opt.orderId}` : undefined,
      dedupeKey,
      source: 'option_converted',
      linkedOptionTxId: opt.id,
      notes: `Auto-reconciled ${isPut ? 'short put' : 'covered call'} assignment from ${opt.optionSymbol} (matched live Webull qty & cost basis to $0.00)`,
    });
  }
  return inferred;
}

function mergeSnapshotIntoLedger(snapshot, existingLedger) {
  const baseLedger =
    existingLedger && !existingLedger.isSampleData
      ? JSON.parse(JSON.stringify(existingLedger))
      : {
          version: 1,
          accounts: [],
          transactions: [],
          splits: [],
          priceOverrides: {},
          taxRates: existingLedger?.taxRates || { shortTermRate: 0.32, longTermRate: 0.15 },
          isSampleData: false,
        };

  baseLedger.isSampleData = false;

  const accountsById = new Map(baseLedger.accounts.map((a) => [a.id, a]));
  const wbIdToLedgerAccountId = new Map();

  for (const wbAcc of snapshot.accounts) {
    const ledgerId = `wb_${wbAcc.account_id}`;
    wbIdToLedgerAccountId.set(wbAcc.account_id, ledgerId);
    const last4 = wbAcc.account_number ? String(wbAcc.account_number).slice(-4) : '';
    const defaultName = `Webull ${wbAcc.account_label || wbAcc.account_type || 'Account'}${last4 ? ` (···${last4})` : ''}`;
    if (!accountsById.has(ledgerId)) {
      const acct = {
        id: ledgerId,
        name: defaultName,
        broker: 'Webull',
        accountType: mapAccountType(wbAcc),
        lotMethod: 'FIFO',
        notes: `Synced via Webull Cloud MCP (${wbAcc.account_class || wbAcc.account_type || 'UNKNOWN'})`,
      };
      baseLedger.accounts.push(acct);
      accountsById.set(ledgerId, acct);
    }
  }

  const existingKeys = new Set();
  for (const tx of baseLedger.transactions) {
    if (tx.dedupeKey) existingKeys.add(tx.dedupeKey);
    existingKeys.add(
      buildDedupeKey(
        tx.accountId,
        tx.type === 'OPTION_TRADE' && tx.optionSymbol ? tx.optionSymbol : tx.symbol.toUpperCase(),
        tx.type,
        tx.date,
        tx.timestamp || `${tx.date}T00:00:00Z`,
        tx.quantity,
        tx.price,
        tx.orderId,
      ),
    );
  }

  let addedEquity = 0;
  let addedOptions = 0;

  for (const wbAcc of snapshot.accounts) {
    const accountId = wbIdToLedgerAccountId.get(wbAcc.account_id);
    const rawOrders = snapshot.ordersByAccount[wbAcc.account_id] || [];

    for (const wrapper of rawOrders) {
      const subOrders = Array.isArray(wrapper.orders) ? wrapper.orders : [wrapper];
      for (const o of subOrders) {
        const filledQty = Number(o.filled_quantity || 0);
        const filledPrice = Number(o.filled_price || 0);
        if (o.status !== 'FILLED' && !(filledQty > 0)) continue;
        if (!Number.isFinite(filledQty) || filledQty <= 0 || !Number.isFinite(filledPrice)) continue;

        const timestamp = o.filled_time_at || o.place_time_at || new Date().toISOString();
        const date = timestamp.slice(0, 10);
        const orderId = String(o.order_id || o.client_order_id || wrapper.combo_order_id || '').trim();
        const fees = sumOrderFees(o);
        const side = String(o.side || '').toUpperCase();

        if (o.instrument_type === 'OPTION') {
          const leg = Array.isArray(o.legs) && o.legs.length > 0 ? o.legs[0] : null;
          if (!leg) continue;
          const underlying = String(leg.symbol || o.symbol || '').toUpperCase();
          const expiry = leg.option_expire_date;
          const right = String(leg.option_type || '').toUpperCase() === 'CALL' ? 'CALL' : 'PUT';
          const strike = Number(leg.strike_price || 0);
          const occSymbol = buildOccSymbol(underlying, expiry, right, strike);
          const optionSide = side === 'SELL' ? 'SELL' : 'BUY';
          const dedupeKey = buildDedupeKey(accountId, occSymbol, 'OPTION_TRADE', date, timestamp, filledQty, filledPrice, orderId);
          if (existingKeys.has(dedupeKey)) continue;
          existingKeys.add(dedupeKey);

          baseLedger.transactions.push({
            id: `wb_opt_${orderId || crypto.randomUUID()}`,
            accountId,
            date,
            timestamp,
            symbol: underlying,
            type: 'OPTION_TRADE',
            quantity: filledQty,
            price: filledPrice,
            optionSide,
            optionDetails: { occSymbol, underlying, expiry, right, strike },
            optionSymbol: occSymbol,
            fees,
            orderId: orderId || undefined,
            dedupeKey,
            source: 'webull_api',
            notes: `Webull Cloud MCP (${o.position_intent || optionSide})`,
          });
          addedOptions++;
        } else if (o.instrument_type === 'EQUITY') {
          const symbol = String(o.symbol || '').toUpperCase();
          const txType = side === 'SELL' ? 'SELL' : 'BUY';
          const dedupeKey = buildDedupeKey(accountId, symbol, txType, date, timestamp, filledQty, filledPrice, orderId);
          if (existingKeys.has(dedupeKey)) continue;
          existingKeys.add(dedupeKey);

          baseLedger.transactions.push({
            id: `wb_eq_${orderId || crypto.randomUUID()}`,
            accountId,
            date,
            timestamp,
            symbol,
            type: txType,
            quantity: filledQty,
            price: filledPrice,
            fees,
            orderId: orderId || undefined,
            dedupeKey,
            source: 'webull_api',
            notes: `Webull Cloud MCP (${o.order_type || 'ORDER'})`,
          });
          addedEquity++;
        }
      }
    }
  }

  const existingSplitKeys = new Set(baseLedger.splits.map((s) => `${s.symbol.toUpperCase()}|${s.date}`));
  let addedSplits = 0;
  for (const ks of KNOWN_CORPORATE_SPLITS) {
    const hasPreSplitTx = baseLedger.transactions.some(
      (t) => t.type !== 'OPTION_TRADE' && t.symbol.toUpperCase() === ks.symbol && t.date < ks.date,
    );
    if (hasPreSplitTx && !existingSplitKeys.has(`${ks.symbol}|${ks.date}`)) {
      baseLedger.splits.push({ ...ks });
      existingSplitKeys.add(`${ks.symbol}|${ks.date}`);
      addedSplits++;
    }
  }

  const todayISO = new Date().toISOString().slice(0, 10);
  const linkedOptionIds = new Set(baseLedger.transactions.map((t) => t.linkedOptionTxId).filter(Boolean));
  let addedAssignments = 0;
  const reconciliation = [];

  for (const wbAcc of snapshot.accounts) {
    const accountId = wbIdToLedgerAccountId.get(wbAcc.account_id);
    const livePositions = (snapshot.positionsByAccount[wbAcc.account_id] || []).filter((p) => p.instrument_type === 'EQUITY');

    for (const pos of livePositions) {
      const symbol = String(pos.symbol || '').toUpperCase();
      const liveQty = Number(pos.quantity || 0);
      const liveCost = Number(pos.cost || 0);
      const lastPrice = Number(pos.last_price || 0);
      if (Number.isFinite(lastPrice) && lastPrice > 0) {
        baseLedger.priceOverrides[symbol] = lastPrice;
      }

      const eqTxs = baseLedger.transactions.filter(
        (t) => t.accountId === accountId && t.symbol.toUpperCase() === symbol && t.type !== 'OPTION_TRADE',
      );
      const unlinkedOpts = baseLedger.transactions.filter(
        (t) =>
          t.accountId === accountId &&
          t.symbol.toUpperCase() === symbol &&
          t.type === 'OPTION_TRADE' &&
          !linkedOptionIds.has(t.id),
      );

      const inferred = inferExactOptionAssignments({
        accountId,
        symbol,
        equityTxs: eqTxs,
        unlinkedOptionTxs: unlinkedOpts,
        liveQty,
        liveCost,
        todayISO,
      });

      for (const tx of inferred) {
        if (!existingKeys.has(tx.dedupeKey)) {
          existingKeys.add(tx.dedupeKey);
          linkedOptionIds.add(tx.linkedOptionTxId);
          baseLedger.transactions.push(tx);
          addedAssignments++;
        }
      }

      const updatedEqTxs = baseLedger.transactions.filter(
        (t) => t.accountId === accountId && t.symbol.toUpperCase() === symbol && t.type !== 'OPTION_TRADE',
      );
      const ledgerQty = updatedEqTxs.reduce((s, t) => {
        if (t.type === 'BUY' || t.type === 'PUT_ASSIGNED' || t.type === 'CALL_EXERCISED' || t.type === 'TRANSFER_IN') return s + t.quantity;
        if (t.type === 'SELL' || t.type === 'CALL_ASSIGNED' || t.type === 'PUT_EXERCISED') return s - t.quantity;
        return s;
      }, 0);

      reconciliation.push({
        account: accountsById.get(accountId)?.name || accountId,
        symbol,
        ledgerQty,
        liveQty,
        liveCost,
        match: Math.abs(ledgerQty - liveQty) < 1e-6,
      });
    }
  }

  baseLedger.transactions.sort((a, b) => a.date.localeCompare(b.date) || (a.timestamp || '').localeCompare(b.timestamp || ''));

  return {
    ledger: baseLedger,
    stats: { addedEquity, addedOptions, addedSplits, addedAssignments },
    reconciliation,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const existingLedger = fs.existsSync(LEDGER_FILE) ? JSON.parse(fs.readFileSync(LEDGER_FILE, 'utf8')) : null;

  let startDate = new Date(Date.UTC(args.startYear, 0, 1, 0, 0, 0));
  if (!args.full && existingLedger && !existingLedger.isSampleData) {
    const apiDates = existingLedger.transactions
      .filter((t) => t.source === 'webull_api')
      .map((t) => t.date)
      .sort();
    if (apiDates.length > 0) {
      const latest = new Date(`${apiDates[apiDates.length - 1]}T00:00:00Z`);
      startDate = new Date(latest.getTime() - 14 * 86_400_000);
      console.log(`[webull-mcp] Incremental sync from ${startDate.toISOString().slice(0, 10)} (pass --full for full history).`);
    }
  }

  const snapshot = await fetchLiveSnapshot(startDate, args.login);
  const { ledger, stats, reconciliation } = mergeSnapshotIntoLedger(snapshot, existingLedger);

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${LEDGER_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(ledger, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, LEDGER_FILE);

  console.log('\n=== Webull Cloud MCP Sync Complete ===');
  console.log(`Saved to: ${LEDGER_FILE}`);
  console.log(`Accounts: ${ledger.accounts.length} | Total transactions: ${ledger.transactions.length} | Splits: ${ledger.splits.length}`);
  console.log(`Added this run -> Equity: ${stats.addedEquity}, Options: ${stats.addedOptions}, Auto-reconciled assignments: ${stats.addedAssignments}, Splits: ${stats.addedSplits}`);
  console.log('\nLive Equity Position Reconciliation:');
  for (const r of reconciliation) {
    console.log(`  ${r.account.padEnd(32)} ${r.symbol.padEnd(6)} ledger=${String(r.ledgerQty).padStart(7)}  webull=${String(r.liveQty).padStart(7)}  ${r.match ? 'EXACT MATCH' : `DIFF (${r.liveQty - r.ledgerQty})`}`);
  }
}

main().catch((err) => {
  console.error('[webull-mcp] Error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
