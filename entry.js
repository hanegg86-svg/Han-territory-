// ================= ENTRY FORM MODULE =================
function initEntryTab() {
  const mInput = document.getElementById('entry-month');
  if(mInput) {
    if (!mInput.value) mInput.value = getCurrentMonth();
    activeEntryMonth = mInput.value;
  }
  const searchInput = document.getElementById('entry-search-input');
  if (searchInput) searchInput.value = '';
  entryDirty = false;
  renderUsingCarryForward = false;
  renderEntryForm();
}

function changeEntryMonth() {
  if (entryDirty) {
    clearTimeout(autoSaveTimer);
    saveEntryMonth(activeEntryMonth, { showToastFlag: false });
  }
  const mInput = document.getElementById('entry-month');
  if(mInput) activeEntryMonth = mInput.value;
  entryDirty = false;
  renderUsingCarryForward = false;
  renderEntryForm();
}

function toggleEntryCategory(catId) {
  entryCollapsedCats[catId] = !entryCollapsedCats[catId];
  const grid = document.getElementById(`entry-cat-grid-${catId}`);
  const chevron = document.getElementById(`entry-cat-chevron-${catId}`);
  if (grid) grid.classList.toggle('hidden', !!entryCollapsedCats[catId]);
  if (chevron) chevron.classList.toggle('rotate-180', !entryCollapsedCats[catId]);
}

function filterEntryFunds() {
  const searchEl = document.getElementById('entry-search-input');
  const query = (searchEl ? searchEl.value : '').trim().toLowerCase();
  const cards = document.querySelectorAll('.entry-fund-card');
  let visibleCount = 0;

  cards.forEach(card => {
    const searchText = (card.getAttribute('data-search') || '').toLowerCase();
    const isMatch = !query || searchText.includes(query);
    card.classList.toggle('hidden', !isMatch);
    if (isMatch) visibleCount++;
  });

  // แสดง/ซ่อนหมวดหมู่ตามผลการค้นหา และกางหมวดที่เจอผลลัพธ์ออกอัตโนมัติ
  document.querySelectorAll('.entry-cat-section').forEach(section => {
    const catId = section.getAttribute('data-catid');
    const visibleInCat = section.querySelectorAll('.entry-fund-card:not(.hidden)').length;
    section.classList.toggle('hidden', visibleInCat === 0);
    if (query && visibleInCat > 0) {
      const grid = document.getElementById(`entry-cat-grid-${catId}`);
      const chevron = document.getElementById(`entry-cat-chevron-${catId}`);
      if (grid) grid.classList.remove('hidden');
      if (chevron) chevron.classList.add('rotate-180');
    }
  });

  const emptySearchEl = document.getElementById('entry-search-empty');
  if (emptySearchEl) {
    emptySearchEl.classList.toggle('hidden', visibleCount > 0 || !query);
  }
}

function getDisplayDataForMonth(month) {
  if (!db.records) db.records = {};
  if (db.records[month]) { renderUsingCarryForward = false; return db.records[month]; }
  const prevMonths = Object.keys(db.records).filter(m => m < month).sort();
  if (prevMonths.length > 0) {
    renderUsingCarryForward = true;
    return db.records[prevMonths[prevMonths.length - 1]] || {};
  }
  return {};
}

// ฟังก์ชันดึงจำนวนหน่วยลงทุนเฉพาะของเดือนนั้นๆ (แยกอิสระจากเดือนอื่น)
function getFundUnitsForMonth(fundId, month) {
  if (!fundId || !month) return 0;

  if (db.unitRecords && db.unitRecords[month] && db.unitRecords[month][fundId] !== undefined) {
    const u = parseFloat(db.unitRecords[month][fundId]);
    if (!isNaN(u) && u > 0) return u;
  }

  const sortedRecordedMonths = Object.keys(db.unitRecords || {})
    .filter(m => m < month && db.unitRecords[m] && parseFloat(db.unitRecords[m][fundId]) > 0)
    .sort();

  if (sortedRecordedMonths.length > 0) {
    const lastMonth = sortedRecordedMonths[sortedRecordedMonths.length - 1];
    return parseFloat(db.unitRecords[lastMonth][fundId]) || 0;
  }

  const fund = (db.funds || []).find(f => f.id === fundId);
  return fund ? (parseFloat(fund.units) || 0) : 0;
}

function formatThaiShortDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  const thaiMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const yearBE = (parseInt(m[1], 10) + 543) % 100;
  const monthIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  if (monthIdx < 0 || monthIdx > 11) return isoDate;
  return `${day} ${thaiMonths[monthIdx]} ${String(yearBE).padStart(2, '0')}`;
}

function setFundNavDateBadge(fundId, isoDate) {
  const badge = document.getElementById(`entry-nav-date-${fundId}`);
  if (!badge) return;
  const clean = (isoDate || '').trim();
  badge.setAttribute('data-nav-date', clean);
  if (clean) {
    badge.textContent = formatThaiShortDate(clean);
    badge.classList.remove('hidden');
  } else {
    badge.textContent = '';
    badge.classList.add('hidden');
  }
}

function autoCalcMonthlyFund(fundId, changedField, options = {}) {
  const navEl = document.getElementById(`entry-nav-${fundId}`);
  const unitsEl = document.getElementById(`entry-units-${fundId}`);
  const totalEl = document.getElementById(`entry-${fundId}`);

  if (!totalEl) return;

  let nav = navEl ? parseFloat(navEl.value) || 0 : 0;
  let units = unitsEl ? parseFloat(unitsEl.value) || 0 : 0;
  let total = parseLocalNumber(totalEl.value) || 0;

  if (changedField === 'nav' && !options.preserveNavDate) {
    setFundNavDateBadge(fundId, '');
  }

  if (changedField === 'nav' || changedField === 'units') {
    if (nav > 0 && units > 0) {
      totalEl.value = formatNumber(nav * units);
    }
  } else if (changedField === 'total') {
    if (navEl && total > 0 && units > 0) {
      navEl.value = (total / units).toFixed(4);
      if (!options.preserveNavDate) setFundNavDateBadge(fundId, '');
    }
  }

  const mInput = document.getElementById('entry-month');
  const targetMonth = activeEntryMonth || (mInput ? mInput.value : getCurrentMonth());

  if (!db.unitRecords) db.unitRecords = {};
  if (!db.unitRecords[targetMonth]) db.unitRecords[targetMonth] = {};

  if (units > 0) {
    db.unitRecords[targetMonth][fundId] = units;
  } else if (unitsEl && unitsEl.value.trim() === '') {
    delete db.unitRecords[targetMonth][fundId];
  }

  scheduleAutoSave(fundId, totalEl.value);
}

