// ================= COMPARE & EXECUTIVE DASHBOARD MODULE =================
function getAvailableYears() {
  const years = new Set(Object.keys(db.records || {}).map(m => m.split('-')[0]));
  return Array.from(years).sort().reverse();
}

function getLatestMonthDataForYear(year) {
  const monthsInYear = Object.keys(db.records || {}).filter(m => m.startsWith(year)).sort();
  if (monthsInYear.length === 0) return null;
  const latestMonth = monthsInYear[monthsInYear.length - 1];
  return { month: latestMonth, data: db.records[latestMonth] };
}

function calculateCategoryTotal(dataObj, catId) {
  if (!dataObj) return 0;
  const fundsInCat = (db.funds || []).filter(f => f.catId === catId).map(f => f.id);
  return fundsInCat.reduce((sum, fId) => sum + (dataObj[fId] || 0), 0);
}

function initCompareTab() {
  const years = getAvailableYears();
  const y1Select = document.getElementById('comp-year1');
  const y2Select = document.getElementById('comp-year2');
  if(y1Select && y2Select) {
    y1Select.innerHTML = ''; y2Select.innerHTML = '';
    if (years.length === 0) {
      y1Select.innerHTML = '<option value="">ไม่มีข้อมูล</option>';
      y2Select.innerHTML = '<option value="">ไม่มีข้อมูล</option>';
    } else {
      years.forEach(y => {
        y1Select.innerHTML += `<option value="${y}">${y}</option>`;
        y2Select.innerHTML += `<option value="${y}">${y}</option>`;
      });
      if (years.length > 1) { y1Select.value = years[1]; y2Select.value = years[0]; }
      else { y1Select.value = years[0]; y2Select.value = years[0]; }
    }
    renderCompareDashboard();
  }

  const allMonths = Object.keys(db.records || {}).sort();
  const m1Input = document.getElementById('mcomp-month1');
  const m2Input = document.getElementById('mcomp-month2');

  if(m1Input && m2Input) {
    if (allMonths.length >= 2) {
      m1Input.value = allMonths[allMonths.length - 2];
      m2Input.value = allMonths[allMonths.length - 1];
    } else if (allMonths.length === 1) {
      m1Input.value = allMonths[0];
      m2Input.value = allMonths[0];
    } else {
      m1Input.value = getCurrentMonth();
      m2Input.value = getCurrentMonth();
    }
    renderMonthCompareDashboard();
  }

  // โหลดฟีเจอร์ใหม่บนแดชบอร์ด: 3.3 Retirement Milestone & 3.1 Tax Quota Tracker
  renderDashboardRetirementMilestone();
  initTaxQuotaTracker();
}

function renderCompareDashboard() {
  const y1El = document.getElementById('comp-year1');
  const y2El = document.getElementById('comp-year2');
  if(!y1El || !y2El) return;
  const y1 = y1El.value;
  const y2 = y2El.value;
  if (!y1 || !y2) return;

  const data1 = getLatestMonthDataForYear(y1);
  const data2 = getLatestMonthDataForYear(y2);
  let total1 = 0, total2 = 0;
  const catTotals = { high: [0, 0], med: [0, 0], low: [0, 0], ins: [0, 0] };

  Object.keys(db.categories || {}).forEach(catId => {
    const val1 = calculateCategoryTotal(data1 ? data1.data : null, catId);
    const val2 = calculateCategoryTotal(data2 ? data2.data : null, catId);
    catTotals[catId] = [val1, val2];
    total1 += val1; total2 += val2;
  });

  const totalValEl = document.getElementById('comp-total-val');
  if(totalValEl) totalValEl.innerText = '฿' + formatNumber(total2);

  updateDiffElement('comp-total-diff', 'comp-total-pct', total2, total1, true);
  const monthText1 = data1 ? data1.month : 'ไม่มีข้อมูล';
  const monthText2 = data2 ? data2.month : 'ไม่มีข้อมูล';

  const summaryTextEl = document.getElementById('comp-summary-text');
  if(summaryTextEl) summaryTextEl.innerText = `เทียบข้อมูล ณ ${monthText2} กับ ${monthText1}`;

  Object.keys(db.categories || {}).forEach(catId => {
    const catTextEl = document.getElementById(`comp-cat-${catId}`);
    if(catTextEl) catTextEl.innerText = '฿' + formatNumber(catTotals[catId][1]);

    const diff = catTotals[catId][1] - catTotals[catId][0];
    const pct = catTotals[catId][0] !== 0 ? (diff / catTotals[catId][0]) * 100 : 0;
    const isPos = diff >= 0;
    const el = document.getElementById(`comp-diff-${catId}`);
    if(el) {
      el.innerText = `${isPos ? '▲ +' : '▼ '}${formatNumber(diff)} บาท (${isPos ? '+' : ''}${pct.toFixed(2)}%)`;
      el.className = `text-xs mt-1 font-bold tabular-nums sensitive-val ${isPos ? 'text-emerald-600' : 'text-rose-600'}`;
    }
  });
}

