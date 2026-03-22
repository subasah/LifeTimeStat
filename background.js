// LifeTimeStat Background Service Worker
// Tracks browser activity and stores time data persistently

importScripts('categories.js');

const SESSION_KEY = '_currentSession';
const IDLE_THRESHOLD_SEC = 60; // Mark as idle after 60s of no input
const PERIODIC_SAVE_MINUTES = 0.5; // Save every 30 seconds as a backup

// --- Domain extraction ---

function extractDomain(url) {
  try {
    if (!url) return null;
    if (/^(chrome|chrome-extension|edge|about|file|data|javascript|blob):/.test(url)) return null;
    const hostname = new URL(url).hostname.toLowerCase();
    // Normalize common mobile/www subdomains
    return hostname.replace(/^(www|m|mobile|app)\./i, '');
  } catch {
    return null;
  }
}

// --- Storage helpers ---

async function getSession() {
  const data = await chrome.storage.local.get(SESSION_KEY);
  return data[SESSION_KEY] || { url: null, startTime: null, tabId: null, active: false };
}

async function saveSession(session) {
  await chrome.storage.local.set({ [SESSION_KEY]: session });
}

async function addTimeToStorage(domain, elapsedMs) {
  if (!domain || elapsedMs <= 0) return;

  const key = getTodayKey();
  const data = await chrome.storage.local.get(key);
  const dayData = data[key] || {};

  if (!dayData[domain]) {
    dayData[domain] = { time: 0, visits: 0 };
  }
  dayData[domain].time += elapsedMs;

  await chrome.storage.local.set({ [key]: dayData });
}

async function incrementVisit(domain) {
  if (!domain) return;

  const key = getTodayKey();
  const data = await chrome.storage.local.get(key);
  const dayData = data[key] || {};

  if (!dayData[domain]) {
    dayData[domain] = { time: 0, visits: 0 };
  }
  dayData[domain].visits++;

  await chrome.storage.local.set({ [key]: dayData });
}

// --- Tracking state transitions ---

async function flushCurrentSession() {
  const session = await getSession();
  if (!session.url || !session.startTime || !session.active) return;

  const elapsed = Date.now() - session.startTime;
  // Only save meaningful intervals; cap at 10 min to avoid stale data after browser crash
  if (elapsed >= 1000 && elapsed <= 10 * 60 * 1000) {
    await addTimeToStorage(session.url, elapsed);
  }
}

async function startTracking(domain, tabId, addVisit = false) {
  // Flush whatever was happening before
  await flushCurrentSession();

  if (domain) {
    await saveSession({ url: domain, startTime: Date.now(), tabId, active: true });
    if (addVisit) await incrementVisit(domain);
  } else {
    await saveSession({ url: null, startTime: null, tabId: null, active: false });
  }
}

async function pauseTracking() {
  await flushCurrentSession();
  const session = await getSession();
  await saveSession({ ...session, startTime: null, active: false });
}

async function resumeTracking() {
  const session = await getSession();
  if (session.url) {
    await saveSession({ ...session, startTime: Date.now(), active: true });
  }
}

// --- Chrome event listeners ---

// Tab becomes active
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    const domain = extractDomain(tab.url);
    await startTracking(domain, activeInfo.tabId, true);
  } catch (e) {
    console.error('[LifeTimeStat] onActivated:', e);
  }
});

// URL changes in the active tab
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  try {
    if (!changeInfo.url) return;

    const session = await getSession();
    if (session.tabId !== tabId) return; // Only track the active tab we know about

    const domain = extractDomain(changeInfo.url);
    if (domain !== session.url) {
      await startTracking(domain, tabId, true);
    }
  } catch (e) {
    console.error('[LifeTimeStat] onUpdated:', e);
  }
});

// Browser window focus changed
chrome.windows.onFocusChanged.addListener(async (windowId) => {
  try {
    if (windowId === chrome.windows.WINDOW_ID_NONE) {
      await pauseTracking();
      return;
    }

    // A window gained focus — find the active tab in it
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    if (!tab || !tab.url) {
      await pauseTracking();
      return;
    }

    const domain = extractDomain(tab.url);
    const session = await getSession();

    if (domain !== session.url) {
      await startTracking(domain, tab.id, true);
    } else {
      // Same site, just resume the clock
      await saveSession({ ...session, startTime: Date.now(), tabId: tab.id, active: true });
    }
  } catch (e) {
    console.error('[LifeTimeStat] onFocusChanged:', e);
  }
});

// User idle state changed
chrome.idle.onStateChanged.addListener(async (state) => {
  try {
    if (state === 'active') {
      await resumeTracking();
    } else {
      await pauseTracking();
    }
  } catch (e) {
    console.error('[LifeTimeStat] onStateChanged:', e);
  }
});

// Periodic heartbeat — flushes elapsed time and resets startTime to prevent
// data loss if the service worker is killed between real events
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== 'periodicSave') return;
  try {
    const session = await getSession();
    if (!session.url || !session.startTime || !session.active) return;

    const elapsed = Date.now() - session.startTime;
    if (elapsed >= 1000) {
      await addTimeToStorage(session.url, elapsed);
      await saveSession({ ...session, startTime: Date.now() });
    }
  } catch (e) {
    console.error('[LifeTimeStat] periodicSave:', e);
  }
});

// --- Initialization ---

async function init() {
  // Configure idle detection
  chrome.idle.setDetectionInterval(IDLE_THRESHOLD_SEC);

  // Register the periodic save alarm (idempotent)
  const existing = await chrome.alarms.get('periodicSave');
  if (!existing) {
    chrome.alarms.create('periodicSave', { periodInMinutes: PERIODIC_SAVE_MINUTES });
  }

  // Handle leftover session from a previous service worker instance
  const staleSession = await getSession();
  if (staleSession.url && staleSession.startTime && staleSession.active) {
    const elapsed = Date.now() - staleSession.startTime;
    // Save stale time only if it looks reasonable (not a crash with long gap)
    if (elapsed >= 1000 && elapsed <= 10 * 60 * 1000) {
      await addTimeToStorage(staleSession.url, elapsed);
    }
  }

  // Start fresh tracking on the current focused tab
  try {
    const windows = await chrome.windows.getAll({});
    const focused = windows.find(w => w.focused);
    if (!focused) {
      await saveSession({ url: null, startTime: null, tabId: null, active: false });
      return;
    }

    const [tab] = await chrome.tabs.query({ active: true, windowId: focused.id });
    if (tab && tab.url) {
      const domain = extractDomain(tab.url);
      await saveSession({
        url: domain,
        startTime: domain ? Date.now() : null,
        tabId: tab.id,
        active: !!domain
      });
    } else {
      await saveSession({ url: null, startTime: null, tabId: null, active: false });
    }
  } catch (e) {
    console.error('[LifeTimeStat] init:', e);
    await saveSession({ url: null, startTime: null, tabId: null, active: false });
  }
}

init();
