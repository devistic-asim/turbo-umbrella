import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const lib = require("../assets/shared.js");

const NOW = new Date(2026, 11, 2, 15, 0, 0);

test("current month and expiry use the local calendar day", () => {
  assert.equal(lib.isActive({ postedAt: "2026-11-30", expiresAt: null }, NOW), false);
  assert.equal(lib.isActive({ postedAt: "2026-12-01", expiresAt: null }, NOW), true);
  assert.equal(lib.isActive({ postedAt: "2026-12-02", expiresAt: "2026-12-01" }, NOW), false);
  assert.equal(lib.isActive({ postedAt: "2026-12-02", expiresAt: "2026-12-02" }, NOW), true);
  assert.equal(lib.isActive({ postedAt: "2026-12-02", expiresAt: "2027-01-17" }, NOW), true);
  assert.equal(lib.isActive({ postedAt: "2026-12-02", expiresAt: null }, NOW), true);
  assert.equal(lib.isActive({ postedAt: "2026-01-02", expiresAt: null }, NOW), false);
  assert.equal(lib.storeDate("17-JAN-2027"), "2027-01-17");
  assert.equal(lib.storeDate("2026-12-02T15:09:21"), "2026-12-02");
});

test("software role filter keeps engineering titles and drops the rest", () => {
  assert.equal(lib.isSoftwareRole("Senior Software Engineer"), true);
  assert.equal(lib.isSoftwareRole("Frontendutvecklare"), true);
  assert.equal(lib.isSoftwareRole("Senior utvecklare"), true);
  assert.equal(lib.isSoftwareRole("DevOps Engineer"), true);
  assert.equal(lib.isSoftwareRole("SRE Engineer"), true);
  assert.equal(lib.isSoftwareRole("Platform Developer (PaaS Developer)"), true);
  assert.equal(lib.isSoftwareRole("Senior Fullstack Entwickler"), true);
  assert.equal(lib.isSoftwareRole("Desenvolvedor Java Pleno | Backend Developer"), true);
  assert.equal(lib.isSoftwareRole("Systemsäkerhetsingenjör"), true);
  assert.equal(lib.isSoftwareRole("Gerrit and Virtual Monorepo Engineer"), true);
  assert.equal(lib.isSoftwareRole("IT SPECIALIST (APPSW)"), true);
  assert.equal(lib.isSoftwareRole("Staff Engineer"), true);
  assert.equal(lib.isSoftwareRole("QA Automation Engineer"), true);
  assert.equal(lib.isSoftwareRole("Analista Senior Java"), true);
  assert.equal(lib.isSoftwareRole("Senior System Administrator"), false);
  assert.equal(lib.isSoftwareRole("Aerospace Engineer, Entry-Mid"), false);
  assert.equal(lib.isSoftwareRole("Social Storyteller"), false);
  assert.equal(lib.isSoftwareRole("Technical Writer"), false);
  assert.equal(lib.isSoftwareRole("Production Service Engineer II"), false);
  assert.equal(lib.isSoftwareRole("Oncologist"), false);
  assert.equal(lib.isSoftwareRole("Personalized Internet Assessor - German"), false);
  assert.equal(lib.isSoftwareRole("Project Manager"), false);
  assert.equal(lib.isSoftwareRole("Teknisk projektledare"), false);
  assert.equal(lib.isSoftwareRole("IT-supporttekniker till servicedesk"), false);
  assert.equal(lib.isSoftwareRole("Affärsutvecklare"), false);
  assert.equal(lib.isSoftwareRole("Software Sales Specialist"), false);
  assert.equal(lib.isSoftwareRole("Ingenjör fordonsintegration"), false);
  assert.equal(lib.isSoftwareRole("Tullverket söker teamledare med it-teknikerkompetens på it-support"), false);
});

test("sector is inferred from the employer, with an explicit override", () => {
  assert.equal(lib.isPublicEmployer("Skatteverket"), true);
  assert.equal(lib.isPublicEmployer("Sundbybergs kommun"), true);
  assert.equal(lib.isPublicEmployer("Göteborgs Universitet"), true);
  assert.equal(lib.isPublicEmployer("DEPT OF DESIGN & CONSTRUCTION"), true);
  assert.equal(lib.isPublicEmployer("AFRY AB"), false);
  assert.equal(lib.isPublicEmployer("Chalmers tekniska högskola"), false);
  assert.equal(lib.isPublicEmployer("IKEA IT Aktiebolag"), false);
});

