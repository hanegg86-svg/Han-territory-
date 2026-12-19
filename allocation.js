// ================= ALLOCATION MODULE =================
let historicalAllocChart = null;

function initAllocationTab() {
  const sortedMonths = Object.keys(db.records || {}).sort();
  const monthSelect = document.getElementById('alloc-month-select');
  if(monthSelect) {
    monthSelect.innerHTML = '';
    if (sortedMonths.length === 0) {
      monthSelect.innerHTML = `<option value="${getCurrentMonth()}">${getCurrentMonth()}</option>`;
    } else {
      sortedMonths.forEach(m => {
        monthSelect.innerHTML += `<option value="${m}">${m}</option>`;
      });
      monthSelect.value = sortedMonths[sortedMonths.length - 1];
    }
  }

  let uniqueSubs = getAllUniqueSubCategories();
  if((db.funds || []).some(f => !f.subCategories || f.subCategories.length === 0)) {
    uniqueSubs.push('ยังไม่ได้ระบุประเภทย่อย');
  }

  if (selectedSubCatsForCompare.length === 0) {
    selectedSubCatsForCompare = [...uniqueSubs];
  } else {
    selectedSubCatsForCompare = selectedSubCatsForCompare
      .map(s => s.trim())
      .filter(s => uniqueSubs.includes(s));
    if(selectedSubCatsForCompare.length === 0) selectedSubCatsForCompare = [...uniqueSubs];
  }

  renderSubCatCheckboxes(uniqueSubs);
  renderAllocationTargetInputs();
  calculateAllocation(false);
}

function renderSubCatCheckboxes(uniqueSubs) {
  const container = document.getElementById('alloc-subcat-checkboxes');
  if(!container) return;
  container.innerHTML = '';

  if (uniqueSubs.length === 0) {
    container.innerHTML = `<span class="text-xs text-slate-400 italic">ไม่มีข้อมูลประเภทย่อยในระบบ</span>`;
    return;
  }

  uniqueSubs.forEach(sub => {
    const cleanSub = sub.trim();
    const isChecked = selectedSubCatsForCompare.map(s => s.trim()).includes(cleanSub);
    const safeSub = escapeHtml(cleanSub);
    container.innerHTML += `
      <label class="flex items-center space-x-1.5 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-sm cursor-pointer hover:bg-slate-50 text-xs font-bold">
        <input type="checkbox" value="${safeSub}" ${isChecked ? 'checked' : ''} onchange="onSubCatFilterChange(this)" class="rounded text-blue-600 focus:ring-blue-500">
        <span class="text-slate-700">${safeSub}</span>
      </label>
    `;
  });
}

function onSubCatFilterChange(cb) {
  const val = (cb.value || '').trim();
  if(cb.checked) {
    if(!selectedSubCatsForCompare.map(s => s.trim()).includes(val)) selectedSubCatsForCompare.push(val);
  } else {
    selectedSubCatsForCompare = selectedSubCatsForCompare.filter(s => s.trim() !== val);
  }
  renderAllocationTargetInputs();
  calculateAllocation(false);
}

function toggleSelectAllSubCats(isSelectAll) {
  let uniqueSubs = getAllUniqueSubCategories();
  if((db.funds || []).some(f => !f.subCategories || f.subCategories.length === 0)) uniqueSubs.push('ยังไม่ได้ระบุประเภทย่อย');

  selectedSubCatsForCompare = isSelectAll ? [...uniqueSubs] : [];
  renderSubCatCheckboxes(uniqueSubs);
  renderAllocationTargetInputs();
  calculateAllocation(false);
}

function renderAllocationTargetInputs() {
  const container = document.getElementById('alloc-target-inputs-container');
  if(!container) return;
  container.innerHTML = '';

  if(selectedSubCatsForCompare.length === 0) {
    container.innerHTML = `<p class="text-xs text-rose-500 font-bold italic">⚠️ กรุณาเลือกประเภทย่อยอย่างน้อย 1 รายการที่ตัวกรองด้านบนเพื่อเปรียบเทียบ</p>`;
    return;
  }

  selectedSubCatsForCompare.forEach((subNameRaw, index) => {
    const subName = subNameRaw.trim();
    let savedWeight = (db.allocationSettings || {})[subName];
    if (savedWeight === undefined) {
      savedWeight = index === 0 ? 100 : 0;
    }
    const safeSubName = escapeHtml(subName);

    container.innerHTML += `
      <div>
        <label class="block text-xs font-bold text-slate-700 mb-1">${safeSubName} (%)</label>
        <input type="number" id="alloc-target-${safeSubName}" data-subname="${safeSubName}" value="${savedWeight}" min="0" max="100"
               oninput="calculateAllocation(true)" class="w-full p-2 border border-slate-300 rounded-lg text-sm font-bold outline-none subcat-target-input tabular-nums">
      </div>
    `;
  });
}

