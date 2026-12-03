import assert from "node:assert/strict";
import test from "node:test";
import { __test } from "../crawler/pk-gov-lib.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const lib = require("../assets/shared.js");
const { parseJobsGov, parseKppsc, keepJob, finishJob } = __test;

const NOW = new Date(2026, 11, 3);

test("jobs.gov.pk cards keep a live government role and drop expired ones", () => {
  const html = `
    <article class="portal-job-card portal-job-card--live">
      <h5 class="portal-job-card__title"><a href="/JobSeeker/ViewJobDetails/abc?jobId=1">Director General (BS-20)</a></h5>
      <p class="portal-job-card__org">National Vocational And Technical Training Commission</p>
      <span>Government</span>
      <strong>Deadline</strong> 12/18/2026
      <strong>Location</strong> Islamabad
      <strong>Scale</strong> BPS-20
    </article>
    <article class="portal-job-card portal-job-card--expired">
      <h5 class="portal-job-card__title"><a href="/JobSeeker/ViewJobDetails/abc?jobId=2">Old role</a></h5>
      <span>Government</span>
      <strong>Deadline</strong> 11/30/2026
    </article>`;
  const parsed = parseJobsGov(html, "https://jobs.gov.pk/JobSeeker/JobSeekerJobs");
  assert.equal(parsed.parserHealth, "ok");
  assert.equal(parsed.jobs.length, 1);
  assert.equal(parsed.jobs[0].title, "Director General (BS-20)");
  assert.equal(parsed.jobs[0].expiresAt, "2026-12-18");
  assert.equal(parsed.jobs[0].grade, "BPS-20");
  const raw = Object.assign({}, parsed.jobs[0], { postedAt: "2026-12-03" });
  assert.equal(keepJob(raw, NOW), true);
  const job = finishJob(raw, "jobs.gov.pk");
  assert.equal(job.sector, "government");
  assert.equal(job.country, "Pakistan");
  assert.equal(lib.isActive(job, NOW), true);
});

test("a closing date before today is dropped, a future closing date with no posted date is kept", () => {
  assert.equal(keepJob({ title: "A", url: "https://example.com/a", expiresAt: "2026-12-02" }, NOW), false);
  const future = { title: "B", url: "https://example.com/b", expiresAt: "2026-12-17", company: "KPPSC", location: "Khyber Pakhtunkhwa, Pakistan" };
  assert.equal(keepJob(future, NOW), true);
  assert.equal(future.dateBasis, "closing");
  const job = finishJob(future, "KPPSC");
  assert.equal(lib.isActive(job, NOW), true);
  assert.equal(lib.isActive(Object.assign({}, job, { postedAt: "2026-11-02", dateBasis: "posted" }), NOW), false);
});

test("KPPSC parser keeps an open advertisement and skips a result PDF", () => {
  const html = `
    <a href="https://www.kppsc.gov.pk/ad.pdf">ADVERTISEMENT NO. 10/2026 [Last Date & Time: 17-12-2026 at 05:00 PM]</a>
    <a href="https://www.kppsc.gov.pk/result.pdf">Result of Written Examination for the Posts of PMS Officer</a>`;
  const parsed = parseKppsc(html, "https://www.kppsc.gov.pk/advertisement");
  assert.equal(parsed.jobs.length, 1);
  assert.equal(parsed.jobs[0].expiresAt, "2026-12-17");
});
