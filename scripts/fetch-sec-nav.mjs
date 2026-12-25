#!/usr/bin/env node
/**
 * Fetch latest Thai Mutual Fund NAVs from SEC Thailand Open API v2
 * and write them to nav-latest.json for Pro Wealth Tracker PWA.
 *
 * Required environment variable (GitHub Secret):
 *   - SEC_API_KEY  (Primary key from https://secopendata.sec.or.th/profile)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const WATCHLIST_PATH = path.join(ROOT_DIR, 'nav-watchlist.json');
const OUTPUT_PATH = path.join(ROOT_DIR, 'nav-latest.json');

const SEC_API_KEY = (
  process.env.SEC_API_KEY ||
  process.env.SEC_DAILY_INFO_KEY ||
  process.env.SEC_FACTSHEET_KEY ||
  ''
).trim();

const API_BASE = 'https://api.sec.or.th/v2';
const LOOKBACK_DAYS = 14;
const REQUEST_DELAY_MS = 180;
const MAX_PROFILE_PAGES = 300;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizeCode(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/[^A-Z0-9ก-๙]/g, '');
}

function getBangkokDateString(daysAgo = 0) {
  const now = new Date();
  const bkkMs = now.getTime() + 7 * 60 * 60 * 1000 - daysAgo * 24 * 60 * 60 * 1000;
  const d = new Date(bkkMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function fetchSecV2(endpointPath, params = {}, retries = 3) {
  const url = new URL(`${API_BASE}${endpointPath}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }

  for (let attempt = 1; attempt <= retries; attempt++) {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        'Ocp-Apim-Subscription-Key': SEC_API_KEY,
      },
    });

    if (res.status === 204 || res.status === 404) {
      return null;
    }

    if (res.status === 429 || res.status >= 500) {
      const waitMs = attempt * 1500;
      console.warn(`[WARN] HTTP ${res.status} for ${url.pathname} (attempt ${attempt}/${retries}), retrying in ${waitMs}ms...`);
      await sleep(waitMs);
      continue;
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`SEC API v2 HTTP ${res.status} for ${url.pathname}: ${body.slice(0, 250)}`);
    }

    const text = await res.text();
    if (!text.trim()) return null;
    return JSON.parse(text);
  }
  return null;
}

function extractCodesFromProfile(item) {
  const rawCodes = [
    item.fund_class_name,
    item.class_abbr_name,
    item.proj_abbr_name,
    item.fund_abbr_name,
    item.abbr_name,
  ]
    .map((v) => String(v || '').trim())
    .filter((v) => v && v !== '-');
  return Array.from(new Set(rawCodes));
}

function isProfileActive(item) {
  const status = String(item.fund_status || '').trim().toUpperCase();
  return status === 'REGISTERED' || status === 'IPO' || status === 'RG' || status === '';
}

/**
 * Scan /v2/fund/general-info/profiles with cursor pagination until all watchlist
 * symbols are matched (or all pages are exhausted).
 */
