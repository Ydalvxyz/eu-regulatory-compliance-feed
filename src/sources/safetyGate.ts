import * as cheerio from "cheerio";
import type { ComplianceRecord } from "../types.js";
import {
  computeContentHash,
  computeRecordId,
  fetchTextWithRetry,
  normalizeDateToIso,
  stripHtml,
} from "../utils.js";

export const SAFETY_GATE_LIST_URL =
  "https://ec.europa.eu/safety-gate-alerts/api/download/weeklyReport/list/xml/en";

export interface WeeklyReportRef {
  reference: string;
  publicationDate: string;
  url: string;
}

export function parseWeeklyReportListXml(xml: string, maxWeeks = 1): WeeklyReportRef[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const reports: WeeklyReportRef[] = [];

  $("weeklyReport").each((_, el) => {
    if (reports.length >= maxWeeks) return false;
    const node = $(el);
    const reference = node.find("reference").first().text().trim();
    const publicationDate = node.find("publicationDate").first().text().trim();
    const rawUrl = node.find("URL").first().text().trim().replace(/&amp;/g, "&");
    if (reference && rawUrl) {
      reports.push({ reference, publicationDate, url: rawUrl });
    }
    return undefined;
  });

  return reports;
}

export function parseWeeklyReportDetailXml(
  xml: string,
  reportRef: string,
  scrapedAt = new Date().toISOString()
): ComplianceRecord[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const reportDate = $("Safety-Gate > report_date").first().text().trim();
  const records: ComplianceRecord[] = [];

  $("notifications").each((_, el) => {
    const n = $(el);
    const caseNumber = stripHtml(n.find("caseNumber").first().text());
    const url = stripHtml(n.find("reference").first().text());
    const category = stripHtml(n.find("category").first().text());
    const product = stripHtml(n.find("product").first().text());
    const brand = stripHtml(n.find("brand").first().text());
    const name = stripHtml(n.find("name").first().text());
    const model = stripHtml(n.find("type_numberOfModel").first().text());
    const barcode = stripHtml(n.find("barcode").first().text());
    const riskType = stripHtml(n.find("riskType").first().text());
    const danger = stripHtml(n.find("danger").first().text());
    const measures = stripHtml(n.find("measures").first().text());
    const notifyingCountry = stripHtml(n.find("notifyingCountry").first().text());
    const countryOfOrigin = stripHtml(n.find("countryOfOrigin").first().text());
    const rawDate = stripHtml(n.find("publicationDate").first().text()) || reportDate;

    if (!caseNumber && !product) return;

    const titleParts = [brand, name || product, riskType ? `— ${riskType}` : ""].filter(Boolean);
    const title = titleParts.join(" ").replace(/\s+/g, " ").trim() || `Safety Gate Alert ${caseNumber}`;
    const summary = [danger, measures].filter(Boolean).join(" | ").slice(0, 1500);
    const publishedAt = normalizeDateToIso(rawDate);
    const finalUrl = url || "https://ec.europa.eu/safety-gate-alerts/screen/webReport";

    const recordId = computeRecordId("eu-safety-gate", caseNumber || finalUrl);
    const contentHash = computeContentHash({
      source: "eu-safety-gate",
      title,
      summary,
      url: finalUrl,
      publishedAt,
      referenceId: caseNumber || null,
    });

    records.push({
      recordId,
      contentHash,
      source: "eu-safety-gate",
      authority: "European Commission — Safety Gate (RAPEX)",
      jurisdiction: "EU",
      recordType: "product-safety-alert",
      title,
      summary,
      url: finalUrl,
      publishedAt,
      referenceId: caseNumber || null,
      categories: [category, riskType].filter(Boolean),
      language: "en",
      metadata: {
        weeklyReport: reportRef,
        product: product || null,
        brand: brand || null,
        model: model || null,
        barcode: barcode || null,
        riskType: riskType || null,
        notifyingCountry: notifyingCountry || null,
        countryOfOrigin: countryOfOrigin || null,
      },
      scrapedAt,
    });
  });

  return records;
}

export async function fetchSafetyGateSource(
  maxWeeks = 1,
  scrapedAt = new Date().toISOString()
): Promise<ComplianceRecord[]> {
  const listXml = await fetchTextWithRetry(SAFETY_GATE_LIST_URL);
  const reports = parseWeeklyReportListXml(listXml, Math.max(1, Math.min(4, maxWeeks)));
  const allRecords: ComplianceRecord[] = [];

  for (const report of reports) {
    const detailXml = await fetchTextWithRetry(report.url);
    allRecords.push(...parseWeeklyReportDetailXml(detailXml, report.reference, scrapedAt));
  }

  return allRecords;
}
