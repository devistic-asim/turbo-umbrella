/**
 * A streak is a run of scheduled occurrences, not a run of calendar days.
 * Today stays open: leaving today unfinished does not wipe the streak.
 */

import { occurrenceOnOrBefore, occursOn, previousOccurrence } from "./recurrence.js";

export function streakCount(task, today) {
  if (!task?.recurrence) return task?.completedAt ? 1 : 0;
  let date = occurrenceOnOrBefore(task.recurrence, task.anchor, today);
  if (!date) return 0;
  if (date === today && !task.completed?.[today]) {
    date = previousOccurrence(task.recurrence, task.anchor, today);
  }
  let count = 0;
  for (let guard = 0; guard < 2000 && date; guard += 1) {
    if (!task.completed?.[date]) break;
    count += 1;
    date = previousOccurrence(task.recurrence, task.anchor, date);
  }
  return count;
}

export function scheduledToday(task, today) {
  if (!task?.recurrence) return !task?.completedAt && task?.due === today;
  return occursOn(task.recurrence, task.anchor, today) && !task.completed?.[today];
}

export function dueInstant(dateKey, timeKey) {
  const [hour, minute] = timeKey.split(":").map(Number);
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

export function notificationDue(task, today, now, leadMinutes) {
  if (!task?.time || !scheduledToday(task, today)) return false;
  const due = dueInstant(today, task.time).getTime();
  const start = due - Math.max(0, leadMinutes) * 60000;
  return now.getTime() >= start && now.getTime() < due + 60000;
}