function renderMonthCompareDashboard() {
  const m1El = document.getElementById('mcomp-month1');
  const m2El = document.getElementById('mcomp-month2');
  if(!m1El || !m2El) return;
  const m1 = m1El.value;
  const m2 = m2El.value;
  if (!m1 || !m2) return;

  const data1 = (db.records && db.records[m1]) ? { month: m1, data: db.records[m1] } : null;
  const data2 = (db.records && db.records[m2]) ? { month: m2, data: db.records[m2] } : null;

  let total1 = 0, total2 = 0;
  const catTotals = { high: [0, 0], med: [0, 0], low: [0, 0], ins: [0, 0] };

  Object.keys(db.categories || {}).forEach(catId => {
    const val1 = calculateCategoryTotal(data1 ? data1.data : null, catId);
    const val2 = calculateCategoryTotal(data2 ? data2.data : null, catId);
    catTotals[catId] = [val1, val2];
    total1 += val1; total2 += val2;
  });

  const totalValEl = document.getElementById('mcomp-total-val');
  if(totalValEl) totalValEl.innerText = '฿' + formatNumber(total2);

  updateDiffElement('mcomp-total-diff', 'mcomp-total-pct', total2, total1, true);
  const monthText1 = data1 ? data1.month : 'ไม่มีข้อมูล';
  const monthText2 = data2 ? data2.month : 'ไม่มีข้อมูล';

  const summaryTextEl = document.getElementById('mcomp-summary-text');
  if(summaryTextEl) summaryTextEl.innerText = `เทียบข้อมูล ณ ${monthText2} กับ ${monthText1}`;

  Object.keys(db.categories || {}).forEach(catId => {
    const catTextEl = document.getElementById(`mcomp-cat-${catId}`);
    if(catTextEl) catTextEl.innerText = '฿' + formatNumber(catTotals[catId][1]);

    const diff = catTotals[catId][1] - catTotals[catId][0];
    const pct = catTotals[catId][0] !== 0 ? (diff / catTotals[catId][0]) * 100 : 0;
    const isPos = diff >= 0;
    const el = document.getElementById(`mcomp-diff-${catId}`);
    if(el) {
      el.innerText = `${isPos ? '▲ +' : '▼ '}${formatNumber(diff)} บาท (${isPos ? '+' : ''}${pct.toFixed(2)}%)`;
      el.className = `text-xs mt-1 font-bold tabular-nums sensitive-val ${isPos ? 'text-emerald-600' : 'text-rose-600'}`;
    }
  });
}

function updateDiffElement(diffId, pctId, current, base, styleForDarkBg = false) {
  const diff = current - base;
  const pct = base !== 0 ? (diff / base) * 100 : 0;
  const isPos = diff >= 0;
  const diffEl = document.getElementById(diffId);
  const pctEl = document.getElementById(pctId);
  if(!diffEl || !pctEl) return;

  diffEl.innerText = `${isPos ? '+' : ''}${formatNumber(diff)} บาท`;
  pctEl.innerText = `${isPos ? '▲ +' : '▼ '}${pct.toFixed(2)}%`;
  if (styleForDarkBg) {
    const bgClass = isPos ? 'bg-emerald-500/25 border border-emerald-400/30' : 'bg-rose-500/25 border border-rose-400/30';
    const textClass = isPos ? 'text-emerald-100' : 'text-rose-100';
    diffEl.className = `px-3 py-1.5 rounded-lg text-sm font-bold tabular-nums sensitive-val ${bgClass} ${textClass}`;
    pctEl.className = `px-3 py-1.5 rounded-lg text-sm font-bold tabular-nums ${bgClass} ${textClass}`;
  }
}