async function resolveProfilesForSymbols(symbols) {
  console.log('Scanning SEC Open API v2 fund profiles (/v2/fund/general-info/profiles)...');
  const allProfiles = [];
  const seenCursors = new Set();
  let cursor = null;

  for (let page = 1; page <= MAX_PROFILE_PAGES; page++) {
    const params = { page_size: 100 };
    if (cursor) params.next_cursor = cursor;

    const payload = await fetchSecV2('/fund/general-info/profiles', params);
    const items = Array.isArray(payload?.items)
      ? payload.items
      : Array.isArray(payload)
        ? payload
        : [];

    if (page === 1 && items.length > 0) {
      console.log(`Sample profile fields: ${Object.keys(items[0]).join(', ')}`);
    }

    for (const item of items) {
      if (!item?.proj_id) continue;
      allProfiles.push({
        proj_id: String(item.proj_id).trim(),
        proj_abbr_name: String(item.proj_abbr_name || item.fund_class_name || '').trim(),
        fund_class_name: String(item.fund_class_name || item.class_abbr_name || '').trim(),
        fund_status: String(item.fund_status || '').trim(),
        codes: extractCodesFromProfile(item),
      });
    }

    const nextCursor = payload?.next_cursor || null;
    if (!nextCursor || seenCursors.has(nextCursor) || items.length === 0) {
      break;
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;

    if (page % 20 === 0) {
      console.log(`  ...scanned ${page} pages (${allProfiles.length} fund profiles)`);
    }
    await sleep(REQUEST_DELAY_MS);
  }

  console.log(`Loaded ${allProfiles.length} total fund profiles from SEC v2.`);

  const matchedMap = new Map();
  const notFound = [];

  const activeProfiles = allProfiles.filter(isProfileActive);
  const pools = [activeProfiles, allProfiles];

  for (const sym of symbols) {
    const upper = sym.toUpperCase();
    const norm = normalizeCode(upper);
    let found = null;

    for (const pool of pools) {
      // 1. Exact match on any code (fund_class_name / proj_abbr_name)
      found = pool.find((p) => p.codes.some((c) => c.toUpperCase() === upper));
      if (found) break;

      // 2. Normalized exact match (ignoring hyphens/spaces/parentheses)
      found = pool.find((p) => p.codes.some((c) => normalizeCode(c) === norm));
      if (found) break;

      // 3. Share-class prefix match (e.g. "K-USXNDQ-A(A)" -> proj_abbr_name "K-USXNDQ")
      const prefixCandidates = pool.filter((p) =>
        p.codes.some((c) => {
          const cUpper = c.toUpperCase();
          if (cUpper.length < 3) return false;
          const cNorm = normalizeCode(cUpper);
          return (
            upper.startsWith(`${cUpper}-`) ||
            upper.startsWith(`${cUpper}(`) ||
            upper.startsWith(`${cUpper} `) ||
            (norm.length > cNorm.length && norm.startsWith(cNorm))
          );
        })
      );
      if (prefixCandidates.length > 0) {
        prefixCandidates.sort((a, b) => {
          const maxA = Math.max(...a.codes.map((c) => c.length));
          const maxB = Math.max(...b.codes.map((c) => c.length));
          return maxB - maxA;
        });
        found = prefixCandidates[0];
        break;
      }
    }

    if (found) {
      matchedMap.set(sym, found);
    } else {
      console.warn(`[NOT FOUND] Could not match symbol "${sym}" in SEC v2 profiles.`);
      notFound.push(sym);
    }
  }

  return { matchedMap, notFound };
}

function getBangkokWeekdays(maxDays = 14) {
  const dates = [];
  for (let i = 0; i <= maxDays; i++) {
    const now = new Date();
    const bkkMs = now.getTime() + 7 * 60 * 60 * 1000 - i * 24 * 60 * 60 * 1000;
    const d = new Date(bkkMs);
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    dates.push(`${yyyy}-${mm}-${dd}`);
  }
  return dates;
}

function parseNavItems(payload) {
  const items = Array.isArray(payload?.items)
    ? payload.items
    : Array.isArray(payload)
      ? payload
      : [];
  const rows = [];
  for (const item of items) {
    const val = Number(item?.last_val);
    if (!Number.isFinite(val) || val <= 0) continue;
    rows.push({
      nav: val,
      navDate: String(item.nav_date || '').slice(0, 10),
      classAbbrName: String(item.fund_class_name || item.class_abbr_name || '').trim(),
    });
  }
  return rows;
}

// Detected working mode for /v2/fund/daily-info/nav
let detectedNavQueryMode = null;

async function fetchNavRowsByMode(mode, projId, startDate, endDate) {
  const startCompact = startDate.replace(/-/g, '');
  const endCompact = endDate.replace(/-/g, '');

  const baseParams = { proj_id: projId, page_size: 100 };
  if (mode === 'ymd_compact') {
    baseParams.nav_date_start = startCompact;
    baseParams.nav_date_end = endCompact;
  } else if (mode === 'ymd_dash_past') {
    baseParams.nav_date_start = startDate;
    baseParams.nav_date_end = endDate;
  } else if (mode === 'sort_desc') {
    baseParams.sort = '-nav_date';
  } else if (mode === 'order_desc') {
    baseParams.order = 'desc';
  }

  const rows = [];
  const seenCursors = new Set();
  let cursor = null;

  for (let page = 1; page <= 5; page++) {
    const params = { ...baseParams };
    if (cursor) params.next_cursor = cursor;

    const payload = await fetchSecV2('/fund/daily-info/nav', params);
    const pageRows = parseNavItems(payload);
    rows.push(...pageRows);

    const nextCursor = payload?.next_cursor || null;
    if (!nextCursor || seenCursors.has(nextCursor) || pageRows.length === 0) {
      break;
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
    await sleep(REQUEST_DELAY_MS);
  }
  return rows;
}

/**
 * Fetch NAV rows for a single proj_id over recent business days, auto-detecting
 * the exact query parameter format accepted by SEC API v2.
 */
async function fetchNavHistoryForProject(projId, startDate, endDate) {
  const modesToTry = detectedNavQueryMode
    ? [detectedNavQueryMode]
    : ['ymd_compact', 'ymd_dash_past', 'sort_desc', 'order_desc', 'bare'];

  for (const mode of modesToTry) {
    try {
      const rows = await fetchNavRowsByMode(mode, projId, startDate, endDate);
      if (!detectedNavQueryMode) {
        detectedNavQueryMode = mode;
        console.log(`  [INFO] Detected working SEC v2 NAV query mode: "${mode}" (rows: ${rows.length})`);
      }
      rows.sort((a, b) => b.navDate.localeCompare(a.navDate));
      return rows;
    } catch (err) {
      if (String(err.message).includes('HTTP 400') && !detectedNavQueryMode) {
        console.log(`  [INFO] Query mode "${mode}" rejected with 400: ${err.message}`);
        continue;
      }
      throw err;
    }
  }
  return [];
}

function pickLatestNavRow(symbol, projAbbrName, rows) {
  if (!rows || rows.length === 0) return null;
  const upper = symbol.trim().toUpperCase();
  const norm = normalizeCode(upper);

  // 1. Exact fund_class_name match (already sorted newest date first)
  const exact = rows.find((r) => r.classAbbrName.toUpperCase() === upper);
  if (exact) return exact;

  // 2. Normalized exact match
  const normExact = rows.find((r) => normalizeCode(r.classAbbrName) === norm);
  if (normExact) return normExact;

  // 3. Suffix match (e.g. symbol "HIDIV-AR" vs class "AR")
  const suffix = upper.startsWith(projAbbrName.toUpperCase())
    ? upper.slice(projAbbrName.length).replace(/^[-_\s]+/, '')
    : '';
  if (suffix) {
    const suffixNorm = normalizeCode(suffix);
    const suffixMatch = rows.find((r) => {
      const clsUpper = r.classAbbrName.toUpperCase();
      return clsUpper === suffix || clsUpper.endsWith(suffix) || normalizeCode(clsUpper) === suffixNorm;
    });
    if (suffixMatch) return suffixMatch;
  }

  // 4. Fallback to newest valid row
  return rows[0];
}

async function loadCachedProfiles() {
  try {
    const raw = await fs.readFile(OUTPUT_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    const cachedFunds = parsed?.funds && typeof parsed.funds === 'object' ? parsed.funds : {};
    const cachedNotFound = new Set(Array.isArray(parsed?.notFound) ? parsed.notFound : []);
    return { cachedFunds, cachedNotFound };
  } catch {
    return { cachedFunds: {}, cachedNotFound: new Set() };
  }
}

async function main() {
  if (!SEC_API_KEY) {
    console.error(
      'Missing required environment variable: SEC_API_KEY.\n' +
      'Please copy your Primary key from https://secopendata.sec.or.th/profile\n' +
      'and add it in GitHub Repository -> Settings -> Secrets and variables -> Actions -> SEC_API_KEY.'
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
    console.log('nav-watchlist.json has no symbols yet. Skipping SEC API v2 fetch.');
    return;
  }

  console.log(`Target watchlist (${symbols.length} symbols)`);

  // Reuse previously resolved projId mappings to avoid rescanning 11,000+ profiles on every run
  const { cachedFunds, cachedNotFound } = await loadCachedProfiles();
  const matchedMap = new Map();
  const notFound = [];
  const unresolvedSymbols = [];

  for (const sym of symbols) {
    if (cachedFunds[sym]?.projId) {
      matchedMap.set(sym, {
        proj_id: cachedFunds[sym].projId,
        proj_abbr_name: cachedFunds[sym].projAbbrName || sym,
        fund_class_name: cachedFunds[sym].classAbbrName || sym,
      });
    } else if (cachedNotFound.has(sym)) {
      notFound.push(sym);
    } else {
      unresolvedSymbols.push(sym);
    }
  }

  if (unresolvedSymbols.length > 0) {
    console.log(`Resolving ${unresolvedSymbols.length} new symbol(s) via SEC profiles...`);
    const resolved = await resolveProfilesForSymbols(unresolvedSymbols);
    for (const [sym, profile] of resolved.matchedMap.entries()) {
      matchedMap.set(sym, profile);
    }
    notFound.push(...resolved.notFound);
  } else {
    console.log(`Using cached projId mappings for all ${matchedMap.size} mutual funds (fast mode).`);
  }

  const weekdays = getBangkokWeekdays(LOOKBACK_DAYS);
  const endDate = weekdays[0] || getBangkokDateString(1);
  const startDate = weekdays[weekdays.length - 1] || getBangkokDateString(LOOKBACK_DAYS);
  console.log(`Fetching daily NAVs from ${startDate} to ${endDate}...`);

  const projNavCache = new Map();
  const fundsOutput = {};

  for (const [sym, profile] of matchedMap.entries()) {
    if (!projNavCache.has(profile.proj_id)) {
      console.log(`Fetching NAV for ${sym} -> ${profile.proj_id} (${profile.proj_abbr_name || profile.fund_class_name})...`);
      try {
        const rows = await fetchNavHistoryForProject(profile.proj_id, startDate, endDate);
        projNavCache.set(profile.proj_id, rows);
      } catch (err) {
        console.warn(`[WARN] Failed NAV fetch for ${sym} (${profile.proj_id}): ${err.message}`);
        projNavCache.set(profile.proj_id, []);
      }
      await sleep(REQUEST_DELAY_MS);
    }

    const rows = projNavCache.get(profile.proj_id) || [];
    const best = pickLatestNavRow(sym, profile.proj_abbr_name, rows);
    if (!best) {
      console.warn(`[NO NAV] No NAV found between ${startDate} and ${endDate} for ${sym} (${profile.proj_id}).`);
      notFound.push(sym);
      continue;
    }

    fundsOutput[sym] = {
      nav: Number(best.nav.toFixed(4)),
      navDate: best.navDate,
      projId: profile.proj_id,
      projAbbrName: profile.proj_abbr_name || best.classAbbrName,
      classAbbrName: best.classAbbrName || profile.fund_class_name || sym,
    };
    console.log(`  ✓ ${sym}: NAV = ${fundsOutput[sym].nav} (as of ${fundsOutput[sym].navDate})`);
  }

  const sortedFunds = Object.fromEntries(
    Object.keys(fundsOutput)
      .sort()
      .map((k) => [k, fundsOutput[k]])
  );

  const output = {
    updatedAt: new Date().toISOString(),
    source: 'SEC Thailand Open API v2',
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
