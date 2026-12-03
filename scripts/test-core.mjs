import test from "node:test";
import assert from "node:assert/strict";
import core from "../assets/core.js";

const PKR = core.CURRENCIES.PKR;
const USD = core.CURRENCIES.USD;
const JPY = core.CURRENCIES.JPY;

test("money parses and formats without binary floats", () => {
  assert.equal(core.parseMoney("1500", 2), 150000);
  assert.equal(core.parseMoney("1,500.50", 2), 150050);
  assert.equal(core.parseMoney("Rs 1,500", 2), 150000);
  assert.equal(core.parseMoney("1500.", 2), 150000);
  assert.equal(core.parseMoney(".5", 2), 50);
  assert.equal(core.parseMoney("10.005", 2), 1001);
  assert.equal(core.parseMoney("10.004", 2), 1000);
  assert.equal(core.parseMoney("0", 2), null);
  assert.equal(core.parseMoney("-5", 2), null);
  assert.equal(core.parseMoney("12.3.4", 2), null);
  assert.equal(core.parseMoney("1e3", 2), null);
  assert.equal(core.parseMoney("", 2), null);
  assert.equal(core.parseMoney("1500", 0), 1500);
  assert.equal(core.parseMoney("1500.6", 0), 1501);
  assert.equal(core.parseMoney("1500.4", 0), 1500);
  assert.equal(core.formatMinor(150000, PKR), "Rs 1,500.00");
  assert.equal(core.formatMinor(150050, PKR), "Rs 1,500.50");
  assert.equal(core.formatMinor(-2000, PKR), "−Rs 20.00");
  assert.equal(core.formatMinor(0, PKR), "Rs 0.00");
  assert.equal(core.formatMinor(1500, JPY), "¥ 1,500");
  assert.equal(core.formatMinor(core.parseMoney("1234.56", 2), USD), "$ 1,234.56");
  assert.equal(core.groupDigits("78500"), "78,500");
  assert.equal(core.addMinor(150000, 40000), 190000);
  assert.equal(core.addMinor(1, Number.MAX_SAFE_INTEGER), null);
});

test("manual rates convert in integer minor units", () => {
  const settings = core.defaultSettings();
  assert.equal(core.convertMinor(100, "USD", "PKR", settings), 27850);
  assert.equal(core.convertMinor(1, "PKR", "PKR", settings), 1);
  assert.equal(core.toDisplayMinor(27850, "PKR", Object.assign(core.defaultSettings(), { defaultCurrency: "USD" })), 100);
  const odd = core.defaultSettings();
  odd.rates = { USD: 1005000 };
  assert.equal(core.convertMinor(100, "USD", "PKR", odd), 101);
  assert.equal(core.convertMinor(1, "USD", "PKR", odd), 1);
  const missing = core.defaultSettings();
  missing.rates = {};
  assert.equal(core.convertMinor(100, "USD", "PKR", missing), null);
  assert.equal(core.divRound(1n, 2n), 1n);
  assert.equal(core.divRound(1n, 3n), 0n);
  assert.equal(core.divRound(-1n, 2n), -1n);
  assert.equal(core.divRound(5n, 2n), 3n);
  assert.equal(core.formatScaled(278500000, 6, 2), "278.50");
  assert.equal(core.parseScaled("278.50", 6, false), 278500000);
  assert.equal(core.parseScaled("1.86", 6, false), 1860000);
});

