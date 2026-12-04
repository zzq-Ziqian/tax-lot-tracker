import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEDGER_FILE = path.join(DATA_DIR, 'ledger.json');
const SYNC_SCRIPT = path.resolve(process.cwd(), 'scripts/sync-webull.mjs');

let syncInProgress = false;

function runWebullSyncScript(): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [SYNC_SCRIPT],
      { cwd: process.cwd(), timeout: 120_000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (stderr || stdout || err.message || 'Webull sync failed').trim();
          reject(new Error(msg));
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function fetchYahooQuote(symbol: string): Promise<number | null> {
  const clean = encodeURIComponent(symbol.trim().toUpperCase());
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${clean}?interval=1d&range=1d`;
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            previousClose?: number;
            chartPreviousClose?: number;
          };
        }>;
      };
    };
    const meta = json?.chart?.result?.[0]?.meta;
    const price =
      meta?.regularMarketPrice ?? meta?.previousClose ?? meta?.chartPreviousClose;
    return typeof price === 'number' && Number.isFinite(price) ? price : null;
  } catch {
    return null;
  }
}

export function localStoragePlugin(): Plugin {
  return {
    name: 'webull-tax-lot-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url) return next();
        const url = new URL(req.url, 'http://localhost');

        if (url.pathname === '/api/ledger') {
          if (req.method === 'GET') {
            ensureDataDir();
            if (!fs.existsSync(LEDGER_FILE)) {
              sendJson(res, 200, { exists: false, data: null });
              return;
            }
            try {
              const raw = fs.readFileSync(LEDGER_FILE, 'utf8');
              sendJson(res, 200, { exists: true, data: JSON.parse(raw) });
            } catch (err) {
              sendJson(res, 500, {
                error: err instanceof Error ? err.message : 'Failed to read ledger',
              });
            }
            return;
          }

          if (req.method === 'POST') {
            try {
              const body = await readBody(req);
              const parsed = JSON.parse(body);
              ensureDataDir();
              // Atomic write via temp file to prevent corruption
              const tmpFile = `${LEDGER_FILE}.tmp`;
              fs.writeFileSync(tmpFile, JSON.stringify(parsed, null, 2), 'utf8');
              fs.renameSync(tmpFile, LEDGER_FILE);
              sendJson(res, 200, { ok: true, path: LEDGER_FILE });
            } catch (err) {
              sendJson(res, 400, {
                error: err instanceof Error ? err.message : 'Failed to save ledger',
              });
            }
            return;
          }
        }

        if (url.pathname === '/api/sync-webull' && req.method === 'POST') {
          if (syncInProgress) {
            sendJson(res, 409, { error: 'A Webull sync is already running.' });
            return;
          }
          syncInProgress = true;
          try {
            const { stdout } = await runWebullSyncScript();
            const raw = fs.existsSync(LEDGER_FILE) ? fs.readFileSync(LEDGER_FILE, 'utf8') : null;
            const data = raw ? JSON.parse(raw) : null;
            const addedMatch = stdout.match(
              /Added this run -> Equity: (\d+), Options: (\d+), Auto-reconciled assignments: (\d+), Splits: (\d+)/,
            );
            const addedEquity = addedMatch ? Number(addedMatch[1]) : 0;
            const addedOptions = addedMatch ? Number(addedMatch[2]) : 0;
            const addedAssignments = addedMatch ? Number(addedMatch[3]) : 0;
            const readOnlyVerified =
              stdout.includes('Non-Trading (Read-Only OK)') && !stdout.includes(': Trading');
            sendJson(res, 200, {
              ok: true,
              data,
              addedEquity,
              addedOptions,
              addedAssignments,
              readOnlyVerified,
              syncedAt: new Date().toISOString(),
            });
          } catch (err) {
            sendJson(res, 500, {
              error: err instanceof Error ? err.message : 'Webull sync failed',
            });
          } finally {
            syncInProgress = false;
          }
          return;
        }

        if (url.pathname === '/api/quotes' && req.method === 'GET') {
          const rawSymbols = url.searchParams.get('symbols') ?? '';
          const symbols = Array.from(
            new Set(
              rawSymbols
                .split(',')
                .map((s) => s.trim().toUpperCase())
                .filter((s) => /^[A-Z0-9.\-^]{1,12}$/.test(s)),
            ),
          );
          const quotes: Record<string, number> = {};
          const failed: string[] = [];

          await Promise.all(
            symbols.map(async (sym) => {
              const price = await fetchYahooQuote(sym);
              if (price !== null) {
                quotes[sym] = Number(price.toFixed(4));
              } else {
                failed.push(sym);
              }
            }),
          );
          sendJson(res, 200, { quotes, failed, fetchedAt: new Date().toISOString() });
          return;
        }

        next();
      });
    },
  };
}