function addNewSubCatTargetPrompt() {
  const name = prompt('ป้อนชื่อประเภทย่อยใหม่ที่ต้องการกำหนดเป้าหมายล่วงหน้า:');
  if(!name || name.trim() === '') return;
  const subName = name.trim();
  if (!db.allocationSettings) db.allocationSettings = {};
  db.allocationSettings[subName] = 0;
  if(!selectedSubCatsForCompare.map(s => s.trim()).includes(subName)) selectedSubCatsForCompare.push(subName);
  saveDB();

  let uniqueSubs = getAllUniqueSubCategories();
  if((db.funds || []).some(f => !f.subCategories || f.subCategories.length === 0)) uniqueSubs.push('ยังไม่ได้ระบุประเภทย่อย');
  if(!uniqueSubs.includes(subName)) uniqueSubs.push(subName);

  renderSubCatCheckboxes(uniqueSubs);
  renderAllocationTargetInputs();
  calculateAllocation(true);
}

function calculateAllocation(shouldSaveState = false) {
  const inputs = document.querySelectorAll('.subcat-target-input');
  let targets = {};
  let sumTargets = 0;

  inputs.forEach(input => {
    const subName = (input.getAttribute('data-subname') || '').trim();
    const weight = parseFloat(input.value) || 0;
    targets[subName] = weight;
    sumTargets += weight;
  });

  if (shouldSaveState) {
    if (!db.allocationSettings) db.allocationSettings = {};
    inputs.forEach(input => {
      const subName = (input.getAttribute('data-subname') || '').trim();
      db.allocationSettings[subName] = parseFloat(input.value) || 0;
    });
    saveDB();
  }

  const badge = document.getElementById('alloc-sum-badge');
  const errorMsg = document.getElementById('alloc-error-msg');
  if(badge) badge.innerText = Number(sumTargets.toFixed(2)) + '%';

  if(badge && errorMsg) {
    if (Math.abs(sumTargets - 100) > 0.01 && inputs.length > 0) {
      badge.className = "px-2.5 py-1 text-xs font-extrabold rounded-lg bg-rose-500 text-white";
      errorMsg.classList.remove('hidden');
    } else {
      badge.className = "px-2.5 py-1 text-xs font-extrabold rounded-lg bg-emerald-500 text-white";
      errorMsg.classList.add('hidden');
    }
  }

  const monthSelect = document.getElementById('alloc-month-select');
  const targetMonth = monthSelect ? monthSelect.value : getCurrentMonth();

  const normalizedSelected = selectedSubCatsForCompare.map(s => s.trim());
  let totalWealthInGroup = 0;
  let currentSubTotals = {};

  if (db.records && db.records[targetMonth]) {
    (db.funds || []).forEach(f => {
      const fundVal = db.records[targetMonth][f.id] || 0;

      if(f.subCategories && f.subCategories.length > 0) {
        f.subCategories.forEach(sub => {
          const sName = (sub.name || '').trim();
          if (normalizedSelected.includes(sName)) {
            if(!currentSubTotals[sName]) currentSubTotals[sName] = 0;
            const portion = fundVal * (sub.weight / 100);
            currentSubTotals[sName] += portion;
            totalWealthInGroup += portion;
          }
        });
      } else {
        if (normalizedSelected.includes('ยังไม่ได้ระบุประเภทย่อย')) {
          if(!currentSubTotals['ยังไม่ได้ระบุประเภทย่อย']) currentSubTotals['ยังไม่ได้ระบุประเภทย่อย'] = 0;
          currentSubTotals['ยังไม่ได้ระบุประเภทย่อย'] += fundVal;
          totalWealthInGroup += fundVal;
        }
      }
    });
  }

  const tableBody = document.getElementById('alloc-table-body');
  if(tableBody) tableBody.innerHTML = '';
  const adviceBox = document.getElementById('alloc-advice-box');
  if(adviceBox) adviceBox.innerHTML = '';

  let overweightAdvice = [];
  let underweightAdvice = [];

  normalizedSelected.forEach(subName => {
    const cVal = currentSubTotals[subName] || 0;
    const targetPct = targets[subName] || 0;
    const currentPct = totalWealthInGroup > 0 ? (cVal / totalWealthInGroup) * 100 : 0;

    const diffPct = currentPct - targetPct;
    const idealValue = totalWealthInGroup * (targetPct / 100);
    const diffCash = cVal - idealValue;

    const isOver = diffPct > 0;
    const formattedDiffPct = (diffPct >= 0 ? '+' : '') + diffPct.toFixed(1) + '%';
    const formattedDiffCash = (diffCash >= 0 ? '+' : '') + formatNumber(diffCash) + ' บ.';
    const safeSubName = escapeHtml(subName);

    if(tableBody) {
      tableBody.innerHTML += `
        <tr class="border-b border-slate-100 hover:bg-slate-50">
          <td class="p-3 font-bold text-slate-800">${safeSubName}</td>
          <td class="p-3 text-right font-mono tabular-nums">${targetPct}%</td>
          <td class="p-3 text-right font-mono tabular-nums text-slate-900 sensitive-val">฿${formatNumber(cVal)}</td>
          <td class="p-3 text-right font-mono tabular-nums">${currentPct.toFixed(1)}%</td>
          <td class="p-3 text-right font-mono tabular-nums font-bold ${Math.abs(diffPct) < 1.5 ? 'text-slate-500' : isOver ? 'text-amber-500' : 'text-rose-500'}">${formattedDiffPct}</td>
          <td class="p-3 text-right font-mono tabular-nums font-bold sensitive-val ${Math.abs(diffCash) < 10 ? 'text-slate-500' : isOver ? 'text-amber-500' : 'text-rose-500'}">${formattedDiffCash}</td>
        </tr>
      `;
    }

    if (totalWealthInGroup > 0 && Math.abs(diffPct) >= 1.0) {
      if (isOver) {
        overweightAdvice.push(`🔴 <b>${safeSubName}</b> มีสัดส่วนล้นในกลุ่มเปรียบเทียบอยู่ <b>${diffPct.toFixed(1)}%</b> (คิดเป็นเงินเกินประมาณ <b class="sensitive-val">${formatNumber(Math.abs(diffCash))} บาท</b>)`);
      } else {
        underweightAdvice.push(`🟢 <b>${safeSubName}</b> มีสัดส่วนขาดเป้าในกลุ่มอยู่ <b>${Math.abs(diffPct).toFixed(1)}%</b> (ควรเติมเงินเพิ่มประมาณ <b class="sensitive-val">${formatNumber(Math.abs(diffCash))} บาท</b>)`);
      }
    }
  });

  if(adviceBox) {
    if (normalizedSelected.length === 0) {
      adviceBox.innerHTML = `<li>⚠️ กรุณาเลือกเปิดใช้ตัวกรองประเภทย่อยด้านบนเพื่อเปรียบเทียบพอร์ตการลงทุน</li>`;
    } else if (totalWealthInGroup === 0) {
      adviceBox.innerHTML = `<li>⚠️ ไม่พบข้อมูลยอดเงินของกลุ่มประเภทย่อยที่เลือกในรอบเดือน <b>${targetMonth}</b></li>`;
    } else if (overweightAdvice.length === 0 && underweightAdvice.length === 0) {
      adviceBox.innerHTML = `<li>🎉 สมดุลดีเยี่ยม! กลุ่มประเภทย่อยที่คุณเลือกเปรียบเทียบกระจายสัดส่วนได้ตรงเป้าเป๊ะ 100% ครบถ้วนแล้วครับ</li>`;
    } else {
      overweightAdvice.forEach(adv => adviceBox.innerHTML += `<li>${adv}</li>`);
      underweightAdvice.forEach(adv => adviceBox.innerHTML += `<li>${adv}</li>`);
    }
  }

  const donutCanvas = document.getElementById('allocationChart');
  if(donutCanvas) {
    const ctxDonut = donutCanvas.getContext('2d');
    if (allocChart) allocChart.destroy();

    const donutLabels = normalizedSelected;
    const actualData = normalizedSelected.map(sub => totalWealthInGroup > 0 ? ((currentSubTotals[sub] || 0) / totalWealthInGroup) * 100 : 0);
    const targetData = normalizedSelected.map(sub => targets[sub] || 0);
    const donutColors = normalizedSelected.map((_, idx) => SUB_COLORS[idx % SUB_COLORS.length]);

    allocChart = new Chart(ctxDonut, {
      type: 'doughnut',
      data: {
        labels: donutLabels,
        datasets: [
          {
            label: 'สัดส่วนจริงในกลุ่ม (%)',
            data: actualData,
            backgroundColor: donutColors,
            borderColor: '#ffffff',
            borderWidth: 2,
            weight: 1.5
          },
          {
            label: 'เป้าหมายในกลุ่ม (%)',
            data: targetData,
            backgroundColor: donutColors.map(c => c + '33'),
            borderColor: donutColors,
            borderWidth: 1,
            weight: 0.8
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'right',
            labels: { boxWidth: 12, font: { weight: 'bold', size: 11 } }
          }
        },
        cutout: '50%'
      }
    });
  }

  const sortedMonths = Object.keys(db.records || {}).sort();
  renderPortfolioTrendChart(sortedMonths);
  renderHistoricalAllocationChart();
  renderHistoricalAllocationTable();
  calculateDcaRebalance();
}

