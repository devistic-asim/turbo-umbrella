import { startServer } from "../server/local-server.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const shots = "/opt/cursor/artifacts";
fs.mkdirSync(shots, { recursive: true });

const puppeteer = await import("puppeteer-core");
const server = await startServer({ port: 0, root });
const port = server.address().port;
const errors = [];
const browser = await puppeteer.default.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"]
});

try {
  const page = await browser.newPage();
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push("console: " + msg.text());
  });
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:" + port + "/", { waitUntil: "networkidle0" });
  await page.waitForFunction(() => {
    const income = document.getElementById("sum-income");
    return income && income.textContent.includes("0.00") && document.querySelector("#qa-category option");
  });
  const missing = await page.evaluate(() => globalThis.DevisticExpensesUI.missingKeys());
  if (missing.length) throw new Error("Missing translations: " + missing.join(", "));

  await page.click("#qa-amount");
  await page.type("#qa-amount", "1500");
  await page.type("#qa-note", "Chai");
  const receipt = path.join(root, "assets/icon-192.png");
  const fileInput = await page.$("#qa-receipt");
  await fileInput.uploadFile(receipt);
  await page.click("#qa-submit");
  await page.waitForFunction(() => document.body.textContent.includes("Chai"));

  await page.select("#qa-category", "cat-transport");
  await page.click("#qa-amount", { clickCount: 3 });
  await page.type("#qa-amount", "400");
  await page.$eval("#qa-note", (el) => { el.value = ""; });
  await page.type("#qa-note", "Bus");
  await page.click("#qa-submit");
  await page.waitForFunction(() => document.body.textContent.includes("Bus"));

  await page.click("#kind-income");
  await page.click("#qa-amount", { clickCount: 3 });
  await page.type("#qa-amount", "80000");
  await page.$eval("#qa-note", (el) => { el.value = ""; });
  await page.type("#qa-note", "Tankhwa");
  await page.click("#qa-submit");
  await page.waitForFunction(() => document.getElementById("sum-income").textContent.includes("80,000.00"));

  await page.select("#budget-category", "cat-food");
  await page.$eval("#budget-amount", (el) => { el.value = "1000"; });
  await page.$eval("#budget-form", (form) => form.requestSubmit());
  await page.waitForFunction(() => {
    const banner = document.getElementById("budget-banner");
    return banner && !banner.hidden && /over budget/i.test(banner.textContent);
  });

  await page.$eval("#rule-amount", (el) => { el.value = "20000"; });
  await page.$eval("#rule-note", (el) => { el.value = "Kiraya"; });
  await page.$eval("#rule-form", (form) => form.requestSubmit());
  await page.waitForFunction(() => document.body.textContent.includes("Kiraya"));

  const totals = await page.evaluate(() => ({
    income: document.getElementById("sum-income").textContent,
    expense: document.getElementById("sum-expense").textContent,
    net: document.getElementById("sum-net").textContent,
    banner: document.getElementById("budget-banner").textContent
  }));
  if (!totals.income.includes("80,000.00")) throw new Error("income " + totals.income);
  if (!totals.expense.includes("21,900.00")) throw new Error("expense " + totals.expense);
  if (!totals.net.includes("58,100.00")) throw new Error("net " + totals.net);
  if (!/Food/.test(totals.banner)) throw new Error("banner " + totals.banner);

  const thumb = await page.$("#tx-list img.thumb");
  if (!thumb) throw new Error("receipt thumbnail missing");

  await page.click("#kind-expense");
  await page.evaluate(() => {
    document.getElementById("toast").hidden = true;
    document.getElementById("qa-amount").value = "";
    if (document.activeElement) document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({ path: path.join(shots, "expenses_light_desktop.png"), fullPage: true });

  await page.click('#theme-switch button[data-choice="dark"]');
  await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "dark");
  await page.screenshot({ path: path.join(shots, "expenses_dark_desktop.png"), fullPage: true });

  await page.click('#theme-switch button[data-choice="light"]');
  await page.setViewport({ width: 390, height: 844 });
  await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "light");
  await page.screenshot({ path: path.join(shots, "expenses_light_mobile.png"), fullPage: true });

  await page.setViewport({ width: 1280, height: 900 });
  await page.$eval("#q", (el) => { el.value = "zzzz-not-found"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await page.waitForFunction(() => document.getElementById("list-count").textContent.startsWith("0"));
  await page.$eval("#q", (el) => { el.value = "Chai"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await page.waitForFunction(() => document.body.textContent.includes("Chai") && document.getElementById("list-count").textContent.startsWith("1"));

  await page.click('#tx-list [data-action="edit"]');
  await page.waitForSelector("dialog[open]");
  await page.$eval("#edit-note", (el) => { el.value = "Chai doodh"; });
  await page.click('#edit-form button[type="submit"]');
  await page.waitForFunction(() => document.body.textContent.includes("Chai doodh"));

  await page.click('#tx-list [data-action="delete"]');
  await page.waitForFunction(() => !document.body.textContent.includes("Chai doodh"));
  await page.click("#undo-btn");
  await page.waitForFunction(() => document.body.textContent.includes("Chai doodh"));

  await page.$eval("#export-csv", (el) => el.click());
  await page.waitForFunction(() => /Saved/i.test(document.getElementById("data-status").textContent));

  const ready = await page.evaluate(() => navigator.serviceWorker.ready.then((reg) => !!(reg && reg.active)));
  if (!ready) throw new Error("service worker did not activate");

  const real = errors.filter((line) => !/favicon/i.test(line));
  if (real.length) throw new Error(real.join("\n"));
  console.log("UI ok on port " + port);
  console.log(JSON.stringify(totals));
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
