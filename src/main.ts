import { Actor, log } from "apify";
import { fetchRssSource } from "./sources/rss.js";
import { fetchSafetyGateSource } from "./sources/safetyGate.js";
import { ALL_SOURCES, type ActorInput, type ComplianceRecord, type SourceId } from "./types.js";
import { matchesFilters, safeCharge } from "./utils.js";

const PUSH_BATCH_SIZE = 25;

await Actor.init();

try {
  const input = (await Actor.getInput<ActorInput>()) ?? {};
  const requestedSources: SourceId[] =
    Array.isArray(input.sources) && input.sources.length > 0
      ? input.sources.filter((s): s is SourceId => ALL_SOURCES.includes(s))
      : ALL_SOURCES;

  const maxItems = Math.max(1, Math.min(1000, input.maxItems ?? 100));
  const maxItemsPerSource = Math.max(1, Math.min(500, input.maxItemsPerSource ?? 20));
  const safetyGateWeeks = Math.max(1, Math.min(4, input.safetyGateWeeks ?? 1));
  const keywords = input.keywords ?? [];
  const sinceDate = input.sinceDate?.trim() || undefined;
  const scrapedAt = new Date().toISOString();

  log.info("Starting EU & German Regulatory Compliance Feed", {
    sources: requestedSources,
    maxItems,
    maxItemsPerSource,
    keywords,
    sinceDate: sinceDate ?? null,
  });

  await safeCharge("run-start", 1);

  const seenIds = new Set<string>();
  const collected: ComplianceRecord[] = [];
  const sourceStats: Record<string, { fetched: number; emitted: number; error?: string }> = {};

  for (const source of requestedSources) {
    if (collected.length >= maxItems) break;

    try {
      const rawRecords =
        source === "eu-safety-gate"
          ? await fetchSafetyGateSource(safetyGateWeeks, scrapedAt)
          : await fetchRssSource(source, scrapedAt);

      let emittedForSource = 0;
      for (const rec of rawRecords) {
        if (collected.length >= maxItems || emittedForSource >= maxItemsPerSource) break;
        if (seenIds.has(rec.recordId)) continue;
        if (!matchesFilters(rec, { keywords, sinceDate })) continue;

        seenIds.add(rec.recordId);
        collected.push(rec);
        emittedForSource++;
      }

      sourceStats[source] = { fetched: rawRecords.length, emitted: emittedForSource };
      log.info(`Source "${source}" completed`, sourceStats[source]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sourceStats[source] = { fetched: 0, emitted: 0, error: message };
      log.error(`Source "${source}" failed: ${message}`);
    }
  }

  // Sort newest first
  collected.sort((a, b) =>
    String(b.publishedAt ?? "").localeCompare(String(a.publishedAt ?? ""))
  );

  if (collected.length > 0) {
    for (let i = 0; i < collected.length; i += PUSH_BATCH_SIZE) {
      const batch = collected.slice(i, i + PUSH_BATCH_SIZE);
      await Actor.pushData(batch);
    }
    const charge = await safeCharge("compliance-record-extracted", collected.length);
    log.info("Pushed compliance records to dataset", {
      totalEmitted: collected.length,
      batches: Math.ceil(collected.length / PUSH_BATCH_SIZE),
      ppeCharged: charge.chargedCount,
      limitReached: charge.limitReached,
    });
  } else {
    log.warning("No compliance records matched the provided filters.");
  }

  await Actor.setValue("RUN_SUMMARY", {
    brand: "OrbitGuard Labs",
    actor: "eu-regulatory-compliance-feed",
    scrapedAt,
    totalEmitted: collected.length,
    sourceStats,
  });

  await Actor.exit();
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  log.error("Actor run failed with unhandled error", { message, stack });
  await Actor.fail(message);
}
