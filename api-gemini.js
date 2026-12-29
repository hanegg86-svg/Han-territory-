// ================= GEMINI API KEY MANAGEMENT =================
const GEMINI_MODEL = 'gemini-helium';
const GEMINI_OCR_MODEL = 'gemini-3.5-flash-lite';

function getGeminiEndpoint(apiKey, model = GEMINI_MODEL) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

// ดึงข้อความผลลัพธ์จาก Gemini (รองรับกรณีมีหลาย parts หรือ thinking parts)
function extractGeminiText(resData) {
  const parts = resData?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return '';
  const nonThoughtText = parts
    .filter(p => typeof p.text === 'string' && !p.thought)
    .map(p => p.text)
    .join('')
    .trim();
  if (nonThoughtText) return nonThoughtText;
  return parts
    .filter(p => typeof p.text === 'string')
    .map(p => p.text)
    .join('')
    .trim();
}

// แปลง Markdown จาก AI เป็น HTML อย่างปลอดภัย (ป้องกัน XSS และไม่ให้เครื่องหมาย < > หาย)
function formatAIMarkdownToSafeHtml(mdText, headingColorClass = 'text-blue-700') {
  const safe = escapeHtml(mdText || '');
  return safe
    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
    .replace(/^### (.*)$/gm, '<h4 class="font-bold text-slate-800 text-sm mt-3 mb-1">$1</h4>')
    .replace(/^## (.*)$/gm, `<h3 class="font-bold ${headingColorClass} text-sm mt-4 mb-1.5 pb-1 border-b border-slate-100">$1</h3>`)
    .replace(/\n/g, '<br>');
}
function getStoredApiKey() { return localStorage.getItem('GEMINI_API_KEY') || ''; }

function saveApiKey() {
  const input = document.getElementById('gemini-api-key-input');
  if(!input) return;
  const key = input.value.trim();
  if(!key) return alert('กรุณากรอก API Key ก่อนบันทึก');
  localStorage.setItem('GEMINI_API_KEY', key);
  updateApiKeyStatusBadge();
  showToast('บันทึก Gemini API Key เรียบร้อยแล้ว');
}

function clearApiKey() {
  if(confirm('ยืนยันลบ Gemini API Key ในเครื่องหรือไม่?')) {
    localStorage.removeItem('GEMINI_API_KEY');
    const input = document.getElementById('gemini-api-key-input');
    if(input) input.value = '';
    updateApiKeyStatusBadge();
    showToast('ลบ API Key เรียบร้อยแล้ว');
  }
}

function toggleApiKeyVisibility() {
  const input = document.getElementById('gemini-api-key-input');
  const icon = document.getElementById('toggle-key-icon');
  if(!input || !icon) return;
  if (input.type === 'password') {
    input.type = 'text';
    icon.classList.replace('fa-eye', 'fa-eye-slash');
  } else {
    input.type = 'password';
    icon.classList.replace('fa-eye-slash', 'fa-eye');
  }
}

function updateApiKeyStatusBadge() {
  const badge = document.getElementById('api-key-status-badge');
  const input = document.getElementById('gemini-api-key-input');
  const key = getStoredApiKey();

  if(input && key) input.value = key;

  if(badge) {
    if(key) {
      badge.className = "inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30";
      badge.innerHTML = `<i class="fa-solid fa-circle-check mr-1.5"></i> พร้อมใช้งาน Gemini API Key`;
    } else {
      badge.className = "inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30";
      badge.innerHTML = `<i class="fa-solid fa-triangle-exclamation mr-1.5"></i> ยังไม่ได้บันทึก API Key`;
    }
  }
}

// ================= GEMINI AI OCR SCAN NAV / PORT =================
function normalizeScannedNavDate(rawDate) {
  if (!rawDate) return '';
  const s = String(rawDate).trim();
  if (!s) return '';

  // Format: YYYY-MM-DD or YYYY/MM/DD (supports BE year > 2400)
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    let y = parseInt(m[1], 10);
    if (y > 2400) y -= 543;
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Format: DD/MM/YYYY or DD-MM-YYYY (supports 2-digit or 4-digit BE/CE year)
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const d = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    let y = parseInt(m[3], 10);
    if (y < 100) y = (y >= 40 ? 2500 + y - 543 : 2000 + y);
    else if (y > 2400) y -= 543;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Format: Thai short/full month e.g. "28 ธ.ค. 69", "28 ธ.ค. 2569", "28 ธันวาคม 2569"
  const thaiMonths = [
    ['ม.ค.', 'มกราคม'], ['ก.พ.', 'กุมภาพันธ์'], ['มี.ค.', 'มีนาคม'],
    ['เม.ย.', 'เมษายน'], ['พ.ค.', 'พฤษภาคม'], ['มิ.ย.', 'มิถุนายน'],
    ['ก.ค.', 'กรกฎาคม'], ['ส.ค.', 'สิงหาคม'], ['ก.ย.', 'กันยายน'],
    ['ต.ค.', 'ตุลาคม'], ['พ.ย.', 'พฤศจิกายน'], ['ธ.ค.', 'ธันวาคม']
  ];
  const thaiMatch = s.match(/(\d{1,2})\s*([^\d\s]+)\s*(\d{2,4})/);
  if (thaiMatch) {
    const d = parseInt(thaiMatch[1], 10);
    const mTokenClean = thaiMatch[2].replace(/\./g, '');
    let y = parseInt(thaiMatch[3], 10);
    const moIdx = thaiMonths.findIndex(pair => pair.some(label => mTokenClean.includes(label.replace(/\./g, ''))));
    if (moIdx !== -1 && d >= 1 && d <= 31) {
      if (y < 100) y = 2500 + y - 543;
      else if (y > 2400) y -= 543;
      return `${y}-${String(moIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return '';
}

async function processImageWithGemini(event) {
  const files = event.target.files;
  if (!files || files.length === 0) return;

  const apiKey = getStoredApiKey();
  if (!apiKey) {
    alert('กรุณากรอกและบันทึก Gemini API Key ในแท็บ "ตั้งค่า" ก่อนเปิดใช้งานสแกนภาพครับ');
    switchTab('tab-setup');
    return;
  }

  showToast(`กำลังสแกนรูปภาพจำนวน ${files.length} ภาพ ด้วย Gemini AI...`);

  const readFileAsBase64 = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({
        base64Data: reader.result.split(',')[1],
        mimeType: file.type || 'image/jpeg'
      });
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  let matchedCount = 0;

  try {
    // อ่านไฟล์ภาพทั้งหมดและรวมส่งใน 1 Request เดียว (ประหยัดโควตา RPM)
    const encodedImages = await Promise.all(Array.from(files).map(file => readFileAsBase64(file)));

    const promptText = `
      Analyze ALL ${encodedImages.length} attached screenshot(s). Each image can be a Portfolio Overview, Mutual Fund list, or Bond/Debenture table.
      Extract and merge ALL investment values across all images and return ONLY a single valid JSON object (no markdown, no code block).

      Expected JSON format:
      {
        "portfolio": {"cash": 0, "stock": 0},
        "items": [{"symbol": "CODE", "nav": 0, "navDate": "YYYY-MM-DD"}]
      }

      Rules:
      1. Portfolio Overview ("รายละเอียดสินทรัพย์"): set "portfolio" with "cash" and "stock" values (if none of the images is a Portfolio Overview, keep both 0).
      2. Bond/Debenture/Mutual Fund tables: combine all unique entries from all images into the "items" array with "symbol" (Code), "nav" (Market unit price / NAV), and "navDate" (as-of date in YYYY-MM-DD Gregorian/CE format).
      3. For Thai Buddhist Era dates like "28 ธ.ค. 69" or "28 ธ.ค. 2569", convert year 2569 -> 2026 (subtract 543) to output "2026-12-28". If no date is shown for an item, set "navDate" to "".
    `;

    const requestParts = [
      { text: promptText },
      ...encodedImages.map(img => ({
        inline_data: { mime_type: img.mimeType, data: img.base64Data }
      }))
    ];

    // ✅ ใช้ Gemini 3.5 Flash-Lite (gemini-3.5-flash-lite) แบบ Batch 1 Request รวมทุกภาพ
    const response = await fetch(getGeminiEndpoint(apiKey, GEMINI_OCR_MODEL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: requestParts }]
      })
    });

    const resData = await response.json();
    if (resData.error) {
      console.error("Gemini Error:", resData.error);
      alert('Gemini Error: ' + resData.error.message);
      return;
    }

    let rawText = extractGeminiText(resData);
    if (!rawText) {
      console.warn("Gemini response is empty or blocked:", resData);
      alert('Gemini ไม่สามารถประมวลผลข้อความจากภาพเหล่านี้ได้ กรุณาลองใหม่อีกครั้ง');
      return;
    }

    rawText = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
    const firstBrace = rawText.indexOf('{');
    const lastBrace = rawText.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1) {
      rawText = rawText.substring(firstBrace, lastBrace + 1);
    }

    const parsedData = JSON.parse(rawText);

    if (parsedData.portfolio && (parseLocalNumber(parsedData.portfolio.cash) > 0 || parseLocalNumber(parsedData.portfolio.stock) > 0)) {
      const cashVal = parseLocalNumber(parsedData.portfolio.cash);
      const stockVal = parseLocalNumber(parsedData.portfolio.stock);
      const totalStockPlusCash = cashVal + stockVal;

      if (totalStockPlusCash > 0) {
        const matchedStockFund = db.funds.find(f => {
          const fSymbol = (f.symbol || '').toUpperCase().trim();
          const fName = (f.name || '').toUpperCase().trim();
          return fSymbol === 'หุ้น' || fName === 'หุ้น' || fSymbol === 'STOCK' || fName.includes('หุ้น');
        });

        if (matchedStockFund) {
          const totalInput = document.getElementById(`entry-${matchedStockFund.id}`);
          if (totalInput) {
            totalInput.value = formatNumber(totalStockPlusCash);
            autoCalcMonthlyFund(matchedStockFund.id, 'total');
            matchedCount++;
          }
        }
      }
    }

    if (Array.isArray(parsedData.items) && parsedData.items.length > 0) {
      parsedData.items.forEach(item => {
        const scannedCode = (item.symbol || '').toUpperCase().trim();
        const navVal = parseLocalNumber(item.nav);

        if (scannedCode && navVal > 0) {
          const matchedFund = db.funds.find(f => {
            const fSymbol = (f.symbol || '').toUpperCase().trim();
            const fName = (f.name || '').toUpperCase().trim();
            if (!fSymbol && !fName) return false;

            return (fSymbol !== '' && fSymbol === scannedCode) ||
                   (fName !== '' && fName === scannedCode) ||
                   (fSymbol !== '' && (scannedCode.startsWith(fSymbol) || fSymbol.startsWith(scannedCode)));
          });

          if (matchedFund) {
            const navEl = document.getElementById(`entry-nav-${matchedFund.id}`);
            if (navEl) {
              navEl.value = navVal;
              const scannedNavDate = normalizeScannedNavDate(item.navDate || item.date || '');
              if (typeof setFundNavDateBadge === 'function') {
                setFundNavDateBadge(matchedFund.id, scannedNavDate);
              }
              autoCalcMonthlyFund(matchedFund.id, 'nav', { preserveNavDate: !!scannedNavDate });
              matchedCount++;
            }
          }
        }
      });
    }

    if (matchedCount > 0) {
      showToast(`อัปเดตข้อมูลสำเร็จรวม ${matchedCount} รายการ!`);
    } else {
      alert('สแกนสำเร็จแต่ไม่อัปเดตค่า! กรุณาเช็กในแท็บ "ตั้งค่า" ว่าใส่รหัส Symbol ตรงกับในรูปหรือยัง');
    }

  } catch (err) {
    console.error("Process Error:", err);
    alert('เกิดข้อผิดพลาดในการประมวลผลรูปภาพ: ' + err.message);
  } finally {
    event.target.value = '';
  }
}

// ================= GEMINI AI OCR SCAN PASSIVE INCOME =================
async function processPassiveIncomeImageWithGemini(event) {
  const files = event.target.files;
  if (!files || files.length === 0) return;

  const apiKey = getStoredApiKey();
  if (!apiKey) {
    alert('กรุณากรอกและบันทึก Gemini API Key ในแท็บ "ตั้งค่า" ก่อนเปิดใช้งานสแกนภาพครับ');
    switchTab('tab-setup');
    return;
  }

  showToast(`กำลังสแกนสรุปรายรับ-รายจ่าย ด้วย Gemini AI...`);

  const readFileAsBase64 = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({
        base64Data: reader.result.split(',')[1],
        mimeType: file.type || 'image/jpeg'
      });
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  try {
    const { base64Data, mimeType } = await readFileAsBase64(files[0]);

    const promptText = `
      Analyze this income and expense summary screenshot.
      Extract:
      1. Year (e.g. 2026 or 2569).
      2. Month (Month number 1-12 or Thai month name).
      3. Total Income (รายรับ / รายรับรวม).
      4. Total Expense (รายจ่าย / รายจ่ายรวม).

      Return ONLY valid JSON format (no markdown block, no prose):
      {
        "year": 2026,
        "month": 7,
        "income": "105227.00",
        "expense": "67886.00"
      }
    `;

    // ✅ ใช้ Gemini 3.5 Flash-Lite (gemini-3.5-flash-lite)
    const response = await fetch(getGeminiEndpoint(apiKey, GEMINI_OCR_MODEL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: promptText },
            { inline_data: { mime_type: mimeType, data: base64Data } }
          ]
        }]
      })
    });

    const resData = await response.json();
    if (resData.error) {
      console.error("Gemini Error:", resData.error);
      alert('Gemini Error: ' + resData.error.message);
      return;
    }

    let rawText = extractGeminiText(resData);
    if (!rawText) {
      console.error("Gemini response candidate missing:", resData);
      alert('Gemini ไม่สามารถประมวลผลข้อความจากภาพนี้ได้ กรุณาลองใหม่อีกครั้ง');
      return;
    }
    rawText = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
    const firstBrace = rawText.indexOf('{');
    const lastBrace = rawText.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1) {
      rawText = rawText.substring(firstBrace, lastBrace + 1);
    }

    const parsedData = JSON.parse(rawText);

    // 1. จัดการปี พ.ศ. และ ค.ศ.
    let yearVal = parseInt(parsedData.year);
    if (yearVal > 2400) yearVal -= 543;

    // 2. แปลงชื่อเดือนภาษาไทยเป็นตัวเลข (ถ้าจำเป็น)
    let monthVal = parseInt(parsedData.month);
    if (isNaN(monthVal)) {
      const thaiMonths = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
      const mStr = String(parsedData.month);
      const idx = thaiMonths.findIndex(m => mStr.includes(m));
      if (idx !== -1) monthVal = idx + 1;
    }

    if (yearVal && monthVal) {
      const formattedMonth = `${yearVal}-${String(monthVal).padStart(2, '0')}`;

      const monthSelect = document.getElementById('passive-month-select');
      if (monthSelect) {
        let optionExists = false;
        for (let i = 0; i < monthSelect.options.length; i++) {
          if (monthSelect.options[i].value === formattedMonth) {
            optionExists = true;
            break;
          }
        }

        if (!optionExists) {
          const opt = document.createElement('option');
          opt.value = formattedMonth;
          opt.innerText = formattedMonth;
          opt.className = 'text-slate-900';
          monthSelect.appendChild(opt);
        }

        monthSelect.value = formattedMonth;
        loadPassiveIncomeInputs();
      }

      // 3. ใช้ parseLocalNumber เพื่อลบคอมม่าและหน่วยเงินก่อนกรอกลงอินพุต
      const incomeVal = parseLocalNumber(parsedData.income);
      const expenseVal = parseLocalNumber(parsedData.expense);

      if (incomeVal > 0) {
        document.getElementById('pass-active-income').value = formatNumber(incomeVal);
      }
      if (expenseVal > 0) {
        document.getElementById('pass-expenses').value = formatNumber(expenseVal);
      }

      // 4. บันทึกและคำนวณ Passive Income ทันที
      calculatePassiveIncome();
      showToast(`สแกนสำเร็จ! อัปเดตข้อมูลเดือน ${formattedMonth} เรียบร้อยแล้ว`);
    } else {
      alert('ไม่สามารถอ่านข้อมูล เดือน/ปี จากรูปภาพได้ กรุณาลองใหม่อีกครั้ง');
    }

  } catch (err) {
    console.error("Parse Error:", err);
    alert('เกิดข้อผิดพลาดในการประมวลผลรูปภาพ: ' + err.message);
  } finally {
    event.target.value = '';
  }
}

// ================= GEMINI AI CHART & NAV TREND ANALYZER =================
async function analyzeChartWithGemini(base64Data, statsText) {
  const apiKey = getStoredApiKey();
  if (!apiKey) {
    alert('กรุณากรอกและบันทึก Gemini API Key ในแท็บ "ตั้งค่า" ก่อนเปิดใช้งานการวิเคราะห์ครับ');
    switchTab('tab-setup');
    return null;
  }

  const promptText = `
    คุณคือผู้เชี่ยวชาญด้านการจัดพอร์ตการลงทุนและการวิเคราะห์กองทุนรวมระดับมืออาชีพ
    โปรดวิเคราะห์รูปภาพกราฟแนวโน้มสินทรัพย์ (เส้นทึบคือ Market Value ปัจจุบัน และเส้นประคือ Cost Basis ต้นทุนสะสม)
    ควบคู่กับข้อมูลสถิติผลตอบแทนต่อไปนี้:

    ${statsText}

    กรุณาสรุปบทวิเคราะห์เชิงลึกเป็นภาษาไทยแบบกระชับ อ่านง่าย และตรงประเด็น โดยจัดโครงสร้างดังนี้:
    1. 📈 การประเมินโครงสร้างและแนวโน้มราคา (Trend & Structure)
    2. ⚖️ การวิเคราะห์ต้นทุนเทียบมูลค่าตลาด (Cost Basis vs Current Value)
    3. 💡 คำแนะนำและกลยุทธ์เชิงปฏิบัติการ (Actionable Strategy เช่น DCA ต่อเนื่อง, ชะลอเพื่อรอฐานราคา, หรือจังหวะ Rebalance พอร์ต)

    จัดรูปแบบข้อความด้วย Markdown ที่อ่านง่าย ไม่ใช้ศัพท์เทคนิคที่ซับซ้อนเกินไป เหมาะกับการเปิดอ่านบนมือถือ
  `;

  try {
    // ✅ ใช้ Gemini Helium (gemini-helium)
    const response = await fetch(getGeminiEndpoint(apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: promptText },
            { inline_data: { mime_type: 'image/png', data: base64Data } }
          ]
        }]
      })
    });

    const resData = await response.json();
    if (resData.error) {
      console.error("Gemini Error:", resData.error);
      alert('Gemini Error: ' + resData.error.message);
      return null;
    }

    const text = extractGeminiText(resData);
    if (!text) {
      alert('Gemini ไม่สามารถวิเคราะห์ภาพกราฟนี้ได้ กรุณาลองใหม่อีกครั้ง');
      return null;
    }

    return text;
  } catch (err) {
    console.error("Analyze Error:", err);
    alert('เกิดข้อผิดพลาดในการวิเคราะห์กราฟ: ' + err.message);
    return null;
  }
}

// ================= GEMINI AI NAV TREND & DIRECTION ANALYZER =================
async function analyzeNavTrendWithGemini(base64Data, statsText) {
  const apiKey = getStoredApiKey();
  if (!apiKey) {
    alert('กรุณากรอกและบันทึก Gemini API Key ในแท็บ "ตั้งค่า" ก่อนเปิดใช้งานการวิเคราะห์ครับ');
    switchTab('tab-setup');
    return null;
  }

  const promptText = `
    คุณคือผู้เชี่ยวชาญด้านการวิเคราะห์กองทุนรวมและสินทรัพย์ทางการเงินระดับมืออาชีพ
    โปรดวิเคราะห์รูปภาพกราฟประวัติและแนวโน้มค่า NAV (มูลค่าทรัพย์สินสุทธิต่อหน่วย) ของกองทุนนี้
    ควบคู่กับข้อมูลสถิติผลตอบแทนและการเปลี่ยนแปลงของค่า NAV ดังต่อไปนี้:

    ${statsText}

    กรุณาสรุปบทวิเคราะห์เชิงลึกเป็นภาษาไทยแบบกระชับ ชัดเจน ตรงประเด็น เหมาะกับการเปิดอ่านบนมือถือ โดยจัดโครงสร้างดังนี้:
    1. 📊 การประเมินทิศทางและแนวโน้มของค่า NAV (Trend Direction & Momentum: กำลังอยู่ในแนวโน้มขาขึ้น Uptrend, ขาลง Downtrend หรือแกว่งตัวสะสมกำลัง Sideway)
    2. 🔍 การวิเคราะห์จุดสูงสุด/ต่ำสุดและความผันผวน (High/Low & Drawdown: เทียบระดับราคาปัจจุบันกับจุดสูงสุดในอดีต และความเสี่ยงจากการย่อตัว)
    3. 🎯 คำแนะนำและกลยุทธ์การลงทุนเชิงปฏิบัติการ (Actionable Fund Strategy: จังหวะเข้าสะสมแบบ DCA, จังหวะรอซื้อเมื่อย่อตัวเข้าแนวรับ, หรือการปรับสมดุลสัดส่วน)

    จัดรูปแบบข้อความด้วย Markdown ที่อ่านง่าย ไม่ใช้ศัพท์เทคนิคที่ซับซ้อนเกินไป และให้คำแนะนำที่สามารถนำไปปรับใช้ได้จริง
  `;

  try {
    // ✅ ใช้ Gemini Helium (gemini-helium)
    const response = await fetch(getGeminiEndpoint(apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: promptText },
            { inline_data: { mime_type: 'image/png', data: base64Data } }
          ]
        }]
      })
    });

    const resData = await response.json();
    if (resData.error) {
      console.error("Gemini NAV Analysis Error:", resData.error);
      alert('Gemini Error: ' + resData.error.message);
      return null;
    }

    const text = extractGeminiText(resData);
    if (!text) {
      alert('Gemini ไม่สามารถวิเคราะห์ภาพกราฟ NAV นี้ได้ กรุณาลองใหม่อีกครั้ง');
      return null;
    }

    return text;
  } catch (err) {
    console.error("Analyze NAV Error:", err);
    alert('เกิดข้อผิดพลาดในการวิเคราะห์กราฟ NAV: ' + err.message);
    return null;
  }
}

// ================= GEMINI AI PORTFOLIO HEALTH CHECK (FEATURE 3.4) =================
async function analyzePortfolioHealthWithGemini(portfolioSummaryText) {
  const apiKey = getStoredApiKey();
  if (!apiKey) {
    alert('กรุณากรอกและบันทึก Gemini API Key ในแท็บ "ตั้งค่า" ก่อนเปิดใช้งาน AI Portfolio Health Check ครับ');
    switchTab('tab-setup');
    return null;
  }

  const promptText = `
    คุณคือที่ปรึกษาทางการเงินส่วนบุคคล (CFP) และผู้จัดการพอร์ตการลงทุนระดับ Executive
    โปรดตรวจสอบสุขภาพพอร์ตการลงทุนโดยรวมจากข้อมูลจริงต่อไปนี้:

    ${portfolioSummaryText}

    กรุณาสรุปเป็น "Executive Brief ประจำเดือน" เป็นภาษาไทยที่กระชับ ตรงประเด็น อ่านง่ายบนมือถือ โดยแบ่งเป็น 4 หัวข้อ:
    ## 1. 🩺 คะแนนสุขภาพพอร์ตและภาพรวม (Health Score / 100)
    ประเมินคะแนนเต็ม 100 พร้อมสรุปจุดแข็งและจุดที่ควรระวังของพอร์ตปัจจุบัน

    ## 2. 💧 สภาพคล่องและการกระจายความเสี่ยง (Liquidity & Concentration)
    วิเคราะห์สัดส่วนสภาพคล่องทั้ง 4 กลุ่ม และความเบี่ยงเบนของประเภทย่อยเทียบเป้าหมาย (เตือนหากมีการกระจุกตัวสูงเกินไป)

    ## 3. 💰 แผนเกษียณ กระแสเงินสด และสิทธิ์ลดหย่อนภาษี
    ประเมินความคืบหน้าสู่เป้าหมายเกษียณ อัตราการออม/Passive Income และความคุ้มค่าของการใช้สิทธิ์ลดหย่อนภาษีในปีนี้

    ## 4. ✅ 3 แอคชันที่ควรทำในเดือนนี้ (Top 3 Actionable Next Steps)
    ระบุข้อปฏิบัติที่เป็นตัวเลขชัดเจน ทำได้จริงทันที 3 ข้อ

    จัดรูปแบบด้วย Markdown อ่านง่าย ชัดเจน ไม่เยิ่นเย้อ
  `;

  try {
    // ✅ ใช้ Gemini Helium (gemini-helium)
    const response = await fetch(getGeminiEndpoint(apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: promptText }]
        }]
      })
    });

    const resData = await response.json();
    if (resData.error) {
      console.error("Gemini Health Check Error:", resData.error);
      alert('Gemini Error: ' + resData.error.message);
      return null;
    }

    const text = extractGeminiText(resData);
    if (!text) {
      alert('Gemini ไม่สามารถประมวลผลสุขภาพพอร์ตได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
      return null;
    }

    return text;
  } catch (err) {
    console.error("Portfolio Health Check Error:", err);
    alert('เกิดข้อผิดพลาดในการวิเคราะห์สุขภาพพอร์ต: ' + err.message);
    return null;
  }
}