// ================= SMART CASH DCA REBALANCING ROUTER =================
function calculateDcaRebalance() {
  const dcaInput = document.getElementById('dca-amount-input');
  const dcaTbody = document.getElementById('alloc-dca-table-body');
  if (!dcaTbody) return;
  dcaTbody.innerHTML = '';

  const dcaAmount = dcaInput ? parseLocalNumber(dcaInput.value) : 0;

  const monthSelect = document.getElementById('alloc-month-select');
  const targetMonth = monthSelect ? monthSelect.value : getCurrentMonth();

  const inputs = document.querySelectorAll('.subcat-target-input');
  let targets = {};
  inputs.forEach(input => {
    const subName = (input.getAttribute('data-subname') || '').trim();
    targets[subName] = parseFloat(input.value) || 0;
  });

  const normalizedSelected = selectedSubCatsForCompare.map(s => s.trim());
  let currentSubTotals = {};
  let totalWealthInGroup = 0;

  if (db.records && db.records[targetMonth]) {
    (db.funds || []).forEach(f => {
      const fundVal = db.records[targetMonth][f.id] || 0;
      if (f.subCategories && f.subCategories.length > 0) {
        f.subCategories.forEach(sub => {
          const sName = (sub.name || '').trim();
          if (normalizedSelected.includes(sName)) {
            if (!currentSubTotals[sName]) currentSubTotals[sName] = 0;
            const portion = fundVal * (sub.weight / 100);
            currentSubTotals[sName] += portion;
            totalWealthInGroup += portion;
          }
        });
      } else {
        if (normalizedSelected.includes('ยังไม่ได้ระบุประเภทย่อย')) {
          if (!currentSubTotals['ยังไม่ได้ระบุประเภทย่อย']) currentSubTotals['ยังไม่ได้ระบุประเภทย่อย'] = 0;
          currentSubTotals['ยังไม่ได้ระบุประเภทย่อย'] += fundVal;
          totalWealthInGroup += fundVal;
        }
      }
    });
  }

  if (normalizedSelected.length === 0) {
    dcaTbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-slate-400">กรุณาเลือกประเภทย่อยเพื่อคำนวณ</td></tr>`;
    return;
  }

  const projectedTotalWealth = totalWealthInGroup + dcaAmount;

  // 1. คำนวณหา Gap ขาดเป้าของแต่ละหมวด
  let shortfalls = {};
  let totalShortfall = 0;

  normalizedSelected.forEach(subName => {
    const cVal = currentSubTotals[subName] || 0;
    const targetPct = targets[subName] || 0;
    const idealVal = projectedTotalWealth * (targetPct / 100);
    const gap = Math.max(0, idealVal - cVal);
    shortfalls[subName] = gap;
    totalShortfall += gap;
  });

  // 2. จัดสรรเงินงวดใหม่ตามสัดส่วน Shortfall
  let allocations = {};

  if (dcaAmount > 0) {
    if (totalShortfall > 0) {
      if (dcaAmount <= totalShortfall) {
        normalizedSelected.forEach(subName => {
          allocations[subName] = dcaAmount * (shortfalls[subName] / totalShortfall);
        });
      } else {
        let remainingCash = dcaAmount - totalShortfall;
        normalizedSelected.forEach(subName => {
          const targetPct = targets[subName] || 0;
          allocations[subName] = shortfalls[subName] + (remainingCash * (targetPct / 100));
        });
      }
    } else {
      normalizedSelected.forEach(subName => {
        const targetPct = targets[subName] || 0;
        allocations[subName] = dcaAmount * (targetPct / 100);
      });
    }
  } else {
    normalizedSelected.forEach(subName => allocations[subName] = 0);
  }

  // 3. แสดงผลลงในตาราง
  normalizedSelected.forEach(subName => {
    const cVal = currentSubTotals[subName] || 0;
    const targetPct = targets[subName] || 0;
    const addVal = allocations[subName] || 0;
    const postVal = cVal + addVal;
    const postPct = projectedTotalWealth > 0 ? (postVal / projectedTotalWealth) * 100 : 0;
    const safeSub = escapeHtml(subName);

    dcaTbody.innerHTML += `
      <tr class="border-b border-slate-100 hover:bg-slate-50">
        <td class="p-3 font-bold text-slate-800">${safeSub}</td>
        <td class="p-3 text-right font-mono tabular-nums">${targetPct}%</td>
        <td class="p-3 text-right font-mono tabular-nums text-slate-600 sensitive-val">฿${formatNumber(cVal)}</td>
        <td class="p-3 text-right font-mono tabular-nums font-bold bg-emerald-50/50 text-emerald-700 sensitive-val">
          ${addVal > 0 ? '+฿' + formatNumber(addVal) : '-'}
        </td>
        <td class="p-3 text-right font-mono tabular-nums font-bold text-slate-900 sensitive-val">฿${formatNumber(postVal)}</td>
        <td class="p-3 text-right font-mono tabular-nums font-bold ${Math.abs(postPct - targetPct) < 1.0 ? 'text-emerald-600' : 'text-blue-600'}">
          ${postPct.toFixed(1)}%
        </td>
      </tr>
    `;
  });
}