// ================= FEATURE 3.3: RETIREMENT MILESTONE ON DASHBOARD =================
function getRetirementMilestoneStats() {
  const allMonths = Object.keys(db.records || {}).sort();
  const latestMonth = allMonths.length > 0 ? allMonths[allMonths.length - 1] : null;
  let currentWealth = 0;
  if (latestMonth && db.records[latestMonth]) {
    currentWealth = (db.funds || []).reduce((sum, f) => sum + (db.records[latestMonth][f.id] || 0), 0);
  }

  const ps = db.planningSettings || {};
  const currentAge = parseFloat(ps.currentAge) || parseFloat(document.getElementById('sim-current-age')?.value) || 41;
  const retireAge = parseFloat(ps.retireAge) || parseFloat(document.getElementById('sim-retire-age')?.value) || 60;
  const lifeExpectancy = parseFloat(ps.lifeExpectancy) || parseFloat(document.getElementById('sim-life-expectancy')?.value) || 20;
  const inflationRate = (parseFloat(ps.inflation) !== undefined && !isNaN(parseFloat(ps.inflation)))
    ? parseFloat(ps.inflation)
    : (parseFloat(document.getElementById('sim-inflation')?.value) || 2.5);
  const monthlyExpenseToday = parseFloat(ps.lifestyle) || 40000;

  const yearsToRetire = Math.max(0, retireAge - currentAge);
  const inf = inflationRate / 100;

  // คำนวณเงินที่ต้องใช้จริงตลอดช่วงเกษียณ (รวมเงินเฟ้อสะสมถึงวันเกษียณและระหว่างเกษียณ)
  let totalTargetNeeded = 0;
  const annualExpenseAtRetire = (monthlyExpenseToday * 12) * Math.pow(1 + inf, yearsToRetire);
  for (let y = 0; y < lifeExpectancy; y++) {
    totalTargetNeeded += annualExpenseAtRetire * Math.pow(1 + inf, y);
  }

  // เทียบมูลค่าจริงของพอร์ตปัจจุบันกับเป้าหมาย
  const progressPct = totalTargetNeeded > 0 ? Math.min(100, (currentWealth / totalTargetNeeded) * 100) : 0;
  const shortfall = Math.max(0, totalTargetNeeded - currentWealth);
  const monthsToRetire = Math.max(1, Math.round(yearsToRetire * 12));
  const monthlySavingNeeded = shortfall / monthsToRetire;

  // คำนวณความเร็วเทียบเส้นตรงจากอายุ 25 (หรือ 30) ถึงอายุเกษียณ
  const workingSpan = Math.max(1, retireAge - 25);
  const elapsedSpan = Math.max(0, currentAge - 25);
  const expectedLinearPct = Math.min(100, (elapsedSpan / workingSpan) * 100);
  const pctGap = progressPct - expectedLinearPct;

  return {
    latestMonth,
    currentWealth,
    totalTargetNeeded,
    progressPct,
    shortfall,
    monthlySavingNeeded,
    currentAge,
    retireAge,
    yearsToRetire,
    lifeExpectancy,
    monthlyExpenseToday,
    inflationRate,
    pctGap
  };
}