test("work mode prefers an explicit field, then the text", () => {
  assert.equal(lib.inferMode({ explicit: "remote", text: "on-site office", fallback: "onsite" }), "remote");
  assert.equal(lib.inferMode({ explicit: "hybrid", fallback: "onsite" }), "hybrid");
  assert.equal(lib.inferMode({ text: "Hybridarbete i Stockholm", fallback: "onsite" }), "hybrid");
  assert.equal(lib.inferMode({ text: "Arbete på plats", fallback: "remote" }), "onsite");
  assert.equal(lib.inferMode({ text: "fully remote", fallback: "onsite" }), "remote");
  assert.equal(lib.inferMode({ text: "remote three days and on-site two days", fallback: "onsite" }), "hybrid");
  assert.equal(lib.inferMode({ text: "no hint", fallback: "remote" }), "remote");
  assert.equal(lib.inferMode({ text: "no hint", fallback: "onsite" }), "onsite");
});

test("filters split sector and work mode and hide expired roles", () => {
  const jobs = [
    { title: "Gov remote", company: "Skatteverket", sector: "government", mode: "remote", location: "Stockholm", postedAt: "2026-12-02", expiresAt: null, url: "https://example.com/a", source: "Arbetsförmedlingen", tags: ["Java"] },
    { title: "Gov onsite expired", company: "NYC", sector: "government", mode: "onsite", location: "Queens", postedAt: "2026-12-01", expiresAt: "2026-12-01", url: "https://example.com/b", source: "NYC Jobs", tags: ["Java"] },
    { title: "Private hybrid", company: "Acme", sector: "private", mode: "hybrid", location: "Berlin", postedAt: "2026-12-02", expiresAt: "2026-12-20", url: "https://example.com/c", source: "Arbeitnow", tags: ["React"] },
    { title: "Private last month", company: "Old", sector: "private", mode: "remote", location: "Remote", postedAt: "2026-11-20", expiresAt: null, url: "https://example.com/d", source: "Jobicy", tags: ["React"] }
  ];
  const gov = lib.applyFilters(jobs, { sector: "government", modes: ["onsite", "remote", "hybrid"], source: "all" }, NOW);
  assert.deepEqual(gov.map((job) => job.title), ["Gov remote"]);
  const remoteOnly = lib.applyFilters(jobs, { sector: "private", modes: ["remote"], source: "all" }, NOW);
  assert.equal(remoteOnly.length, 0);
  const hybrid = lib.applyFilters(jobs, { sector: "private", modes: ["hybrid"], source: "all", location: "ber" }, NOW);
  assert.deepEqual(hybrid.map((job) => job.title), ["Private hybrid"]);
  const keyword = lib.applyFilters(jobs, { modes: ["onsite", "remote", "hybrid"], source: "all", q: "react" }, NOW);
  assert.deepEqual(keyword.map((job) => job.title), ["Private hybrid"]);
});

test("CV skills rank a title match above a tag-only match", () => {
  const jobs = [
    { title: "Office administrator", company: "A", sector: "private", mode: "remote", location: "Remote", postedAt: "2026-12-02", expiresAt: null, url: "https://example.com/1", source: "Jobicy", tags: ["React", "Node.js"] },
    { title: "React engineer", company: "B", sector: "private", mode: "remote", location: "Remote", postedAt: "2026-12-01", expiresAt: null, url: "https://example.com/2", source: "Jobicy", tags: ["CSS"] }
  ];
  const ranked = lib.rankJobs(jobs, "Senior software engineer. Skills: React, Node.js, PostgreSQL");
  assert.equal(ranked.jobs[0].title, "React engineer");
  assert.ok(ranked.jobs[0].score > ranked.jobs[1].score);
  assert.ok(ranked.jobs[0].matched.includes("React"));
  assert.ok(ranked.skills.includes("React"));
  assert.ok(ranked.skills.includes("Node.js"));
  assert.ok(ranked.skills.includes("PostgreSQL"));
  assert.ok(!ranked.skills.includes("Java"));
});

