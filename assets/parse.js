/**
 * Quick-add parser. English and Roman Urdu share one grammar.
 * "Pay rent every month on 1st" and "gym every mon, wed" are the reference phrases.
 */

import { addDaysKey, parseDate, weekdayKey } from "./dates.js";
import { describeRule, normalizeRule } from "./recurrence.js";

const DAY_WORDS = [
  ["itwaar", 0], ["aitwar", 0], ["itwar", 0], ["sunday", 0], ["sun", 0],
  ["somwar", 1], ["somvar", 1], ["monday", 1], ["peer", 1], ["pir", 1], ["mon", 1],
  ["mangalwar", 2], ["tuesday", 2], ["mangal", 2], ["tues", 2], ["tue", 2],
  ["budhwar", 3], ["budhvar", 3], ["wednesday", 3], ["budh", 3], ["wed", 3],
  ["jumeraat", 4], ["jumherat", 4], ["jumairat", 4], ["jumerat", 4], ["thursday", 4], ["thurs", 4], ["thur", 4], ["thu", 4],
  ["jummaah", 5], ["jummah", 5], ["friday", 5], ["jumma", 5], ["juma", 5], ["fri", 5],
  ["shaniwar", 6], ["shanichar", 6], ["sanichar", 6], ["saturday", 6], ["sat", 6],
];

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const ORDINALS = {
  "1st": 1, first: 1, pehla: 1, pehli: 1,
  "2nd": 2, second: 2, dusra: 2, doosra: 2,
  "3rd": 3, third: 3, teesra: 3, tisra: 3,
  "4th": 4, fourth: 4, chautha: 4, chotha: 4,
  "5th": 5, fifth: 5, panchwan: 5,
  last: -1, aakhri: -1, akhri: -1,
};

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const DAY_ALT = DAY_WORDS
  .map(([word]) => word)
  .sort((a, b) => b.length - a.length)
  .map(escapeRegExp)
  .join("|");

const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).map(escapeRegExp).join("|");
const ORD_ALT = Object.keys(ORDINALS).sort((a, b) => b.length - a.length).map(escapeRegExp).join("|");
const DAY_LIST = `(?:${DAY_ALT})(?:\\s*(?:,|&|and|aur)\\s*(?:${DAY_ALT}))*`;

function dayNumbers(text) {
  const expression = new RegExp(DAY_ALT, "gi");
  const days = [];
  for (const match of text.matchAll(expression)) {
    const word = match[0].toLowerCase();
    const found = DAY_WORDS.find(([name]) => name === word);
    if (found && !days.includes(found[1])) days.push(found[1]);
  }
  return days.sort((a, b) => a - b);
}

function ordinalNumber(word) {
  return ORDINALS[word.toLowerCase()];
}

function cut(source, match) {
  return `${source.slice(0, match.index)} ${source.slice(match.index + match[0].length)}`.replace(/\s+/g, " ").trim();
}

function take(source, expression) {
  const match = expression.exec(source);
  if (!match) return null;
  return { match, text: cut(source, match) };
}