function renderDashboardRetirementMilestone() {
  const card = document.getElementById('dash-retire-card');
  if (!card) return;

  const stats = getRetirementMilestoneStats();

  const pctEl = document.getElementById('dash-retire-pct');
  const barEl = document.getElementById('dash-retire-bar');
  const currEl = document.getElementById('dash-retire-current');
  const targetEl = document.getElementById('dash-retire-target');
  const gapEl = document.getElementById('dash-retire-gap');
  const metaEl = document.getElementById('dash-retire-meta');
  const statusEl = document.getElementById('dash-retire-status');

  if (pctEl) pctEl.innerText = `${stats.progressPct.toFixed(1)}%`;
  if (barEl) {
    barEl.style.width = `${stats.progressPct.toFixed(1)}%`;
    if (stats.progressPct >= 100) barEl.className = 'h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700';
    else if (stats.progressPct >= 50) barEl.className = 'h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500 transition-all duration-700';
    else barEl.className = 'h-full rounded-full bg-gradient-to-r from-amber-500 to-blue-500 transition-all duration-700';
  }
  if (currEl) currEl.innerText = '฿' + formatNumber(stats.currentWealth);
  if (targetEl) targetEl.innerText = '฿' + formatNumber(stats.totalTargetNeeded);
  if (gapEl) {
    gapEl.innerText = stats.shortfall > 0
      ? `฿${formatNumber(stats.monthlySavingNeeded)} / เดือน`
      : 'บรรลุเป้าหมายแล้ว 🎉';
  }
  if (metaEl) {
    metaEl.innerText = `แผนเกษียณอายุ ${stats.retireAge} ปี (เหลืออีก ${stats.yearsToRetire} ปี) • ไลฟ์สไตล์ ฿${formatNumber(stats.monthlyExpenseToday)}/ด. • เงินเฟ้อ ${stats.inflationRate}%`;
  }
  if (statusEl) {
    if (stats.progressPct >= 100) {
      statusEl.innerHTML = `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700"><i class="fa-solid fa-trophy mr-1"></i>พร้อมเกษียณแล้ว!</span>`;
    } else if (stats.pctGap >= 0) {
      statusEl.innerHTML = `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700"><i class="fa-solid fa-bolt mr-1"></i>เร็วกว่าแผน +${stats.pctGap.toFixed(1)}%</span>`;
    } else {
      statusEl.innerHTML = `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700"><i class="fa-solid fa-flag mr-1"></i>ขาดอีก ฿${formatNumber(stats.shortfall)}</span>`;
    }
  }
}

// ================= FEATURE 3.1: TAX QUOTA TRACKER =================
function initTaxQuotaTracker() {
  const yearSelect = document.getElementById('tax-year-select');
  if (!yearSelect) return;

  const currentYear = String(new Date().getFullYear());
  const txYears = new Set((db.transactions || []).filter(t => t.date).map(t => t.date.substring(0, 4)));
  Object.keys(db.passiveIncomeData || {}).forEach(m => { if (m && m.length >= 4) txYears.add(m.substring(0, 4)); });
  txYears.add(currentYear);
  const sortedYears = Array.from(txYears).sort().reverse();

  const prevVal = yearSelect.value;
  yearSelect.innerHTML = '';
  sortedYears.forEach(y => {
    yearSelect.innerHTML += `<option value="${y}">ปีภาษี ${y}</option>`;
  });
  yearSelect.value = sortedYears.includes(prevVal) ? prevVal : currentYear;

  if (!db.taxSettings) {
    db.taxSettings = { annualIncome: 0, rmfCap: 500000, thaiEsgCap: 300000, insCap: 100000 };
  }

  const incomeInput = document.getElementById('tax-annual-income');
  if (incomeInput) {
    incomeInput.value = db.taxSettings.annualIncome ? formatNumber(db.taxSettings.annualIncome) : '';
  }

  renderTaxQuotaTracker();
}

function onTaxSettingsChange() {
  if (!db.taxSettings) {
    db.taxSettings = { annualIncome: 0, rmfCap: 500000, thaiEsgCap: 300000, insCap: 100000 };
  }
  const incomeInput = document.getElementById('tax-annual-income');
  if (incomeInput) {
    db.taxSettings.annualIncome = parseLocalNumber(incomeInput.value);
  }
  saveDB();
  renderTaxQuotaTracker();
}

