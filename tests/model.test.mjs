import assert from "node:assert/strict";
import test from "node:test";
import { addDaysKey } from "../assets/dates.js";
import {
  addTask,
  blankDoc,
  buildRows,
  completeOccurrence,
  mergeDocs,
  nextOpenDate,
  reorderVisible,
  sanitizeDoc,
} from "../assets/model.js";
import { parseTask } from "../assets/parse.js";
import { streakCount } from "../assets/streaks.js";

const TODAY = "2026-12-03";

function docWith(phrases) {
  const doc = blankDoc();
  for (const phrase of phrases) addTask(doc, parseTask(phrase, TODAY), TODAY);
  return doc;
}

test("completing one gym day leaves the next day open", () => {
  const doc = docWith(["gym every mon, wed"]);
  const task = doc.tasks[0];
  task.anchor = "2026-12-07";
  assert.equal(nextOpenDate(task, TODAY), "2026-12-07");
  completeOccurrence(doc, task.id, "2026-12-07", "2026-12-07T12:00:00.000Z");
  assert.equal(task.completedAt, null);
  assert.equal(nextOpenDate(task, "2026-12-07"), "2026-12-09");
  assert.equal(buildRows(doc, "weekly", "2026-12-07", {}).length, 1);
  assert.equal(buildRows(doc, "done", "2026-12-07", {}).length, 1);
});

test("a daily streak ignores an unfinished today and resets on a miss", () => {
  const doc = docWith(["pani har roz"]);
  const task = doc.tasks[0];
  task.anchor = "2026-12-01";
  for (const day of [1, 2, 3, 4]) task.completed[`2026-12-0${day}`] = "2026-12-03T00:00:00.000Z";
  assert.equal(streakCount(task, "2026-12-05"), 4);
  delete task.completed["2026-12-04"];
  assert.equal(streakCount(task, "2026-12-05"), 0);
  task.completed["2026-12-04"] = "2026-12-04T00:00:00.000Z";
  task.completed["2026-12-05"] = "2026-12-05T00:00:00.000Z";
  assert.equal(streakCount(task, "2026-12-05"), 5);
});

test("views separate today, upcoming, and rhythms", () => {
  const doc = docWith(["Buy milk today", "Pay rent every month on 1st", "gym every mon, wed", "pani har roz"]);
  const today = buildRows(doc, "today", TODAY, {}).map((row) => row.task.title).sort();
  assert.deepEqual(today, ["Buy milk", "pani"]);
  const upcoming = buildRows(doc, "upcoming", TODAY, {});
  assert.ok(upcoming.some((row) => row.task.title === "Pay rent" && row.date === "2027-01-01"));
  assert.ok(upcoming.some((row) => row.task.title === "gym" && row.date === "2026-12-07"));
  assert.equal(buildRows(doc, "daily", TODAY, {}).length, 1);
  assert.equal(buildRows(doc, "weekly", TODAY, {}).length, 1);
  assert.equal(buildRows(doc, "monthly", TODAY, {}).length, 1);
  const filtered = buildRows(doc, "all", TODAY, { query: "rent", tag: "", project: "", priority: "" });
  assert.deepEqual(filtered.map((row) => row.task.title), ["Pay rent"]);
});

test("a one-off stays overdue, and a daily miss older than two weeks is not a backlog", () => {
  const doc = blankDoc();
  addTask(doc, { title: "Old bill", due: "2026-11-01", anchor: "2026-11-01" }, TODAY);
  const daily = addTask(doc, { title: "Walk", anchor: addDaysKey(TODAY, -60), recurrence: { kind: "daily", interval: 1 } }, TODAY);
  const rows = buildRows(doc, "today", TODAY, {});
  assert.ok(rows.some((row) => row.task.title === "Old bill" && row.section === "overdue"));
  const open = nextOpenDate(daily, TODAY);
  assert.ok(open >= addDaysKey(TODAY, -14));
  assert.notEqual(open, daily.anchor);
});

test("reorder moves one visible task in front of another", () => {
  const doc = docWith(["Buy milk today", "pani har roz"]);
  const [first, second] = doc.tasks.map((task) => task.id);
  const visible = doc.tasks.slice().sort((a, b) => a.order - b.order).map((task) => task.id);
  reorderVisible(doc, visible, visible[1], visible[0]);
  const ordered = doc.tasks.slice().sort((a, b) => a.order - b.order).map((task) => task.id);
  assert.deepEqual(ordered, [first, second]);
});

test("import keeps version 1 and merges by newest edit", () => {
  const doc = docWith(["Buy milk today"]);
  const task = doc.tasks[0];
  const incoming = sanitizeDoc({
    format: "roz-todo",
    version: 1,
    updatedAt: "2026-12-04T00:00:00.000Z",
    tasks: [{ ...task, title: "Buy oat milk", updatedAt: "2026-12-04T00:00:00.000Z" }],
    settings: { theme: "dark", lang: "en" },
  }, TODAY);
  mergeDocs(doc, incoming);
  assert.equal(doc.tasks.length, 1);
  assert.equal(doc.tasks[0].title, "Buy oat milk");
  assert.throws(() => sanitizeDoc({ format: "roz-todo", version: 2, tasks: [] }, TODAY));
  assert.throws(() => sanitizeDoc({ format: "other", version: 1, tasks: [] }, TODAY));
});
