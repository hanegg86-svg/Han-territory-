// ================= PASSIVE INCOME MODULE =================

// ฟังก์ชันดึงยอดซื้อ PF/PVD จากประวัติการซื้อขายในเดือนนั้นๆ (ใช้เป็นข้อมูลอ้างอิง/Fallback)
function getMonthlyPFFromTransactions(targetMonth) {
  if (!db.transactions || !db.funds) return 0;

  const pfFundIds = db.funds
    .filter(f => {
      const name = (f.name || '').toUpperCase();
      const symbol = (f.symbol || '').toUpperCase();
      return name.includes('PF') || symbol.includes('PF') || name.includes('PROVIDENT') || symbol.includes('PVD') || name.includes('PVD');
    })
    .map(f => f.id);

  if (pfFundIds.length === 0) return 0;

  let totalPF = 0;
  db.transactions.forEach(t => {
    if (t.date && t.date.startsWith(targetMonth) && pfFundIds.includes(t.fundId)) {
      if (t.type === 'BUY') totalPF += (t.amount || 0);
      if (t.type === 'SELL') totalPF -= (t.amount || 0);
    }
  });

  return Math.max(0, totalPF);
}

// ดึงยอดเงินเข้า PVD/PF รวมของเดือน (รองรับทั้งแบบแยกส่วนตนเอง/นายจ้าง และข้อมูลเก่าที่เก็บเป็น pfTotal)
function getEffectivePFTotalForMonth(targetMonth) {
  const data = (db.passiveIncomeData && db.passiveIncomeData[targetMonth]) || {};
  if (data.pfSelf !== undefined || data.pfEmployer !== undefined) {
    return (parseFloat(data.pfSelf) || 0) + (parseFloat(data.pfEmployer) || 0);
  }
  if (data.pfTotal !== undefined) {
    return parseFloat(data.pfTotal) || 0;
  }
  return getMonthlyPFFromTransactions(targetMonth);
}

// คำนวณ Passive Income สำหรับเดือนที่กำหนด
function getPassiveIncomeForMonth(targetMonth) {
  const sortedMonths = Object.keys(db.records || {}).sort();
  const currentIndex = sortedMonths.indexOf(targetMonth);
  if (currentIndex <= 0) return 0;

  const prevMonth = sortedMonths[currentIndex - 1];

  const getMonthTotalWealth = (m) => {
    if (!m || !db.records || !db.records[m]) return 0;
    return (db.funds || []).reduce((sum, f) => sum + (db.records[m][f.id] || 0), 0);
  };

  const currentWealth = getMonthTotalWealth(targetMonth);
  const prevWealth = getMonthTotalWealth(prevMonth);
  const wealthDelta = currentWealth - prevWealth;

  const data = (db.passiveIncomeData && db.passiveIncomeData[targetMonth]) || {};
  const activeIncome = data.activeIncome || 0;
  const expenses = data.expenses || 0;
  const pfTotal = getEffectivePFTotalForMonth(targetMonth);

  return wealthDelta - activeIncome - pfTotal + expenses;
}

function initPassiveIncomeTab() {
  const monthSelect = document.getElementById('passive-month-select');
  if (!monthSelect) return;

  const sortedMonths = Object.keys(db.records || {}).sort();
  monthSelect.innerHTML = '';

  if (sortedMonths.length === 0) {
    const curr = getCurrentMonth();
    monthSelect.innerHTML = `<option value="${curr}" class="text-slate-900">${curr}</option>`;
    monthSelect.value = curr;
  } else {
    sortedMonths.forEach(m => {
      monthSelect.innerHTML += `<option value="${m}" class="text-slate-900">${m}</option>`;
    });
    monthSelect.value = sortedMonths[sortedMonths.length - 1];
  }

  // ตรวจสอบความถูกต้องของช่วงเวลากราฟ (ป้องกันช่วงเวลาค้างหลัง Restore JSON)
  const startEl = document.getElementById('pass-chart-start');
  const endEl = document.getElementById('pass-chart-end');
  if (startEl && endEl && sortedMonths.length > 0) {
    const minM = sortedMonths[0];
    const maxM = sortedMonths[sortedMonths.length - 1];
    if (!startEl.value || startEl.value < minM || startEl.value > maxM) {
      const defaultStartIdx = Math.max(0, sortedMonths.length - 12);
      startEl.value = sortedMonths[defaultStartIdx];
    }
    if (!endEl.value || endEl.value < minM || endEl.value > maxM) {
      endEl.value = maxM;
    }
  }

  loadPassiveIncomeInputs();
  calculatePassiveIncome(false);
}

