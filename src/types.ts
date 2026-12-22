export type SourceId =
  | "bafin-warnings"
  | "bafin-measures"
  | "eu-safety-gate"
  | "esma"
  | "eur-lex";

export interface ActorInput {
  sources?: SourceId[];
  keywords?: string[];
  sinceDate?: string;
  maxItems?: number;
  maxItemsPerSource?: number;
  safetyGateWeeks?: number;
}

export interface ComplianceRecord {
  recordId: string;
  contentHash: string;
  source: SourceId;
  authority: string;
  jurisdiction: "DE" | "EU";
  recordType: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string | null;
  referenceId: string | null;
  categories: string[];
  language: string;
  metadata: Record<string, unknown>;
  scrapedAt: string;
}

export const ALL_SOURCES: SourceId[] = [
  "bafin-warnings",
  "bafin-measures",
  "eu-safety-gate",
  "esma",
  "eur-lex",
];
