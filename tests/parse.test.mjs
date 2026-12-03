import assert from "node:assert/strict";
import test from "node:test";
import { parseTask } from "../assets/parse.js";

const TODAY = "2026-12-03";

test("Pay rent every month on 1st", () => {
  const parsed = parseTask("Pay rent every month on 1st", TODAY);
  assert.equal(parsed.title, "Pay rent");
  assert.equal(parsed.recurrence.kind, "monthly");
  assert.equal(parsed.recurrence.byMonthDay, 1);
  assert.equal(parsed.recurrence.mode, "day");
  assert.equal(parsed.anchor, TODAY);
});

test("gym every mon,wed and the spaced form", () => {
  for (const phrase of ["gym every mon,wed", "gym every mon, wed"]) {
    const parsed = parseTask(phrase, TODAY);
    assert.equal(parsed.title, "gym");
    assert.equal(parsed.recurrence.kind, "weekly");
    assert.deepEqual(parsed.recurrence.byWeekday, [1, 3]);
  }
});

test("every 3 days keeps the time", () => {
  const parsed = parseTask("Call Ali every 3 days at 7:30pm", TODAY);
  assert.equal(parsed.title, "Call Ali");
  assert.equal(parsed.recurrence.kind, "everyN");
  assert.equal(parsed.recurrence.interval, 3);
  assert.equal(parsed.time, "19:30");
});

test("Roman Urdu daily, weekly, and monthly phrases", () => {
  const daily = parseTask("pani har roz subah 7 baje", TODAY);
  assert.equal(daily.title, "pani");
  assert.equal(daily.recurrence.kind, "daily");
  assert.equal(daily.time, "07:00");

  const weekly = parseTask("gym har peer aur budh", TODAY);
  assert.equal(weekly.title, "gym");
  assert.deepEqual(weekly.recurrence.byWeekday, [1, 3]);

  const monthly = parseTask("bijli bill har mahine ki 5 tareekh", TODAY);
  assert.equal(monthly.title, "bijli bill");
  assert.equal(monthly.recurrence.kind, "monthly");
  assert.equal(monthly.recurrence.byMonthDay, 5);
});

test("nth weekday, yearly leap day, tags, project, and priority", () => {
  const report = parseTask("Report every month on the 2nd Tuesday", TODAY);
  assert.equal(report.title, "Report");
  assert.equal(report.recurrence.mode, "nth");
  assert.equal(report.recurrence.nth, 2);
  assert.equal(report.recurrence.weekday, 2);

  const taxes = parseTask("Taxes every year on Feb 29", TODAY);
  assert.equal(taxes.title, "Taxes");
  assert.equal(taxes.recurrence.kind, "yearly");
  assert.equal(taxes.recurrence.byMonth, 2);
  assert.equal(taxes.recurrence.byMonthDay, 29);

  const tagged = parseTask("meet #Health @home tomorrow !high", TODAY);
  assert.equal(tagged.title, "meet");
  assert.deepEqual(tagged.tags, ["health"]);
  assert.equal(tagged.project, "home");
  assert.equal(tagged.priority, 3);
  assert.equal(tagged.due, "2026-12-04");
  assert.equal(tagged.recurrence, null);
});

test("a repeat with no name does not invent a title", () => {
  assert.equal(parseTask("every day", TODAY).title, "");
  assert.equal(parseTask("<img src=x onerror=alert(1)> today", TODAY).title, "<img src=x onerror=alert(1)>");
});
