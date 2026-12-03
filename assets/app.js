/* Devistic Expenses UI. Classic script, no build, no third-party code. */
(function () {
  var Core = globalThis.DevisticExpenses;
  var DB = globalThis.DevisticExpensesDB;
  var Sync = globalThis.DevisticExpensesSync;
  var SVG = "http://www.w3.org/2000/svg";
  var toastTimer = 0;
  var submitting = false;
  var thumbUrls = [];

  var ICONS = {
    food: "M4 10h16M6 10c.4 5 2.4 8 6 8s5.6-3 6-8M8 7c.4-2 1.6-3 4-3s3.6 1 4 3",
    cart: "M5 7h14l-1.4 8H7.2L5 7zM9 20h.01M16 20h.01M7 7L6 4H3",
    bus: "M5 6h14v9H5zM5 15h14M7 18h.01M17 18h.01M7 9h10",
    home: "M4 11 12 4l8 7M6 10.5V20h12v-9.5",
    bolt: "M13 3 6 13h6l-1 8 7-10h-6l1-8z",
    refresh: "M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5",
    heart: "M12 19s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z",
    book: "M5 4h9a4 4 0 0 1 4 4v12H8a3 3 0 0 0-3 3V4z",
    bag: "M6 8h12l-1 12H7L6 8zM9 8V7a3 3 0 0 1 6 0v1",
    people: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16.5 11a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8zM3.5 19c.5-2.6 2.2-4 4.5-4s4 1.4 4.5 4M14 15.2c1.6 0 3 .7 3.6 2.8",
    film: "M5 6h14v12H5zM9 6v12M15 6v12",
    dot: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
    wallet: "M3 8h18v11H3zM3 8l2.2-3h10.6L18 8M15.5 13.5H21",
    work: "M3 8h18v11H3zM9 8V6h6v2",
    plus: "M12 5v14M5 12h14",
    car: "M4 15h16M6 15l2-5h8l2 5M7 18h.01M17 18h.01",
    phone: "M8 3h8v18H8zM11 18h2",
    gift: "M4 11h16v9H4zM12 11v9M4 11c0-2.5 2.8-4.5 8-4.5S20 8.5 20 11M12 6.5V11",
    fuel: "M6 20V5h8v15M14 9h2.5L19 12v5M8 20h6"
  };

  var STRINGS = {
    en: {
      appTitle: "Devistic Expenses", undo: "Undo", light: "Light", dark: "Dark", system: "System",
      quickTitle: "Add in a few seconds", quickHint: "Type the amount and press Enter. Category, date, and payment stay on your last choice.",
      expense: "Expense", income: "Income", amount: "Amount", currency: "Currency", category: "Category", note: "Note", date: "Date", payment: "Payment",
      addExpense: "Add expense", addIncome: "Add income", receipt: "Receipt photo", day: "Day", week: "Week", month: "Month", year: "Year", net: "Left", budget: "Budget",
      breakdown: "Category breakdown", trend: "Trend", budgetChart: "Budget vs actual", entries: "Entries", search: "Search", kind: "Kind", allDates: "All dates",
      name: "Name", icon: "Icon", color: "Color", categories: "Categories", addCategory: "Add category", recurring: "Recurring",
      recurringHint: "Rent and subscriptions are added automatically through today. Editing a rule does not rewrite rows already created. Deleting one generated row skips that date.",
      every: "Every", frequency: "Frequency", start: "Start", end: "End", addRecurring: "Add recurring", budgets: "Budgets",
      budgetHint: "A monthly limit per category. You get a warning at 80% and a stronger one when you pass it.",
      thisMonthOnly: "This month only", saveBudget: "Save budget", currencies: "Currencies",
      rateNote: "Rates are samples, not live prices. Each rate is how many PKR equal 1 unit. PKR stays the pivot, so changing the display currency does not rewrite these numbers. Nothing is fetched from the network.",
      displayCurrency: "Display currency", weekStarts: "Week starts", monday: "Monday", sunday: "Sunday", saveRates: "Save rates", addCurrency: "Add a currency",
      code: "Code", symbol: "Symbol", decimals: "Decimals", pkrPerUnit: "PKR for 1 unit", backup: "Backup and sync",
      backupHint: "The ledger stays in this browser until you export it. A GitHub token is stored only on this device and is left out of backups unless you turn that on. Encrypting a file uses a passphrase that cannot be recovered.",
      downloadCsv: "Download CSV", downloadJson: "Download JSON", saveFile: "Save to a chosen file", loadFile: "Load a chosen file",
      importFile: "Import CSV or JSON", importMode: "When ids match", merge: "Merge, newer wins", replace: "Replace this ledger",
      includeReceipts: "Include receipt photos in JSON and file saves", includeToken: "Include the GitHub token in this backup",
      encrypt: "Encrypt with the passphrase", passphrase: "Passphrase", importNow: "Import",
      githubHint: "Use a fine-grained token that can read and write contents of one private repository you own. Photos are left out unless you opt in, because repository files have a size limit.",
      owner: "Owner", repository: "Repository", branch: "Branch", path: "Path", token: "Token",
      githubReceipts: "Include receipt photos in the GitHub file", push: "Push to GitHub", pull: "Pull from GitHub", forgetToken: "Forget token",
      clearAll: "Clear all data on this device", editEntry: "Edit entry", replaceReceipt: "Replace receipt", removeReceipt: "Remove receipt",
      save: "Save", cancel: "Cancel", footer: "Stored in this browser. No account. No tracking. MIT licensed.",
      amountPh: "1500", notePh: "Optional", searchPh: "Note, category, or amount", passphrasePh: "At least 8 characters",
      language: "Language", theme: "Color theme", period: "Period", prev: "Previous", next: "Next",
      last14: "Last 14 days", byWeek: "By week", noEntries: "Nothing in this period. Type an amount above and press Enter.",
      noChart: "Add an entry to see this chart.", noBudget: "No monthly budgets yet.",
      rateTotals: "Totals use your manual rates into the display currency.",
      unconverted: "have no rate and are not in the totals.", overList: "is over budget", warnList: "is close to budget",
      budgetOk: "Inside budget", overShort: "over", warnShort: "close", archive: "Archive", unarchive: "Unarchive", remove: "Remove",
      edit: "Edit", inUse: "That category is used. Archive it instead.", pause: "Pause", resume: "Resume",
      confirmClear: "Confirm clear", saved: "Saved.", deleted: "Deleted.", updated: "Updated.", undone: "Undone.",
      needPass: "Type the passphrase for this file.", failed: "That did not work.", quota: "This browser is out of storage space.",
      fileUnsupported: "This browser cannot write a chosen file in place. Use Download and Import.",
      cancelled: "Cancelled.", denied: "File permission was denied.", pushed: "Saved to GitHub.", pulled: "Loaded from GitHub.",
      imported: "Imported.", badFile: "This is not a Devistic Expenses file.", badAmount: "Enter an amount like 1500 or 1500.50.",
      receiptBad: "Choose an image.", receiptBig: "That receipt is still over 1.5 MB.",
      tooBig: "That file is too large for GitHub. Leave receipt photos out.", catAdded: "Category added.",
      ruleAdded: "Recurring entry added.", budgetSaved: "Budget saved.", ratesSaved: "Rates saved.",
      currencyAdded: "Currency added.", tokenForgotten: "Token removed from this device.", cleared: "Cleared.",
      noRate: "No rate", generated: "recurring", all: "All", both: "Both", unknownCat: "Unknown category",
      countSuffix: "entries", daily: "day", weekly: "week", monthly: "month", yearly: "year",
      badRate: "Check the rate.", duplicateCurrency: "That currency already exists.", badCode: "Use a 3-letter code.",
      pay_cash: "Cash", pay_card: "Card", pay_bank: "Bank", pay_jazzcash: "JazzCash", pay_easypaisa: "Easypaisa", pay_other: "Other",
      catFood: "Food", catGroceries: "Groceries", catTransport: "Transport", catRent: "Rent", catUtilities: "Utilities",
      catSubs: "Subscriptions", catHealth: "Health", catEducation: "Education", catShopping: "Shopping", catFamily: "Family",
      catFun: "Entertainment", catOtherExp: "Other", catSalary: "Salary", catFreelance: "Freelance", catOtherInc: "Other income",
      months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
      monthsShort: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      weekDays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    },
    ur: {
      appTitle: "Devistic Kharchay", undo: "Wapas", light: "Roshni", dark: "Andhera", system: "System",
      quickTitle: "Chand second mein shamil karo", quickHint: "Raqam likho aur Enter dabao. Shoba, tareekh, aur adaigi pichli choice par rehti hain.",
      expense: "Kharcha", income: "Amdani", amount: "Raqam", currency: "Currency", category: "Shoba", note: "Note", date: "Tareekh", payment: "Adaigi",
      addExpense: "Kharcha shamil karo", addIncome: "Amdani shamil karo", receipt: "Rasid ki photo", day: "Din", week: "Hafta", month: "Mahina", year: "Saal", net: "Bacha", budget: "Budget",
      breakdown: "Shoba war", trend: "Rujhan", budgetChart: "Budget aur asal", entries: "Entries", search: "Talash", kind: "Kisam", allDates: "Tamaam tareekhein",
      name: "Naam", icon: "Nishan", color: "Rang", categories: "Shobay", addCategory: "Shoba shamil karo", recurring: "Bar bar",
      recurringHint: "Kiraya aur subscriptions aaj tak khud shamil ho jate hain. Rule tabdeel karne se purani entries nahi badalti. Ek generated entry mitane se woh tareekh skip ho jati hai.",
      every: "Har", frequency: "Waqfa", start: "Shuru", end: "Khatam", addRecurring: "Bar bar shamil karo", budgets: "Budgets",
      budgetHint: "Har shoba ki mahine ki had. 80% par warning, had cross hone par mazboot warning.",
      thisMonthOnly: "Sirf is mahine", saveBudget: "Budget mehfooz karo", currencies: "Currencies",
      rateNote: "Ye rates misaal hain, live qeemat nahi. Har rate batata hai 1 unit ke kitne PKR. PKR pivot rehta hai, is liye display currency badalne se ye numbers nahi badalte. Network se kuch nahi aata.",
      displayCurrency: "Display currency", weekStarts: "Hafta shuru", monday: "Peer", sunday: "Itwar", saveRates: "Rates mehfooz karo", addCurrency: "Currency shamil karo",
      code: "Code", symbol: "Nishaan", decimals: "Desimal", pkrPerUnit: "1 unit ke PKR", backup: "Backup aur sync",
      backupHint: "Ledger is browser mein rehta hai jab tak aap export na karo. GitHub token sirf is device par save hota hai aur backup mein nahi jata jab tak aap khud on na karo. Passphrase kho jaye to file nahi khulegi.",
      downloadCsv: "CSV download", downloadJson: "JSON download", saveFile: "File chuno aur save", loadFile: "File chuno aur load",
      importFile: "CSV ya JSON import", importMode: "Id milne par", merge: "Merge, nayi jeetay", replace: "Is ledger ko badlo",
      includeReceipts: "JSON aur file save mein rasid shamil karo", includeToken: "Is backup mein GitHub token shamil karo",
      encrypt: "Passphrase se lock karo", passphrase: "Passphrase", importNow: "Import",
      githubHint: "Aisa fine-grained token use karo jo sirf aap ke ek private repository ka content parh aur likh sake. Photos tab shamil hoti hain jab aap on karo.",
      owner: "Owner", repository: "Repository", branch: "Branch", path: "Path", token: "Token",
      githubReceipts: "GitHub file mein rasid shamil karo", push: "GitHub par bhejo", pull: "GitHub se lao", forgetToken: "Token bhool jao",
      clearAll: "Is device ka tamaam data mitao", editEntry: "Entry tabdeel karo", replaceReceipt: "Rasid badlo", removeReceipt: "Rasid hatao",
      save: "Mehfooz karo", cancel: "Cancel", footer: "Is browser mein mehfooz. Koi account nahi. Koi tracking nahi. MIT license.",
      amountPh: "1500", notePh: "Ikhtiyari", searchPh: "Note, shoba, ya raqam", passphrasePh: "Kam az kam 8 harf",
      language: "Zaban", theme: "Theme", period: "Muddat", prev: "Pichla", next: "Agla",
      last14: "Pichle 14 din", byWeek: "Hafta war", noEntries: "Is muddat mein kuch nahi. Upar raqam likho aur Enter dabao.",
      noChart: "Chart ke liye koi entry nahi.", noBudget: "Abhi koi mahana budget nahi.",
      rateTotals: "Totals aap ke manual rates se display currency mein hain.",
      unconverted: "ka rate nahi, totals mein nahi.", overList: "budget se zyada hai", warnList: "budget ke qareeb hai",
      budgetOk: "Budget ke andar", overShort: "over", warnShort: "qareeb", archive: "Archive", unarchive: "Wapas lao", remove: "Mitao",
      edit: "Tabdeel", inUse: "Ye shoba entries mein hai. Isko archive karo.", pause: "Rok do", resume: "Chalao",
      confirmClear: "Pakka mitao?", saved: "Mehfooz ho gaya.", deleted: "Mita diya.", updated: "Tabdeel ho gayi.", undone: "Wapas aa gayi.",
      needPass: "Is file ke liye passphrase likho.", failed: "Kaam na ho saka.", quota: "Is browser ki storage bhar gayi.",
      fileUnsupported: "Ye browser seedhi file nahi likhta. Download aur Import use karo.",
      cancelled: "Cancel.", denied: "File ki ijazat nahi mili.", pushed: "GitHub par save ho gaya.", pulled: "GitHub se aa gaya.",
      imported: "Import ho gaya.", badFile: "Ye Devistic Expenses file nahi.", badAmount: "Raqam aise likho: 1500 ya 1500.50.",
      receiptBad: "Sirf tasveer chuno.", receiptBig: "Rasid 1.5 MB se bari hai.",
      tooBig: "File GitHub ke liye bari hai. Rasid band karo.", catAdded: "Shoba shamil ho gayi.",
      ruleAdded: "Bar bar wali entry shamil ho gayi.", budgetSaved: "Budget mehfooz.", ratesSaved: "Rates mehfooz.",
      currencyAdded: "Currency shamil ho gayi.", tokenForgotten: "Token is device se mit gaya.", cleared: "Data mit gaya.",
      noRate: "Rate nahi", generated: "bar bar se", all: "Sab", both: "Dono", unknownCat: "Unknown shoba",
      countSuffix: "entries", daily: "din", weekly: "hafte", monthly: "mahine", yearly: "saal",
      badRate: "Rate check karo.", duplicateCurrency: "Ye currency pehle se hai.", badCode: "3 harf ka code likho.",
      pay_cash: "Cash", pay_card: "Card", pay_bank: "Bank", pay_jazzcash: "JazzCash", pay_easypaisa: "Easypaisa", pay_other: "Doosra",
      catFood: "Khana", catGroceries: "Rashan", catTransport: "Transport", catRent: "Kiraya", catUtilities: "Bijli pani",
      catSubs: "Subscriptions", catHealth: "Sehat", catEducation: "Taleem", catShopping: "Khareedari", catFamily: "Khandan",
      catFun: "Tafreeh", catOtherExp: "Doosra kharcha", catSalary: "Tankhwa", catFreelance: "Freelance", catOtherInc: "Doosri amdani",
      months: ["Janwari", "Farwari", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
      monthsShort: ["Jan", "Far", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      weekDays: ["It", "Pi", "Ma", "Bu", "Ju", "Juma", "Ha"]
    }
  };

  var state = {
    settings: null,
    categories: [],
    transactions: [],
    rules: [],
    budgets: [],
    receipts: new Map(),
    undo: [],
    view: { kind: "month", anchor: "" },
    filters: { q: "", kind: "all", categoryId: "", method: "", allDates: false },
    kind: "expense"
  };

  function lang() { return state.settings && state.settings.lang === "ur" ? "ur" : "en"; }
  function t(key) {
    var pack = STRINGS[lang()];
    if (pack && Object.prototype.hasOwnProperty.call(pack, key) && typeof pack[key] === "string") return pack[key];
    return STRINGS.en[key] || key;
  }
  function $(id) { return document.getElementById(id); }
  function nowIso() { return new Date().toISOString(); }
  function safeColor(value) { return /^#[0-9a-fA-F]{6}$/.test(value || "") ? value : "#20B683"; }

  function hasKey(key) {
    return Object.prototype.hasOwnProperty.call(STRINGS.en, key) && Object.prototype.hasOwnProperty.call(STRINGS.ur, key);
  }
  function missingKeys() {
    var missing = [];
    document.querySelectorAll("[data-i18n], [data-i18n-placeholder], [data-i18n-label]").forEach(function (el) {
      ["data-i18n", "data-i18n-placeholder", "data-i18n-label"].forEach(function (attr) {
        var key = el.getAttribute(attr);
        if (key && !hasKey(key)) missing.push(key);
      });
    });
    return missing;
  }

  function applyI18n() {
    var code = lang();
    document.documentElement.lang = code === "ur" ? "ur-Latn" : "en";
    document.title = t("appTitle");
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var key = el.getAttribute("data-i18n");
      if (hasKey(key)) el.textContent = t(key);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(function (el) {
      var key = el.getAttribute("data-i18n-placeholder");
      if (hasKey(key)) el.setAttribute("placeholder", t(key));
    });
    document.querySelectorAll("[data-i18n-label]").forEach(function (el) {
      var key = el.getAttribute("data-i18n-label");
      if (hasKey(key)) el.setAttribute("aria-label", t(key));
    });
    document.querySelectorAll("#lang-switch button").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.dataset.lang === code));
    });
  }

  function applyTheme(choice) {
    var mode = choice === "light" || choice === "dark" || choice === "system" ? choice : "system";
    var dark = mode === "dark" || (mode !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme-choice", mode);
    try { localStorage.setItem("devistic-expenses-theme", mode); } catch (err) { /* private mode */ }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#0F172A" : "#1E293B");
    document.querySelectorAll("#theme-switch button").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.dataset.choice === mode));
    });
    if (state.settings) state.settings.theme = mode;
  }

  function catById(id) {
    return state.categories.find(function (cat) { return cat.id === id; }) || null;
  }
  function catName(cat) {
    if (!cat) return t("unknownCat");
    if (cat.nameKey && !cat.customized && hasKey(cat.nameKey)) return t(cat.nameKey);
    return cat.name;
  }
  function displayCurrency() {
    return Core.currencyOf(state.settings.defaultCurrency || "PKR", state.settings);
  }
  function money(minor) { return Core.formatMinor(minor, displayCurrency()); }
  function categoriesFor(kind) {
    return state.categories.filter(function (cat) {
      return !cat.archived && (cat.kind === kind || cat.kind === "both" || !kind);
    });
  }

  function fillSelect(select, options, preferred, force) {
    if (!select) return;
    var sig = options.map(function (opt) { return opt.value + "\t" + opt.label; }).join("\n");
    var previous = select.value;
    if (select.dataset.sig !== sig) {
      select.replaceChildren();
      options.forEach(function (opt) { select.append(new Option(opt.label, opt.value)); });
      select.dataset.sig = sig;
    }
    var stillThere = Array.prototype.some.call(select.options, function (opt) { return opt.value === previous; });
    var next = (!force && stillThere) ? previous : preferred;
    if (next && select.value !== next) select.value = next;
  }

  function showToast(message, withUndo) {
    $("toast-text").textContent = message;
    $("toast-undo").hidden = !withUndo;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $("toast").hidden = true; }, 8000);
  }

  function status(id, message) { $(id).textContent = message || ""; }

  async function saveSettings() { await DB.put("settings", state.settings); }

  async function persistStep(step, dir) {
    var obj = dir === "forward" ? step.after : step.before;
    var id = (step.before || step.after).id;
    if (obj == null) await DB.remove(step.store, id);
    else await DB.put(step.store, obj);
  }

  function applyMemory(step, dir) {
    var obj = dir === "forward" ? step.after : step.before;
    var id = (step.before || step.after).id;
    var list = state[step.store];
    if (!list) return;
    var idx = list.findIndex(function (item) { return item.id === id; });
    if (obj == null) {
      if (idx >= 0) list.splice(idx, 1);
      return;
    }
    if (idx >= 0) list[idx] = obj;
    else list.push(obj);
  }

  async function gcReceipts() {
    var keep = {};
    function mark(obj) { if (obj && obj.receiptId) keep[obj.receiptId] = true; }
    state.transactions.forEach(mark);
    state.undo.forEach(function (entry) {
      (entry.steps || []).forEach(function (step) { mark(step.before); mark(step.after); });
    });
    var ids = Array.from(state.receipts.keys());
    for (var i = 0; i < ids.length; i++) {
      if (!keep[ids[i]]) {
        state.receipts.delete(ids[i]);
        await DB.remove("receipts", ids[i]);
      }
    }
  }

  async function commit(steps, undoable) {
    steps.forEach(function (step) { applyMemory(step, "forward"); });
    for (var i = 0; i < steps.length; i++) await persistStep(steps[i], "forward");
    if (undoable) {
      state.undo.push({ steps: JSON.parse(JSON.stringify(steps)) });
      if (state.undo.length > 20) state.undo.shift();
      await DB.put("undo", { id: "stack", items: state.undo });
    }
    await gcReceipts();
    render();
  }

  async function undo() {
    var entry = state.undo.pop();
    if (!entry) return;
    for (var i = entry.steps.length - 1; i >= 0; i--) {
      applyMemory(entry.steps[i], "back");
      await persistStep(entry.steps[i], "back");
    }
    await DB.put("undo", { id: "stack", items: state.undo });
    await gcReceipts();
    render();
    showToast(t("undone"), false);
  }

  async function compressImage(file) {
    if (!file || !file.type || file.type.indexOf("image/") !== 0) {
      var bad = new Error(t("receiptBad"));
      bad.code = "receipt";
      throw bad;
    }
    var bitmap = await createImageBitmap(file);
    var max = 1280;
    var scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (bitmap.close) bitmap.close();
    var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/jpeg", 0.72); });
    if (!blob) throw new Error(t("receiptBad"));
    if (blob.size > 1500000) throw new Error(t("receiptBig"));
    return blob;
  }

  async function storeReceipt(file) {
    var blob = await compressImage(file);
    var rec = { id: Core.newId(), type: "image/jpeg", createdAt: nowIso(), blob: blob };
    state.receipts.set(rec.id, rec);
    await DB.put("receipts", rec);
    return rec.id;
  }

  function currentView() {
    var range = Core.periodRange(state.view.kind, state.view.anchor, state.settings.weekStartsOn);
    var summary = Core.summarize({
      transactions: state.transactions,
      categories: state.categories,
      settings: state.settings,
      range: range,
      filters: state.filters
    });
    return { range: range, summary: summary };
  }

  function budgetRows() {
    var anchor = state.view.anchor;
    var month = Core.monthKey(anchor);
    var range = Core.periodRange("month", anchor, state.settings.weekStartsOn);
    var spent = {};
    state.transactions.forEach(function (tx) {
      if (tx.kind !== "expense" || tx.date < range.start || tx.date > range.end) return;
      var shown = Core.toDisplayMinor(tx.amountMinor, tx.currency, state.settings);
      if (shown == null) return;
      var next = Core.addMinor(spent[tx.categoryId] || 0, shown);
      if (next != null) spent[tx.categoryId] = next;
    });
    var ids = {};
    Object.keys(spent).forEach(function (id) { ids[id] = true; });
    state.budgets.forEach(function (budget) { ids[budget.categoryId] = true; });
    return Object.keys(ids).map(function (id) {
      var budget = Core.activeBudget(state.budgets, id, month);
      var budgetShown = budget ? Core.toDisplayMinor(budget.amountMinor, budget.currency || state.settings.defaultCurrency, state.settings) : null;
      return {
        id: id,
        spent: spent[id] || 0,
        budget: budgetShown,
        level: budgetShown == null ? "none" : Core.budgetLevel(spent[id] || 0, budgetShown)
      };
    }).filter(function (row) { return row.budget != null || row.spent > 0; });
  }

  function renderPeriod(view) {
    document.querySelectorAll("#period-switch button").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.dataset.period === state.view.kind));
    });
    $("period-label").textContent = periodTitle(view.range);
    $("kind-expense").setAttribute("aria-pressed", String(state.kind === "expense"));
    $("kind-income").setAttribute("aria-pressed", String(state.kind === "income"));
  }

  function periodTitle(range) {
    var pack = STRINGS[lang()];
    var start = Core.parseISODate(range.start);
    var end = Core.parseISODate(range.end);
    if (range.kind === "year") return String(start.y);
    if (range.kind === "month") return pack.months[start.m - 1] + " " + start.y;
    if (range.kind === "day") return start.d + " " + pack.months[start.m - 1] + " " + start.y;
    if (range.start.slice(0, 7) === range.end.slice(0, 7)) {
      return start.d + "–" + end.d + " " + pack.months[start.m - 1] + " " + start.y;
    }
    return start.d + " " + pack.months[start.m - 1] + " " + start.y + " – " + end.d + " " + pack.months[end.m - 1] + " " + end.y;
  }

  function renderStats(view) {
    var sum = view.summary;
    $("sum-income").textContent = money(sum.incomeMinor);
    $("sum-expense").textContent = money(sum.expenseMinor);
    var net = $("sum-net");
    net.textContent = money(sum.netMinor);
    net.classList.toggle("neg", sum.netMinor < 0);
    var rows = budgetRows();
    var over = rows.filter(function (row) { return row.level === "over"; }).length;
    var warn = rows.filter(function (row) { return row.level === "warn"; }).length;
    $("sum-budget").textContent = over ? over + " " + t("overShort") : warn ? warn + " " + t("warnShort") : rows.some(function (row) { return row.budget != null; }) ? t("budgetOk") : "—";
    var notes = [t("rateTotals")];
    if (sum.unconverted) notes.push(sum.unconverted + " " + t("unconverted"));
    if (state.filters.q || state.filters.kind !== "all" || state.filters.categoryId || state.filters.method || state.filters.allDates) notes.push(t("search"));
    $("sum-note").textContent = notes.join(" ");
  }

  function renderBanner() {
    var banner = $("budget-banner");
    var lines = budgetRows().filter(function (row) { return row.level === "over" || row.level === "warn"; });
    if (!lines.length) { banner.hidden = true; banner.textContent = ""; return; }
    banner.hidden = false;
    banner.classList.toggle("over", lines.some(function (row) { return row.level === "over"; }));
    banner.textContent = lines.map(function (row) {
      return catName(catById(row.id)) + " " + (row.level === "over" ? t("overList") : t("warnList"));
    }).join(". ") + ".";
  }

  function hbar(name, value, max, color, extra) {
    var row = document.createElement("div");
    row.className = "hbar";
    var label = document.createElement("span");
    label.className = "hbar-name";
    label.textContent = name;
    var track = document.createElement("div");
    track.className = "hbar-track";
    var fill = document.createElement("div");
    fill.className = "hbar-fill";
    var pct = max > 0 ? Math.max(2, Math.min(100, Math.round(value / max * 100))) : 0;
    if (value === 0) pct = 0;
    fill.style.width = pct + "%";
    fill.style.background = safeColor(color);
    track.appendChild(fill);
    var amt = document.createElement("span");
    amt.className = "hbar-amt";
    amt.textContent = extra || money(value);
    row.append(label, track, amt);
    return row;
  }

  function renderCharts(view) {
    var cats = $("chart-cats");
    var expenses = view.summary.byCategory.filter(function (row) { return row.expenseMinor > 0; });
    var incomes = view.summary.byCategory.filter(function (row) { return row.incomeMinor > 0; });
    cats.replaceChildren();
    var source = expenses.length ? expenses : incomes;
    var field = expenses.length ? "expenseMinor" : "incomeMinor";
    if (!source.length) cats.appendChild(empty(t("noChart")));
    else {
      var max = source.reduce(function (best, row) { return Math.max(best, row[field]); }, 0);
      source.forEach(function (row) {
        var cat = catById(row.categoryId);
        cats.appendChild(hbar(catName(cat), row[field], max, cat && cat.color));
      });
    }
    var trendHost = $("chart-trend");
    trendHost.replaceChildren();
    var caption = trendHost.parentElement.querySelector("figcaption");
    if (caption) caption.textContent = state.view.kind === "day" ? t("last14") : state.view.kind === "month" ? t("byWeek") : t("trend");
    var series = view.summary.trend || [];
    var any = series.some(function (bucket) { return bucket.expenseMinor || bucket.incomeMinor; });
    if (!any) trendHost.appendChild(empty(t("noChart")));
    else trendHost.append(trendSvg(series), legend());
    var budgetHost = $("chart-budget");
    budgetHost.replaceChildren();
    var rows = budgetRows().filter(function (row) { return row.budget != null; });
    if (!rows.length) budgetHost.appendChild(empty(t("noBudget")));
    else rows.forEach(function (row) {
      var cat = catById(row.id);
      var node = hbar(catName(cat), row.spent, row.budget, row.level === "over" ? "#B42318" : row.level === "warn" ? "#FFEB5B" : (cat && cat.color), money(row.spent) + " / " + money(row.budget));
      budgetHost.appendChild(node);
    });
  }

  function empty(text) {
    var p = document.createElement("p");
    p.className = "chart-empty";
    p.textContent = text;
    return p;
  }

  function legend() {
    var p = document.createElement("p");
    p.className = "legend";
    p.append(swatch("out"), document.createTextNode(t("expense")), document.createTextNode("  "), swatch("in"), document.createTextNode(t("income")));
    return p;
  }
  function swatch(kind) {
    var span = document.createElement("span");
    span.className = "swatch " + kind;
    return span;
  }

  function trendSvg(series) {
    var svg = svgEl("svg", { viewBox: "0 0 640 210", role: "img", class: "chart-svg" });
    var title = svgEl("title");
    title.textContent = series.map(function (bucket) { return bucket.label + " " + money(bucket.expenseMinor); }).join(", ");
    svg.appendChild(title);
    var max = 1;
    series.forEach(function (bucket) { max = Math.max(max, bucket.expenseMinor, bucket.incomeMinor); });
    var n = series.length || 1;
    var slot = 600 / n;
    svg.appendChild(svgEl("line", { x1: "24", y1: "170", x2: "630", y2: "170", class: "chart-axis" }));
    var step = n > 16 ? 5 : 1;
    series.forEach(function (bucket, index) {
      var x = 28 + index * slot;
      var barW = Math.max(4, Math.min(28, (slot - 4) * 0.36));
      svg.appendChild(bar(x, bucket.expenseMinor, max, barW, "bar-out"));
      svg.appendChild(bar(x + barW + 1, bucket.incomeMinor, max, barW, "bar-in"));
      if (index % step === 0) {
        var text = svgEl("text", { x: String(x), y: "188", class: "chart-label" });
        text.textContent = bucketText(bucket);
        svg.appendChild(text);
      }
    });
    return svg;
  }

  function bucketText(bucket) {
    if (state.view.kind === "year") return STRINGS[lang()].monthsShort[Number(bucket.key.slice(5)) - 1] || bucket.label;
    if (state.view.kind === "week") return STRINGS[lang()].weekDays[Core.weekday(bucket.key)] || bucket.label;
    return bucket.label;
  }

  function bar(x, value, max, width, className) {
    var height = value > 0 ? Math.max(2, value / max * 150) : 0;
    return svgEl("rect", { x: String(x), y: String(170 - height), width: String(width), height: String(height), class: className });
  }

  function svgEl(name, attrs) {
    var el = document.createElementNS(SVG, name);
    Object.keys(attrs || {}).forEach(function (key) { el.setAttribute(key, attrs[key]); });
    return el;
  }

  function renderList(view) {
    thumbUrls.forEach(function (url) { URL.revokeObjectURL(url); });
    thumbUrls = [];
    var list = Core.filterTransactions(state.transactions, state.categories, view.range, state.filters, state.settings);
    list.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.createdAt < b.createdAt ? 1 : -1); });
    $("list-count").textContent = list.length + " " + t("countSuffix");
    var ul = $("tx-list");
    ul.replaceChildren();
    if (!list.length) {
      var li = document.createElement("li");
      li.className = "chart-empty";
      li.textContent = t("noEntries");
      ul.appendChild(li);
      return;
    }
    list.forEach(function (tx) { ul.appendChild(txRow(tx)); });
  }

  function txRow(tx) {
    var cat = catById(tx.categoryId);
    var li = document.createElement("li");
    li.className = "tx";
    li.dataset.id = tx.id;
    var icon = document.createElement("div");
    icon.className = "tx-icon";
    icon.style.boxShadow = "inset 4px 0 0 " + safeColor(cat && cat.color);
    icon.appendChild(iconEl(cat && cat.icon));
    var body = document.createElement("div");
    var title = document.createElement("p");
    title.className = "tx-title";
    title.textContent = catName(cat);
    var meta = document.createElement("p");
    meta.className = "tx-meta";
    var bits = [tx.date, t("pay_" + tx.paymentMethod) || tx.paymentMethod];
    if (tx.note) bits.push(tx.note);
    if (tx.recurringRuleId) bits.push(t("generated"));
    meta.textContent = bits.join(" · ");
    body.append(title, meta);
    if (tx.receiptId && state.receipts.get(tx.receiptId)) {
      var img = document.createElement("img");
      img.className = "thumb";
      img.alt = t("receipt");
      var url = URL.createObjectURL(state.receipts.get(tx.receiptId).blob);
      thumbUrls.push(url);
      img.src = url;
      body.appendChild(img);
    }
    var amount = document.createElement("div");
    amount.className = "tx-amount";
    var shown = Core.toDisplayMinor(tx.amountMinor, tx.currency, state.settings);
    var strong = document.createElement("strong");
    strong.textContent = shown == null ? t("noRate") : money(shown);
    if (tx.kind === "expense") strong.className = "neg";
    amount.appendChild(strong);
    if (tx.currency !== state.settings.defaultCurrency || shown == null) {
      var original = document.createElement("span");
      original.className = "original";
      original.textContent = Core.formatMinor(tx.amountMinor, Core.currencyOf(tx.currency, state.settings));
      amount.appendChild(original);
    }
    var actions = document.createElement("div");
    actions.className = "tx-actions";
    actions.append(mini("edit", t("edit")), mini("delete", t("remove")));
    amount.appendChild(actions);
    li.append(icon, body, amount);
    return li;
  }

  function mini(action, label) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.action = action;
    btn.textContent = label;
    return btn;
  }

  function iconEl(name) {
    var svg = svgEl("svg", { viewBox: "0 0 24 24", width: "22", height: "22", "aria-hidden": "true" });
    var path = svgEl("path", { d: ICONS[name] || ICONS.dot, fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" });
    svg.appendChild(path);
    return svg;
  }

  function renderCategories() {
    var ul = $("category-list");
    ul.replaceChildren();
    state.categories.forEach(function (cat) {
      var li = document.createElement("li");
      li.className = "tx";
      li.dataset.id = cat.id;
      var icon = document.createElement("div");
      icon.className = "tx-icon";
      icon.style.boxShadow = "inset 4px 0 0 " + safeColor(cat.color);
      icon.appendChild(iconEl(cat.icon));
      var body = document.createElement("div");
      var title = document.createElement("p");
      title.className = "tx-title";
      title.textContent = catName(cat) + (cat.archived ? " · " + t("archive") : "");
      var meta = document.createElement("p");
      meta.className = "tx-meta";
      meta.textContent = t(cat.kind === "income" ? "income" : cat.kind === "both" ? "both" : "expense");
      body.append(title, meta);
      var actions = document.createElement("div");
      actions.className = "tx-actions";
      actions.append(mini(cat.archived ? "unarchive" : "archive", cat.archived ? t("unarchive") : t("archive")), mini("delete-cat", t("remove")));
      li.append(icon, body, actions);
      ul.appendChild(li);
    });
  }

  function renderRules() {
    var ul = $("rule-list");
    ul.replaceChildren();
    state.rules.forEach(function (rule) {
      var li = document.createElement("li");
      li.className = "tx";
      li.dataset.id = rule.id;
      var body = document.createElement("div");
      var title = document.createElement("p");
      title.className = "tx-title";
      title.textContent = catName(catById(rule.categoryId)) + (rule.note ? " · " + rule.note : "");
      var meta = document.createElement("p");
      meta.className = "tx-meta";
      meta.textContent = [rule.active === false ? t("pause") : "", t(rule.frequency), rule.interval, Core.formatMinor(rule.amountMinor, Core.currencyOf(rule.currency, state.settings)), rule.startDate].filter(Boolean).join(" · ");
      body.append(title, meta);
      var actions = document.createElement("div");
      actions.className = "tx-actions";
      actions.append(mini("pause-rule", rule.active === false ? t("resume") : t("pause")), mini("delete-rule", t("remove")));
      li.append(body, actions);
      ul.appendChild(li);
    });
  }

  function renderBudgets() {
    var ul = $("budget-list");
    ul.replaceChildren();
    state.budgets.forEach(function (budget) {
      var li = document.createElement("li");
      li.className = "tx";
      li.dataset.id = budget.id;
      var body = document.createElement("div");
      var title = document.createElement("p");
      title.className = "tx-title";
      title.textContent = catName(catById(budget.categoryId));
      var meta = document.createElement("p");
      meta.className = "tx-meta";
      meta.textContent = (budget.month || t("monthly")) + " · " + Core.formatMinor(budget.amountMinor, Core.currencyOf(budget.currency, state.settings));
      body.append(title, meta);
      var actions = document.createElement("div");
      actions.className = "tx-actions";
      actions.appendChild(mini("delete-budget", t("remove")));
      li.append(body, actions);
      ul.appendChild(li);
    });
  }

  function renderMoney() {
    var codes = Object.keys(Core.currencyMap(state.settings)).filter(function (code) { return code !== "PKR"; }).sort();
    var host = $("rate-fields");
    var sig = codes.join(",") + ":" + JSON.stringify(state.settings.rates);
    if (host.dataset.sig !== sig) {
      host.replaceChildren();
      codes.forEach(function (code) {
        var row = document.createElement("div");
        row.className = "rate-row";
        var label = document.createElement("label");
        label.setAttribute("for", "rate-" + code);
        label.textContent = code;
        var input = document.createElement("input");
        input.id = "rate-" + code;
        input.dataset.rate = code;
        input.inputMode = "decimal";
        input.autocomplete = "off";
        var rate = state.settings.rates && state.settings.rates[code];
        input.value = Number.isSafeInteger(rate) ? Core.formatScaled(rate, 6, 2) : "";
        row.append(label, input);
        host.appendChild(row);
      });
      host.dataset.sig = sig;
    }
    fillSelect($("default-currency"), currencyOptions(), state.settings.defaultCurrency, false);
  }

  function currencyOptions() {
    return Object.keys(Core.currencyMap(state.settings)).map(function (code) {
      var spec = Core.currencyOf(code, state.settings);
      return { value: code, label: code + " · " + spec.symbol };
    });
  }
  function methodOptions() {
    return Core.PAYMENT_METHODS.map(function (method) { return { value: method, label: t("pay_" + method) }; });
  }
  function categoryOptions(kind) {
    return categoriesFor(kind).map(function (cat) { return { value: cat.id, label: catName(cat) }; });
  }

  function updateQuickChoices() {
    var last = state.settings.last || {};
    fillSelect($("qa-currency"), currencyOptions(), last.currency || state.settings.defaultCurrency, false);
    fillSelect($("qa-category"), categoryOptions(state.kind), state.kind === "income" ? last.incomeCategoryId : last.expenseCategoryId, false);
    fillSelect($("qa-method"), methodOptions(), last.payment || "cash", false);
    fillSelect($("filter-kind"), [{ value: "all", label: t("all") }, { value: "expense", label: t("expense") }, { value: "income", label: t("income") }], state.filters.kind, true);
    fillSelect($("filter-category"), [{ value: "", label: t("all") }].concat(state.categories.map(function (cat) { return { value: cat.id, label: catName(cat) }; })), state.filters.categoryId, true);
    fillSelect($("filter-method"), [{ value: "", label: t("all") }].concat(methodOptions()), state.filters.method, true);
    fillSelect($("cat-kind"), [{ value: "expense", label: t("expense") }, { value: "income", label: t("income") }, { value: "both", label: t("both") }], "expense", false);
    fillSelect($("cat-icon"), Object.keys(ICONS).map(function (name) { return { value: name, label: name }; }), "dot", false);
    fillSelect($("rule-currency"), currencyOptions(), state.settings.defaultCurrency, false);
    fillSelect($("rule-kind"), [{ value: "expense", label: t("expense") }, { value: "income", label: t("income") }], "expense", false);
    var ruleKind = $("rule-kind").value || "expense";
    fillSelect($("rule-category"), categoryOptions(ruleKind), ruleKind === "income" ? "cat-salary" : "cat-rent", false);
    fillSelect($("rule-frequency"), Core.FREQUENCIES.map(function (freq) { return { value: freq, label: t(freq) }; }), "monthly", false);
    fillSelect($("rule-method"), methodOptions(), "bank", false);
    fillSelect($("budget-category"), categoryOptions("expense"), "cat-food", false);
    var submit = $("qa-submit");
    submit.textContent = state.kind === "income" ? t("addIncome") : t("addExpense");
    submit.classList.toggle("income-btn", state.kind === "income");
    if (!$("qa-date").value) $("qa-date").value = Core.todayISO();
    if (!$("rule-start").value) $("rule-start").value = Core.todayISO();
  }

  function render() {
    if (!state.settings) return;
    applyI18n();
    var view = currentView();
    renderPeriod(view);
    renderStats(view);
    renderCharts(view);
    renderBanner();
    renderList(view);
    renderCategories();
    renderRules();
    renderBudgets();
    renderMoney();
    updateQuickChoices();
    $("undo-btn").disabled = state.undo.length === 0;
  }

  async function load() {
    var settings = await DB.get("settings", "app");
    if (!settings) {
      settings = Core.defaultSettings();
      await DB.replaceLedger({ settings: settings, categories: Core.defaultCategories(), transactions: [], rules: [], budgets: [], receipts: [] });
    }
    state.settings = settings;
    if (!state.settings.last) state.settings.last = Core.defaultSettings().last;
    if (!state.settings.github) state.settings.github = Core.defaultSettings().github;
    if (!state.settings.rates) state.settings.rates = Core.defaultSettings().rates;
    state.categories = await DB.getAll("categories");
    state.transactions = await DB.getAll("transactions");
    state.rules = await DB.getAll("rules");
    state.budgets = await DB.getAll("budgets");
    var receipts = await DB.getAll("receipts");
    state.receipts = new Map(receipts.map(function (rec) { return [rec.id, rec]; }));
    var undo = await DB.get("undo", "stack");
    state.undo = undo && Array.isArray(undo.items) ? undo.items : [];
    try {
      var storedTheme = localStorage.getItem("devistic-expenses-theme");
      if (storedTheme === "light" || storedTheme === "dark" || storedTheme === "system") state.settings.theme = storedTheme;
      var storedLang = localStorage.getItem("devistic-expenses-lang");
      if (storedLang === "en" || storedLang === "ur") state.settings.lang = storedLang;
    } catch (err) { /* ignore */ }
    state.kind = state.settings.last.kind === "income" ? "income" : "expense";
  }

  async function materialize() {
    var created = Core.materializeRules(state.rules, state.transactions, Core.todayISO());
    if (!created.length) return;
    created.forEach(function (tx) { state.transactions.push(tx); });
    await DB.putAll("transactions", created);
  }

  function readGithub() {
    state.settings.github = {
      owner: $("gh-owner").value.trim(),
      repo: $("gh-repo").value.trim(),
      branch: $("gh-branch").value.trim() || "main",
      path: $("gh-path").value.trim() || "expenses/ledger.json",
      token: $("gh-token").value,
      includeReceipts: $("gh-receipts").checked
    };
  }

  function fillDataForm() {
    var github = state.settings.github || {};
    $("gh-owner").value = github.owner || "";
    $("gh-repo").value = github.repo || "";
    $("gh-branch").value = github.branch || "main";
    $("gh-path").value = github.path || "expenses/ledger.json";
    $("gh-token").value = github.token || "";
    $("gh-receipts").checked = !!github.includeReceipts;
    $("week-start").value = String(state.settings.weekStartsOn === 0 ? 0 : 1);
    $("default-currency").value = state.settings.defaultCurrency || "PKR";
  }

  async function rememberLast(tx) {
    var last = state.settings.last;
    last.kind = tx.kind;
    last.payment = tx.paymentMethod;
    last.currency = tx.currency;
    if (tx.kind === "income") last.incomeCategoryId = tx.categoryId;
    else last.expenseCategoryId = tx.categoryId;
    state.settings.last = last;
    await saveSettings();
  }

  async function onQuickAdd(event) {
    event.preventDefault();
    if (submitting) return;
    submitting = true;
    try {
      var code = $("qa-currency").value || state.settings.defaultCurrency;
      var spec = Core.currencyOf(code, state.settings);
      var amountMinor = Core.parseMoney($("qa-amount").value, spec.exponent);
      if (amountMinor == null) { status("qa-status", t("badAmount")); return; }
      var date = $("qa-date").value;
      if (!Core.parseISODate(date)) { status("qa-status", t("badAmount")); return; }
      var receiptId = null;
      var file = $("qa-receipt").files && $("qa-receipt").files[0];
      if (file) receiptId = await storeReceipt(file);
      var normalized = Core.normalizeTransaction({
        kind: state.kind,
        amountMinor: amountMinor,
        currency: code,
        categoryId: $("qa-category").value,
        note: $("qa-note").value.trim(),
        paymentMethod: $("qa-method").value,
        date: date,
        receiptId: receiptId
      }, state.settings);
      if (!normalized.ok) { status("qa-status", t("badAmount")); return; }
      await commit([{ store: "transactions", before: null, after: normalized.tx }], true);
      await rememberLast(normalized.tx);
      $("qa-amount").value = "";
      $("qa-note").value = "";
      $("qa-receipt").value = "";
      $("qa-receipt-name").textContent = "";
      status("qa-status", t("saved"));
      showToast(t("saved"), true);
      $("qa-amount").focus();
    } catch (err) {
      status("qa-status", err && err.name === "QuotaExceededError" ? t("quota") : (err.message || t("failed")));
    } finally {
      submitting = false;
    }
  }

  function openEdit(id) {
    var tx = state.transactions.find(function (item) { return item.id === id; });
    if (!tx) return;
    var dialog = $("edit-dialog");
    dialog.dataset.id = id;
    dialog.dataset.removeReceipt = "";
    fillEditSelects(tx.kind);
    $("edit-kind").value = tx.kind;
    var spec = Core.currencyOf(tx.currency, state.settings);
    $("edit-amount").value = Core.formatScaled(tx.amountMinor, spec.exponent, spec.exponent);
    $("edit-currency").value = tx.currency;
    $("edit-category").value = tx.categoryId;
    $("edit-date").value = tx.date;
    $("edit-method").value = tx.paymentMethod;
    $("edit-note").value = tx.note || "";
    $("edit-receipt").value = "";
    var preview = $("edit-receipt-preview");
    var rec = tx.receiptId && state.receipts.get(tx.receiptId);
    if (rec && rec.blob) {
      var url = URL.createObjectURL(rec.blob);
      thumbUrls.push(url);
      preview.src = url;
      preview.hidden = false;
    } else {
      preview.hidden = true;
    }
    status("edit-status", "");
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function fillEditSelects(kind) {
    fillSelect($("edit-kind"), [{ value: "expense", label: t("expense") }, { value: "income", label: t("income") }], kind, true);
    fillSelect($("edit-currency"), currencyOptions(), state.settings.defaultCurrency, false);
    fillSelect($("edit-category"), categoryOptions(kind), "", false);
    fillSelect($("edit-method"), methodOptions(), "cash", false);
  }

  async function saveEdit(event) {
    event.preventDefault();
    var id = $("edit-dialog").dataset.id;
    var before = state.transactions.find(function (item) { return item.id === id; });
    if (!before) return;
    var code = $("edit-currency").value;
    var spec = Core.currencyOf(code, state.settings);
    var amountMinor = Core.parseMoney($("edit-amount").value, spec.exponent);
    if (amountMinor == null) { status("edit-status", t("badAmount")); return; }
    var receiptId = before.receiptId;
    if ($("edit-dialog").dataset.removeReceipt === "1") receiptId = null;
    var file = $("edit-receipt").files && $("edit-receipt").files[0];
    if (file) receiptId = await storeReceipt(file);
    var normalized = Core.normalizeTransaction({
      id: before.id,
      kind: $("edit-kind").value,
      amountMinor: amountMinor,
      currency: code,
      categoryId: $("edit-category").value,
      note: $("edit-note").value.trim(),
      paymentMethod: $("edit-method").value,
      date: $("edit-date").value,
      receiptId: receiptId,
      recurringRuleId: before.recurringRuleId,
      occurrenceDate: before.occurrenceDate,
      createdAt: before.createdAt,
      updatedAt: nowIso()
    }, state.settings);
    if (!normalized.ok) { status("edit-status", t("badAmount")); return; }
    await commit([{ store: "transactions", before: before, after: normalized.tx }], true);
    $("edit-dialog").close();
    showToast(t("updated"), true);
  }

  async function deleteTx(id) {
    var tx = state.transactions.find(function (item) { return item.id === id; });
    if (!tx) return;
    var steps = [{ store: "transactions", before: tx, after: null }];
    if (tx.recurringRuleId && tx.occurrenceDate) {
      var rule = state.rules.find(function (item) { return item.id === tx.recurringRuleId; });
      if (rule && (rule.skippedDates || []).indexOf(tx.occurrenceDate) === -1) {
        steps.push({ store: "rules", before: rule, after: Object.assign({}, rule, { skippedDates: (rule.skippedDates || []).concat([tx.occurrenceDate]) }) });
      }
    }
    await commit(steps, true);
    showToast(t("deleted"), true);
  }

  async function onCategory(event) {
    event.preventDefault();
    var cat = {
      id: Core.newId(),
      name: $("cat-name").value.trim(),
      nameKey: null,
      customized: true,
      kind: $("cat-kind").value,
      icon: ICONS[$("cat-icon").value] ? $("cat-icon").value : "dot",
      color: safeColor($("cat-color").value),
      archived: false,
      updatedAt: nowIso()
    };
    if (!cat.name) return;
    await commit([{ store: "categories", before: null, after: cat }], true);
    $("cat-name").value = "";
    showToast(t("catAdded"), true);
  }

  async function onRule(event) {
    event.preventDefault();
    var code = $("rule-currency").value;
    var amountMinor = Core.parseMoney($("rule-amount").value, Core.currencyOf(code, state.settings).exponent);
    if (amountMinor == null) { status("data-status", t("badAmount")); return; }
    var normalized = Core.normalizeRule({
      kind: $("rule-kind").value,
      amountMinor: amountMinor,
      currency: code,
      categoryId: $("rule-category").value,
      note: $("rule-note").value.trim(),
      paymentMethod: $("rule-method").value,
      date: $("rule-start").value,
      frequency: $("rule-frequency").value,
      interval: Number($("rule-every").value),
      startDate: $("rule-start").value,
      endDate: $("rule-end").value || null
    }, state.settings);
    if (!normalized.ok) { status("data-status", t("badAmount")); return; }
    var rule = normalized.rule;
    var created = Core.materializeRules([rule], state.transactions, Core.todayISO());
    var steps = [{ store: "rules", before: null, after: rule }];
    created.forEach(function (tx) { steps.push({ store: "transactions", before: null, after: tx }); });
    await commit(steps, true);
    $("rule-amount").value = "";
    $("rule-note").value = "";
    showToast(t("ruleAdded"), true);
  }

  async function onBudget(event) {
    event.preventDefault();
    var code = state.settings.defaultCurrency;
    var amountMinor = Core.parseMoney($("budget-amount").value, Core.currencyOf(code, state.settings).exponent);
    if (amountMinor == null) { status("data-status", t("badAmount")); return; }
    var month = $("budget-month-only").checked ? Core.monthKey(state.view.anchor) : null;
    var categoryId = $("budget-category").value;
    var existing = state.budgets.find(function (budget) {
      return budget.categoryId === categoryId && (month ? budget.month === month : !budget.month);
    });
    var after = {
      id: existing ? existing.id : Core.newId(),
      categoryId: categoryId,
      amountMinor: amountMinor,
      currency: code,
      month: month,
      updatedAt: nowIso()
    };
    await commit([{ store: "budgets", before: existing || null, after: after }], true);
    $("budget-amount").value = "";
    showToast(t("budgetSaved"), true);
  }

  async function onRates(event) {
    event.preventDefault();
    var rates = {};
    var bad = false;
    document.querySelectorAll("[data-rate]").forEach(function (input) {
      if (!input.value.trim()) return;
      var parsed = Core.parseScaled(input.value, 6, false);
      if (parsed == null) bad = true;
      else rates[input.dataset.rate] = parsed;
    });
    if (bad) { status("data-status", t("badRate")); return; }
    state.settings.rates = rates;
    state.settings.defaultCurrency = $("default-currency").value || "PKR";
    state.settings.weekStartsOn = $("week-start").value === "0" ? 0 : 1;
    state.settings.last.currency = state.settings.defaultCurrency;
    $("rate-fields").dataset.sig = "";
    await saveSettings();
    render();
    status("data-status", t("ratesSaved"));
  }

  async function onCustomCurrency(event) {
    event.preventDefault();
    var code = $("ccy-code").value.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) { status("data-status", t("badCode")); return; }
    if (Core.CURRENCIES[code] || (state.settings.customCurrencies || []).some(function (item) { return item.code === code; })) {
      status("data-status", t("duplicateCurrency"));
      return;
    }
    var rate = Core.parseScaled($("ccy-rate").value, 6, false);
    if (rate == null) { status("data-status", t("badRate")); return; }
    var exponent = Number($("ccy-exp").value);
    state.settings.customCurrencies = (state.settings.customCurrencies || []).concat([{
      code: code,
      symbol: $("ccy-symbol").value.trim() || code,
      exponent: Number.isInteger(exponent) ? exponent : 2,
      name: code
    }]);
    state.settings.rates[code] = rate;
    $("rate-fields").dataset.sig = "";
    await saveSettings();
    $("ccy-code").value = "";
    $("ccy-symbol").value = "";
    $("ccy-rate").value = "";
    render();
    status("data-status", t("currencyAdded"));
  }

  async function encodedReceipts(include) {
    if (!include) return [];
    var out = [];
    var recs = Array.from(state.receipts.values());
    for (var i = 0; i < recs.length; i++) {
      var bytes = new Uint8Array(await recs[i].blob.arrayBuffer());
      out.push({ id: recs[i].id, type: recs[i].type || "image/jpeg", createdAt: recs[i].createdAt || nowIso(), updatedAt: recs[i].createdAt || nowIso(), dataBase64: Core.bytesToBase64(bytes) });
    }
    return out;
  }

  async function ledgerText(includeReceipts, includeToken, encrypt) {
    var doc = Core.buildLedgerDocument({
      settings: state.settings,
      categories: state.categories,
      transactions: state.transactions,
      rules: state.rules,
      budgets: state.budgets,
      receipts: await encodedReceipts(includeReceipts)
    }, { includeReceipts: includeReceipts, includeToken: includeToken });
    var text = Core.stableStringify(doc);
    if (!encrypt) return text;
    var env = await Core.encryptString(text, $("passphrase").value);
    return Core.stableStringify(env);
  }

  function receiptFromDoc(item) {
    if (!item || !item.id || !item.dataBase64) return null;
    try {
      var bytes = Core.base64ToBytes(item.dataBase64);
      return { id: String(item.id).slice(0, 80), type: item.type || "image/jpeg", createdAt: item.createdAt || nowIso(), blob: new Blob([bytes], { type: item.type || "image/jpeg" }) };
    } catch (err) { return null; }
  }

  function cleanLists(doc) {
    var categories = Array.isArray(doc.categories) ? doc.categories.filter(function (cat) { return cat && cat.id && cat.name; }).map(function (cat) {
      return {
        id: String(cat.id).slice(0, 80),
        name: String(cat.name).slice(0, 80),
        nameKey: cat.nameKey || null,
        customized: !!cat.customized,
        kind: cat.kind === "income" || cat.kind === "both" ? cat.kind : "expense",
        icon: ICONS[cat.icon] ? cat.icon : "dot",
        color: safeColor(cat.color),
        archived: !!cat.archived,
        updatedAt: cat.updatedAt || nowIso()
      };
    }) : [];
    var transactions = [];
    (doc.transactions || []).forEach(function (raw) {
      var normalized = Core.normalizeTransaction(raw, state.settings);
      if (normalized.ok) transactions.push(normalized.tx);
    });
    var rules = [];
    (doc.rules || []).forEach(function (raw) {
      var normalized = Core.normalizeRule(raw, state.settings);
      if (normalized.ok) rules.push(normalized.rule);
    });
    var budgets = (doc.budgets || []).filter(function (budget) {
      return budget && budget.categoryId && Number.isSafeInteger(budget.amountMinor) && budget.amountMinor > 0 && (!budget.month || /^\d{4}-\d{2}$/.test(budget.month));
    }).map(function (budget) {
      return { id: String(budget.id || Core.newId()).slice(0, 80), categoryId: String(budget.categoryId).slice(0, 80), amountMinor: budget.amountMinor, currency: budget.currency || "PKR", month: budget.month || null, updatedAt: budget.updatedAt || nowIso() };
    });
    var receipts = (doc.receipts || []).map(receiptFromDoc).filter(Boolean);
    return { categories: categories, transactions: transactions, rules: rules, budgets: budgets, receipts: receipts };
  }

  async function installLedger(next) {
    state.settings = next.settings;
    state.categories = next.categories;
    state.transactions = next.transactions;
    state.rules = next.rules;
    state.budgets = next.budgets;
    state.receipts = new Map(next.receipts.map(function (rec) { return [rec.id, rec]; }));
    state.undo = [];
    await DB.replaceLedger({
      settings: next.settings,
      categories: next.categories,
      transactions: next.transactions,
      rules: next.rules,
      budgets: next.budgets,
      receipts: next.receipts
    });
    await DB.put("undo", { id: "stack", items: [] });
    $("rate-fields").dataset.sig = "";
    fillDataForm();
    applyTheme(state.settings.theme);
    try { localStorage.setItem("devistic-expenses-lang", state.settings.lang || "en"); } catch (err) { /* ignore */ }
    await materialize();
    render();
  }

  async function acceptText(text, mode) {
    var trimmed = String(text || "").replace(/^\uFEFF/, "").trim();
    if (!trimmed) throw new Error(t("badFile"));
    if (trimmed.charAt(0) === "{") {
      var json = JSON.parse(trimmed);
      if (Core.isEncryptedEnvelope(json)) json = JSON.parse(await Core.decryptString(json, $("passphrase").value));
      if (!json || json.format !== Core.FORMAT || json.version !== 1) throw new Error(t("badFile"));
      var cleaned = cleanLists(json);
      var localReceipts = Array.from(state.receipts.values());
      var next = mode === "replace" ? {
        settings: Core.applySettingsImport(state.settings, json.settings || {}),
        categories: cleaned.categories.length ? cleaned.categories : state.categories,
        transactions: cleaned.transactions,
        rules: cleaned.rules,
        budgets: cleaned.budgets,
        receipts: cleaned.receipts.length ? cleaned.receipts : localReceipts
      } : Core.mergeLedger({
        settings: state.settings,
        categories: state.categories,
        transactions: state.transactions,
        rules: state.rules,
        budgets: state.budgets,
        receipts: localReceipts
      }, {
        settings: json.settings || {},
        categories: cleaned.categories,
        transactions: cleaned.transactions,
        rules: cleaned.rules,
        budgets: cleaned.budgets,
        receipts: cleaned.receipts
      });
      next.receipts = (next.receipts || []).map(function (rec) { return rec.blob ? rec : receiptFromDoc(rec); }).filter(Boolean);
      await installLedger(next);
      return;
    }
    var parsed = Core.csvToTransactions(text, state.settings, state.categories);
    if (!parsed.transactions.length && parsed.errors.length) throw new Error(parsed.errors[0]);
    var categories = state.categories.slice();
    parsed.categories.forEach(function (cat) {
      if (!categories.some(function (item) { return item.id === cat.id; })) categories.push(cat);
    });
    var transactions = mode === "replace" ? parsed.transactions : Core.mergeLedger({ settings: state.settings, categories: [], transactions: state.transactions, rules: [], budgets: [], receipts: [] }, { settings: {}, categories: [], transactions: parsed.transactions, rules: [], budgets: [], receipts: [] }).transactions;
    await installLedger({
      settings: state.settings,
      categories: categories,
      transactions: transactions,
      rules: state.rules,
      budgets: state.budgets,
      receipts: Array.from(state.receipts.values())
    });
  }

  async function fileBytes(includeReceipts, encrypt) {
    var text = await ledgerText(includeReceipts, false, encrypt);
    var bytes = new TextEncoder().encode(text);
    if (bytes.length > 4000000) throw new Error(t("tooBig"));
    return bytes;
  }

  function bind() {
    $("quick-form").addEventListener("submit", onQuickAdd);
    $("kind-expense").addEventListener("click", function () { state.kind = "expense"; render(); });
    $("kind-income").addEventListener("click", function () { state.kind = "income"; render(); });
    $("qa-receipt").addEventListener("change", function () {
      var file = $("qa-receipt").files && $("qa-receipt").files[0];
      $("qa-receipt-name").textContent = file ? file.name : "";
    });
    document.querySelectorAll("#period-switch button").forEach(function (btn) {
      btn.addEventListener("click", function () { state.view.kind = btn.dataset.period; render(); });
    });
    $("period-prev").addEventListener("click", function () {
      state.view.anchor = Core.shiftAnchor(state.view.kind, state.view.anchor, -1, state.settings.weekStartsOn);
      render();
    });
    $("period-next").addEventListener("click", function () {
      state.view.anchor = Core.shiftAnchor(state.view.kind, state.view.anchor, 1, state.settings.weekStartsOn);
      render();
    });
    $("filter-form").addEventListener("submit", function (event) { event.preventDefault(); });
    $("q").addEventListener("input", function () { state.filters.q = $("q").value; render(); });
    $("filter-kind").addEventListener("change", function () { state.filters.kind = $("filter-kind").value; render(); });
    $("filter-category").addEventListener("change", function () { state.filters.categoryId = $("filter-category").value; render(); });
    $("filter-method").addEventListener("change", function () { state.filters.method = $("filter-method").value; render(); });
    $("filter-all").addEventListener("change", function () { state.filters.allDates = $("filter-all").checked; render(); });
    $("tx-list").addEventListener("click", function (event) {
      var btn = event.target.closest("[data-action]");
      if (!btn) return;
      var id = btn.closest("[data-id]").dataset.id;
      if (btn.dataset.action === "edit") openEdit(id);
      if (btn.dataset.action === "delete") deleteTx(id);
    });
    $("category-form").addEventListener("submit", onCategory);
    $("category-list").addEventListener("click", onManageClick);
    $("rule-form").addEventListener("submit", onRule);
    $("rule-kind").addEventListener("change", function () { $("rule-category").dataset.sig = ""; render(); });
    $("rule-list").addEventListener("click", onManageClick);
    $("budget-form").addEventListener("submit", onBudget);
    $("budget-list").addEventListener("click", onManageClick);
    $("money-form").addEventListener("submit", onRates);
    $("custom-currency-form").addEventListener("submit", onCustomCurrency);
    $("edit-form").addEventListener("submit", function (event) { saveEdit(event).catch(function (err) { status("edit-status", err.message || t("failed")); }); });
    $("edit-cancel").addEventListener("click", function () { $("edit-dialog").close(); });
    $("edit-kind").addEventListener("change", function () {
      fillEditSelects($("edit-kind").value);
    });
    $("edit-remove-receipt").addEventListener("click", function () {
      $("edit-dialog").dataset.removeReceipt = "1";
      $("edit-receipt-preview").hidden = true;
    });
    $("undo-btn").addEventListener("click", function () { undo().catch(function (err) { status("qa-status", err.message || t("failed")); }); });
    $("toast-undo").addEventListener("click", function () { $("toast").hidden = true; undo(); });
    document.querySelectorAll("#theme-switch button").forEach(function (btn) {
      btn.addEventListener("click", function () { applyTheme(btn.dataset.choice); saveSettings(); });
    });
    document.querySelectorAll("#lang-switch button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.settings.lang = btn.dataset.lang === "ur" ? "ur" : "en";
        try { localStorage.setItem("devistic-expenses-lang", state.settings.lang); } catch (err) { /* ignore */ }
        saveSettings();
        $("rate-fields").dataset.sig = "";
        render();
      });
    });
    $("export-csv").addEventListener("click", function () {
      Sync.download("devistic-expenses.csv", Core.transactionsToCSV(state.transactions, state.categories, state.settings), "text/csv;charset=utf-8");
      status("data-status", t("saved"));
    });
    $("export-json").addEventListener("click", function () {
      guard(async function () {
        var text = await ledgerText($("include-receipts").checked, $("include-token").checked, $("encrypt-file").checked);
        Sync.download("devistic-expenses.json", text, "application/json");
        status("data-status", t("saved"));
      });
    });
    $("save-file").addEventListener("click", function () {
      guard(async function () {
        var text = await ledgerText($("include-receipts").checked, $("include-token").checked, $("encrypt-file").checked);
        var existing = await DB.get("handles", "ledger-file");
        var result = await Sync.saveToChosenFile(text, existing && existing.handle);
        if (result.unsupported) { status("data-status", t("fileUnsupported")); return; }
        if (result.cancelled) { status("data-status", t("cancelled")); return; }
        if (result.denied) { status("data-status", t("denied")); return; }
        if (result.handle) await DB.put("handles", { id: "ledger-file", handle: result.handle });
        status("data-status", t("saved"));
      });
    });
    $("load-file").addEventListener("click", function () {
      guard(async function () {
        var result = await Sync.loadFromChosenFile(null);
        if (result.unsupported) { status("data-status", t("fileUnsupported")); return; }
        if (result.cancelled) { status("data-status", t("cancelled")); return; }
        if (result.denied) { status("data-status", t("denied")); return; }
        await acceptText(result.text, $("import-mode").value);
        if (result.handle) await DB.put("handles", { id: "ledger-file", handle: result.handle });
        status("data-status", t("imported"));
      });
    });
    $("import-form").addEventListener("submit", function (event) {
      event.preventDefault();
      guard(async function () {
        var file = $("import-file").files && $("import-file").files[0];
        if (!file) { status("data-status", t("badFile")); return; }
        await acceptText(await file.text(), $("import-mode").value);
        $("import-file").value = "";
        status("data-status", t("imported"));
      });
    });
    $("github-form").addEventListener("submit", function (event) {
      event.preventDefault();
      guard(async function () {
        readGithub();
        await saveSettings();
        var bytes = await fileBytes(state.settings.github.includeReceipts, $("encrypt-file").checked);
        var sha = await Sync.githubPush({
          owner: state.settings.github.owner,
          repo: state.settings.github.repo,
          path: state.settings.github.path,
          branch: state.settings.github.branch,
          token: state.settings.github.token,
          bytes: bytes
        });
        status("data-status", t("pushed") + (sha ? " " + String(sha).slice(0, 7) : ""));
      });
    });
    $("gh-pull").addEventListener("click", function () {
      guard(async function () {
        readGithub();
        await saveSettings();
        var text = await Sync.githubPull(state.settings.github);
        await acceptText(text, $("import-mode").value);
        status("data-status", t("pulled"));
      });
    });
    $("gh-forget").addEventListener("click", function () {
      $("gh-token").value = "";
      if (state.settings.github) state.settings.github.token = "";
      saveSettings().then(function () { status("data-status", t("tokenForgotten")); });
    });
    $("clear-all").addEventListener("click", function () {
      guard(async function () {
        if ($("clear-all").dataset.armed !== "1") {
          $("clear-all").dataset.armed = "1";
          $("clear-all").textContent = t("confirmClear");
          return;
        }
        await DB.clearAll();
        state.settings = Core.defaultSettings();
        state.settings.theme = document.documentElement.getAttribute("data-theme-choice") || "system";
        state.settings.lang = lang();
        state.categories = Core.defaultCategories();
        state.transactions = [];
        state.rules = [];
        state.budgets = [];
        state.receipts = new Map();
        state.undo = [];
        await DB.replaceLedger({ settings: state.settings, categories: state.categories, transactions: [], rules: [], budgets: [], receipts: [] });
        $("clear-all").dataset.armed = "";
        $("rate-fields").dataset.sig = "";
        fillDataForm();
        render();
        status("data-status", t("cleared"));
      });
    });
    document.addEventListener("keydown", function (event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !event.shiftKey) {
        var tag = document.activeElement && document.activeElement.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        event.preventDefault();
        undo();
      }
    });
    window.addEventListener("focus", function () { materialize().then(render).catch(function () {}); });
  }

  async function onManageClick(event) {
    var btn = event.target.closest("[data-action]");
    if (!btn) return;
    var id = btn.closest("[data-id]").dataset.id;
    var action = btn.dataset.action;
    if (action === "archive" || action === "unarchive") {
      var cat = catById(id);
      if (!cat) return;
      await commit([{ store: "categories", before: cat, after: Object.assign({}, cat, { archived: action === "archive", updatedAt: nowIso() }) }], true);
    }
    if (action === "delete-cat") {
      var used = state.transactions.some(function (tx) { return tx.categoryId === id; }) || state.rules.some(function (rule) { return rule.categoryId === id; }) || state.budgets.some(function (budget) { return budget.categoryId === id; });
      if (used) { showToast(t("inUse"), false); return; }
      var victim = catById(id);
      if (victim) await commit([{ store: "categories", before: victim, after: null }], true);
    }
    if (action === "pause-rule") {
      var rule = state.rules.find(function (item) { return item.id === id; });
      if (!rule) return;
      await commit([{ store: "rules", before: rule, after: Object.assign({}, rule, { active: rule.active === false }) }], true);
    }
    if (action === "delete-rule") {
      var found = state.rules.find(function (item) { return item.id === id; });
      if (found) await commit([{ store: "rules", before: found, after: null }], true);
    }
    if (action === "delete-budget") {
      var budget = state.budgets.find(function (item) { return item.id === id; });
      if (budget) await commit([{ store: "budgets", before: budget, after: null }], true);
    }
  }

  async function guard(fn) {
    try { await fn(); }
    catch (err) {
      status("data-status", err && err.name === "QuotaExceededError" ? t("quota") : ((err && err.message) || t("failed")));
    }
  }

  async function boot() {
    state.view.anchor = Core.todayISO();
    $("qa-date").value = state.view.anchor;
    $("rule-start").value = state.view.anchor;
    await load();
    applyTheme(state.settings.theme || "system");
    bind();
    await materialize();
    fillDataForm();
    render();
    if (window.matchMedia("(min-width: 800px) and (pointer: fine)").matches) $("qa-amount").focus();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(function () {});
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () {
      if (state.settings.theme === "system") applyTheme("system");
    });
  }

  globalThis.DevisticExpensesUI = { hasKey: hasKey, missingKeys: missingKeys };
  boot().catch(function (err) { status("qa-status", (err && err.message) || t("failed")); });
})();