test("calendar periods stay on the civil date across week and year edges", () => {
  assert.equal(core.localISODate(new Date(2026, 0, 5, 15, 0, 0)), "2026-01-05");
  assert.equal(core.parseISODate("2026-02-29"), null);
  assert.equal(core.parseISODate("2024-02-29").d, 29);
  assert.equal(core.parseISODate("2026-13-01"), null);
  assert.equal(core.parseISODate("2026-1-01"), null);
  assert.equal(core.weekday("1970-01-01"), 4);
  assert.equal(core.startOfWeek("1970-01-01", 1), "1969-12-29");
  assert.equal(core.startOfWeek("1970-01-01", 0), "1969-12-28");
  const monday = core.periodRange("week", "1970-01-01", 1);
  assert.deepEqual([monday.start, monday.end], ["1969-12-29", "1970-01-04"]);
  const sunday = core.periodRange("week", "1970-01-01", 0);
  assert.deepEqual([sunday.start, sunday.end], ["1969-12-28", "1970-01-03"]);
  assert.equal(core.periodRange("month", "2024-02-10", 1).end, "2024-02-29");
  assert.equal(core.periodRange("month", "2023-02-10", 1).end, "2023-02-28");
  assert.equal(core.periodRange("year", "2026-12-03", 1).start, "2026-01-01");
  assert.equal(core.periodRange("day", "2026-12-03", 1).start, "2026-12-03");
  assert.equal(core.shiftAnchor("month", "2026-01-31", 1, 1), "2026-02-01");
  assert.equal(core.shiftAnchor("month", "2026-02-01", 1, 1), "2026-03-01");
  assert.equal(core.shiftAnchor("year", "2026-07-04", -1, 1), "2025-01-01");
  assert.equal(core.addDays("2026-03-08", 1), "2026-03-09");
  assert.equal(core.diffDays("1969-12-29", "1970-01-04"), 6);
  const dayTrend = core.trendBuckets("day", "2026-12-03", 1);
  assert.equal(dayTrend.length, 14);
  assert.equal(dayTrend[0].key, "2026-11-20");
  assert.equal(dayTrend[13].key, "2026-12-03");
  const february = core.trendBuckets("month", "2026-02-01", 1);
  assert.equal(february.length, 5);
  assert.equal(february[0].start, "2026-02-01");
  assert.equal(february[february.length - 1].end, "2026-02-28");
  assert.equal(core.trendBuckets("year", "2024-05-01", 1).length, 12);
});