function onPassiveMonthChange() {
  loadPassiveIncomeInputs();
  calculatePassiveIncome(false);
}

function loadPassiveIncomeInputs() {
  const monthSelect = document.getElementById('passive-month-select');
  if (!monthSelect) return;
  const month = monthSelect.value;

  if (!db.passiveIncomeData) db.passiveIncomeData = {};
  const data = db.passiveIncomeData[month] || {};

  const activeEl = document.getElementById('pass-active-income');
  const expEl = document.getElementById('pass-expenses');
  const pfSelfEl = document.getElementById('pass-pf-self');
  const pfEmpEl = document.getElementById('pass-pf-employer');
  const legacyNoteEl = document.getElementById('pass-pf-legacy-note');

  if (activeEl) activeEl.value = data.activeIncome ? formatNumber(data.activeIncome) : '';
  if (expEl) expEl.value = data.expenses ? formatNumber(data.expenses) : '';

  const hasSplitData = (data.pfSelf !== undefined || data.pfEmployer !== undefined);

  if (hasSplitData) {
    if (pfSelfEl) pfSelfEl.value = data.pfSelf ? formatNumber(data.pfSelf) : '';
    if (pfEmpEl) pfEmpEl.value = data.pfEmployer ? formatNumber(data.pfEmployer) : '';
    if (legacyNoteEl) legacyNoteEl.classList.add('hidden');
  } else {
    if (pfSelfEl) pfSelfEl.value = '';
    if (pfEmpEl) pfEmpEl.value = '';

    const legacyTotal = data.pfTotal !== undefined ? (parseFloat(data.pfTotal) || 0) : 0;
    const autoTxPF = getMonthlyPFFromTransactions(month);

    if (legacyNoteEl) {
      if (legacyTotal > 0) {
        legacyNoteEl.innerHTML = `<i class="fa-solid fa-circle-info mr-1"></i>ข้อมูลเดิมรวมไว้ <b>฿${formatNumber(legacyTotal)}</b> (กรอกแยก 2 ช่องด้านบนเพื่อใช้คิดลดหย่อนภาษี)`;
        legacyNoteEl.classList.remove('hidden');
      } else if (autoTxPF > 0) {
        legacyNoteEl.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles mr-1"></i>พบยอดซื้อ PVD/PF ในประวัติซื้อขาย <b>฿${formatNumber(autoTxPF)}</b> (กรุณากรอกแยกส่วนตนเอง/นายจ้าง)`;
        legacyNoteEl.classList.remove('hidden');
      } else {
        legacyNoteEl.classList.add('hidden');
      }
    }
  }
}

function savePassiveIncomeData() {
  const monthSelect = document.getElementById('passive-month-select');
  if (!monthSelect) return;
  const month = monthSelect.value;

  if (!db.passiveIncomeData) db.passiveIncomeData = {};
  const existing = db.passiveIncomeData[month] || {};

  const activeIncome = parseLocalNumber(document.getElementById('pass-active-income')?.value);
  const expenses = parseLocalNumber(document.getElementById('pass-expenses')?.value);

  const pfSelfRaw = (document.getElementById('pass-pf-self')?.value || '').trim();
  const pfEmpRaw = (document.getElementById('pass-pf-employer')?.value || '').trim();

  let newEntry = { activeIncome, expenses };

  if (pfSelfRaw !== '' || pfEmpRaw !== '') {
    const pfSelf = parseLocalNumber(pfSelfRaw);
    const pfEmployer = parseLocalNumber(pfEmpRaw);
    newEntry.pfSelf = pfSelf;
    newEntry.pfEmployer = pfEmployer;
    newEntry.pfTotal = pfSelf + pfEmployer;

    const legacyNoteEl = document.getElementById('pass-pf-legacy-note');
    if (legacyNoteEl) legacyNoteEl.classList.add('hidden');
  } else if (existing.pfSelf !== undefined || existing.pfEmployer !== undefined) {
    // ผู้ใช้ลบตัวเลขออกเองทั้ง 2 ช่อง
    newEntry.pfSelf = 0;
    newEntry.pfEmployer = 0;
    newEntry.pfTotal = 0;
  } else if (existing.pfTotal !== undefined) {
    // คงยอดรวมเก่าไว้จนกว่าผู้ใช้จะกรอกแยก 2 ช่อง
    newEntry.pfTotal = existing.pfTotal;
  }

  db.passiveIncomeData[month] = newEntry;
  saveDB();
}