function getTaxQuotaStats(yearStr) {
  const targetYear = String(yearStr || new Date().getFullYear());
  const ts = db.taxSettings || { annualIncome: 0, rmfCap: 500000, thaiEsgCap: 300000, insCap: 100000 };
  const annualIncome = ts.annualIncome || 0;

  // กฎเกณฑ์ลดหย่อนภาษีไทย:
  // 1. PVD ส่วนตนเอง: ลดหย่อนได้ไม่เกิน 15% ของรายได้พึงประเมิน และไม่เกิน 500,000 บาท (ไม่รวมส่วนสมทบจากนายจ้าง)
  // 2. RMF: สูงสุด 30% ของรายได้พึงประเมิน และเมื่อรวมกับ PVD ส่วนตนเองต้องไม่เกิน 500,000 บาท
  // 3. Thai ESG: สูงสุด 30% ของรายได้พึงประเมิน และไม่เกิน 300,000 บาท (แยกวงเงินจาก RMF/PVD)
  // 4. ประกันชีวิต/สุขภาพทั่วไป: สูงสุด 100,000 บาท
  const pvdSelfMax = annualIncome > 0 ? Math.min(annualIncome * 0.15, ts.rmfCap || 500000) : (ts.rmfCap || 500000);
  const rmfAloneMax = annualIncome > 0 ? Math.min(annualIncome * 0.30, ts.rmfCap || 500000) : (ts.rmfCap || 500000);
  const retirementCombinedCap = annualIncome > 0
    ? Math.min(rmfAloneMax + pvdSelfMax, ts.rmfCap || 500000)
    : (ts.rmfCap || 500000);
  const thaiEsgMax = annualIncome > 0 ? Math.min(annualIncome * 0.30, ts.thaiEsgCap || 300000) : (ts.thaiEsgCap || 300000);
  const insMax = ts.insCap || 100000;

  let rmfUsed = 0;
  let thaiEsgUsed = 0;
  let insUsed = 0;

  // 1. ดึงยอด RMF / Thai ESG / ประกัน จากประวัติซื้อขาย (ไม่ดึง PVD/PF จาก transactions เพื่อป้องกันส่วนนายจ้างปนมา)
  const fundMap = {};
  (db.funds || []).forEach(f => { fundMap[f.id] = f; });

  (db.transactions || []).forEach(t => {
    if (!t.date || !t.date.startsWith(targetYear)) return;
    const fund = fundMap[t.fundId];
    if (!fund) return;

    const amt = (t.type === 'BUY' ? 1 : -1) * (parseFloat(t.amount) || 0);
    const nameUp = (fund.name || '').toUpperCase();
    const symUp = (fund.symbol || '').toUpperCase();
    const combined = `${nameUp} ${symUp}`;

    if (combined.includes('THAIESG') || combined.includes('THAI ESG') || combined.includes('TESG') || combined.includes('ESG')) {
      thaiEsgUsed += amt;
    } else if (combined.includes('RMF')) {
      rmfUsed += amt;
    } else if (fund.catId === 'ins' || combined.includes('ประกัน') || combined.includes('LIFE') || combined.includes('INS')) {
      insUsed += amt;
    }
  });

  // 2. ดึงยอด PVD เฉพาะส่วนตนเอง (pfSelf) จาก db.passiveIncomeData ของทุกเดือนในปีภาษีนั้น
  let pfSelfUsed = 0;
  let pfEmployerTotal = 0;
  Object.keys(db.passiveIncomeData || {}).forEach(m => {
    if (m.startsWith(targetYear + '-')) {
      const entry = db.passiveIncomeData[m] || {};
      pfSelfUsed += Math.max(0, parseFloat(entry.pfSelf) || 0);
      pfEmployerTotal += Math.max(0, parseFloat(entry.pfEmployer) || 0);
    }
  });

  rmfUsed = Math.max(0, rmfUsed);
  thaiEsgUsed = Math.max(0, thaiEsgUsed);
  insUsed = Math.max(0, insUsed);

  const isPvdOver15Pct = annualIncome > 0 && pfSelfUsed > (annualIncome * 0.15);
  const pvdSelfDeductible = Math.min(pfSelfUsed, pvdSelfMax);
  const retirementTotalUsed = rmfUsed + pvdSelfDeductible;

  const employerNote = pfEmployerTotal > 0
    ? ` (ไม่รวมนายจ้าง ฿${formatNumber(pfEmployerTotal)})`
    : ' (ไม่รวมส่วนสมทบนายจ้าง)';

  const pvdWarning = isPvdOver15Pct
    ? `⚠️ PVD ส่วนตนเองเกินเพดาน 15% ของรายได้ (นับลดหย่อนสูงสุด ฿${formatNumber(pvdSelfMax)})`
    : '';

  return {
    year: targetYear,
    annualIncome,
    pfSelfUsed,
    pfEmployerTotal,
    items: [
      {
        id: 'rmf',
        label: 'RMF + PVD ส่วนตนเอง (ลดหย่อนภาษี)',
        sublabel: `RMF ฿${formatNumber(rmfUsed)} + PVD ตนเอง ฿${formatNumber(pfSelfUsed)}${employerNote}`,
        warning: pvdWarning,
        used: retirementTotalUsed,
        cap: retirementCombinedCap,
        color: 'blue',
        icon: 'fa-shield-halved'
      },
      {
        id: 'thaiesg',
        label: 'กองทุน Thai ESG',
        sublabel: 'แยกวงเงินจากกลุ่มเกษียณ (สูงสุด 30% ไม่เกิน 3 แสน)',
        warning: '',
        used: thaiEsgUsed,
        cap: thaiEsgMax,
        color: 'emerald',
        icon: 'fa-leaf'
      },
      {
        id: 'ins',
        label: 'ประกันชีวิต / สะสมทรัพย์',
        sublabel: 'ดึงจากหมวดประกันหรือกองทุนที่มีคำว่า "ประกัน"',
        warning: '',
        used: insUsed,
        cap: insMax,
        color: 'rose',
        icon: 'fa-heart-pulse'
      }
    ]
  };
}