function renderEntryForm() {
  const mInput = document.getElementById('entry-month');
  if(!mInput) return;
  const month = mInput.value;
  const container = document.getElementById('entry-form-container');
  const warning = document.getElementById('entry-carry-forward-warning');
  const summaryPanel = document.getElementById('entry-summary-panel');
  if(!container) return;
  container.innerHTML = '';

  if (!db.funds || db.funds.length === 0) {
    if(warning) warning.classList.add('hidden');
    if(summaryPanel) summaryPanel.classList.add('hidden');
    container.innerHTML = `<div class="text-center py-10 text-slate-400 bg-white rounded-2xl border border-slate-200">กรุณาเพิ่มชื่อบัญชี/กองทุนในแท็บตั้งค่าก่อน</div>`;
    return;
  }
  if(summaryPanel) summaryPanel.classList.remove('hidden');

  const currentData = getDisplayDataForMonth(month);

  const sortedMonths = Object.keys(db.records || {}).filter(m => m < month).sort();
  let prevMonthData = {};
  if (sortedMonths.length > 0) {
    prevMonthData = db.records[sortedMonths[sortedMonths.length - 1]] || {};
  }

  if(warning) {
    if (renderUsingCarryForward) warning.classList.remove('hidden');
    else warning.classList.add('hidden');
  }

  Object.values(db.categories || {}).forEach(cat => {
    const catFunds = (db.funds || []).filter(f => f.catId === cat.id);
    if (catFunds.length === 0) return;

    const isCollapsed = !!entryCollapsedCats[cat.id];
    let html = `
      <div class="entry-cat-section bg-white p-5 rounded-2xl border border-slate-200 shadow-sm" data-catid="${cat.id}">
        <button type="button" onclick="toggleEntryCategory('${cat.id}')" class="w-full flex justify-between items-center text-left group">
          <div class="flex items-center space-x-2.5">
            <h3 class="font-bold text-${cat.color}-600 uppercase tracking-wide text-sm">${escapeHtml(cat.name)}</h3>
            <span class="text-[11px] font-bold bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">${catFunds.length} รายการ</span>
          </div>
          <div class="flex items-center space-x-3">
            <span id="entry-accordion-subtotal-${cat.id}" class="text-sm font-mono font-bold tabular-nums text-slate-700 sensitive-val">฿0.00</span>
            <i id="entry-cat-chevron-${cat.id}" class="fa-solid fa-chevron-down text-slate-400 text-xs transition-transform duration-200 ${isCollapsed ? '' : 'rotate-180'}"></i>
          </div>
        </button>
        <div id="entry-cat-grid-${cat.id}" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-4 ${isCollapsed ? 'hidden' : ''}">`;

    catFunds.forEach(f => {
      let val = currentData[f.id] !== undefined ? currentData[f.id] : '';
      const displayVal = val !== '' ? formatNumber(val) : '';

      const currentAmount = parseLocalNumber(val);
      const prevAmount = prevMonthData[f.id] !== undefined ? prevMonthData[f.id] : 0;
      const fundDiff = currentAmount - prevAmount;
      const fundPct = prevAmount !== 0 ? (fundDiff / prevAmount) * 100 : 0;

      let diffHtml = '';
      if (sortedMonths.length === 0 && prevAmount === 0 && currentAmount === 0) {
        diffHtml = `<span class="text-slate-400">เทียบเดือนก่อน: 0.00 บ.</span>`;
      } else {
        const isPos = fundDiff >= 0;
        const sign = isPos ? '+' : '';
        const colorClass = isPos ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold';
        diffHtml = `เทียบเดือนก่อน: <span class="${colorClass} sensitive-val">${sign}${formatNumber(fundDiff)} บ. (${sign}${fundPct.toFixed(2)}%)</span>`;
      }

      const unitsVal = getFundUnitsForMonth(f.id, month);
      let calculatedNav = '';
      let navDateVal = '';
      if (db.navRecords && db.navRecords[month] && db.navRecords[month][f.id] > 0) {
        calculatedNav = db.navRecords[month][f.id];
        if (db.navDateRecords && db.navDateRecords[month] && db.navDateRecords[month][f.id]) {
          navDateVal = db.navDateRecords[month][f.id];
        }
      } else if (unitsVal > 0 && currentAmount > 0) {
        calculatedNav = (currentAmount / unitsVal).toFixed(4);
        if (db.navDateRecords && db.navDateRecords[month] && db.navDateRecords[month][f.id]) {
          navDateVal = db.navDateRecords[month][f.id];
        }
      } else if (renderUsingCarryForward && sortedMonths.length > 0) {
        const lastM = sortedMonths[sortedMonths.length - 1];
        if (db.navRecords && db.navRecords[lastM] && db.navRecords[lastM][f.id] > 0) {
          calculatedNav = db.navRecords[lastM][f.id];
          if (db.navDateRecords && db.navDateRecords[lastM] && db.navDateRecords[lastM][f.id]) {
            navDateVal = db.navDateRecords[lastM][f.id];
          }
        }
      }

      const showNavAndUnits = (cat.id !== 'high' && cat.id !== 'ins');

      const safeFundName = escapeHtml(f.name);
      const safeFundSymbol = escapeHtml(f.symbol || f.name);
      const searchAttr = escapeHtml(`${f.name || ''} ${f.symbol || ''} ${cat.name || ''}`);

      html += `
        <div class="entry-fund-card bg-slate-50 p-3.5 rounded-xl border border-slate-200 relative space-y-2 hover:border-blue-300 transition-colors" data-search="${searchAttr}">
          <div class="flex justify-between items-center gap-2">
            <label class="block text-xs font-bold text-slate-800 truncate">${safeFundName}</label>
            <span class="text-[10px] font-mono font-bold bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded shrink-0">${safeFundSymbol}</span>
          </div>

          ${showNavAndUnits ? `
          <div class="grid grid-cols-2 gap-2 bg-white p-2 rounded-lg border border-slate-200">
            <div>
              <div class="flex items-center justify-between gap-1 mb-0.5">
                <label class="block text-[10px] font-bold text-slate-500">NAV (บาท)</label>
                <span id="entry-nav-date-${f.id}" data-nav-date="${escapeHtml(navDateVal)}" title="วันที่ของค่า NAV" class="text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 rounded whitespace-nowrap shrink-0 ${navDateVal ? '' : 'hidden'}">${navDateVal ? escapeHtml(formatThaiShortDate(navDateVal)) : ''}</span>
              </div>
              <input type="number" step="0.0001" id="entry-nav-${f.id}" value="${calculatedNav}" placeholder="0.0000"
                     oninput="autoCalcMonthlyFund('${f.id}', 'nav')"
                     class="w-full border border-slate-200 rounded p-1 text-xs font-mono tabular-nums font-semibold text-slate-700 outline-none focus:border-blue-400">
            </div>
            <div>
              <label class="block text-[10px] font-bold text-slate-500 mb-0.5">จำนวนหน่วย</label>
              <input type="number" step="0.0001" id="entry-units-${f.id}" value="${unitsVal || ''}" placeholder="0.0000"
                     oninput="autoCalcMonthlyFund('${f.id}', 'units')"
                     class="w-full border border-slate-200 rounded p-1 text-xs font-mono tabular-nums font-semibold text-slate-700 outline-none focus:border-blue-400">
            </div>
          </div>
          ` : ''}

          <div>
            <label class="block text-[10px] font-bold text-blue-700">รวมมูลค่าทั้งหมด (บาท)</label>
            <input type="text" inputmode="decimal" id="entry-${f.id}" value="${displayVal}" placeholder="0.00"
                   oninput="autoCalcMonthlyFund('${f.id}', 'total')"
                   onblur="this.value = formatNumber(parseLocalNumber(this.value))"
                   onfocus="this.select()"
                   class="w-full p-2 border border-blue-300 bg-blue-50/50 rounded-lg outline-none focus:border-blue-500 text-sm font-mono tabular-nums font-bold text-blue-900 text-right transition-all sensitive-val">
          </div>

          <div class="text-[11px] mt-1 font-mono tabular-nums flex justify-between items-center text-slate-500" id="fund-diff-${f.id}">
            ${diffHtml}
          </div>

          <div id="save-indicator-${f.id}" class="absolute top-1 right-2 text-emerald-500 text-xs opacity-0 transition-opacity duration-300">
            <i class="fa-solid fa-check-circle"></i>
          </div>
        </div>`;
    });
    html += `</div></div>`;
    container.innerHTML += html;
  });

  updateEntryTotals();
  setEntryStatus(renderUsingCarryForward ? `<i class="fa-solid fa-info-circle mr-1"></i> โหมดแก้ไข (ข้อมูลยังไม่ถูกบันทึก)` : `<i class="fa-solid fa-check mr-1"></i> ข้อมูลในระบบล่าสุด`);
}

