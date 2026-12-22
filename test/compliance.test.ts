import test from "node:test";
import assert from "node:assert/strict";
import { parseRssXml, RSS_FEEDS } from "../src/sources/rss.js";
import {
  parseWeeklyReportDetailXml,
  parseWeeklyReportListXml,
} from "../src/sources/safetyGate.js";
import {
  computeContentHash,
  matchesFilters,
  normalizeDateToIso,
} from "../src/utils.js";

test("parseRssXml extracts BaFin warnings with deterministic SHA-256 hashes", () => {
  const sampleXml = `<?xml version="1.0" encoding="utf-8"?>
  <rss version="2.0"><channel><title>Warnmeldungen</title><language>de-de</language>
    <item>
      <title>example-scam(.)org: BaFin warnt vor Website</title>
      <link>https://www.bafin.de/SharedDocs/meldung_test.html</link>
      <pubDate>Tue, 22 Dec 2026 12:14:00 +0100</pubDate>
      <description><![CDATA[<p>Die BaFin warnt vor unerlaubten Finanzdienstleistungen.</p>]]></description>
      <category>Verbraucherschutz</category>
    </item>
  </channel></rss>`;

  const first = parseRssXml(sampleXml, RSS_FEEDS["bafin-warnings"], "2026-12-22T18:00:00.000Z");
  const second = parseRssXml(sampleXml, RSS_FEEDS["bafin-warnings"], "2026-12-22T19:00:00.000Z");

  assert.equal(first.length, 1);
  assert.equal(first[0].jurisdiction, "DE");
  assert.equal(first[0].recordType, "consumer-warning");
  assert.equal(first[0].publishedAt, "2026-12-22T11:14:00.000Z");
  assert.equal(first[0].recordId, second[0].recordId);
  assert.equal(first[0].contentHash, second[0].contentHash);
  assert.equal(first[0].contentHash.length, 64);
});

test("parseWeeklyReportListXml and parseWeeklyReportDetailXml parse Safety Gate alerts", () => {
  const listXml = `<?xml version="1.0" encoding="UTF-8"?><reports>
    <weeklyReport>
      <reference>Report-2026-50</reference>
      <publicationDate>18/12/2026</publicationDate>
      <URL>https://ec.europa.eu/safety-gate-alerts/api/download/weeklyReport/detail/xml/10000336?language=en&amp;search=WEB_REPORT</URL>
    </weeklyReport>
  </reports>`;

  const refs = parseWeeklyReportListXml(listXml, 1);
  assert.equal(refs.length, 1);
  assert.equal(refs[0].reference, "Report-2026-50");
  assert.ok(refs[0].url.includes("&search=WEB_REPORT"));

  const detailXml = `<?xml version="1.0" encoding="UTF-8"?><Safety-Gate>
    <report_date>18/12/2026</report_date>
    <notifications>
      <caseNumber>SR/03768/26</caseNumber>
      <publicationDate>15-12-2026</publicationDate>
      <reference><![CDATA[https://ec.europa.eu/safety-gate-alerts/screen/webReport/alertDetail/10119015]]></reference>
      <category><![CDATA[Protective equipment]]></category>
      <product><![CDATA[Bicycle helmet]]></product>
      <brand><![CDATA[VERVE]]></brand>
      <name><![CDATA[Bike Helmet]]></name>
      <riskType><![CDATA[Injuries]]></riskType>
      <danger><![CDATA[Insufficient shock absorption.]]></danger>
      <measures><![CDATA[Recall from end users.]]></measures>
    </notifications>
  </Safety-Gate>`;

  const records = parseWeeklyReportDetailXml(detailXml, "Report-2026-50", "2026-12-22T18:00:00.000Z");
  assert.equal(records.length, 1);
  assert.equal(records[0].referenceId, "SR/03768/26");
  assert.equal(records[0].publishedAt, "2026-12-15T00:00:00.000Z");
  assert.match(records[0].title, /VERVE Bike Helmet/);
  assert.equal(records[0].jurisdiction, "EU");
});

test("matchesFilters applies keyword and sinceDate filters accurately", () => {
  const hash = computeContentHash({
    source: "esma",
    title: "DORA compliance update",
    summary: "Digital Operational Resilience Act guidelines",
    url: "https://www.esma.europa.eu/test",
    publishedAt: "2026-12-18T10:00:00.000Z",
    referenceId: null,
  });

  const rec = {
    recordId: "esma-1234",
    contentHash: hash,
    source: "esma" as const,
    authority: "ESMA",
    jurisdiction: "EU" as const,
    recordType: "regulatory-update",
    title: "DORA compliance update",
    summary: "Digital Operational Resilience Act guidelines",
    url: "https://www.esma.europa.eu/test",
    publishedAt: "2026-12-18T10:00:00.000Z",
    referenceId: null,
    categories: ["DORA"],
    language: "en",
    metadata: {},
    scrapedAt: "2026-12-22T18:00:00.000Z",
  };

  assert.equal(matchesFilters(rec, { keywords: ["dora"], sinceDate: "2026-12-01" }), true);
  assert.equal(matchesFilters(rec, { keywords: ["crypto"] }), false);
  assert.equal(matchesFilters(rec, { sinceDate: "2026-12-20" }), false);
  assert.equal(normalizeDateToIso("18/12/2026"), "2026-12-18T00:00:00.000Z");
});

test("dataset_schema.json accepts live ComplianceRecord payloads with nullable optional fields", async () => {
  const { readFileSync } = await import("node:fs");
  const schemaUrl = new URL("../../.actor/dataset_schema.json", import.meta.url);
  const schema = JSON.parse(readFileSync(schemaUrl, "utf8")) as {
    fields: {
      required?: string[];
      properties: Record<string, { type: string | string[]; items?: { type: string } }>;
    };
  };

  const minimalRss = `<?xml version="1.0" encoding="utf-8"?>
  <rss version="2.0"><channel><title>BaFin</title>
    <item>
      <title>Minimal alert without pubDate or guid</title>
      <link>https://www.bafin.de/test/minimal</link>
      <description>Short summary.</description>
    </item>
  </channel></rss>`;

  const samples = parseRssXml(minimalRss, RSS_FEEDS["bafin-warnings"], "2026-12-22T18:00:00.000Z");
  assert.equal(samples.length, 1);
  assert.equal(samples[0].publishedAt, null);
  assert.equal(samples[0].referenceId, null);

  for (const record of samples) {
    const obj = record as unknown as Record<string, unknown>;
    for (const req of schema.fields.required ?? []) {
      assert.ok(req in obj && obj[req] !== undefined && obj[req] !== null, `Missing required field "${req}"`);
    }
    for (const [key, value] of Object.entries(obj)) {
      const prop = schema.fields.properties[key];
      assert.ok(prop, `Unexpected property "${key}" not defined in dataset_schema.json`);
      const allowed = Array.isArray(prop.type) ? prop.type : [prop.type];
      const actual = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
      assert.ok(
        allowed.includes(actual),
        `Field "${key}" has runtime type "${actual}", but dataset_schema.json only allows ${JSON.stringify(allowed)}`
      );
      if (actual === "array" && prop.items?.type) {
        for (const item of value as unknown[]) {
          assert.equal(typeof item, prop.items.type, `Array item in "${key}" must be ${prop.items.type}`);
        }
      }
    }
  }
});