function renderTaxQuotaTracker() {
  const container = document.getElementById('tax-quota-list');
  const yearSelect = document.getElementById('tax-year-select');
  const summaryEl = document.getElementById('tax-quota-total-summary');
  if (!container) return;

  const year = yearSelect ? yearSelect.value : String(new Date().getFullYear());
  const stats = getTaxQuotaStats(year);

  let totalUsed = 0;
  let totalCap = 0;
  container.innerHTML = '';

  const colorMap = {
    blue: { bar: 'bg-blue-600', badge: 'bg-blue-50 text-blue-700 border-blue-200', icon: 'text-blue-600' },
    emerald: { bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: 'text-emerald-600' },
    rose: { bar: 'bg-rose-500', badge: 'bg-rose-50 text-rose-700 border-rose-200', icon: 'text-rose-600' }
  };

  stats.items.forEach(item => {
    totalUsed += Math.min(item.used, item.cap);
    totalCap += item.cap;
    const pct = item.cap > 0 ? Math.min(100, (item.used / item.cap) * 100) : 0;
    const remaining = Math.max(0, item.cap - item.used);
    const isOver = item.used > item.cap;
    const theme = colorMap[item.color] || colorMap.blue;

    container.innerHTML += `
      <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
        <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1">
          <div>
            <p class="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <i class="fa-solid ${item.icon} ${theme.icon}"></i>
              <span>${item.label}</span>
            </p>
            <p class="text-[10px] text-slate-500 mt-0.5 sensitive-val">${item.sublabel}</p>
          </div>
          <div class="text-left sm:text-right">
            <span class="text-xs font-mono font-bold tabular-nums text-slate-900 sensitive-val">฿${formatNumber(item.used)}</span>
            <span class="text-[11px] font-mono tabular-nums text-slate-400"> / ฿${formatNumber(item.cap)}</span>
            <span class="ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${isOver ? 'bg-amber-100 text-amber-800 border-amber-300' : theme.badge}">
              ${isOver ? 'เกินเพดาน' : pct.toFixed(0) + '%'}
            </span>
          </div>
        </div>
        <div class="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
          <div class="${isOver ? 'bg-amber-500' : theme.bar} h-full rounded-full transition-all duration-500" style="width: ${pct.toFixed(1)}%"></div>
        </div>
        ${item.warning ? `<p class="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg">${item.warning}</p>` : ''}
        <div class="flex justify-between text-[11px] font-semibold">
          <span class="text-slate-500">${remaining > 0 ? 'สิทธิ์คงเหลือที่ซื้อเพิ่มได้:' : 'ใช้สิทธิ์เต็มเพดานแล้ว'}</span>
          <span class="font-mono tabular-nums sensitive-val ${remaining > 0 ? 'text-blue-700 font-bold' : 'text-emerald-600 font-bold'}">
            ${remaining > 0 ? '฿' + formatNumber(remaining) : 'ครบ 100% ✓'}
          </span>
        </div>
      </div>
    `;
  });

  if (summaryEl) {
    const overallPct = totalCap > 0 ? ((totalUsed / totalCap) * 100).toFixed(1) : '0.0';
    summaryEl.innerText = `ใช้สิทธิ์รวมแล้ว ฿${formatNumber(totalUsed)} / ฿${formatNumber(totalCap)} (${overallPct}%)`;
  }
}