function updateEntryTotals() {
  let total = 0;
  const catTotals = { high: 0, med: 0, low: 0, ins: 0 };
  (db.funds || []).forEach(f => {
    const el = document.getElementById(`entry-${f.id}`);
    const val = el ? parseLocalNumber(el.value) : 0;
    if (catTotals[f.catId] !== undefined) catTotals[f.catId] += val;
    total += val;
  });

  const totalEl = document.getElementById('entry-month-total');
  if(totalEl) totalEl.innerText = '฿' + formatNumber(total);
  Object.keys(catTotals).forEach(cat => {
    const e = document.getElementById(`entry-cat-total-${cat}`);
    if(e) e.innerText = '฿' + formatNumber(catTotals[cat]);
    const sub = document.getElementById(`entry-accordion-subtotal-${cat}`);
    if(sub) sub.innerText = '฿' + formatNumber(catTotals[cat]);
  });

  const currentMonth = activeEntryMonth || getCurrentMonth();
  const sortedMonths = Object.keys(db.records || {}).filter(m => m < currentMonth).sort();
  let prevTotal = 0;
  let prevData = {};

  if (sortedMonths.length > 0) {
    const prevMonth = sortedMonths[sortedMonths.length - 1];
    prevData = db.records[prevMonth] || {};
    (db.funds || []).forEach(f => {
      prevTotal += (prevData[f.id] || 0);
    });
  }

  const diffEl = document.getElementById('entry-month-diff');
  if (diffEl) {
    if (prevTotal === 0 && sortedMonths.length === 0) {
      diffEl.innerHTML = `<span class="text-slate-300">เทียบเดือนก่อน: ไม่มีข้อมูล</span>`;
    } else {
      const diff = total - prevTotal;
      const pct = prevTotal !== 0 ? (diff / prevTotal) * 100 : 0;
      const isPos = diff >= 0;
      const sign = isPos ? '+' : '';
      const colorClass = isPos ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold';
      diffEl.innerHTML = `เทียบเดือนก่อน: <span class="${colorClass} sensitive-val">${sign}${formatNumber(diff)} บาท (${sign}${pct.toFixed(2)}%)</span>`;
    }
  }

  (db.funds || []).forEach(f => {
    const el = document.getElementById(`entry-${f.id}`);
    const currentAmount = el ? parseLocalNumber(el.value) : 0;
    const prevAmount = prevData[f.id] !== undefined ? prevData[f.id] : 0;
    const fundDiff = currentAmount - prevAmount;
    const fundPct = prevAmount !== 0 ? (fundDiff / prevAmount) * 100 : 0;
    const diffContainer = document.getElementById(`fund-diff-${f.id}`);

    if (diffContainer) {
      if (sortedMonths.length === 0 && prevAmount === 0 && currentAmount === 0) {
        diffContainer.innerHTML = `<span class="text-slate-400">เทียบเดือนก่อน: 0.00 บ.</span>`;
      } else {
        const isPos = fundDiff >= 0;
        const sign = isPos ? '+' : '';
        const colorClass = isPos ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold';
        diffContainer.innerHTML = `เทียบเดือนก่อน: <span class="${colorClass} sensitive-val">${sign}${formatNumber(fundDiff)} บ. (${sign}${fundPct.toFixed(2)}%)</span>`;
      }
    }
  });
}

