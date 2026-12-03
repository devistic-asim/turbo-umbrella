/* IndexedDB ledger. One database, plain object stores, no network. */
(function () {
  var DB_NAME = "devistic-expenses";
  var VERSION = 1;
  var STORES = ["settings", "categories", "transactions", "rules", "budgets", "receipts", "undo", "handles"];
  var dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        STORES.forEach(function (name) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
        });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { dbPromise = null; reject(req.error); };
    });
    return dbPromise;
  }

  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error("aborted")); };
    });
  }

  function request(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function getAll(store) {
    var db = await open();
    var tx = db.transaction(store, "readonly");
    var rows = await request(tx.objectStore(store).getAll());
    await txDone(tx);
    return rows || [];
  }

  async function get(store, id) {
    var db = await open();
    var tx = db.transaction(store, "readonly");
    var row = await request(tx.objectStore(store).get(id));
    await txDone(tx);
    return row || null;
  }

  async function put(store, value) {
    var db = await open();
    var tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    await txDone(tx);
  }

  async function putAll(store, values) {
    if (!values || !values.length) return;
    var db = await open();
    var tx = db.transaction(store, "readwrite");
    var os = tx.objectStore(store);
    values.forEach(function (value) { os.put(value); });
    await txDone(tx);
  }

  async function remove(store, id) {
    var db = await open();
    var tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(id);
    await txDone(tx);
  }

  async function replaceLedger(data) {
    var db = await open();
    var names = ["settings", "categories", "transactions", "rules", "budgets", "receipts"];
    var tx = db.transaction(names, "readwrite");
    names.forEach(function (name) { tx.objectStore(name).clear(); });
    tx.objectStore("settings").put(data.settings);
    (data.categories || []).forEach(function (item) { tx.objectStore("categories").put(item); });
    (data.transactions || []).forEach(function (item) { tx.objectStore("transactions").put(item); });
    (data.rules || []).forEach(function (item) { tx.objectStore("rules").put(item); });
    (data.budgets || []).forEach(function (item) { tx.objectStore("budgets").put(item); });
    (data.receipts || []).forEach(function (item) { tx.objectStore("receipts").put(item); });
    await txDone(tx);
  }

  async function clearAll() {
    var db = await open();
    var tx = db.transaction(STORES, "readwrite");
    STORES.forEach(function (name) { tx.objectStore(name).clear(); });
    await txDone(tx);
  }

  globalThis.DevisticExpensesDB = {
    getAll: getAll,
    get: get,
    put: put,
    putAll: putAll,
    remove: remove,
    replaceLedger: replaceLedger,
    clearAll: clearAll
  };
})();
