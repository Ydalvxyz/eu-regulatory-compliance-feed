import * as cheerio from "cheerio";
import type { ComplianceRecord, SourceId } from "../types.js";
import {
  computeContentHash,
  computeRecordId,
  fetchTextWithRetry,
  normalizeDateToIso,
  stripHtml,
} from "../utils.js";

export interface RssFeedConfig {
  source: Exclude<SourceId, "eu-safety-gate">;
  url: string;
  authority: string;
  jurisdiction: "DE" | "EU";
  recordType: string;
  defaultLanguage: string;
}

export const RSS_FEEDS: Record<Exclude<SourceId, "eu-safety-gate">, RssFeedConfig> = {
  "bafin-warnings": {
    source: "bafin-warnings",
    url: "https://www.bafin.de/DE/service/rss/_function/RSS_Warnmeldungen.xml?nn=150166",
    authority: "BaFin (Federal Financial Supervisory Authority)",
    jurisdiction: "DE",
    recordType: "consumer-warning",
    defaultLanguage: "de",
  },
  "bafin-measures": {
    source: "bafin-measures",
    url: "https://www.bafin.de/DE/service/rss/_function/RSS_Massnahmen.xml?nn=150166",
    authority: "BaFin (Federal Financial Supervisory Authority)",
    jurisdiction: "DE",
    recordType: "supervisory-measure",
    defaultLanguage: "de",
  },
  esma: {
    source: "esma",
    url: "https://www.esma.europa.eu/rss.xml",
    authority: "ESMA (European Securities and Markets Authority)",
    jurisdiction: "EU",
    recordType: "regulatory-update",
    defaultLanguage: "en",
  },
  "eur-lex": {
    source: "eur-lex",
    url: "https://eur-lex.europa.eu/EN/display-feed.rss?rssId=161",
    authority: "EUR-Lex (European Commission Legislative Proposals)",
    jurisdiction: "EU",
    recordType: "legislative-proposal",
    defaultLanguage: "en",
  },
};

export function parseRssXml(
  xml: string,
  config: RssFeedConfig,
  scrapedAt = new Date().toISOString()
): ComplianceRecord[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const channelLang = $("channel > language").first().text().trim() || config.defaultLanguage;
  const records: ComplianceRecord[] = [];

  $("item").each((_, el) => {
    const item = $(el);
    const title = stripHtml(item.find("title").first().text());
    const url = item.find("link").first().text().trim();
    if (!title || !url) return;

    const rawDesc =
      item.find("description").first().text() ||
      item.find("content\\:encoded").first().text();
    const summary = stripHtml(rawDesc).slice(0, 1500);

    const rawDate =
      item.find("pubDate").first().text() ||
      item.find("dc\\:date").first().text();
    const publishedAt = normalizeDateToIso(rawDate);

    const guid = item.find("guid").first().text().trim() || null;
    const categories = item
      .find("category")
      .map((__, c) => stripHtml($(c).text()))
      .get()
      .filter(Boolean);

    // Extract CELEX / COM reference if present in EUR-Lex titles
    const celexMatch = title.match(/\b(COM\/\d{4}\/\d+|CELEX:[0-9A-Z]+|\d{5}[A-Z]\d{4})\b/);
    const referenceId = celexMatch?.[1] ?? (guid && !guid.startsWith("http") ? guid : null);

    const recordId = computeRecordId(config.source, guid || url);
    const contentHash = computeContentHash({
      source: config.source,
      title,
      summary,
      url,
      publishedAt,
      referenceId,
    });

    records.push({
      recordId,
      contentHash,
      source: config.source,
      authority: config.authority,
      jurisdiction: config.jurisdiction,
      recordType: config.recordType,
      title,
      summary,
      url,
      publishedAt,
      referenceId,
      categories,
      language: channelLang.slice(0, 2).toLowerCase(),
      metadata: {
        feedUrl: config.url,
        guid,
      },
      scrapedAt,
    });
  });

  return records;
}

export async function fetchRssSource(
  source: Exclude<SourceId, "eu-safety-gate">,
  scrapedAt = new Date().toISOString()
): Promise<ComplianceRecord[]> {
  const config = RSS_FEEDS[source];
  const xml = await fetchTextWithRetry(config.url);
  return parseRssXml(xml, config, scrapedAt);
}
