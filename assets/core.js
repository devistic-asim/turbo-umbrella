/* Devistic Expenses — pure rules shared by the page and the Node tests.
   Money is integer minor units. Rates are integers. No network. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DevisticExpenses = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var FORMAT = "devistic-expenses";
  var VERSION = 1;
  var RATE_SCALE = 1000000;
  var MAX_TX_MINOR = 100000000000000; // 1e14
  var MAX_SAFE = 9007199254740991;
  var PBKDF2_ITER = 150000;

  var CURRENCIES = {
    PKR: { code: "PKR", name: "Pakistani Rupee", symbol: "Rs", exponent: 2 },
    USD: { code: "USD", name: "US Dollar", symbol: "$", exponent: 2 },
    EUR: { code: "EUR", name: "Euro", symbol: "€", exponent: 2 },
    GBP: { code: "GBP", name: "British Pound", symbol: "£", exponent: 2 },
    AED: { code: "AED", name: "UAE Dirham", symbol: "AED", exponent: 2 },
    SAR: { code: "SAR", name: "Saudi Riyal", symbol: "SAR", exponent: 2 },
    INR: { code: "INR", name: "Indian Rupee", symbol: "₹", exponent: 2 },
    JPY: { code: "JPY", name: "Japanese Yen", symbol: "¥", exponent: 0 },
    CNY: { code: "CNY", name: "Chinese Yuan", symbol: "CN¥", exponent: 2 }
  };

  var PAYMENT_METHODS = ["cash", "card", "bank", "jazzcash", "easypaisa", "other"];
  var FREQUENCIES = ["daily", "weekly", "monthly", "yearly"];

  function defaultCategories() {
    return [
      { id: "cat-food", name: "Food", nameKey: "catFood", kind: "expense", icon: "food", color: "#20B683", archived: false },
      { id: "cat-groceries", name: "Groceries", nameKey: "catGroceries", kind: "expense", icon: "cart", color: "#3BC1E6", archived: false },
      { id: "cat-transport", name: "Transport", nameKey: "catTransport", kind: "expense", icon: "bus", color: "#3BC1E6", archived: false },
      { id: "cat-rent", name: "Rent", nameKey: "catRent", kind: "expense", icon: "home", color: "#637285", archived: false },
      { id: "cat-utilities", name: "Utilities", nameKey: "catUtilities", kind: "expense", icon: "bolt", color: "#3BC1E6", archived: false },
      { id: "cat-subs", name: "Subscriptions", nameKey: "catSubs", kind: "expense", icon: "refresh", color: "#20B683", archived: false },
      { id: "cat-health", name: "Health", nameKey: "catHealth", kind: "expense", icon: "heart", color: "#20B683", archived: false },
      { id: "cat-education", name: "Education", nameKey: "catEducation", kind: "expense", icon: "book", color: "#637285", archived: false },
      { id: "cat-shopping", name: "Shopping", nameKey: "catShopping", kind: "expense", icon: "bag", color: "#3BC1E6", archived: false },
      { id: "cat-family", name: "Family", nameKey: "catFamily", kind: "expense", icon: "people", color: "#20B683", archived: false },
      { id: "cat-fun", name: "Entertainment", nameKey: "catFun", kind: "expense", icon: "film", color: "#637285", archived: false },
      { id: "cat-other-exp", name: "Other", nameKey: "catOtherExp", kind: "expense", icon: "dot", color: "#637285", archived: false },
      { id: "cat-salary", name: "Salary", nameKey: "catSalary", kind: "income", icon: "wallet", color: "#20B683", archived: false },
      { id: "cat-freelance", name: "Freelance", nameKey: "catFreelance", kind: "income", icon: "work", color: "#3BC1E6", archived: false },
      { id: "cat-other-inc", name: "Other income", nameKey: "catOtherInc", kind: "income", icon: "plus", color: "#637285", archived: false }
    ];
  }

  function defaultSettings() {
    return {
      id: "app",
      version: 1,
      defaultCurrency: "PKR",
      weekStartsOn: 1,
      ratePivot: "PKR",
      rates: {
        USD: 278500000,
        EUR: 302000000,
        GBP: 355000000,
        AED: 75850000,
        SAR: 74250000,
        INR: 3300000,
        JPY: 1860000,
        CNY: 38400000
      },
      customCurrencies: [],
      theme: "system",
      lang: "en",
      last: {
        kind: "expense",
        expenseCategoryId: "cat-food",
        incomeCategoryId: "cat-salary",
        payment: "cash",
        currency: "PKR"
      },
      github: {
        owner: "",
        repo: "",
        branch: "main",
        path: "expenses/ledger.json",
        token: "",
        includeReceipts: false
      },
      seeded: true
    };
  }

  function currencyMap(settings) {
    var map = {};
    Object.keys(CURRENCIES).forEach(function (code) { map[code] = CURRENCIES[code]; });
    var custom = (settings && settings.customCurrencies) || [];
    custom.forEach(function (item) {
      if (!item || typeof item.code !== "string") return;
      var code = item.code.toUpperCase();
      if (!/^[A-Z]{3}$/.test(code) || map[code]) return;
      var exponent = Number(item.exponent);
      if (!Number.isInteger(exponent) || exponent < 0 || exponent > 4) exponent = 2;
      map[code] = {
        code: code,
        name: String(item.name || code).slice(0, 40),
        symbol: String(item.symbol || code).slice(0, 8),
        exponent: exponent
      };
    });
    return map;
  }

  function currencyOf(code, settings) {
    var map = currencyMap(settings);
    var key = String(code || "").toUpperCase();
    if (map[key]) return map[key];
    return { code: key || "PKR", name: key || "PKR", symbol: key || "PKR", exponent: 2 };
  }

  function newId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function pad2(n) { return String(n).padStart(2, "0"); }

  function isLeap(year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  }

  function daysInMonth(year, month) {
    var days = [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return days[month - 1];
  }

  function parseISODate(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!match) return null;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (month < 1 || month > 12) return null;
    if (day < 1 || day > daysInMonth(year, month)) return null;
    return { y: year, m: month, d: day };
  }

  function toISO(year, month, day) {
    return year + "-" + pad2(month) + "-" + pad2(day);
  }

  function localISODate(date) {
    return toISO(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }

  function todayISO(now) {
    return localISODate(now || new Date());
  }

  function dateUTC(parts) {
    return Date.UTC(parts.y, parts.m - 1, parts.d);
  }

  function fromUTC(ms) {
    var date = new Date(ms);
    return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
  }

  function addDays(iso, days) {
    var parts = parseISODate(iso);
    if (!parts) return null;
    var next = fromUTC(dateUTC(parts) + days * 86400000);
    return toISO(next.y, next.m, next.d);
  }

  function diffDays(fromISO, toISODate) {
    var a = parseISODate(fromISO);
    var b = parseISODate(toISODate);
    if (!a || !b) return null;
    return Math.round((dateUTC(b) - dateUTC(a)) / 86400000);
  }

  function weekday(iso) {
    var parts = parseISODate(iso);
    if (!parts) return null;
    return new Date(dateUTC(parts)).getUTCDay();
  }

  function startOfWeek(iso, weekStartsOn) {
    var start = weekStartsOn === 0 ? 0 : 1;
    var day = weekday(iso);
    var diff = (day - start + 7) % 7;
    return addDays(iso, -diff);
  }

  function addMonths(year, month, delta) {
    var index = year * 12 + (month - 1) + delta;
    var nextYear = Math.floor(index / 12);
    var nextMonth = index % 12;
    if (nextMonth < 0) {
      nextMonth += 12;
      nextYear -= 1;
    }
    return { y: nextYear, m: nextMonth + 1 };
  }

  function monthlyDate(year, month, dayOfMonth) {
    var dim = daysInMonth(year, month);
    return toISO(year, month, Math.min(dayOfMonth, dim));
  }

  function compareISO(a, b) {
    if (a === b) return 0;
    return a < b ? -1 : 1;
  }

  function periodRange(kind, anchor, weekStartsOn) {
    var parts = parseISODate(anchor);
    if (!parts) return null;
    if (kind === "day") return { kind: kind, anchor: anchor, start: anchor, end: anchor };
    if (kind === "week") {
      var start = startOfWeek(anchor, weekStartsOn);
      return { kind: kind, anchor: anchor, start: start, end: addDays(start, 6) };
    }
    if (kind === "month") {
      return {
        kind: kind,
        anchor: anchor,
        start: toISO(parts.y, parts.m, 1),
        end: toISO(parts.y, parts.m, daysInMonth(parts.y, parts.m))
      };
    }
    if (kind === "year") {
      return { kind: kind, anchor: anchor, start: toISO(parts.y, 1, 1), end: toISO(parts.y, 12, 31) };
    }
    return null;
  }

  function shiftAnchor(kind, anchor, delta, weekStartsOn) {
    if (!parseISODate(anchor) || !Number.isInteger(delta)) return null;
    if (kind === "day") return addDays(anchor, delta);
    if (kind === "week") return addDays(anchor, delta * 7);
    var parts = parseISODate(anchor);
    if (kind === "month") {
      var month = addMonths(parts.y, parts.m, delta);
      return toISO(month.y, month.m, 1);
    }
    if (kind === "year") return toISO(parts.y + delta, 1, 1);
    return null;
  }

  function monthKey(iso) {
    var parts = parseISODate(iso);
    if (!parts) return null;
    return parts.y + "-" + pad2(parts.m);
  }

  function shortDayLabel(iso) {
    return String(parseISODate(iso).d);
  }

  function trendBuckets(kind, anchor, weekStartsOn) {
    var range = periodRange(kind, anchor, weekStartsOn);
    if (!range) return [];
    var buckets = [];
    if (kind === "day") {
      var start = addDays(anchor, -13);
      for (var i = 0; i < 14; i++) {
        var day = addDays(start, i);
        buckets.push({ key: day, label: shortDayLabel(day), start: day, end: day });
      }
      return buckets;
    }
    if (kind === "week") {
      var cursor = range.start;
      while (cursor <= range.end) {
        buckets.push({ key: cursor, label: shortDayLabel(cursor), start: cursor, end: cursor });
        cursor = addDays(cursor, 1);
      }
      return buckets;
    }
    if (kind === "month") {
      var cursorM = range.start;
      var guard = 0;
      while (cursorM <= range.end && guard < 6) {
        guard += 1;
        var weekStart = startOfWeek(cursorM, weekStartsOn);
        var weekEnd = addDays(weekStart, 6);
        var from = weekStart < range.start ? range.start : weekStart;
        var to = weekEnd > range.end ? range.end : weekEnd;
        buckets.push({ key: from, label: shortDayLabel(from), start: from, end: to });
        cursorM = addDays(to, 1);
      }
      return buckets;
    }
    var year = parseISODate(anchor).y;
    for (var m = 1; m <= 12; m++) {
      var key = year + "-" + pad2(m);
      buckets.push({
        key: key,
        label: pad2(m),
        start: toISO(year, m, 1),
        end: toISO(year, m, daysInMonth(year, m))
      });
    }
    return buckets;
  }

  function clampInterval(value) {
    var n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n < 1) return 1;
    if (n > 365) return 365;
    return n;
  }

  function occurrenceDates(rule, fromISO, toISODate) {
    if (!rule || FREQUENCIES.indexOf(rule.frequency) === -1) return [];
    var start = rule.startDate;
    if (!parseISODate(start) || !parseISODate(fromISO) || !parseISODate(toISODate)) return [];
    var end = toISODate;
    if (rule.endDate && parseISODate(rule.endDate) && rule.endDate < end) end = rule.endDate;
    if (end < start || end < fromISO) return [];
    var interval = clampInterval(rule.interval || 1);
    var dates = [];
    if (rule.frequency === "daily" || rule.frequency === "weekly") {
      var step = rule.frequency === "weekly" ? interval * 7 : interval;
      var k = 0;
      if (fromISO > start) k = Math.ceil(diffDays(start, fromISO) / step);
      var guard = 0;
      while (guard++ < 100000) {
        var day = addDays(start, k * step);
        if (day > end) break;
        if (day >= fromISO && day >= start) dates.push(day);
        k += 1;
      }
      return dates;
    }
    if (rule.frequency === "monthly") {
      var origin = parseISODate(start);
      var dayOfMonth = Number(rule.dayOfMonth) || origin.d;
      var guardM = 0;
      var cursor = { y: origin.y, m: origin.m };
      while (guardM++ < 4800) {
        var occ = monthlyDate(cursor.y, cursor.m, dayOfMonth);
        if (occ > end) break;
        if (occ >= start && occ >= fromISO) dates.push(occ);
        cursor = addMonths(cursor.y, cursor.m, interval);
      }
      return dates;
    }
    var originY = parseISODate(start);
    var guardY = 0;
    var year = originY.y;
    while (guardY++ < 400) {
      var dim = daysInMonth(year, originY.m);
      var yearly = toISO(year, originY.m, Math.min(originY.d, dim));
      if (yearly > end) break;
      if (yearly >= start && yearly >= fromISO) dates.push(yearly);
      year += interval;
    }
    return dates;
  }

  function materializeRules(rules, transactions, today, idFactory) {
    var makeId = idFactory || newId;
    var have = {};
    (transactions || []).forEach(function (tx) {
      if (tx && tx.recurringRuleId && tx.occurrenceDate) have[tx.recurringRuleId + "|" + tx.occurrenceDate] = true;
    });
    var created = [];
    (rules || []).forEach(function (rule) {
      if (!rule || rule.active === false || !rule.id) return;
      var skipped = {};
      (rule.skippedDates || []).forEach(function (day) { skipped[day] = true; });
      occurrenceDates(rule, rule.startDate, today).forEach(function (day) {
        if (skipped[day]) return;
        var key = rule.id + "|" + day;
        if (have[key]) return;
        have[key] = true;
        var stamp = new Date().toISOString();
        created.push({
          id: makeId(),
          kind: rule.kind,
          amountMinor: rule.amountMinor,
          currency: rule.currency,
          categoryId: rule.categoryId,
          note: rule.note || "",
          paymentMethod: rule.paymentMethod || "cash",
          date: day,
          recurringRuleId: rule.id,
          occurrenceDate: day,
          receiptId: null,
          createdAt: stamp,
          updatedAt: stamp
        });
      });
    });
    return created;
  }

  function divRound(num, den) {
    var neg = num < 0n;
    var n = neg ? -num : num;
    var q = n / den;
    var r = n % den;
    if (r * 2n >= den) q += 1n;
    return neg ? -q : q;
  }

  function stripMoney(raw) {
    return String(raw == null ? "" : raw).trim().replace(/,/g, "").replace(/\s+/g, "");
  }

  function parseScaled(raw, scale, allowZero) {
    var text = stripMoney(raw).replace(/^[^\d.]+/, "").replace(/[^\d.]+$/, "");
    if (text.endsWith(".")) text = text.slice(0, -1);
    if (!/^\d+(\.\d+)?$/.test(text) && !/^\.\d+$/.test(text)) return null;
    var bits = text.split(".");
    var whole = bits[0] === "" ? "0" : bits[0];
    var frac = bits[1] || "";
    if (frac.length > scale) {
      var extra = frac.charCodeAt(scale) - 48;
      frac = frac.slice(0, scale);
      var minor = BigInt(whole) * (10n ** BigInt(scale)) + BigInt(frac || "0");
      if (extra >= 5) minor += 1n;
      if (!allowZero && minor === 0n) return null;
      if (minor > BigInt(MAX_SAFE)) return null;
      return Number(minor);
    }
    frac = frac.padEnd(scale, "0");
    var value = BigInt(whole) * (10n ** BigInt(scale)) + BigInt(frac || "0");
    if (!allowZero && value === 0n) return null;
    if (value > BigInt(MAX_SAFE)) return null;
    return Number(value);
  }

  function parseMoney(raw, exponent) {
    if (String(raw == null ? "" : raw).trim().startsWith("-")) return null;
    return parseScaled(raw, exponent, false);
  }

  function formatScaled(scaled, scale, minFrac) {
    var n = BigInt(scaled);
    var neg = n < 0n;
    if (neg) n = -n;
    var factor = 10n ** BigInt(scale);
    var whole = (n / factor).toString();
    var frac = (n % factor).toString().padStart(scale, "0");
    var keep = typeof minFrac === "number" ? minFrac : 0;
    var trimmed = frac.replace(/0+$/, "");
    if (trimmed.length < keep) trimmed = frac.slice(0, keep);
    var body = trimmed.length ? whole + "." + trimmed : whole;
    return (neg ? "-" : "") + body;
  }

  function groupDigits(intStr) {
    return String(intStr).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function formatMinor(minor, currency) {
    var spec = currency || CURRENCIES.PKR;
    var n = typeof minor === "bigint" ? minor : BigInt(minor);
    var neg = n < 0n;
    if (neg) n = -n;
    var exponent = Number(spec.exponent) || 0;
    var factor = 10n ** BigInt(exponent);
    var whole = n / factor;
    var frac = n % factor;
    var body = groupDigits(whole.toString());
    if (exponent > 0) body += "." + frac.toString().padStart(exponent, "0");
    return (neg ? "−" : "") + spec.symbol + " " + body;
  }

  function rateOf(code, settings) {
    if (!settings) return null;
    var pivot = settings.ratePivot || "PKR";
    if (code === pivot) return RATE_SCALE;
    var rates = settings.rates || {};
    var value = rates[code];
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return value;
  }

  function convertMinor(amountMinor, fromCode, toCode, settings) {
    if (!Number.isSafeInteger(amountMinor)) return null;
    var from = currencyOf(fromCode, settings);
    var to = currencyOf(toCode, settings);
    var fromRate = rateOf(from.code, settings);
    var toRate = rateOf(to.code, settings);
    if (fromRate == null || toRate == null) return null;
    var num = BigInt(amountMinor) * BigInt(fromRate) * (10n ** BigInt(to.exponent));
    var den = BigInt(toRate) * (10n ** BigInt(from.exponent));
    if (den === 0n) return null;
    var out = divRound(num, den);
    if (out > BigInt(MAX_SAFE) || out < -BigInt(MAX_SAFE)) return null;
    return Number(out);
  }

  function toDisplayMinor(amountMinor, fromCode, settings) {
    var display = (settings && settings.defaultCurrency) || "PKR";
    return convertMinor(amountMinor, fromCode, display, settings);
  }

  function addMinor(a, b) {
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return null;
    var sum = a + b;
    if (!Number.isSafeInteger(sum)) return null;
    return sum;
  }

  function budgetLevel(spentMinor, budgetMinor) {
    if (!Number.isSafeInteger(budgetMinor) || budgetMinor <= 0) return "none";
    if (!Number.isSafeInteger(spentMinor) || spentMinor < 0) spentMinor = 0;
    var spent = BigInt(spentMinor);
    var budget = BigInt(budgetMinor);
    if (spent >= budget) return "over";
    if (spent * 5n >= budget * 4n) return "warn";
    return "ok";
  }

  function activeBudget(budgets, categoryId, month) {
    var list = budgets || [];
    var specific = null;
    var standing = null;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || item.categoryId !== categoryId) continue;
      if (item.month === month) specific = item;
      else if (!item.month) standing = item;
    }
    return specific || standing;
  }

  function normalizeTransaction(input, settings) {
    if (!input || typeof input !== "object") return { ok: false, error: "bad" };
    var kind = input.kind === "income" || input.kind === "expense" ? input.kind : null;
    if (!kind) return { ok: false, error: "kind" };
    var currency = String(input.currency || (settings && settings.defaultCurrency) || "PKR").toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: "currency" };
    var amountMinor = input.amountMinor;
    if (typeof amountMinor === "string" && /^\d+$/.test(amountMinor)) amountMinor = Number(amountMinor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor > MAX_TX_MINOR) {
      return { ok: false, error: "amount" };
    }
    if (!parseISODate(input.date)) return { ok: false, error: "date" };
    var categoryId = String(input.categoryId || "").slice(0, 80);
    if (!categoryId) return { ok: false, error: "category" };
    var payment = PAYMENT_METHODS.indexOf(input.paymentMethod) >= 0 ? input.paymentMethod : "cash";
    var now = new Date().toISOString();
    var id = typeof input.id === "string" && input.id && input.id.length < 80 ? input.id : newId();
    return {
      ok: true,
      tx: {
        id: id,
        kind: kind,
        amountMinor: amountMinor,
        currency: currency,
        categoryId: categoryId,
        note: String(input.note || "").slice(0, 2000),
        paymentMethod: payment,
        date: input.date,
        recurringRuleId: input.recurringRuleId ? String(input.recurringRuleId).slice(0, 80) : null,
        occurrenceDate: parseISODate(input.occurrenceDate) ? input.occurrenceDate : null,
        receiptId: input.receiptId ? String(input.receiptId).slice(0, 80) : null,
        createdAt: typeof input.createdAt === "string" ? input.createdAt : now,
        updatedAt: typeof input.updatedAt === "string" ? input.updatedAt : now
      }
    };
  }

  function normalizeRule(input, settings) {
    var base = normalizeTransaction(input, settings);
    if (!base.ok) return base;
    if (FREQUENCIES.indexOf(input.frequency) === -1) return { ok: false, error: "frequency" };
    if (!parseISODate(input.startDate)) return { ok: false, error: "date" };
    if (input.endDate && !parseISODate(input.endDate)) return { ok: false, error: "date" };
    var id = typeof input.id === "string" && input.id ? input.id : newId();
    return {
      ok: true,
      rule: {
        id: id,
        kind: base.tx.kind,
        amountMinor: base.tx.amountMinor,
        currency: base.tx.currency,
        categoryId: base.tx.categoryId,
        note: base.tx.note,
        paymentMethod: base.tx.paymentMethod,
        frequency: input.frequency,
        interval: clampInterval(input.interval || 1),
        startDate: input.startDate,
        endDate: input.endDate || null,
        dayOfMonth: parseISODate(input.startDate).d,
        active: input.active !== false,
        skippedDates: Array.isArray(input.skippedDates) ? input.skippedDates.filter(parseISODate) : []
      }
    };
  }

  function haystack(tx, categories, settings) {
    var cat = null;
    (categories || []).some(function (item) {
      if (item.id === tx.categoryId) { cat = item; return true; }
      return false;
    });
    var spec = currencyOf(tx.currency, settings);
    var major = formatScaled(tx.amountMinor, spec.exponent, spec.exponent);
    return [tx.note, tx.date, tx.paymentMethod, tx.currency, cat && cat.name, major, formatMinor(tx.amountMinor, spec)]
      .join(" ")
      .toLowerCase();
  }

  function filterTransactions(transactions, categories, range, filters, settings) {
    var opts = filters || {};
    var q = String(opts.q || "").trim().toLowerCase();
    return (transactions || []).filter(function (tx) {
      if (!opts.allDates && range && (tx.date < range.start || tx.date > range.end)) return false;
      if (opts.kind && opts.kind !== "all" && tx.kind !== opts.kind) return false;
      if (opts.categoryId && tx.categoryId !== opts.categoryId) return false;
      if (opts.method && tx.paymentMethod !== opts.method) return false;
      if (opts.from && tx.date < opts.from) return false;
      if (opts.to && tx.date > opts.to) return false;
      if (q && haystack(tx, categories, settings).indexOf(q) === -1) return false;
      return true;
    });
  }

  function summarize(input) {
    var settings = input.settings;
    var range = input.range;
    var filters = input.filters || {};
    var list = filterTransactions(input.transactions, input.categories, range, filters, settings);
    var trendRange = range;
    if (range && range.kind === "day") trendRange = { start: addDays(range.anchor, -13), end: range.anchor };
    var trendList = filterTransactions(input.transactions, input.categories, trendRange, filters, settings);
    var buckets = input.trend === false || !range ? [] : trendBuckets(range.kind, range.anchor, settings.weekStartsOn);
    var trend = {};
    buckets.forEach(function (bucket) {
      trend[bucket.key] = { key: bucket.key, label: bucket.label, incomeMinor: 0, expenseMinor: 0 };
    });
    var byCat = {};
    var income = 0;
    var expense = 0;
    var unconverted = 0;
    var overflow = false;
    list.forEach(function (tx) {
      var shown = toDisplayMinor(tx.amountMinor, tx.currency, settings);
      if (shown == null) { unconverted += 1; return; }
      var nextIncome = tx.kind === "income" ? addMinor(income, shown) : income;
      var nextExpense = tx.kind === "expense" ? addMinor(expense, shown) : expense;
      if (nextIncome == null || nextExpense == null) { overflow = true; return; }
      income = nextIncome;
      expense = nextExpense;
      if (!byCat[tx.categoryId]) byCat[tx.categoryId] = { categoryId: tx.categoryId, incomeMinor: 0, expenseMinor: 0 };
      if (tx.kind === "income") {
        var inc = addMinor(byCat[tx.categoryId].incomeMinor, shown);
        if (inc == null) overflow = true; else byCat[tx.categoryId].incomeMinor = inc;
      } else {
        var exp = addMinor(byCat[tx.categoryId].expenseMinor, shown);
        if (exp == null) overflow = true; else byCat[tx.categoryId].expenseMinor = exp;
      }
    });
    var net = addMinor(income, -expense);
    trendList.forEach(function (tx) {
      var shown = toDisplayMinor(tx.amountMinor, tx.currency, settings);
      if (shown == null) return;
      var key = null;
      for (var b = 0; b < buckets.length; b++) {
        if (tx.date >= buckets[b].start && tx.date <= buckets[b].end) { key = buckets[b].key; break; }
      }
      if (!key || !trend[key]) return;
      if (tx.kind === "income") {
        var incT = addMinor(trend[key].incomeMinor, shown);
        if (incT == null) overflow = true; else trend[key].incomeMinor = incT;
      } else {
        var expT = addMinor(trend[key].expenseMinor, shown);
        if (expT == null) overflow = true; else trend[key].expenseMinor = expT;
      }
    });
    return {
      incomeMinor: income,
      expenseMinor: expense,
      netMinor: net == null ? 0 : net,
      overflow: overflow || net == null,
      unconverted: unconverted,
      count: list.length,
      byCategory: Object.keys(byCat).map(function (key) { return byCat[key]; }).sort(function (a, b) {
        return b.expenseMinor - a.expenseMinor || b.incomeMinor - a.incomeMinor;
      }),
      trend: buckets.map(function (bucket) { return trend[bucket.key]; })
    };
  }

  function csvEscape(value) {
    var text = value == null ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    if (/[",\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  var CSV_HEADER = ["id", "date", "kind", "amount", "currency", "amount_minor", "category", "category_id", "note", "payment_method", "recurring_rule_id", "occurrence_date"];

  function transactionsToCSV(transactions, categories, settings) {
    var names = {};
    (categories || []).forEach(function (cat) { names[cat.id] = cat.name; });
    var lines = [CSV_HEADER.join(",")];
    (transactions || []).forEach(function (tx) {
      var spec = currencyOf(tx.currency, settings);
      var amount = formatScaled(tx.amountMinor, spec.exponent, spec.exponent);
      lines.push([
        csvEscape(tx.id),
        csvEscape(tx.date),
        csvEscape(tx.kind),
        csvEscape(amount),
        csvEscape(tx.currency),
        csvEscape(tx.amountMinor),
        csvEscape(names[tx.categoryId] || ""),
        csvEscape(tx.categoryId),
        csvEscape(tx.note),
        csvEscape(tx.paymentMethod),
        csvEscape(tx.recurringRuleId || ""),
        csvEscape(tx.occurrenceDate || "")
      ].join(","));
    });
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  function parseCSV(text) {
    var src = String(text || "");
    if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;
    for (var i = 0; i < src.length; i++) {
      var c = src[i];
      if (inQuotes) {
        if (c === '"') {
          if (src[i + 1] === '"') { field += '"'; i += 1; }
          else inQuotes = false;
        } else field += c;
        continue;
      }
      if (c === '"') { inQuotes = true; continue; }
      if (c === ",") { row.push(field); field = ""; continue; }
      if (c === "\n" || c === "\r") {
        if (c === "\r" && src[i + 1] === "\n") i += 1;
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        continue;
      }
      field += c;
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter(function (item) { return item.length && !(item.length === 1 && item[0] === ""); });
  }

  function unescapeFormula(value) {
    if (typeof value === "string" && /^'[=+\-@\t]/.test(value)) return value.slice(1);
    return value;
  }

  function csvToTransactions(text, settings, categories) {
    var rows = parseCSV(text);
    if (!rows.length) return { transactions: [], categories: [], errors: ["empty"] };
    var header = rows[0].map(function (cell) { return String(cell || "").trim().toLowerCase(); });
    var index = {};
    header.forEach(function (name, i) { index[name] = i; });
    if (index.amount_minor == null || index.date == null || index.kind == null) {
      return { transactions: [], categories: [], errors: ["header"] };
    }
    var known = {};
    (categories || []).forEach(function (cat) { known[cat.id] = cat; });
    var createdCats = [];
    var transactions = [];
    var errors = [];
    function cell(row, name) {
      if (index[name] == null) return "";
      return unescapeFormula(row[index[name]] == null ? "" : row[index[name]]);
    }
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r];
      var categoryId = cell(row, "category_id") || cell(row, "category");
      var categoryName = cell(row, "category");
      if (categoryId && !known[categoryId]) {
        var cat = {
          id: categoryId.slice(0, 80),
          name: (categoryName || categoryId).slice(0, 80),
          nameKey: null,
          kind: cell(row, "kind") === "income" ? "income" : "expense",
          icon: "dot",
          color: "#637285",
          archived: false
        };
        known[cat.id] = cat;
        createdCats.push(cat);
      }
      var amountMinor = cell(row, "amount_minor");
      var parsedMinor = /^\d+$/.test(String(amountMinor || "")) ? Number(amountMinor) : null;
      var currency = (cell(row, "currency") || (settings && settings.defaultCurrency) || "PKR").toUpperCase();
      if (parsedMinor == null) {
        var spec = currencyOf(currency, settings);
        parsedMinor = parseMoney(cell(row, "amount"), spec.exponent);
      }
      var normalized = normalizeTransaction({
        id: cell(row, "id"),
        date: cell(row, "date"),
        kind: cell(row, "kind"),
        amountMinor: parsedMinor,
        currency: currency,
        categoryId: categoryId,
        note: cell(row, "note"),
        paymentMethod: cell(row, "payment_method") || "cash",
        recurringRuleId: cell(row, "recurring_rule_id") || null,
        occurrenceDate: cell(row, "occurrence_date") || null
      }, settings);
      if (!normalized.ok) errors.push("row " + (r + 1) + " " + normalized.error);
      else transactions.push(normalized.tx);
    }
    return { transactions: transactions, categories: createdCats, errors: errors };
  }

  function sortValue(value) {
    if (Array.isArray(value)) return value.map(sortValue);
    if (!value || typeof value !== "object") return value;
    var out = {};
    Object.keys(value).sort().forEach(function (key) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") return;
      out[key] = sortValue(value[key]);
    });
    return out;
  }

  function stableStringify(value) {
    return JSON.stringify(sortValue(value), null, 2);
  }

  function publicSettings(settings, options) {
    var opts = options || {};
    var src = settings || defaultSettings();
    var github = {
      owner: (src.github && src.github.owner) || "",
      repo: (src.github && src.github.repo) || "",
      branch: (src.github && src.github.branch) || "main",
      path: (src.github && src.github.path) || "expenses/ledger.json",
      token: opts.includeToken ? ((src.github && src.github.token) || "") : "",
      includeReceipts: !!(src.github && src.github.includeReceipts)
    };
    return {
      defaultCurrency: src.defaultCurrency || "PKR",
      weekStartsOn: src.weekStartsOn === 0 ? 0 : 1,
      ratePivot: "PKR",
      rates: src.rates || {},
      customCurrencies: src.customCurrencies || [],
      theme: src.theme || "system",
      lang: src.lang || "en",
      last: src.last || defaultSettings().last,
      github: github
    };
  }

  function buildLedgerDocument(state, options) {
    var opts = options || {};
    return {
      format: FORMAT,
      version: VERSION,
      exportedAt: opts.exportedAt || new Date().toISOString(),
      settings: publicSettings(state.settings, opts),
      categories: state.categories || [],
      transactions: state.transactions || [],
      rules: state.rules || [],
      budgets: state.budgets || [],
      receipts: opts.includeReceipts ? (state.receipts || []) : []
    };
  }

  function isEncryptedEnvelope(value) {
    return !!(value && value.v === 1 && value.alg === "AES-GCM" && typeof value.ct === "string" && typeof value.salt === "string" && typeof value.iv === "string");
  }

  function clonePlain(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function applySettingsImport(local, incoming) {
    var next = defaultSettings();
    var inc = incoming || {};
    if (typeof inc.defaultCurrency === "string") next.defaultCurrency = inc.defaultCurrency.toUpperCase();
    next.weekStartsOn = inc.weekStartsOn === 0 ? 0 : 1;
    next.ratePivot = "PKR";
    next.rates = {};
    var rates = inc.rates || {};
    Object.keys(rates).forEach(function (code) {
      if (!/^[A-Z]{3}$/.test(code)) return;
      if (Number.isSafeInteger(rates[code]) && rates[code] > 0) next.rates[code] = rates[code];
    });
    next.customCurrencies = Array.isArray(inc.customCurrencies) ? inc.customCurrencies.slice(0, 30) : [];
    if (inc.theme === "light" || inc.theme === "dark" || inc.theme === "system") next.theme = inc.theme;
    if (inc.lang === "en" || inc.lang === "ur") next.lang = inc.lang;
    if (inc.last && typeof inc.last === "object") next.last = Object.assign({}, next.last, inc.last);
    var localToken = local && local.github && local.github.token || "";
    var incomingToken = inc.github && inc.github.token || "";
    next.github = {
      owner: (inc.github && inc.github.owner) || "",
      repo: (inc.github && inc.github.repo) || "",
      branch: (inc.github && inc.github.branch) || "main",
      path: (inc.github && inc.github.path) || "expenses/ledger.json",
      token: incomingToken || localToken,
      includeReceipts: !!(inc.github && inc.github.includeReceipts)
    };
    next.seeded = true;
    next.id = "app";
    return next;
  }

  function newer(a, b) {
    var au = a && a.updatedAt || "";
    var bu = b && b.updatedAt || "";
    return bu > au ? b : a;
  }

  function mergeById(localList, incomingList) {
    var map = {};
    (localList || []).forEach(function (item) { if (item && item.id) map[item.id] = item; });
    (incomingList || []).forEach(function (item) {
      if (!item || !item.id) return;
      map[item.id] = map[item.id] ? newer(map[item.id], item) : item;
    });
    return Object.keys(map).map(function (key) { return map[key]; });
  }

  function occurrenceKey(tx) {
    if (!tx || !tx.recurringRuleId || !tx.occurrenceDate) return null;
    return tx.recurringRuleId + "|" + tx.occurrenceDate;
  }

  function dedupeOccurrences(list) {
    var plain = [];
    var occ = {};
    list.forEach(function (tx) {
      var key = occurrenceKey(tx);
      if (!key) { plain.push(tx); return; }
      occ[key] = occ[key] ? newer(occ[key], tx) : tx;
    });
    return plain.concat(Object.keys(occ).map(function (key) { return occ[key]; }));
  }

  function mergeLedger(local, incoming) {
    return {
      settings: applySettingsImport(local.settings, incoming.settings),
      categories: mergeById(local.categories, incoming.categories),
      transactions: dedupeOccurrences(mergeById(local.transactions, incoming.transactions)),
      rules: mergeById(local.rules, incoming.rules),
      budgets: mergeById(local.budgets, incoming.budgets),
      receipts: mergeById(local.receipts, incoming.receipts)
    };
  }

  function bytesToBase64(bytes) {
    var data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (typeof Buffer !== "undefined") return Buffer.from(data).toString("base64");
    var bin = "";
    var size = 0x8000;
    for (var i = 0; i < data.length; i += size) {
      bin += String.fromCharCode.apply(null, data.subarray(i, i + size));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    var clean = String(b64 || "").replace(/\s/g, "");
    if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(clean, "base64"));
    var bin = atob(clean);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function decodeGithubContent(b64) {
    return base64ToBytes(b64);
  }

  async function deriveKey(passphrase, salt, iterations) {
    var base = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: iterations, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptString(plain, passphrase) {
    if (!passphrase || String(passphrase).length < 8) {
      var error = new Error("Passphrase must be at least 8 characters.");
      error.code = "passphrase";
      throw error;
    }
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var key = await deriveKey(String(passphrase), salt, PBKDF2_ITER);
    var cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, new TextEncoder().encode(plain)));
    return {
      alg: "AES-GCM",
      ct: bytesToBase64(cipher),
      hash: "SHA-256",
      iter: PBKDF2_ITER,
      iv: bytesToBase64(iv),
      kdf: "PBKDF2",
      salt: bytesToBase64(salt),
      v: 1
    };
  }

  async function decryptString(envelope, passphrase) {
    if (!isEncryptedEnvelope(envelope)) {
      var bad = new Error("This file is not an encrypted Devistic Expenses backup.");
      bad.code = "envelope";
      throw bad;
    }
    try {
      var key = await deriveKey(String(passphrase || ""), base64ToBytes(envelope.salt), Number(envelope.iter) || PBKDF2_ITER);
      var plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: base64ToBytes(envelope.iv) },
        key,
        base64ToBytes(envelope.ct)
      );
      return new TextDecoder().decode(plain);
    } catch (err) {
      var denied = new Error("Wrong passphrase or damaged file.");
      denied.code = "decrypt";
      throw denied;
    }
  }

  function validSegment(value) {
    return typeof value === "string" && /^[A-Za-z0-9._-]+$/.test(value) && value !== "." && value !== "..";
  }

  function githubContentsUrl(owner, repo, filePath, branch) {
    if (!validSegment(owner) || !validSegment(repo)) return null;
    if (!filePath || typeof filePath !== "string" || filePath.length > 240) return null;
    var parts = filePath.split("/");
    if (!parts.length || parts.some(function (part) { return !validSegment(part); })) return null;
    var url = "https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo) + "/contents/" + parts.map(encodeURIComponent).join("/");
    if (branch) {
      if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.indexOf("..") !== -1) return null;
      url += "?ref=" + encodeURIComponent(branch);
    }
    return url;
  }

  function buildGithubPut(input) {
    var body = {
      message: String(input.message || "Update Devistic Expenses ledger").slice(0, 200),
      content: input.contentBase64
    };
    if (input.sha) body.sha = input.sha;
    if (input.branch) body.branch = input.branch;
    return body;
  }

  function githubHeaders(token) {
    return {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "devistic-expenses"
    };
  }

  return {
    FORMAT: FORMAT,
    VERSION: VERSION,
    RATE_SCALE: RATE_SCALE,
    MAX_TX_MINOR: MAX_TX_MINOR,
    PBKDF2_ITER: PBKDF2_ITER,
    CURRENCIES: CURRENCIES,
    PAYMENT_METHODS: PAYMENT_METHODS,
    FREQUENCIES: FREQUENCIES,
    CSV_HEADER: CSV_HEADER,
    defaultCategories: defaultCategories,
    defaultSettings: defaultSettings,
    currencyMap: currencyMap,
    currencyOf: currencyOf,
    newId: newId,
    isLeap: isLeap,
    daysInMonth: daysInMonth,
    parseISODate: parseISODate,
    toISO: toISO,
    localISODate: localISODate,
    todayISO: todayISO,
    addDays: addDays,
    diffDays: diffDays,
    weekday: weekday,
    startOfWeek: startOfWeek,
    periodRange: periodRange,
    shiftAnchor: shiftAnchor,
    monthKey: monthKey,
    trendBuckets: trendBuckets,
    occurrenceDates: occurrenceDates,
    materializeRules: materializeRules,
    divRound: divRound,
    parseMoney: parseMoney,
    parseScaled: parseScaled,
    formatScaled: formatScaled,
    formatMinor: formatMinor,
    groupDigits: groupDigits,
    convertMinor: convertMinor,
    toDisplayMinor: toDisplayMinor,
    addMinor: addMinor,
    budgetLevel: budgetLevel,
    activeBudget: activeBudget,
    normalizeTransaction: normalizeTransaction,
    normalizeRule: normalizeRule,
    filterTransactions: filterTransactions,
    summarize: summarize,
    transactionsToCSV: transactionsToCSV,
    parseCSV: parseCSV,
    csvToTransactions: csvToTransactions,
    stableStringify: stableStringify,
    buildLedgerDocument: buildLedgerDocument,
    publicSettings: publicSettings,
    isEncryptedEnvelope: isEncryptedEnvelope,
    applySettingsImport: applySettingsImport,
    mergeLedger: mergeLedger,
    bytesToBase64: bytesToBase64,
    base64ToBytes: base64ToBytes,
    decodeGithubContent: decodeGithubContent,
    encryptString: encryptString,
    decryptString: decryptString,
    githubContentsUrl: githubContentsUrl,
    buildGithubPut: buildGithubPut,
    githubHeaders: githubHeaders,
    clonePlain: clonePlain
  };
});
