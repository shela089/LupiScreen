/* ==========================================================================
   LupiScreen IndexedDB Storage Engine
   - Supports hundreds of MBs (thousands of abstracts & unlimited files/projects)
   - Automatically migrates legacy localStorage data into IndexedDB
   - Safe fallback to in-memory/localStorage if IndexedDB is unavailable
   ========================================================================== */

(function () {
  const DB_NAME = "LupiScreenDB";
  const DB_VERSION = 1;
  const STORE_NAME = "app_state";
  const STATE_KEY = "lupiscreen_state_v1";

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("IndexedDB not supported"));
        return;
      }
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function idbGet(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSet(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
  }

  async function loadState() {
    try {
      const idbVal = await idbGet(STATE_KEY);
      if (idbVal && Array.isArray(idbVal.projects) && idbVal.projects.length > 0) {
        return idbVal;
      }
    } catch (e) {
      console.warn("IndexedDB read fallback:", e);
    }

    // Migrate from legacy localStorage if present
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
          await saveState(parsed);
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Legacy localStorage read failed:", e);
    }
    return null;
  }

  async function saveState(state) {
    try {
      await idbSet(STATE_KEY, state);
      // Clear legacy large localStorage payload so it doesn't stay stale
      try {
        localStorage.removeItem(STATE_KEY);
      } catch (_) {}
      return true;
    } catch (e) {
      console.warn("IndexedDB write failed, trying localStorage:", e);
      try {
        localStorage.setItem(STATE_KEY, JSON.stringify(state));
        return true;
      } catch (lsErr) {
        console.error("All storage backends failed:", lsErr);
        return false;
      }
    }
  }

  window.LupiStorage = {
    loadState,
    saveState,
  };
})();