// ================= FEATURE 3.4: AI PORTFOLIO HEALTH CHECK =================
async function triggerAIPortfolioHealthCheck() {
  const allMonths = Object.keys(db.records || {}).sort();
  if (allMonths.length === 0 || !db.funds || db.funds.length === 0) {
    return alert('ยังไม่มีข้อมูลพอร์ตเพียงพอสำหรับการตรวจสุขภาพพอร์ตครับ กรุณาบันทึกยอดก่อน');
  }

  const resultBox = document.getElementById('health-ai-result-box');
  const loadingEl = document.getElementById('health-ai-loading');
  const contentEl = document.getElementById('health-ai-content');
  const btn = document.getElementById('btn-health-ai');

  if (resultBox) resultBox.classList.remove('hidden');
  if (loadingEl) loadingEl.classList.remove('hidden');
  if (contentEl) contentEl.innerHTML = '';
  if (btn) btn.disabled = true;

  try {
    const latestMonth = allMonths[allMonths.length - 1];
    const prevMonth = allMonths.length >= 2 ? allMonths[allMonths.length - 2] : null;
    const latestRec = db.records[latestMonth] || {};
    const prevRec = prevMonth ? (db.records[prevMonth] || {}) : null;

    let totalWealth = 0;
    let prevWealth = 0;
    const catTotals = { high: 0, med: 0, low: 0, ins: 0 };
    const subTotals = {};

    db.funds.forEach(f => {
      const val = latestRec[f.id] || 0;
      totalWealth += val;
      if (catTotals[f.catId] !== undefined) catTotals[f.catId] += val;
      if (prevRec) prevWealth += (prevRec[f.id] || 0);

      if (f.subCategories && f.subCategories.length > 0) {
        f.subCategories.forEach(s => {
          const sName = (s.name || '').trim() || 'อื่นๆ';
          subTotals[sName] = (subTotals[sName] || 0) + val * ((s.weight || 0) / 100);
        });
      } else {
        subTotals['ยังไม่ได้ระบุประเภทย่อย'] = (subTotals['ยังไม่ได้ระบุประเภทย่อย'] || 0) + val;
      }
    });

    const momDiff = prevMonth ? (totalWealth - prevWealth) : 0;
    const momPct = prevWealth > 0 ? ((momDiff / prevWealth) * 100).toFixed(2) : 'N/A';

    const catLines = Object.keys(db.categories || {}).map(cId => {
      const pct = totalWealth > 0 ? ((catTotals[cId] / totalWealth) * 100).toFixed(1) : '0.0';
      return `  - ${db.categories[cId].name}: ${formatNumber(catTotals[cId])} บาท (${pct}%)`;
    }).join('\n');

    const subLines = Object.entries(subTotals)
      .sort((a, b) => b[1] - a[1])
      .map(([name, val]) => {
        const pct = totalWealth > 0 ? ((val / totalWealth) * 100).toFixed(1) : '0.0';
        const target = (db.allocationSettings || {})[name];
        const targetTxt = target !== undefined ? ` | เป้าหมาย ${target}%` : '';
        return `  - ${name}: ${formatNumber(val)} บาท (${pct}%${targetTxt})`;
      }).join('\n');

    // Passive Income ล่าสุด
    const pData = (db.passiveIncomeData && db.passiveIncomeData[latestMonth]) || {};
    const passiveVal = typeof getPassiveIncomeForMonth === 'function' ? getPassiveIncomeForMonth(latestMonth) : 0;

    // Retirement Milestone
    const retStats = getRetirementMilestoneStats();

    // Tax Quota ปีปัจจุบัน
    const currentYear = String(new Date().getFullYear());
    const taxStats = getTaxQuotaStats(currentYear);
    const taxLines = taxStats.items.map(it => {
      const rem = Math.max(0, it.cap - it.used);
      return `  - ${it.label}: ใช้แล้ว ${formatNumber(it.used)} / เพดาน ${formatNumber(it.cap)} บาท (คงเหลือ ${formatNumber(rem)} บาท) [${it.sublabel}]`;
    }).join('\n');

    const summaryText = `
- เดือนข้อมูลล่าสุด: ${latestMonth}
- มูลค่าพอร์ตรวมทั้งหมด: ${formatNumber(totalWealth)} บาท (เปลี่ยนแปลงจากเดือนก่อน ${prevMonth || '-'}: ${momDiff >= 0 ? '+' : ''}${formatNumber(momDiff)} บาท หรือ ${momPct}%)
- สัดส่วนตามกลุ่มสภาพคล่อง:
${catLines}
- สัดส่วนตามประเภทย่อย (Sub-Category):
${subLines}
- กระแสเงินสดและ Passive Income เดือนล่าสุด (${latestMonth}):
  - Active Income: ${formatNumber(pData.activeIncome || 0)} บาท
  - Expenses: ${formatNumber(pData.expenses || 0)} บาท
  - Passive Income ที่คำนวณได้: ${passiveVal >= 0 ? '+' : ''}${formatNumber(passiveVal)} บาท
- ความคืบหน้าแผนเกษียณ:
  - อายุปัจจุบัน ${retStats.currentAge} ปี -> เป้าหมายเกษียณ ${retStats.retireAge} ปี (เหลือ ${retStats.yearsToRetire} ปี)
  - เป้าหมายเงินเกษียณรวมเงินเฟ้อ: ${formatNumber(retStats.totalTargetNeeded)} บาท
  - ความคืบหน้าปัจจุบัน: ${retStats.progressPct.toFixed(1)}% (ต้องออมเพิ่มเฉลี่ย ${formatNumber(retStats.monthlySavingNeeded)} บาท/เดือน)
- สิทธิ์ลดหย่อนภาษีปี ${currentYear}:
${taxLines}
    `;

    // ✅ เรียกใช้ gemini-3.5-flash-lite ผ่าน api-gemini.js
    const brief = await analyzePortfolioHealthWithGemini(summaryText);

    if (brief && contentEl) {
      let formattedHtml = brief
        .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
        .replace(/### (.*?)\n/g, '<h4 class="font-bold text-slate-800 text-sm mt-3 mb-1">$1</h4>')
        .replace(/## (.*?)\n/g, '<h3 class="font-bold text-indigo-700 text-sm mt-4 mb-1.5 pb-1 border-b border-indigo-100">$1</h3>')
        .replace(/\n/g, '<br>');
      contentEl.innerHTML = formattedHtml;
      showToast('สรุปสุขภาพพอร์ตด้วย AI สำเร็จ!');
    }
  } catch (err) {
    console.error("AI Health Check Trigger Error:", err);
    alert('เกิดข้อผิดพลาดในการตรวจสุขภาพพอร์ต: ' + err.message);
  } finally {
    if (loadingEl) loadingEl.classList.add('hidden');
    if (btn) btn.disabled = false;
  }
}