function renderPortfolioTrendChart(monthsArray) {
  const lineCanvas = document.getElementById('portfolioTrendChart');
  if(!lineCanvas) return;
  const ctxLine = lineCanvas.getContext('2d');
  if (trendChart) trendChart.destroy();

  let datasets = [];
  const normalizedSelected = selectedSubCatsForCompare.map(s => s.trim());

  normalizedSelected.forEach((subName, index) => {
    let subDataTrend = [];
    monthsArray.forEach(m => {
      let monthVal = 0;
      (db.funds || []).forEach(f => {
        const val = (db.records && db.records[m]) ? db.records[m][f.id] || 0 : 0;
        if (f.subCategories && f.subCategories.length > 0) {
          f.subCategories.forEach(s => {
            if ((s.name || '').trim() === subName) monthVal += val * ((s.weight || 0) / 100);
          });
        } else if (subName === 'ยังไม่ได้ระบุประเภทย่อย') {
          monthVal += val;
        }
      });
      subDataTrend.push(monthVal);
    });

    datasets.push({
      label: subName,
      data: subDataTrend,
      borderColor: SUB_COLORS[index % SUB_COLORS.length],
      borderWidth: 2.5,
      pointRadius: 2,
      backgroundColor: 'transparent',
      fill: false,
      tension: 0.1
    });
  });

  trendChart = new Chart(ctxLine, {
    type: 'line',
    data: {
      labels: monthsArray,
      datasets: datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 6, font: { weight: 'bold', size: 11 } } } },
      scales: { y: { ticks: { callback: function(value) { if (value >= 1000000) return (value / 1000000).toFixed(1) + 'M'; if (value >= 1000) return (value / 1000).toFixed(0) + 'k'; return value; } } } }
    }
  });
}

