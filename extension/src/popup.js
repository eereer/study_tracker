import { scrapeBrightspaceInTab } from './brightspace-scrape.js';
import {
  dedupeItems,
  normalizeContentToc,
  normalizeDropboxFolders,
  normalizeQuizzes,
} from './normalize.js';

const ext = globalThis.browser ?? globalThis.chrome;

const serverUrlInput = document.getElementById('server-url');
const apiKeyInput = document.getElementById('api-key');
const toggleKeyBtn = document.getElementById('toggle-key');
const saveBtn = document.getElementById('save-btn');
const syncBtn = document.getElementById('sync-btn');
const statusBox = document.getElementById('status-box');
const statusText = document.getElementById('status-text');
const lastSyncEl = document.getElementById('last-sync');

function setStatus(message, kind = 'neutral') {
  statusText.textContent = message;
  statusBox.className = `status-box ${kind === 'ok' ? 'ok' : kind === 'error' ? 'error' : ''}`;
}

function formatLastSync(info) {
  if (!info || !info.syncedAt) {
    lastSyncEl.textContent = 'Last synced: Never';
    return;
  }
  const formatted = new Date(info.syncedAt).toLocaleString();
  lastSyncEl.textContent = `Last synced: ${formatted} (${info.created} new, ${info.updated} updated)`;
}

async function storageGet(keys) {
  return new Promise((resolve) => {
    const maybePromise = ext.storage.local.get(keys, (res) => resolve(res || {}));
    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise.then(resolve);
    }
  });
}

async function storageSet(values) {
  return new Promise((resolve) => {
    const maybePromise = ext.storage.local.set(values, () => resolve());
    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise.then(resolve);
    }
  });
}

async function getActiveTab() {
  const tabs = await new Promise((resolve) => {
    const maybePromise = ext.tabs.query({ active: true, currentWindow: true }, (res) =>
      resolve(res || [])
    );
    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise.then(resolve);
    }
  });
  return tabs[0] || null;
}

async function runTabScrape(tabId) {
  const results = await new Promise((resolve, reject) => {
    try {
      const maybePromise = ext.scripting.executeScript(
        {
          target: { tabId },
          func: scrapeBrightspaceInTab,
        },
        (res) => {
          if (ext.runtime?.lastError) {
            reject(new Error(ext.runtime.lastError.message));
            return;
          }
          resolve(res || []);
        }
      );
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });

  if (!Array.isArray(results) || !results[0]) {
    throw new Error('Could not execute scraper in the active tab.');
  }
  return results[0].result;
}

async function saveConfig() {
  const serverUrl = serverUrlInput.value.trim().replace(/\/+$/, '');
  const apiKey = apiKeyInput.value.trim();
  await storageSet({ serverUrl, apiKey });
  return { serverUrl, apiKey };
}

toggleKeyBtn.addEventListener('click', () => {
  const isHidden = apiKeyInput.type === 'password';
  apiKeyInput.type = isHidden ? 'text' : 'password';
  toggleKeyBtn.textContent = isHidden ? 'Hide' : 'Show';
});

saveBtn.addEventListener('click', async () => {
  await saveConfig();
  setStatus('Settings saved locally.', 'ok');
});

syncBtn.addEventListener('click', async () => {
  const { serverUrl, apiKey } = await saveConfig();
  if (!serverUrl || !/^https?:\/\//i.test(serverUrl)) {
    setStatus('Enter a valid Semester OS Server URL (http:// or https://).', 'error');
    return;
  }
  if (!apiKey) {
    setStatus('Paste your Sync API Key from Semester OS Settings.', 'error');
    return;
  }

  syncBtn.disabled = true;
  setStatus('Reading enrolled courses & deadlines from Brightspace...');

  try {
    const tab = await getActiveTab();
    if (!tab || !tab.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
      throw new Error('Open your WMU Elearning (Brightspace) tab first, then click Sync.');
    }

    const scraped = await runTabScrape(tab.id);
    if (!scraped || !Array.isArray(scraped.rawByCourse)) {
      throw new Error('No Brightspace course data returned. Are you logged into Brightspace?');
    }

    const collected = [];
    for (const bundle of scraped.rawByCourse) {
      collected.push(
        ...normalizeDropboxFolders({
          orgUnitId: bundle.orgUnitId,
          courseName: bundle.courseName,
          origin: scraped.origin,
          folders: bundle.folders,
        }),
        ...normalizeQuizzes({
          orgUnitId: bundle.orgUnitId,
          courseName: bundle.courseName,
          origin: scraped.origin,
          quizzesPayload: bundle.quizzesPayload,
        }),
        ...normalizeContentToc({
          orgUnitId: bundle.orgUnitId,
          courseName: bundle.courseName,
          origin: scraped.origin,
          toc: bundle.toc,
        })
      );
    }

    const items = dedupeItems(collected);
    setStatus(`Uploading ${items.length} items from ${scraped.coursesCount} courses to Semester OS...`);

    const response = await fetch(`${serverUrl}/api/sync/brightspace`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ items }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Server rejected sync (${response.status})`);
    }

    const lastSync = {
      syncedAt: data.syncedAt || new Date().toISOString(),
      created: data.created ?? 0,
      updated: data.updated ?? 0,
      coursesCount: scraped.coursesCount,
    };
    await storageSet({ lastSync });
    formatLastSync(lastSync);

    setStatus(
      `Synced ${items.length} items across ${scraped.coursesCount} courses (${lastSync.created} new, ${lastSync.updated} updated).`,
      'ok'
    );
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Sync failed', 'error');
  } finally {
    syncBtn.disabled = false;
  }
});

(async function init() {
  const stored = await storageGet(['serverUrl', 'apiKey', 'lastSync']);
  serverUrlInput.value = stored.serverUrl || 'http://localhost:3002';
  apiKeyInput.value = stored.apiKey || '';
  formatLastSync(stored.lastSync);
})();
