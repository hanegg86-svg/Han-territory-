// ================= SERVICE WORKER & PWA INSTALL =================
let deferredPrompt;
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => {
        console.log('Service Worker Registered Successfully!');
        // ตรวจจับการอัปเดต Service Worker ใหม่
        reg.onupdatefound = () => {
          const installingWorker = reg.installing;
          if (!installingWorker) return;
          installingWorker.onstatechange = () => {
            if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
              console.log('New content available; please refresh.');
              if (confirm('มีเวอร์ชันใหม่ของแอปพร้อมใช้งาน! ต้องการรีโหลดเพื่ออัปเดตทันทีหรือไม่?')) {
                installingWorker.postMessage({ action: 'skipWaiting' });
                window.location.reload();
              }
            }
          };
        };
      })
      .catch(err => console.error('Service Worker Registration Failed:', err));
  });

  // เมื่อ Service Worker ตัวใหม่เข้าควบคุม ให้รีโหลดหน้าอัตโนมัติหากมีการสั่ง skipWaiting
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });
}

// ฟังก์ชันล้างแคช Service Worker และรีโหลดแอปใหม่ทั้งหมด (คงข้อมูล IndexedDB เดิมไว้)
async function clearAppCacheAndReload() {
  if (confirm('ต้องการล้างแคช Service Worker และโหลดไฟล์แอปเวอร์ชันล่าสุดใช่หรือไม่?\n\n(ข้อมูลพอร์ตและประวัติการซื้อขายที่บันทึกไว้จะไม่สูญหาย)')) {
    showToast('กำลังล้างแคชและอัปเดตแอป...');

    try {
      // 1. ลบไฟล์ทั้งหมดใน Cache Storage
      if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map(name => caches.delete(name)));
      }

      // 2. ยกเลิกการลงทะเบียน Service Worker ตัวเดิม
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (let registration of registrations) {
          await registration.unregister();
        }
      }

      // 3. หน่วงเวลาเล็กน้อยแล้วสั่ง Hard Reload
      setTimeout(() => {
        window.location.href = window.location.pathname + '?reload=' + Date.now();
      }, 600);
    } catch (err) {
      console.error('Clear Cache Error:', err);
      window.location.reload();
    }
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const installBanner = document.getElementById('pwa-install-banner');
  if (installBanner) installBanner.classList.remove('hidden');
});

function installPWA() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then((choiceResult) => {
      if (choiceResult.outcome === 'accepted') {
        const installBanner = document.getElementById('pwa-install-banner');
        if (installBanner) installBanner.classList.add('hidden');
      }
      deferredPrompt = null;
    });
  }
}

// ================= PRIVACY MODE (ซ่อนยอดเงิน) =================
function applyPrivacyModeState() {
  const isPrivate = localStorage.getItem('PROWEALTH_PRIVACY_MODE') === '1';
  document.body.classList.toggle('privacy-mode', isPrivate);
  const icon = document.getElementById('privacy-toggle-icon');
  const label = document.getElementById('privacy-toggle-label');
  const btn = document.getElementById('btn-privacy-toggle');
  if (icon) {
    icon.className = isPrivate ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
  }
  if (label) {
    label.innerText = isPrivate ? 'กำลังซ่อนยอด' : 'ซ่อนยอดเงิน';
  }
  if (btn) {
    if (isPrivate) {
      btn.classList.add('bg-slate-800', 'text-white', 'border-slate-700');
      btn.classList.remove('bg-slate-100', 'text-slate-600', 'border-slate-200');
    } else {
      btn.classList.remove('bg-slate-800', 'text-white', 'border-slate-700');
      btn.classList.add('bg-slate-100', 'text-slate-600', 'border-slate-200');
    }
  }
}

function togglePrivacyMode() {
  const current = localStorage.getItem('PROWEALTH_PRIVACY_MODE') === '1';
  localStorage.setItem('PROWEALTH_PRIVACY_MODE', current ? '0' : '1');
  applyPrivacyModeState();
  showToast(current ? 'แสดงตัวเลขพอร์ตตามปกติ' : 'เปิดโหมดซ่อนยอดเงินแล้ว (แตะที่ตัวเลขเพื่อดูชั่วคราว)');
}

// ================= TAB ROUTING & CONTROLLER =================
function switchTab(tabId) {
  if (typeof currentTab !== 'undefined' && currentTab === 'tab-entry' && tabId !== 'tab-entry' && entryDirty) {
    clearTimeout(autoSaveTimer);
    saveEntryMonth(activeEntryMonth, { silent: true });
  }
  if (typeof currentTab !== 'undefined') currentTab = tabId;

  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('[id^="btn-tab-"]').forEach(btn => {
    btn.classList.remove('bg-blue-600', 'text-white', 'shadow-md', 'shadow-blue-200');
    btn.classList.add('text-slate-600', 'hover:bg-white/80', 'hover:text-slate-900');
  });

  const activeContent = document.getElementById(tabId);
  if(activeContent) activeContent.classList.remove('hidden');

  const activeBtn = document.getElementById('btn-' + tabId);
  if(activeBtn) {
    activeBtn.classList.add('bg-blue-600', 'text-white', 'shadow-md', 'shadow-blue-200');
    activeBtn.classList.remove('text-slate-600', 'hover:bg-white/80', 'hover:text-slate-900');
    if (typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }

  if (tabId === 'tab-setup') { if (typeof renderSetupTab === 'function') renderSetupTab(); updateApiKeyStatusBadge(); }
  if (tabId === 'tab-entry' && typeof initEntryTab === 'function') initEntryTab();
  if (tabId === 'tab-compare' && typeof initCompareTab === 'function') initCompareTab();
  if (tabId === 'tab-charts' && typeof initChartsTab === 'function') initChartsTab();
  if (tabId === 'tab-nav' && typeof initNavChartTab === 'function') initNavChartTab();
  if (tabId === 'tab-planning' && typeof initPlanningTab === 'function') initPlanningTab();
  if (tabId === 'tab-transactions' && typeof initTransactionsTab === 'function') initTransactionsTab();
  if (tabId === 'tab-allocation' && typeof initAllocationTab === 'function') initAllocationTab();
  if (tabId === 'tab-passive' && typeof initPassiveIncomeTab === 'function') initPassiveIncomeTab();
}

function refreshCurrentTab() {
  checkEmptyState();
  if (typeof currentTab !== 'undefined') {
    if (currentTab === 'tab-setup') { if (typeof renderSetupTab === 'function') renderSetupTab(); updateApiKeyStatusBadge(); }
    if (currentTab === 'tab-entry' && typeof initEntryTab === 'function') initEntryTab();
    if (currentTab === 'tab-compare' && typeof initCompareTab === 'function') initCompareTab();
    if (currentTab === 'tab-charts' && typeof initChartsTab === 'function') initChartsTab();
    if (currentTab === 'tab-nav' && typeof initNavChartTab === 'function') initNavChartTab();
    if (currentTab === 'tab-planning' && typeof initPlanningTab === 'function') initPlanningTab();
    if (currentTab === 'tab-transactions' && typeof initTransactionsTab === 'function') initTransactionsTab();
    if (currentTab === 'tab-allocation' && typeof initAllocationTab === 'function') initAllocationTab();
    if (currentTab === 'tab-passive' && typeof initPassiveIncomeTab === 'function') initPassiveIncomeTab();
  }
}

// ================= APP INITIALIZATION =================
document.addEventListener('DOMContentLoaded', async () => {
  applyPrivacyModeState();
  await loadDB();
  switchTab('tab-compare');
});