test("parsers normalize real source shapes and do not invent rows", () => {
  const jobicy = lib.parseJobicy({
    jobs: [
      { jobTitle: "React Developer", companyName: "Fieldguide", jobGeo: "USA", pubDate: "2026-12-02T15:20:47+00:00", expiryDate: "2027-01-01T23:59:59+00:00", url: "https://jobicy.com/jobs/1", jobExcerpt: "Remote React and Node.js", jobIndustry: ["Software Engineering"], jobType: ["Full-Time"] },
      { jobTitle: "Office Manager", companyName: "Nope", jobGeo: "USA", pubDate: "2026-12-02T15:20:47+00:00", url: "https://jobicy.com/jobs/2" }
    ]
  });
  assert.equal(jobicy.length, 1);
  assert.equal(jobicy[0].source, "Jobicy");
  assert.equal(jobicy[0].mode, "remote");
  assert.equal(jobicy[0].sector, "private");
  assert.equal(jobicy[0].expiresAt, "2027-01-01T23:59:59+00:00");

  const remoteOk = lib.parseRemoteOk([
    { legal: "terms" },
    { position: "Backend Developer", company: "Acme", location: "EU", date: "2026-12-01T10:00:00+00:00", url: "https://remoteok.com/jobs/9", tags: ["python", "design"] }
  ]);
  assert.equal(remoteOk.length, 1);
  assert.equal(remoteOk[0].mode, "remote");
  assert.ok(remoteOk[0].tags.includes("Python"));

  const arbeitnow = lib.parseArbeitnow({
    data: [
      { title: "Platform Engineer", company_name: "Winton", remote: false, location: "London", created_at: 1796226926, url: "https://www.arbeitnow.co.uk/jobs/1", tags: ["Technology"], job_types: ["hybrid"] }
    ]
  }, "Arbeitnow UK");
  assert.equal(arbeitnow.length, 1);
  assert.equal(arbeitnow[0].source, "Arbeitnow UK");
  assert.equal(arbeitnow[0].mode, "hybrid");
  assert.equal(arbeitnow[0].sector, "private");

  const jobtech = lib.parseJobtech({
    hits: [
      {
        headline: "Senior utvecklare",
        webpage_url: "https://arbetsformedlingen.se/platsbanken/annonser/1",
        publication_date: "2026-12-02T09:00:00",
        application_deadline: "2027-01-03T23:59:59",
        employer: { name: "Skatteverket" },
        workplace_model: { label: "Hybridarbete" },
        workplace_address: { city: "Stockholm", country: "Sverige" },
        occupation: { label: "Systemutvecklare/Programmerare" },
        description: { text: "Java och Kubernetes" },
        must_have: { skills: [] },
        nice_to_have: { skills: [] }
      },
      {
        headline: "Teknisk projektledare",
        webpage_url: "https://arbetsformedlingen.se/platsbanken/annonser/2",
        publication_date: "2026-12-02T09:00:00",
        employer: { name: "AFRY AB" },
        description: { text: "Projekt" }
      }
    ]
  });
  assert.equal(jobtech.length, 1);
  assert.equal(jobtech[0].sector, "government");
  assert.equal(jobtech[0].mode, "hybrid");
  assert.equal(jobtech[0].postedAt, "2026-12-02");
  assert.equal(jobtech[0].expiresAt, "2027-01-03");
  assert.ok(jobtech[0].tags.includes("Java"));
  assert.ok(jobtech[0].tags.includes("Kubernetes"));

  const nyc = lib.parseNyc([
    { job_id: "10", business_title: "Senior Software Developer", agency: "DEPT OF DESIGN & CONSTRUCTION", posting_type: "Internal", posting_date: "2026-11-18T00:00:00.000", post_until: "17-JAN-2027", work_location: "Queens", preferred_skills: "C# and Azure", job_category: "Technology" },
    { job_id: "10", business_title: "Senior Software Developer", agency: "DEPT OF DESIGN & CONSTRUCTION", posting_type: "External", posting_date: "2026-11-18T00:00:00.000", post_until: "17-JAN-2027", work_location: "Queens", preferred_skills: "C# and Azure", job_category: "Technology" },
    { job_id: "11", business_title: "Records Clerk", agency: "DISTRICT ATTORNEY-MANHATTAN", posting_type: "External", posting_date: "2026-12-02T00:00:00.000", post_until: "02-JAN-2027", work_location: "Manhattan" }
  ]);
  assert.equal(nyc.length, 1);
  assert.equal(nyc[0].sector, "government");
  assert.equal(nyc[0].url, "https://cityjobs.nyc.gov/job/10");
  assert.equal(nyc[0].expiresAt, "2027-01-17");
  assert.equal(nyc[0].postedAt, "2026-11-18");
  assert.equal(lib.isActive(nyc[0], NOW), false);

  const usajobs = lib.parseUsajobs({
    SearchResult: {
      SearchResultItems: [
        {
          MatchedObjectDescriptor: {
            PositionTitle: "SOFTWARE DEVELOPER",
            PositionURI: "https://www.usajobs.gov/job/1",
            OrganizationName: "Department of the Treasury",
            PositionLocationDisplay: "Washington, District of Columbia",
            PublicationStartDate: "2026-12-01T00:00:00Z",
            ApplicationCloseDate: "2026-12-31T00:00:00Z",
            QualificationSummary: "Python and AWS",
            JobCategory: [{ Name: "Information Technology" }]
          }
        },
        {
          MatchedObjectDescriptor: {
            PositionTitle: "CUSTOMS AIDE",
            PositionURI: "https://www.usajobs.gov/job/2",
            OrganizationName: "Customs",
            PublicationStartDate: "2026-12-01T00:00:00Z"
          }
        }
      ]
    }
  });
  assert.equal(usajobs.length, 1);
  assert.equal(usajobs[0].sector, "government");
  assert.equal(usajobs[0].source, "USAJOBS");
  assert.ok(usajobs[0].tags.includes("Python"));
  assert.ok(usajobs[0].tags.includes("AWS"));
});