test("recurrence clamps month ends and stays aligned", () => {
  const monthly = { frequency: "monthly", interval: 1, startDate: "2024-01-31" };
  assert.deepEqual(
    core.occurrenceDates(monthly, "2024-01-31", "2024-04-30"),
    ["2024-01-31", "2024-02-29", "2024-03-31", "2024-04-30"]
  );
  const everyTwo = { frequency: "monthly", interval: 2, startDate: "2024-01-31" };
  assert.deepEqual(
    core.occurrenceDates(everyTwo, "2024-01-31", "2024-06-30"),
    ["2024-01-31", "2024-03-31", "2024-05-31"]
  );
  const leap = { frequency: "yearly", interval: 1, startDate: "2024-02-29" };
  assert.deepEqual(
    core.occurrenceDates(leap, "2024-02-29", "2028-12-31"),
    ["2024-02-29", "2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]
  );
  const weekly = { frequency: "weekly", interval: 2, startDate: "2026-01-01" };
  assert.deepEqual(
    core.occurrenceDates(weekly, "2026-01-01", "2026-01-31"),
    ["2026-01-01", "2026-01-15", "2026-01-29"]
  );
  const daily = { frequency: "daily", interval: 3, startDate: "2026-01-01" };
  assert.deepEqual(core.occurrenceDates(daily, "2026-01-05", "2026-01-12"), ["2026-01-07", "2026-01-10"]);
  const ended = { frequency: "daily", interval: 1, startDate: "2026-01-01", endDate: "2026-01-03" };
  assert.deepEqual(core.occurrenceDates(ended, "2026-01-01", "2026-12-03"), ["2026-01-01", "2026-01-02", "2026-01-03"]);
});

test("generated recurring rows are idempotent and honor skips", () => {
  const rule = {
    id: "rent",
    kind: "expense",
    amountMinor: 2000000,
    currency: "PKR",
    categoryId: "cat-rent",
    note: "Kiraya",
    paymentMethod: "bank",
    frequency: "monthly",
    interval: 1,
    startDate: "2026-01-01",
    endDate: null,
    active: true,
    skippedDates: ["2026-02-01"]
  };
  let n = 0;
  const first = core.materializeRules([rule], [], "2026-03-01", () => "g" + (++n));
  assert.deepEqual(first.map((tx) => tx.date), ["2026-01-01", "2026-03-01"]);
  assert.equal(first[0].occurrenceDate, "2026-01-01");
  assert.equal(first[0].recurringRuleId, "rent");
  const second = core.materializeRules([rule], first, "2026-03-01", () => "x");
  assert.deepEqual(second, []);
  const paused = core.materializeRules([{ ...rule, active: false }], [], "2026-03-01", () => "no");
  assert.deepEqual(paused, []);
});

test("summaries, budgets, and search use the selected period", () => {
  const settings = core.defaultSettings();
  const txs = [
    { id: "a", kind: "expense", amountMinor: 150000, currency: "PKR", categoryId: "cat-food", date: "2026-12-03", note: "Chai", paymentMethod: "cash", updatedAt: "2026-12-03T00:00:00.000Z" },
    { id: "b", kind: "expense", amountMinor: 40000, currency: "PKR", categoryId: "cat-transport", date: "2026-12-02", note: "Bus", paymentMethod: "cash", updatedAt: "2026-12-02T00:00:00.000Z" },
    { id: "c", kind: "income", amountMinor: 8000000, currency: "PKR", categoryId: "cat-salary", date: "2026-12-01", note: "Pay", paymentMethod: "bank", updatedAt: "2026-12-01T00:00:00.000Z" },
    { id: "d", kind: "expense", amountMinor: 100, currency: "USD", categoryId: "cat-food", date: "2026-11-20", note: "Old", paymentMethod: "card", updatedAt: "2026-11-20T00:00:00.000Z" }
  ];
  const range = core.periodRange("month", "2026-12-03", 1);
  const sum = core.summarize({ transactions: txs, categories: core.defaultCategories(), settings, range, filters: {} });
  assert.equal(sum.expenseMinor, 190000);
  assert.equal(sum.incomeMinor, 8000000);
  assert.equal(sum.netMinor, 7810000);
  assert.equal(core.formatMinor(sum.netMinor, PKR), "Rs 78,100.00");
  assert.equal(sum.byCategory[0].categoryId, "cat-food");
  const day = core.summarize({
    transactions: txs,
    categories: core.defaultCategories(),
    settings,
    range: core.periodRange("day", "2026-12-03", 1),
    filters: {}
  });
  assert.equal(day.expenseMinor, 150000);
  assert.equal(day.incomeMinor, 0);
  const oldBucket = day.trend.find((bucket) => bucket.key === "2026-11-20");
  assert.equal(oldBucket.expenseMinor, 27850);
  const found = core.filterTransactions(txs, core.defaultCategories(), range, { q: "chai" }, settings);
  assert.deepEqual(found.map((tx) => tx.id), ["a"]);
  assert.equal(core.budgetLevel(799, 1000), "ok");
  assert.equal(core.budgetLevel(800, 1000), "warn");
  assert.equal(core.budgetLevel(1000, 1000), "over");
  assert.equal(core.budgetLevel(1001, 1000), "over");
  const budgets = [
    { id: "standing", categoryId: "cat-food", month: null, amountMinor: 100000, currency: "PKR" },
    { id: "dec", categoryId: "cat-food", month: "2026-12", amountMinor: 50000, currency: "PKR" }
  ];
  assert.equal(core.activeBudget(budgets, "cat-food", "2026-12").id, "dec");
  assert.equal(core.activeBudget(budgets, "cat-food", "2026-11").id, "standing");
});

test("CSV round-trips exact minor units, quotes, and spreadsheet formulas", () => {
  const settings = core.defaultSettings();
  const categories = core.defaultCategories();
  const original = [{
    id: "row-1",
    kind: "expense",
    amountMinor: 123456,
    currency: "USD",
    categoryId: "cat-food",
    note: 'He said "chai, please"\n=1+1',
    paymentMethod: "cash",
    date: "2026-12-03",
    recurringRuleId: null,
    occurrenceDate: null,
    receiptId: null,
    createdAt: "2026-12-03T00:00:00.000Z",
    updatedAt: "2026-12-03T00:00:00.000Z"
  }];
  const csv = core.transactionsToCSV(original, categories, settings);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes("\r\n"));
  assert.ok(csv.includes("1234.56"));
  assert.ok(csv.includes("123456"));
  const parsed = core.csvToTransactions(csv, settings, categories);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.categories.length, 0);
  assert.equal(parsed.transactions.length, 1);
  assert.equal(parsed.transactions[0].amountMinor, 123456);
  assert.equal(parsed.transactions[0].note, original[0].note);
  assert.equal(parsed.transactions[0].currency, "USD");
  assert.equal(parsed.transactions[0].id, "row-1");
  const formula = core.transactionsToCSV([{ ...original[0], note: "=cmd|' /C calc'!A0" }], categories, settings);
  assert.ok(formula.includes("'=cmd"));
  const back = core.csvToTransactions(formula, settings, categories);
  assert.equal(back.transactions[0].note, "=cmd|' /C calc'!A0");
  const fresh = core.csvToTransactions(
    "\uFEFFid,date,kind,amount,currency,amount_minor,category,category_id,note,payment_method\r\n,2026-12-03,expense,10.00,PKR,1000,Tea,cat-tea,Doodh,cash\r\n",
    settings,
    categories
  );
  assert.equal(fresh.transactions[0].categoryId, "cat-tea");
  assert.equal(fresh.categories[0].name, "Tea");
  assert.equal(fresh.transactions[0].amountMinor, 1000);
});