// ฟังก์ชันวาดกราฟแท่งแนวตั้งสะสม 100% (Vertical 100% Stacked Bar Chart)
function renderHistoricalAllocationChart() {
  const canvas = document.getElementById('historicalAllocChart');
  if(!canvas) return;
  const ctx = canvas.getContext('2d');
  if (historicalAllocChart) historicalAllocChart.destroy();

  const currentYear = new Date().getFullYear();
  const years = [currentYear - 3, currentYear - 2, currentYear - 1, currentYear];
  const xLabels = years.map((y, idx) => idx === 3 ? `ปีปัจจุบัน (${y})` : `ย้อนหลัง ${3 - idx} ปี (${y})`);

  // เคารพตัวกรองที่ผู้ใช้เลือกไว้ (ไม่บังคับใส่ 'ยังไม่ได้ระบุประเภทย่อย' หากผู้ใช้ติ๊กออก)
  let subCatsToDisplay = [];
  if (selectedSubCatsForCompare && selectedSubCatsForCompare.length > 0) {
    subCatsToDisplay = selectedSubCatsForCompare.map(s => s.trim());
  } else {
    subCatsToDisplay = getAllUniqueSubCategories();
    if ((db.funds || []).some(f => !f.subCategories || f.subCategories.length === 0)) {
      if (!subCatsToDisplay.includes('ยังไม่ได้ระบุประเภทย่อย')) {
        subCatsToDisplay.push('ยังไม่ได้ระบุประเภทย่อย');
      }
    }
  }

  let yearTotals = {};
  let yearSubTotals = {};

  years.forEach(y => {
    yearTotals[y] = 0;
    yearSubTotals[y] = {};

    const monthsInYear = Object.keys(db.records || {}).filter(m => m.startsWith(y.toString())).sort();
    if (monthsInYear.length > 0) {
      const lastMonth = monthsInYear[monthsInYear.length - 1];
      const monthData = db.records[lastMonth] || {};

      (db.funds || []).forEach(f => {
        const val = monthData[f.id] || 0;
        if (val > 0) {
          if (f.subCategories && f.subCategories.length > 0) {
            f.subCategories.forEach(s => {
              const sName = (s.name || '').trim();
              if (subCatsToDisplay.includes(sName)) {
                const portion = val * ((s.weight || 0) / 100);
                yearSubTotals[y][sName] = (yearSubTotals[y][sName] || 0) + portion;
                yearTotals[y] += portion;
              }
            });
          } else {
            const defaultSub = 'ยังไม่ได้ระบุประเภทย่อย';
            if (subCatsToDisplay.includes(defaultSub)) {
              yearSubTotals[y][defaultSub] = (yearSubTotals[y][defaultSub] || 0) + val;
              yearTotals[y] += val;
            }
          }
        }
      });
    }
  });

  let datasets = subCatsToDisplay.map((subName, index) => {
    const data = years.map(y => {
      const total = yearTotals[y] || 0;
      const subVal = (yearSubTotals[y] && yearSubTotals[y][subName]) || 0;
      return total > 0 ? parseFloat(((subVal / total) * 100).toFixed(1)) : 0;
    });

    return {
      label: subName,
      data: data,
      backgroundColor: SUB_COLORS[index % SUB_COLORS.length],
      borderWidth: 1,
      borderColor: '#ffffff'
    };
  });

  historicalAllocChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: xLabels,
      datasets: datasets
    },
    options: {
      indexAxis: 'x',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, boxWidth: 8, font: { weight: 'bold', size: 10 } }
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              return ` ${context.dataset.label}: ${context.raw}%`;
            }
          }
        }
      },
      scales: {
        x: {
          stacked: true,
          ticks: { font: { weight: 'bold', size: 11 } }
        },
        y: {
          stacked: true,
          min: 0,
          max: 100,
          ticks: { callback: v => v + '%' }
        }
      }
    }
  });
}