function setEntryStatus(html) {
  const statusEl = document.getElementById('entry-status-text');
  if(statusEl) statusEl.innerHTML = html;
}

function scheduleAutoSave(fundId, valStr) {
  entryDirty = true;
  setEntryStatus(`<i class="fa-solid fa-pen mr-1"></i> กำลังพิมพ์...`);
  updateEntryTotals();
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    saveEntryMonth(activeEntryMonth, { showToastFlag: true });
    const indicator = document.getElementById(`save-indicator-${fundId}`);
    if (indicator) {
      indicator.classList.remove('opacity-0');
      setTimeout(() => indicator.classList.add('opacity-0'), 1500);
    }
  }, 800);
}

function saveEntryMonth(month, { showToastFlag = true, silent = false } = {}) {
  if (!month || !db.funds || db.funds.length === 0) return false;
  if (!db.records) db.records = {};
  if (!db.records[month]) db.records[month] = {};
  if (!db.navRecords) db.navRecords = {};
  if (!db.navRecords[month]) db.navRecords[month] = {};
  if (!db.navDateRecords) db.navDateRecords = {};
  if (!db.navDateRecords[month]) db.navDateRecords[month] = {};
  if (!db.unitRecords) db.unitRecords = {};
  if (!db.unitRecords[month]) db.unitRecords[month] = {};

  db.funds.forEach(f => {
    const input = document.getElementById(`entry-${f.id}`);
    if (input) db.records[month][f.id] = parseLocalNumber(input.value);

    const navInput = document.getElementById(`entry-nav-${f.id}`);
    if (navInput) {
      const parsedNav = parseFloat(navInput.value);
      const navDateBadge = document.getElementById(`entry-nav-date-${f.id}`);
      const navDateVal = navDateBadge ? (navDateBadge.getAttribute('data-nav-date') || '').trim() : '';
      if (!isNaN(parsedNav) && parsedNav > 0) {
        db.navRecords[month][f.id] = parsedNav;
        if (navDateVal) db.navDateRecords[month][f.id] = navDateVal;
        else delete db.navDateRecords[month][f.id];
      } else {
        delete db.navRecords[month][f.id];
        delete db.navDateRecords[month][f.id];
      }
    }

    const unitsInput = document.getElementById(`entry-units-${f.id}`);
    if (unitsInput) {
      const parsedUnits = parseFloat(unitsInput.value);
      if (!isNaN(parsedUnits) && parsedUnits > 0) {
        db.unitRecords[month][f.id] = parsedUnits;
      } else {
        delete db.unitRecords[month][f.id];
      }
    }
  });
  saveDB();

  if (month === activeEntryMonth) {
    entryDirty = false;
    renderUsingCarryForward = false;
    const warning = document.getElementById('entry-carry-forward-warning');
    if (warning) warning.classList.add('hidden');
  }

  if (!silent) {
    updateEntryTotals();
    setEntryStatus(`สถานะ: บันทึกล่าสุด ${new Date().toLocaleTimeString('th-TH')}`);
    if (showToastFlag) showToast('บันทึกอัตโนมัติแล้ว');
  }
  return true;
}

