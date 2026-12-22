# EU & German Regulatory Compliance Diff Feed

Built by **OrbitGuard Labs** (`orbitguard-labs`).

A lightweight, high-reliability Apify Pay-Per-Event (PPE) Actor that monitors official European Union and German regulatory feeds and outputs normalized, machine-readable JSON records with deterministic **SHA-256 `contentHash`** and stable **`recordId`** values for automated compliance diffing, alerting, and AI-agent / MCP workflows.

## Live Official Sources Included

| Source ID | Authority | Jurisdiction | Feed Type |
| :--- | :--- | :---: | :--- |
| `bafin-warnings` | BaFin (Federal Financial Supervisory Authority) | DE | Official Consumer Warnings & Unauthorized Provider Alerts RSS |
| `bafin-measures` | BaFin (Federal Financial Supervisory Authority) | DE | Official Supervisory & Enforcement Measures RSS |
| `eu-safety-gate` | European Commission — Safety Gate (RAPEX) | EU | Official Open Data Weekly Product Safety Alerts XML API |
| `esma` | ESMA (European Securities and Markets Authority) | EU | Official Regulatory News & Guidelines RSS |
| `eur-lex` | EUR-Lex (European Commission) | EU | Official Legislative Proposals & Related Documents RSS |

> **Source note:** ECHA (`echa.europa.eu`) currently blocks automated non-browser HTTP requests via Azure WAF (`HTTP 403`). To guarantee fast, zero-browser, 100% reliable execution on Apify Cloud, this Actor uses ESMA and EUR-Lex alongside BaFin and EU Safety Gate—all verified live via direct HTTP/XML.

## Use Cases (B2B & AI Agents / MCP)

- **FinTech & Banking Compliance Teams:** Track BaFin unauthorized-entity warnings, enforcement measures, and ESMA DORA/MiCA updates daily without manual portal checks.
- **Product Safety & Supply-Chain QA:** Ingest weekly EU Safety Gate (RAPEX) recall alerts by brand, barcode, product category, and risk type.
- **Legal & Regulatory Intelligence:** Monitor new European Commission legislative proposals from EUR-Lex with SHA-256 diff hashes to trigger webhooks only on net-new or modified items.
- **MCP / AI Agent Tooling:** Expose directly as an Apify MCP server tool so compliance copilots can query fresh EU/DE alerts on demand.

## Pay-Per-Event (PPE) Pricing Configuration

This Actor emits two PPE events via `Actor.charge()`:
- **`run-start`** — suggested price: **$0.01** per Actor run
- **`compliance-record-extracted`** — suggested price: **$0.005** per emitted compliance record

Local runs without PPE pricing configured degrade gracefully and execute with zero errors.

## Input Example

```json
{
  "sources": ["bafin-warnings", "bafin-measures", "eu-safety-gate", "esma", "eur-lex"],
  "keywords": [],
  "sinceDate": "2026-12-01",
  "maxItems": 100,
  "maxItemsPerSource": 20,
  "safetyGateWeeks": 1
}
```

## Output Record Schema

```json
{
  "recordId": "bafin-warnings-a1b2c3d4e5f67890",
  "contentHash": "9f86d081884c7d659a2feaa0c55ad015...",
  "source": "bafin-warnings",
  "authority": "BaFin (Federal Financial Supervisory Authority)",
  "jurisdiction": "DE",
  "recordType": "consumer-warning",
  "title": "Example unauthorized provider warning",
  "summary": "Cleaned plain-text summary...",
  "url": "https://www.bafin.de/...",
  "publishedAt": "2026-12-22T11:14:00.000Z",
  "referenceId": null,
  "categories": ["Verbraucherschutz"],
  "language": "de",
  "metadata": { "feedUrl": "..." },
  "scrapedAt": "2026-12-22T18:45:00.000Z"
}
```

## Local Development & Verification

```bash
npm install
npm test
npm start
```
