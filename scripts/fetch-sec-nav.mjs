#!/usr/bin/env node
/**
 * Fetch latest Thai Mutual Fund NAVs from SEC Thailand Open API
 * and write them to nav-latest.json for Pro Wealth Tracker PWA.
 *
 * Required environment variables (GitHub Secrets):
 *   - SEC_FACTSHEET_KEY   (Subscription key for Fund Factsheet API)
 *   - SEC_DAILY_INFO_KEY  (Subscription key for Fund Daily Info API)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const WATCHLIST_PATH = path.join(ROOT_DIR, 'nav-watchlist.json');
const OUTPUT_PATH = path.join(ROOT_DIR, 'nav-latest.json');

const SEC_FACTSHEET_KEY = (process.env.SEC_FACTSHEET_KEY || '').trim();
const SEC_DAILY_INFO_KEY = (process.env.SEC_DAILY_INFO_KEY || '').trim();

const MAX_LOOKBACK_DAYS = 10;
const REQUEST_DELAY_MS = 180;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizeCode(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/[^A-Z0-9ก-๙]/g, '');
}

function getBangkokDateString(daysAgo = 0) {
  const now = new Date();
  // Shift to UTC+7 (Asia/Bangkok)
  const bkkMs = now.getTime() + 7 * 60 * 60 * 1000 - daysAgo * 24 * 60 * 60 * 1000;
  const d = new Date(bkkMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return { dateStr: `${yyyy}-${mm}-${dd}`, dayOfWeek: d.getUTCDay() };
}

async function fetchSecJson(url, apiKey, options = {}, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Ocp-Apim-Subscription-Key': apiKey,
        'Cache-Control': 'no-cache',
        ...(options.headers || {}),
      },
    });

    if (res.status === 204 || res.status === 404) {
      return null;
    }

    if (res.status === 429 || res.status >= 500) {
      const waitMs = attempt * 1500;
      console.warn(`[WARN] HTTP ${res.status} for ${url} (attempt ${attempt}/${retries}), retrying in ${waitMs}ms...`);
      await sleep(waitMs);
      continue;
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`SEC API HTTP ${res.status} for ${url}: ${body.slice(0, 200)}`);
    }

    const text = await res.text();
    if (!text.trim()) return null;
    return JSON.parse(text);
  }
  return null;
}

async function loadAllSecFunds() {
  console.log('Fetching AMC list from SEC Fund Factsheet API...');
  const amcs = await fetchSecJson('https://api.sec.or.th/FundFactsheet/fund/amc', SEC_FACTSHEET_KEY);
  if (!Array.isArray(amcs)) {
    throw new Error('Unexpected response from SEC AMC endpoint');
  }

  console.log(`Found ${amcs.length} AMCs. Fetching fund catalog...`);
  const allFunds = [];

  for (const amc of amcs) {
    if (!amc?.unique_id) continue;
    try {
      const funds = await fetchSecJson(
        `https://api.sec.or.th/FundFactsheet/fund/amc/${encodeURIComponent(amc.unique_id)}`,
        SEC_FACTSHEET_KEY
      );
      if (Array.isArray(funds)) {
        for (const f of funds) {
          if (f?.proj_id && f?.proj_abbr_name) {
            allFunds.push({
              proj_id: String(f.proj_id).trim(),
              proj_abbr_name: String(f.proj_abbr_name).trim(),
              proj_name_th: f.proj_name_th || '',
              proj_name_en: f.proj_name_en || '',
              fund_status: f.fund_status || '',
              unique_id: amc.unique_id,
            });
          }
        }
      }
    } catch (err) {
      console.warn(`[WARN] Failed to load funds for AMC ${amc.unique_id}: ${err.message}`);
    }
    await sleep(REQUEST_DELAY_MS);
  }

  console.log(`Loaded ${allFunds.length} total funds from SEC.`);
  return allFunds;
}

function findMatchingFund(symbol, allFunds) {
  const upper = symbol.trim().toUpperCase();
  const norm = normalizeCode(upper);

  // Prefer active funds ('RG') first, then fallback to all statuses
  const activeFunds = allFunds.filter((f) => f.fund_status === 'RG');
  const pools = [activeFunds, allFunds];

  for (const pool of pools) {
    // 1. Exact proj_abbr_name match
    const exact = pool.find((f) => f.proj_abbr_name.toUpperCase() === upper);
    if (exact) return exact;

    // 2. Normalized exact match
    const normExact = pool.find((f) => normalizeCode(f.proj_abbr_name) === norm);
    if (normExact) return normExact;

    // 3. Share-class prefix match (e.g. "K-USXNDQ-A(A)" -> proj_abbr_name "K-USXNDQ")
    const prefixCandidates = pool.filter((f) => {
      const abbr = f.proj_abbr_name.toUpperCase();
      if (abbr.length < 3) return false;
      return (
        upper.startsWith(`${abbr}-`) ||
        upper.startsWith(`${abbr}(`) ||
        upper.startsWith(`${abbr} `) ||
        (norm.length > normalizeCode(abbr).length && norm.startsWith(normalizeCode(abbr)))
      );
    });
    if (prefixCandidates.length > 0) {
      prefixCandidates.sort((a, b) => b.proj_abbr_name.length - a.proj_abbr_name.length);
      return prefixCandidates[0];
    }
  }

  return null;
}

function normalizeDailyNavRows(payload, fallbackAbbr) {
  if (!payload) return [];
  const items = Array.isArray(payload) ? payload : [payload];
  const rows = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const navDate = item.nav_date || null;

    if (Array.isArray(item.amc_info) && item.amc_info.length > 0) {
      for (const cls of item.amc_info) {
        const val = Number(cls.last_val ?? item.last_val);
        if (Number.isFinite(val) && val > 0) {
          const classAbbr =
            cls.class_abbr_name && cls.class_abbr_name !== '-'
              ? String(cls.class_abbr_name).trim()
              : fallbackAbbr;
          rows.push({
            nav: val,
            navDate: cls.nav_date || navDate,
            classAbbrName: classAbbr,
          });
        }
      }
    }

    const topVal = Number(item.last_val);
    if (Number.isFinite(topVal) && topVal > 0) {
      const classAbbr =
        item.class_abbr_name && item.class_abbr_name !== '-'
          ? String(item.class_abbr_name).trim()
          : fallbackAbbr;
      rows.push({
        nav: topVal,
        navDate,
        classAbbrName: classAbbr,
      });
    }
  }

  return rows;
}

function pickBestNavRow(symbol, projAbbrName, rows) {
  if (!rows || rows.length === 0) return null;
  const upper = symbol.trim().toUpperCase();
  const norm = normalizeCode(upper);

  // 1. Exact class_abbr_name match
  const exact = rows.find((r) => r.classAbbrName.toUpperCase() === upper);
  if (exact) return exact;

  // 2. Normalized class_abbr_name match
  const normExact = rows.find((r) => normalizeCode(r.classAbbrName) === norm);
  if (normExact) return normExact;

  // 3. Partial suffix/class match (e.g. symbol "K-USXNDQ-A(A)" vs class "A(A)")
  const suffix = upper.startsWith(projAbbrName.toUpperCase())
    ? upper.slice(projAbbrName.length).replace(/^[-_\s]+/, '')
    : '';
  if (suffix) {
    const suffixMatch = rows.find((r) => {
      const clsUpper = r.classAbbrName.toUpperCase();
      return clsUpper === suffix || clsUpper.endsWith(suffix) || normalizeCode(clsUpper) === normalizeCode(suffix);
    });
    if (suffixMatch) return suffixMatch;
  }

  // 4. Default to first valid row
  return rows[0];
}

async function fetchLatestNavForProject(projId, projAbbrName) {
  for (let daysAgo = 0; daysAgo <= MAX_LOOKBACK_DAYS; daysAgo++) {
    const { dateStr, dayOfWeek } = getBangkokDateString(daysAgo);
    // Skip weekends (0 = Sun, 6 = Sat)
    if (dayOfWeek === 0 || dayOfWeek === 6) continue;

    try {
      const payload = await fetchSecJson(
        `https://api.sec.or.th/FundDailyInfo/${encodeURIComponent(projId)}/dailynav/${dateStr}`,
        SEC_DAILY_INFO_KEY
      );
      const rows = normalizeDailyNavRows(payload, projAbbrName);
      if (rows.length > 0) {
        return { dateStr, rows };
      }
    } catch (err) {
      console.warn(`[WARN] Failed daily NAV for ${projId} on ${dateStr}: ${err.message}`);
    }
    await sleep(REQUEST_DELAY_MS);
  }
  return null;
}

async function main() {
  if (!SEC_FACTSHEET_KEY || !SEC_DAILY_INFO_KEY) {
    console.error(
      'Missing required environment variables: SEC_FACTSHEET_KEY and SEC_DAILY_INFO_KEY.\n' +
      'Please add them in GitHub Repository -> Settings -> Secrets and variables -> Actions.'
    );
    process.exit(1);
  }

  const watchlistRaw = await fs.readFile(WATCHLIST_PATH, 'utf8');
  const watchlist = JSON.parse(watchlistRaw);
  const symbols = Array.from(
    new Set(
      (Array.isArray(watchlist.symbols) ? watchlist.symbols : [])
        .map((s) => String(s || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );

  if (symbols.length === 0) {
    console.log('nav-watchlist.json has no symbols yet. Skipping SEC API fetch.');
    return;
  }

  console.log(`Target watchlist (${symbols.length} symbols): ${symbols.join(', ')}`);

  const allFunds = await loadAllSecFunds();

  // Map symbols -> SEC proj_id
  const symbolMatches = new Map();
  const projCache = new Map();
  const notFound = [];

  for (const sym of symbols) {
    const matched = findMatchingFund(sym, allFunds);
    if (!matched) {
      console.warn(`[NOT FOUND] Could not match symbol "${sym}" in SEC Fund Factsheet.`);
      notFound.push(sym);
      continue;
    }
    symbolMatches.set(sym, matched);
  }

  const fundsOutput = {};

  for (const [sym, fund] of symbolMatches.entries()) {
    if (!projCache.has(fund.proj_id)) {
      console.log(`Fetching latest NAV for ${sym} -> ${fund.proj_id} (${fund.proj_abbr_name})...`);
      const navResult = await fetchLatestNavForProject(fund.proj_id, fund.proj_abbr_name);
      projCache.set(fund.proj_id, navResult);
    }

    const navResult = projCache.get(fund.proj_id);
    if (!navResult) {
      console.warn(`[NO NAV] No NAV found in last ${MAX_LOOKBACK_DAYS} days for ${sym} (${fund.proj_id}).`);
      notFound.push(sym);
      continue;
    }

    const bestRow = pickBestNavRow(sym, fund.proj_abbr_name, navResult.rows);
    if (!bestRow) {
      notFound.push(sym);
      continue;
    }

    fundsOutput[sym] = {
      nav: Number(bestRow.nav.toFixed(4)),
      navDate: bestRow.navDate || navResult.dateStr,
      projId: fund.proj_id,
      projAbbrName: fund.proj_abbr_name,
      classAbbrName: bestRow.classAbbrName,
    };
    console.log(`  ✓ ${sym}: NAV = ${fundsOutput[sym].nav} (as of ${fundsOutput[sym].navDate})`);
  }

  // Sort output keys alphabetically for clean git diffs
  const sortedFunds = Object.fromEntries(
    Object.keys(fundsOutput)
      .sort()
      .map((k) => [k, fundsOutput[k]])
  );

  const output = {
    updatedAt: new Date().toISOString(),
    source: 'SEC Thailand Open API',
    funds: sortedFunds,
    notFound: Array.from(new Set(notFound)).sort(),
  };

  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log(`\nWrote ${Object.keys(sortedFunds).length} NAV entries to nav-latest.json (not found: ${output.notFound.length}).`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