function saveMonthlyData(ev) {
  const mInput = document.getElementById('entry-month');
  const month = activeEntryMonth || (mInput ? mInput.value : getCurrentMonth());
  const ok = saveEntryMonth(month, { showToastFlag: false });
  if (!ok) return;
  entryDirty = false;
  showToast('บันทึกข้อมูลแล้ว');

  const btn = ev?.currentTarget;
  if (!btn) return;
  const originalText = btn.innerHTML;
  btn.innerHTML = `<i class="fa-solid fa-check mr-2"></i> บันทึกสำเร็จ!`;
  btn.classList.replace('bg-blue-600', 'bg-emerald-500');
  setTimeout(() => {
    btn.innerHTML = originalText;
    btn.classList.replace('bg-emerald-500', 'bg-blue-600');
  }, 2000);
}

// ================= AUTO FETCH NAV (SEC OPEN API VIA GITHUB ACTIONS) =================
function normalizeNavSymbol(str) {
  return String(str || '').toUpperCase().replace(/[^A-Z0-9ก-๙]/g, '');
}

async function fetchAutoNavFromSec() {
  const btn = document.getElementById('btn-fetch-auto-nav');
  const statusEl = document.getElementById('auto-nav-status');
  const originalHtml = btn ? btn.innerHTML : '';

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin mr-1.5"></i> กำลังดึง NAV...`;
  }

  try {
    const res = await fetch(`./nav-latest.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`ไม่พบไฟล์ nav-latest.json (HTTP ${res.status})`);
    }
    const data = await res.json();
    const secFunds = data && data.funds && typeof data.funds === 'object' ? data.funds : {};
    const secKeys = Object.keys(secFunds);

    if (secKeys.length === 0) {
      alert(
        'ยังไม่มีข้อมูล NAV ในไฟล์ nav-latest.json ครับ\n\n' +
        'วิธีตั้งค่าเริ่มต้น:\n' +
        '1. กดปุ่ม "คัดลอก Watchlist" แล้วนำไปวางในไฟล์ nav-watchlist.json บน GitHub\n' +
        '2. เพิ่ม GitHub Secret: SEC_API_KEY (Primary key จากหน้า Profile ของ SEC Open Data)\n' +
        '3. รัน GitHub Action "Update Daily Mutual Fund NAV (SEC Open API)"'
      );
      return;
    }

    // สร้างดัชนีค้นหาทั้งแบบตรงตัวและแบบตัดขีด/วงเล็บ
    const exactMap = new Map();
    const normMap = new Map();
    secKeys.forEach((key) => {
      const entry = secFunds[key];
      const upperKey = key.toUpperCase().trim();
      exactMap.set(upperKey, entry);
      normMap.set(normalizeNavSymbol(upperKey), entry);

      if (entry.classAbbrName) {
        const clsUpper = String(entry.classAbbrName).toUpperCase().trim();
        if (!exactMap.has(clsUpper)) exactMap.set(clsUpper, entry);
        const clsNorm = normalizeNavSymbol(clsUpper);
        if (!normMap.has(clsNorm)) normMap.set(clsNorm, entry);
      }
    });

    let updatedCount = 0;
    let latestNavDate = '';

    (db.funds || []).forEach((f) => {
      const candidates = [f.symbol, f.name]
        .map((s) => String(s || '').toUpperCase().trim())
        .filter(Boolean);

      let matched = null;
      for (const c of candidates) {
        if (exactMap.has(c)) {
          matched = exactMap.get(c);
          break;
        }
        const norm = normalizeNavSymbol(c);
        if (norm && normMap.has(norm)) {
          matched = normMap.get(norm);
          break;
        }
      }

      if (matched && Number(matched.nav) > 0) {
        const navEl = document.getElementById(`entry-nav-${f.id}`);
        if (navEl) {
          navEl.value = Number(matched.nav).toFixed(4);
          setFundNavDateBadge(f.id, matched.navDate || '');
          autoCalcMonthlyFund(f.id, 'nav', { preserveNavDate: true });
          updatedCount++;
          if (matched.navDate && matched.navDate > latestNavDate) {
            latestNavDate = matched.navDate;
          }
        }
      }
    });

    if (statusEl && data.updatedAt) {
      const updatedTime = new Date(data.updatedAt).toLocaleString('th-TH', {
        dateStyle: 'medium',
        timeStyle: 'short'
      });
      statusEl.textContent = `อัปเดตล่าสุดจาก SEC: ${updatedTime}${latestNavDate ? ` (NAV ณ วันที่ ${latestNavDate})` : ''}`;
    }

    if (updatedCount > 0) {
      showToast(`ดึงค่า NAV อัตโนมัติสำเร็จ ${updatedCount} กองทุน!`);
    } else {
      alert(
        `โหลดข้อมูล SEC สำเร็จ (${secKeys.length} กองทุน) แต่ไม่พบรหัส Symbol ที่ตรงกับกองทุนในพอร์ต\n` +
        `กรุณาตรวจสอบว่าใน nav-watchlist.json มีรหัสตรงกับ Symbol ในแท็บ "ตั้งค่า"`
      );
    }
  } catch (err) {
    console.error('Auto NAV fetch error:', err);
    alert('เกิดข้อผิดพลาดในการดึงค่า NAV อัตโนมัติ: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  }
}

function copyWatchlistJsonForGithub() {
  const skipWords = new Set(['หุ้น', 'STOCK', 'CASH', 'เงินสด', 'ออมทรัพย์', 'ฝากประจำ', 'ประกัน', 'PVD']);
  const symbols = Array.from(
    new Set(
      (db.funds || [])
        .map((f) => String(f.symbol || '').trim().toUpperCase())
        .filter((s) => s && !skipWords.has(s) && !s.includes('ประกัน') && !s.includes('เงินฝาก'))
    )
  ).sort();

  const payload = {
    description: 'รายชื่อรหัสกองทุนรวมไทยที่ต้องการให้ GitHub Actions ดึงค่า NAV อัตโนมัติจาก SEC Open API',
    symbols
  };
  const jsonText = JSON.stringify(payload, null, 2);

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(jsonText).then(() => {
      showToast(`คัดลอก Watchlist (${symbols.length} รหัส) แล้ว! นำไปวางใน nav-watchlist.json ได้เลย`);
    }).catch(() => {
      prompt('คัดลอก JSON ด้านล่างไปวางใน nav-watchlist.json บน GitHub:', jsonText);
    });
  } else {
    prompt('คัดลอก JSON ด้านล่างไปวางใน nav-watchlist.json บน GitHub:', jsonText);
  }
}