test("JSON backup strips the token, merges by id, and encrypts", async () => {
  const settings = core.defaultSettings();
  settings.github.token = "super-secret-token";
  settings.github.owner = "devistic-asim";
  const doc = core.buildLedgerDocument({
    settings,
    categories: core.defaultCategories(),
    transactions: [],
    rules: [],
    budgets: [],
    receipts: [{ id: "r", dataBase64: "aaaa" }]
  }, { includeReceipts: false, exportedAt: "2026-12-03T00:00:00.000Z" });
  assert.equal(doc.format, "devistic-expenses");
  assert.equal(doc.settings.github.token, "");
  assert.equal(doc.receipts.length, 0);
  assert.equal(JSON.stringify(doc).includes("super-secret-token"), false);
  const withToken = core.buildLedgerDocument({ settings, categories: [], transactions: [], rules: [], budgets: [] }, { includeToken: true, exportedAt: "2026-12-03T00:00:00.000Z" });
  assert.equal(withToken.settings.github.token, "super-secret-token");
  const local = {
    settings,
    categories: [{ id: "cat-food", name: "Food", updatedAt: "2026-01-01T00:00:00.000Z" }],
    transactions: [
      { id: "a", updatedAt: "2026-01-01T00:00:00.000Z", note: "old", recurringRuleId: "rent", occurrenceDate: "2026-01-01" },
      { id: "keep", updatedAt: "2026-01-01T00:00:00.000Z", note: "local" }
    ],
    rules: [],
    budgets: [],
    receipts: []
  };
  const incoming = {
    settings: { ...core.publicSettings(settings), github: { ...settings.github, token: "" } },
    categories: [{ id: "cat-food", name: "Khana", updatedAt: "2026-06-01T00:00:00.000Z" }],
    transactions: [
      { id: "a", updatedAt: "2026-02-01T00:00:00.000Z", note: "newer", recurringRuleId: "rent", occurrenceDate: "2026-01-01" },
      { id: "b", updatedAt: "2026-03-01T00:00:00.000Z", note: "added" }
    ],
    rules: [],
    budgets: [],
    receipts: []
  };
  const merged = core.mergeLedger(local, incoming);
  assert.equal(merged.settings.github.token, "super-secret-token");
  assert.equal(merged.categories.find((cat) => cat.id === "cat-food").name, "Khana");
  assert.equal(merged.transactions.find((tx) => tx.recurringRuleId === "rent").note, "newer");
  assert.equal(merged.transactions.length, 3);
  const envelope = await core.encryptString(core.stableStringify(doc), "correct horse battery");
  assert.equal(core.isEncryptedEnvelope(envelope), true);
  assert.equal(JSON.stringify(envelope).includes("Chai"), false);
  const opened = await core.decryptString(envelope, "correct horse battery");
  assert.equal(opened, core.stableStringify(doc));
  await assert.rejects(() => core.decryptString(envelope, "wrong passphrase"), /Wrong passphrase/);
  await assert.rejects(() => core.encryptString("x", "short"), /8 characters/);
});

test("GitHub content URLs reject traversal and keep the token out of the body", () => {
  assert.equal(
    core.githubContentsUrl("devistic-asim", "ledger", "expenses/ledger.json", "main"),
    "https://api.github.com/repos/devistic-asim/ledger/contents/expenses/ledger.json?ref=main"
  );
  assert.equal(core.githubContentsUrl("devistic-asim", "ledger", "../secret", "main"), null);
  assert.equal(core.githubContentsUrl("a b", "ledger", "expenses/ledger.json"), null);
  assert.equal(core.githubContentsUrl("devistic-asim", "ledger", "expenses/ledger.json", "../main"), null);
  const body = core.buildGithubPut({ message: "Update", contentBase64: "YQ==", sha: "abc", branch: "main" });
  assert.deepEqual(body, { message: "Update", content: "YQ==", sha: "abc", branch: "main" });
  const headers = core.githubHeaders("test-token");
  assert.equal(headers.Authorization, "Bearer test-token");
  assert.equal(JSON.stringify(body).includes("test-token"), false);
  const bytes = new TextEncoder().encode("chai");
  assert.equal(new TextDecoder().decode(core.decodeGithubContent(core.bytesToBase64(bytes))), "chai");
  const wrapped = core.bytesToBase64(bytes).split("").join("\n");
  assert.equal(new TextDecoder().decode(core.decodeGithubContent(wrapped)), "chai");
});
