import { createHash } from "node:crypto";
import { Actor, log } from "apify";
import type { ComplianceRecord } from "./types.js";

export const DEFAULT_USER_AGENT =
  "OrbitGuardLabs-ComplianceFeed/1.0 (+https://orbitguard-labs.example; Apify Actor)";

export function stripHtml(input: string | undefined | null): string {
  if (!input) return "";
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeDateToIso(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // Handle DD-MM-YYYY or DD/MM/YYYY (used by EU Safety Gate)
  const euMatch = cleaned.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (euMatch) {
    const [, dd, mm, yyyy] = euMatch;
    return `${yyyy}-${mm}-${dd}T00:00:00.000Z`;
  }

  const parsed = new Date(cleaned);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function computeRecordId(source: string, uniqueKey: string): string {
  const digest = createHash("sha256")
    .update(`${source}::${uniqueKey.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 16);
  return `${source}-${digest}`;
}

export function computeContentHash(parts: {
  source: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string | null;
  referenceId: string | null;
}): string {
  const canonical = JSON.stringify({
    source: parts.source,
    title: parts.title.trim(),
    summary: parts.summary.trim(),
    url: parts.url.trim(),
    publishedAt: parts.publishedAt ?? "",
    referenceId: parts.referenceId ?? "",
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function matchesFilters(
  record: ComplianceRecord,
  options: { keywords?: string[]; sinceDate?: string }
): boolean {
  if (options.sinceDate) {
    const sinceMs = Date.parse(options.sinceDate);
    if (!Number.isNaN(sinceMs) && record.publishedAt) {
      const recMs = Date.parse(record.publishedAt);
      if (!Number.isNaN(recMs) && recMs < sinceMs) {
        return false;
      }
    }
  }

  const keywords = (options.keywords ?? [])
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  if (keywords.length > 0) {
    const haystack = [
      record.title,
      record.summary,
      record.authority,
      record.recordType,
      record.referenceId ?? "",
      ...record.categories,
      JSON.stringify(record.metadata),
    ]
      .join(" ")
      .toLowerCase();

    if (!keywords.some((kw) => haystack.includes(kw))) {
      return false;
    }
  }

  return true;
}

export async function fetchTextWithRetry(
  url: string,
  retries = 2,
  timeoutMs = 20000
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          Accept: "application/xml, application/rss+xml, text/xml, text/html, */*",
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
      }
      return await res.text();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 750 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function safeCharge(
  eventName: string,
  count = 1
): Promise<{ chargedCount: number; limitReached: boolean }> {
  if (count <= 0) return { chargedCount: 0, limitReached: false };
  try {
    const result = await Actor.charge({ eventName, count });
    return {
      chargedCount: result?.chargedCount ?? 0,
      limitReached: Boolean(result?.eventChargeLimitReached),
    };
  } catch (err) {
    // Gracefully handle local runs where Pay-Per-Event pricing is not configured
    log.debug(`PPE charge skipped locally for event "${eventName}": ${(err as Error).message}`);
    return { chargedCount: 0, limitReached: false };
  }
}