function clock(hour, minute, suffix) {
  let h = Number(hour);
  const m = minute == null || minute === "" ? 0 : Number(minute);
  if (!Number.isInteger(h) || !Number.isInteger(m) || m < 0 || m > 59) return null;
  const mark = (suffix || "").toLowerCase();
  if (mark === "am" || mark === "subah") {
    if (h < 1 || h > 12) return null;
    if (h === 12) h = 0;
  } else if (mark === "pm" || mark === "shaam" || mark === "dopahar") {
    if (h < 1 || h > 12) return null;
    if (h < 12) h += 12;
  } else if (mark === "raat") {
    if (h < 1 || h > 12) return null;
    if (h === 12) h = 0;
    else if (h < 12) h += 12;
  } else if (h < 0 || h > 23) {
    return null;
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function takeTime(source) {
  const patterns = [
    { expression: /\bsubah\s+(\d{1,2})(?::(\d{2}))?\s*(?:baje)?\b/i, suffix: "subah" },
    { expression: /\bshaam\s+(\d{1,2})(?::(\d{2}))?\s*(?:baje)?\b/i, suffix: "shaam" },
    { expression: /\bdopahar\s+(\d{1,2})(?::(\d{2}))?\s*(?:baje)?\b/i, suffix: "dopahar" },
    { expression: /\braat\s+(\d{1,2})(?::(\d{2}))?\s*(?:baje)?\b/i, suffix: "raat" },
    { expression: /\b(\d{1,2})(?::(\d{2}))?\s*baje\s*(subah|shaam|raat|dopahar)\b/i, suffixFrom: 3 },
    { expression: /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i, suffixFrom: 3 },
    { expression: /\bat\s+(\d{1,2}):(\d{2})\b/i, suffix: "" },
  ];
  for (const pattern of patterns) {
    const found = take(source, pattern.expression);
    if (!found) continue;
    const suffix = pattern.suffixFrom ? found.match[pattern.suffixFrom] : pattern.suffix;
    const time = clock(found.match[1], found.match[2], suffix);
    if (!time) continue;
    return { time, text: found.text };
  }
  return null;
}

function weekly(days, interval = 1) {
  return { kind: "weekly", interval, byWeekday: days };
}

function takeRecurrence(source, today) {
  const attempts = [
    () => {
      const found = take(source, new RegExp(`\\bevery\\s+(\\d+)\\s+weeks?\\s+on\\s+(${DAY_LIST})\\b`, "i"));
      if (!found) return null;
      return { rule: weekly(dayNumbers(found.match[2]), Number(found.match[1])), text: found.text };
    },
    () => {
      const found = take(source, new RegExp(`\\bevery\\s+other\\s+week\\s+on\\s+(${DAY_LIST})\\b`, "i"));
      if (!found) return null;
      return { rule: weekly(dayNumbers(found.match[1]), 2), text: found.text };
    },
    () => {
      const found = take(source, new RegExp(`\\b(?:every\\s+month|monthly|har\\s+mah(?:ine|ina))\\s+on\\s+(?:the\\s+)?(${ORD_ALT})\\s+(${DAY_ALT})\\b`, "i"));
      if (!found) return null;
      return {
        rule: { kind: "monthly", mode: "nth", nth: ordinalNumber(found.match[1]), weekday: dayNumbers(found.match[2])[0], interval: 1 },
        text: found.text,
      };
    },
    () => {
      const found = take(source, /\b(?:every\s+month|monthly|har\s+mah(?:ine|ina))\s+on\s+(?:the\s+)?last\s+day\b/i);
      if (!found) return null;
      return { rule: { kind: "monthly", mode: "day", byMonthDay: 31, policy: "clamp", interval: 1 }, text: found.text };
    },
    () => {
      const found = take(source, /\bhar\s+mah(?:ine|ina|eene)\s+ki\s+(\d{1,2})(?:\s*tareekh)?\b/i)
        || take(source, /\bhar\s+mah(?:ine|ina)\s+(\d{1,2})\s*tareekh\b/i);
      if (!found) return null;
      return { rule: { kind: "monthly", mode: "day", byMonthDay: Number(found.match[1]), interval: 1 }, text: found.text };
    },
    () => {
      const found = take(source, /\bevery\s+(\d+)\s+months?\s+on\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i);
      if (!found) return null;
      return { rule: { kind: "monthly", mode: "day", interval: Number(found.match[1]), byMonthDay: Number(found.match[2]) }, text: found.text };
    },
    () => {
      const found = take(source, /\b(?:every\s+month|monthly)\s+on\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i);
      if (!found) return null;
      return { rule: { kind: "monthly", mode: "day", interval: 1, byMonthDay: Number(found.match[1]) }, text: found.text };
    },
    () => {
      const found = take(source, new RegExp(`\\b(?:every\\s+year|yearly|annually|har\\s+saal)\\s+on\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_ALT})\\b`, "i"));
      if (!found) return null;
      return { rule: { kind: "yearly", interval: 1, byMonth: MONTHS[found.match[2].toLowerCase()], byMonthDay: Number(found.match[1]) }, text: found.text };
    },
    () => {
      const found = take(source, new RegExp(`\\b(?:every\\s+year|yearly|annually|har\\s+saal)\\s+on\\s+(${MONTH_ALT})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "i"));
      if (!found) return null;
      return { rule: { kind: "yearly", interval: 1, byMonth: MONTHS[found.match[1].toLowerCase()], byMonthDay: Number(found.match[2]) }, text: found.text };
    },
    () => {
      const found = take(source, /\bevery\s+(\d+)\s+days?\b/i) || take(source, /\bhar\s+(\d+)\s+(?:din|roz)\b/i);
      if (!found) return null;
      return { rule: { kind: "everyN", interval: Number(found.match[1]) }, text: found.text };
    },
    () => {
      const found = take(source, new RegExp(`\\b(?:every\\s+week|weekly|har\\s+hafte|har\\s+hafta)\\s+on\\s+(${DAY_LIST})\\b`, "i"));
      if (!found) return null;
      return { rule: weekly(dayNumbers(found.match[1]), 1), text: found.text };
    },
    () => {
      const found = take(source, new RegExp(`\\bevery\\s+(${DAY_LIST})\\b`, "i"))
        || take(source, new RegExp(`\\bhar\\s+(${DAY_LIST})\\b`, "i"));
      if (!found) return null;
      const days = dayNumbers(found.match[1]);
      if (!days.length) return null;
      return { rule: weekly(days, 1), text: found.text };
    },
    () => {
      const found = take(source, /\b(?:every\s+day|everyday|daily|har\s+roz|har\s+din|rozana)\b/i);
      if (!found) return null;
      return { rule: { kind: "daily", interval: 1 }, text: found.text };
    },
    () => {
      const found = take(source, /\b(?:every\s+weekday|weekdays|har\s+workday)\b/i);
      if (!found) return null;
      return { rule: weekly([1, 2, 3, 4, 5], 1), text: found.text };
    },
    () => {
      const found = take(source, /\b(?:every\s+weekend|weekends)\b/i);
      if (!found) return null;
      return { rule: weekly([0, 6], 1), text: found.text };
    },
    () => {
      const found = take(source, /\b(?:every\s+week|weekly|har\s+hafte|har\s+hafta)\b/i);
      if (!found) return null;
      return { rule: weekly([weekdayKey(today)], 1), text: found.text };
    },
    () => {
      const found = take(source, /\b(?:every\s+month|monthly|har\s+mahine|har\s+mahina|har\s+maheene)\b/i);
      if (!found) return null;
      return { rule: { kind: "monthly", mode: "day", interval: 1, byMonthDay: Number(today.slice(8, 10)) }, text: found.text };
    },
    () => {
      const found = take(source, /\b(?:every\s+year|yearly|annually|har\s+saal)\b/i);
      if (!found) return null;
      return {
        rule: {
          kind: "yearly",
          interval: 1,
          byMonth: Number(today.slice(5, 7)),
          byMonthDay: Number(today.slice(8, 10)),
        },
        text: found.text,
      };
    },
    () => {
      const found = take(source, new RegExp(`\\bon\\s+(?:the\\s+)?(${ORD_ALT})\\s+(${DAY_ALT})\\b`, "i"));
      if (!found) return null;
      return {
        rule: { kind: "monthly", mode: "nth", nth: ordinalNumber(found.match[1]), weekday: dayNumbers(found.match[2])[0], interval: 1 },
        text: found.text,
      };
    },
  ];

  for (const attempt of attempts) {
    const found = attempt();
    if (found?.rule) return found;
  }
  return null;
}

function nextDayOfMonth(today, day) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  for (let offset = 0; offset < 14; offset += 1) {
    const monthIndex = month - 1 + offset;
    const y = year + Math.floor(monthIndex / 12);
    const m = (monthIndex % 12) + 1;
    const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (day > length) continue;
    const key = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (key >= today) return key;
  }
  return null;
}

function takeDue(source, today) {
  let found = take(source, /\b(\d{4}-\d{2}-\d{2})\b/);
  if (found && parseDate(found.match[1])) return { due: found.match[1], text: found.text };
  found = take(source, /\b(?:today|aaj)\b/i);
  if (found) return { due: today, text: found.text };
  found = take(source, /\b(?:tomorrow|kal)\b/i);
  if (found) return { due: addDaysKey(today, 1), text: found.text };
  found = take(source, new RegExp(`\\b(?:next|agle|agla|agli)\\s+(${DAY_ALT})\\b`, "i"));
  if (found) {
    const wanted = dayNumbers(found.match[1])[0];
    const current = weekdayKey(today);
    let delta = (wanted - current + 7) % 7;
    if (delta === 0) delta = 7;
    return { due: addDaysKey(today, delta), text: found.text };
  }
  found = take(source, new RegExp(`\\bon\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_ALT})\\b`, "i"));
  if (found) {
    const due = nextNamedMonth(today, Number(found.match[1]), MONTHS[found.match[2].toLowerCase()]);
    if (due) return { due, text: found.text };
  }
  found = take(source, new RegExp(`\\bon\\s+(${MONTH_ALT})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "i"));
  if (found) {
    const due = nextNamedMonth(today, Number(found.match[2]), MONTHS[found.match[1].toLowerCase()]);
    if (due) return { due, text: found.text };
  }
  found = take(source, /\bon\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (found) {
    const day = Number(found.match[1]);
    if (day >= 1 && day <= 31) {
      const due = nextDayOfMonth(today, day);
      if (due) return { due, text: found.text };
    }
  }
  return null;
}

function nextNamedMonth(today, day, month) {
  const year = Number(today.slice(0, 4));
  for (const candidateYear of [year, year + 1]) {
    const length = new Date(Date.UTC(candidateYear, month, 0)).getUTCDate();
    if (day > length) continue;
    const key = `${candidateYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (key >= today) return key;
  }
  return null;
}

function priorityFrom(word) {
  const value = word.toLowerCase();
  if (value === "high" || value === "urgent" || value === "zaroori" || value === "1") return 3;
  if (value === "med" || value === "medium" || value === "2") return 2;
  return 1;
}

export function parseTask(input, today) {
  let text = String(input || "").replace(/\s+/g, " ").trim();
  const tags = [];
  text = text.replace(/#([\p{L}\p{N}_-]{1,40})/gu, (_, tag) => {
    tags.push(tag.toLowerCase());
    return " ";
  }).replace(/\s+/g, " ").trim();

  let project = "";
  text = text.replace(/@([\p{L}\p{N}_-]{1,40})/u, (_, name) => {
    if (!project) project = name;
    return " ";
  }).replace(/\s+/g, " ").trim();

  let priority = 0;
  text = text.replace(/(?:^|\s)!(high|medium|med|low|urgent|zaroori)\b/i, (_, level) => {
    priority = priorityFrom(level);
    return " ";
  }).replace(/(?:^|\s)\bp([123])\b/i, (_, level) => {
    priority = priorityFrom(level);
    return " ";
  }).replace(/\s+/g, " ").trim();

  let time = null;
  const timed = takeTime(text);
  if (timed) {
    time = timed.time;
    text = timed.text;
  }

  let recurrence = null;
  const repeated = takeRecurrence(text, today);
  if (repeated) {
    recurrence = normalizeRule(repeated.rule);
    text = repeated.text;
  }

  let due = null;
  const dated = takeDue(text, today);
  if (dated) {
    due = dated.due;
    text = dated.text;
  }

  text = text
    .replace(/\s+/g, " ")
    .replace(/^(?:on|at|every|har)\b/i, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    title: text,
    notes: "",
    priority,
    tags: [...new Set(tags)],
    project,
    time,
    due: recurrence ? null : due,
    anchor: due || today,
    recurrence,
  };
}

export function describeParsed(parsed, lang = "en") {
  if (!parsed) return "";
  const parts = [];
  parts.push(parsed.recurrence ? describeRule(parsed.recurrence, lang) : (parsed.due || (lang === "ur" ? "Ek dafa" : "Once")));
  if (parsed.time) parts.push(parsed.time);
  if (parsed.priority === 3) parts.push(lang === "ur" ? "Zaroori" : "High");
  else if (parsed.priority === 2) parts.push(lang === "ur" ? "Darmiyana" : "Medium");
  else if (parsed.priority === 1) parts.push(lang === "ur" ? "Kam" : "Low");
  if (parsed.project) parts.push(`@${parsed.project}`);
  if (parsed.tags?.length) parts.push(parsed.tags.map((tag) => `#${tag}`).join(" "));
  const title = parsed.title || (lang === "ur" ? "(naam likho)" : "(add a name)");
  return `${parts.join(" · ")} — ${title}`;
}