function calculatePassiveIncome(shouldSave = true) {
  if (shouldSave) {
    savePassiveIncomeData();
  }

  const monthSelect = document.getElementById('passive-month-select');
  if (!monthSelect) return;
  const targetMonth = monthSelect.value;

  const sortedMonths = Object.keys(db.records || {}).sort();
  const currentIndex = sortedMonths.indexOf(targetMonth);
  const prevMonth = currentIndex > 0 ? sortedMonths[currentIndex - 1] : null;

  const getMonthTotalWealth = (m) => {
    if (!m || !db.records || !db.records[m]) return 0;
    return (db.funds || []).reduce((sum, f) => sum + (db.records[m][f.id] || 0), 0);
  };

  const currentWealth = getMonthTotalWealth(targetMonth);
  const prevWealth = getMonthTotalWealth(prevMonth);
  const wealthDelta = prevMonth ? (currentWealth - prevWealth) : 0;

  const activeIncome = parseLocalNumber(document.getElementById('pass-active-income')?.value);
  const expenses = parseLocalNumber(document.getElementById('pass-expenses')?.value);

  const pfSelfRaw = (document.getElementById('pass-pf-self')?.value || '').trim();
  const pfEmpRaw = (document.getElementById('pass-pf-employer')?.value || '').trim();

  let pfTotal = 0;
  if (pfSelfRaw !== '' || pfEmpRaw !== '') {
    pfTotal = parseLocalNumber(pfSelfRaw) + parseLocalNumber(pfEmpRaw);
  } else {
    pfTotal = getEffectivePFTotalForMonth(targetMonth);
  }

  // อัปเดตยอดรวม PVD ใน UI
  const pfTotalDisplayEl = document.getElementById('pass-pf-total-display');
  if (pfTotalDisplayEl) {
    pfTotalDisplayEl.innerText = '฿' + formatNumber(pfTotal);
  }

  const passiveIncome = prevMonth ? (wealthDelta - activeIncome - pfTotal + expenses) : 0;

  const deltaEl = document.getElementById('pass-wealth-delta-val');
  if (deltaEl) {
    if (!prevMonth) {
      deltaEl.innerText = '฿0.00 (เดือนเริ่มต้น)';
      deltaEl.className = 'text-lg font-bold tabular-nums text-slate-500 sensitive-val';
    } else {
      deltaEl.innerText = (wealthDelta >= 0 ? '+' : '') + '฿' + formatNumber(wealthDelta);
      deltaEl.className = `text-lg font-bold tabular-nums sensitive-val ${wealthDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`;
    }
  }

  const prevMonthTag = document.getElementById('pass-prev-month-tag');
  if (prevMonthTag) {
    prevMonthTag.innerText = prevMonth ? `เทียบกับ ${prevMonth}` : 'เป็นข้อมูลเดือนเริ่มต้น (ยังไม่มีรอบเปรียบเทียบ)';
  }

  const resultEl = document.getElementById('pass-result-val');
  const resultCard = document.getElementById('pass-result-card');
  if (resultEl) {
    if (!prevMonth) {
      resultEl.innerText = 'รอข้อมูลเดือนถัดไป';
    } else {
      resultEl.innerText = (passiveIncome >= 0 ? '+' : '') + '฿' + formatNumber(passiveIncome);
    }
  }

  if (resultCard) {
    if (!prevMonth) {
      resultCard.className = "p-5 rounded-2xl bg-gradient-to-br from-slate-600 to-slate-700 text-white shadow-lg space-y-1";
    } else if (passiveIncome >= 0) {
      resultCard.className = "p-5 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-lg space-y-1";
    } else {
      resultCard.className = "p-5 rounded-2xl bg-gradient-to-br from-rose-600 to-pink-700 text-white shadow-lg space-y-1";
    }
  }

  const ratioEl = document.getElementById('pass-ratio-val');
  if (ratioEl) {
    if (!prevMonth) {
      ratioEl.innerText = 'ระบบจะเริ่มคำนวณผลตอบแทนเมื่อมีข้อมูลตั้งแต่ 2 เดือนขึ้นไป';
    } else if (activeIncome > 0) {
      const ratio = (passiveIncome / activeIncome) * 100;
      ratioEl.innerText = `คิดเป็น ${ratio.toFixed(1)}% ของ Active Income`;
    } else {
      ratioEl.innerText = 'กรุณาระบุ Active Income เพื่อดูสัดส่วน';
    }
  }

  renderPassiveIncomeChart();
}