function renderHistoricalAllocationTable() {
  const tbody = document.getElementById('alloc-history-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  const currentYear = new Date().getFullYear();
  // index 0: ปีปัจจุบัน, 1: ย้อนหลัง 1 ปี, 2: ย้อนหลัง 2 ปี, 3: ย้อนหลัง 3 ปี
  const years = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3];

  years.forEach((y, idx) => {
    const headEl = document.getElementById(`alloc-head-year-${idx}`);
    if (headEl) {
      headEl.innerText = idx === 0 ? `ปีปัจจุบัน (${y})` : `ย้อนหลัง ${idx} ปี (${y})`;
    }
  });

  // เคารพตัวกรองที่ผู้ใช้เลือกไว้
  let subCatsToDisplay = [];
  if (selectedSubCatsForCompare && selectedSubCatsForCompare.length > 0) {
    subCatsToDisplay = selectedSubCatsForCompare.map(s => s.trim());
  } else {
    subCatsToDisplay = getAllUniqueSubCategories();
    if ((db.funds || []).some(f => !f.subCategories || f.subCategories.length === 0)) {
      if (!subCatsToDisplay.includes('ยังไม่ได้ระบุประเภทย่อย')) {
        subCatsToDisplay.push('ยังไม่ได้ระบุประเภทย่อย');
      }
    }
  }

  let yearTotals = {};
  let yearSubTotals = {};

  years.forEach(y => {
    yearTotals[y] = 0;
    yearSubTotals[y] = {};

    const monthsInYear = Object.keys(db.records || {}).filter(m => m.startsWith(y.toString())).sort();
    if (monthsInYear.length > 0) {
      const lastMonth = monthsInYear[monthsInYear.length - 1];
      const monthData = db.records[lastMonth] || {};

      (db.funds || []).forEach(f => {
        const val = monthData[f.id] || 0;
        if (val > 0) {
          if (f.subCategories && f.subCategories.length > 0) {
            f.subCategories.forEach(s => {
              const sName = (s.name || '').trim();
              if (subCatsToDisplay.includes(sName)) {
                const portion = val * ((s.weight || 0) / 100);
                yearSubTotals[y][sName] = (yearSubTotals[y][sName] || 0) + portion;
                yearTotals[y] += portion;
              }
            });
          } else {
            const defaultSub = 'ยังไม่ได้ระบุประเภทย่อย';
            if (subCatsToDisplay.includes(defaultSub)) {
              yearSubTotals[y][defaultSub] = (yearSubTotals[y][defaultSub] || 0) + val;
              yearTotals[y] += val;
            }
          }
        }
      });
    }
  });

  const inputs = document.querySelectorAll('.subcat-target-input');
  let targets = {};
  inputs.forEach(input => {
    const subName = (input.getAttribute('data-subname') || '').trim();
    if (subName) targets[subName] = parseFloat(input.value) || 0;
  });

  subCatsToDisplay.forEach(subName => {
    const safeSub = escapeHtml(subName);
    const targetPct = targets[subName] !== undefined ? targets[subName] : ((db.allocationSettings || {})[subName] || 0);

    let rowHtml = `
      <tr class="border-b border-slate-100 hover:bg-slate-50">
        <td class="p-3 font-bold text-slate-800">${safeSub}</td>
        <td class="p-3 text-right font-mono tabular-nums text-blue-600 font-bold">${targetPct}%</td>
    `;

    let pcts = [];
    years.forEach((y, idx) => {
      const total = yearTotals[y] || 0;
      const subVal = (yearSubTotals[y] && yearSubTotals[y][subName]) || 0;
      const pct = total > 0 ? (subVal / total) * 100 : null;
      pcts.push(pct);

      const cellBg = idx === 0 ? 'bg-blue-50/40 font-bold text-slate-900' : '';
      const textDisplay = pct !== null ? `${pct.toFixed(1)}%` : '<span class="text-slate-300 italic">N/A</span>';

      rowHtml += `<td class="p-3 text-right font-mono tabular-nums ${cellBg}">${textDisplay}</td>`;
    });

    const currPct = pcts[0];

    // ค้นหาค่า % ย้อนหลังที่เก่าที่สุดที่มีข้อมูลจริง (วนลูปจาก ย้อนหลัง 3 ปี -> 2 ปี -> 1 ปี)
    let comparePct = null;
    for (let i = 3; i >= 1; i--) {
      if (pcts[i] !== null && pcts[i] !== undefined) {
        comparePct = pcts[i];
        break;
      }
    }

    let trendBadge = `<span class="text-slate-300">-</span>`;
    if (currPct !== null && comparePct !== null) {
      const diff = currPct - comparePct;
      if (Math.abs(diff) < 0.5) {
        trendBadge = `<span class="text-slate-500 bg-slate-100 px-2 py-0.5 rounded text-[10px] font-bold"><i class="fa-solid fa-minus mr-1"></i>คงที่</span>`;
      } else if (diff > 0) {
        trendBadge = `<span class="text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded text-[10px] font-bold"><i class="fa-solid fa-arrow-up mr-1"></i>+${diff.toFixed(1)}%</span>`;
      } else {
        trendBadge = `<span class="text-rose-700 bg-rose-100 px-2 py-0.5 rounded text-[10px] font-bold"><i class="fa-solid fa-arrow-down mr-1"></i>${diff.toFixed(1)}%</span>`;
      }
    }

    rowHtml += `<td class="p-3 text-center">${trendBadge}</td></tr>`;
    tbody.innerHTML += rowHtml;
  });
}