function renderPassiveIncomeChart() {
  const canvas = document.getElementById('passiveIncomeChart');
  if (!canvas) return;

  const sortedMonths = Object.keys(db.records || {}).sort();
  if (sortedMonths.length === 0) {
    if (passiveChart) { passiveChart.destroy(); passiveChart = null; }
    return;
  }

  const startEl = document.getElementById('pass-chart-start');
  const endEl = document.getElementById('pass-chart-end');

  if (startEl && !startEl.value) {
    const defaultStartIdx = Math.max(0, sortedMonths.length - 12);
    startEl.value = sortedMonths[defaultStartIdx];
  }
  if (endEl && !endEl.value) {
    endEl.value = sortedMonths[sortedMonths.length - 1];
  }

  const startMonth = startEl ? startEl.value : sortedMonths[0];
  const endMonth = endEl ? endEl.value : sortedMonths[sortedMonths.length - 1];

  const filteredMonths = sortedMonths.filter(m => m >= startMonth && m <= endMonth);

  const dataValues = filteredMonths.map(m => getPassiveIncomeForMonth(m));
  const backgroundColors = dataValues.map(v => v >= 0 ? 'rgba(16, 185, 129, 0.85)' : 'rgba(239, 68, 68, 0.85)');
  const borderColors = dataValues.map(v => v >= 0 ? '#10b981' : '#ef4444');

  const totalNetPassive = dataValues.reduce((sum, val) => sum + val, 0);
  const calculableMonthsCount = filteredMonths.filter(m => sortedMonths.indexOf(m) > 0).length;
  const monthsCount = calculableMonthsCount;
  const avgMonthlyPassive = calculableMonthsCount > 0 ? (totalNetPassive / calculableMonthsCount) : 0;

  const rangeTotalEl = document.getElementById('pass-range-total-val');
  const rangeLabelEl = document.getElementById('pass-range-label');
  const rangeCountEl = document.getElementById('pass-range-count-tag');
  const rangeAvgEl = document.getElementById('pass-range-avg-val');

  if (rangeTotalEl) {
    rangeTotalEl.innerText = (totalNetPassive >= 0 ? '+' : '') + '฿' + formatNumber(totalNetPassive);
    rangeTotalEl.className = `text-2xl font-black tabular-nums mt-0.5 sensitive-val ${totalNetPassive >= 0 ? 'text-emerald-400' : 'text-rose-400'}`;
  }
  if (rangeLabelEl) {
    rangeLabelEl.innerText = `ยอด Passive Income สุทธิสะสม (${startMonth} ถึง ${endMonth})`;
  }
  if (rangeCountEl) {
    rangeCountEl.innerText = `รวม ${monthsCount} เดือน`;
  }
  if (rangeAvgEl) {
    rangeAvgEl.innerText = `เฉลี่ย ${avgMonthlyPassive >= 0 ? '+' : ''}฿${formatNumber(avgMonthlyPassive)} / เดือน`;
  }

  if (passiveChart) {
    passiveChart.destroy();
  }

  const ctx = canvas.getContext('2d');
  passiveChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: filteredMonths,
      datasets: [{
        label: 'Passive Income (บาท)',
        data: dataValues,
        backgroundColor: backgroundColors,
        borderColor: borderColors,
        borderWidth: 1.5,
        borderRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: function(context) {
              let val = context.raw || 0;
              return ' Passive Income: ' + (val >= 0 ? '+' : '') + formatNumber(val) + ' บาท';
            }
          }
        }
      },
      scales: {
        y: {
          ticks: {
            callback: function(value) { return '฿' + (value / 1000).toFixed(0) + 'k'; }
          },
          grid: { color: 'rgba(226, 232, 240, 0.6)' }
        },
        x: {
          grid: { display: false }
        }
      }
    }
  });
}
