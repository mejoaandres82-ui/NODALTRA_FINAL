#!/usr/bin/env node
import { readFile } from "node:fs/promises";

const reportPath = process.argv[2];
if (!reportPath) {
  process.stderr.write("Usage: node redact-gitleaks-report.mjs <gitleaks-json-report>\n");
  process.exit(2);
}

const raw = JSON.parse(await readFile(reportPath, "utf8"));
const entries = Array.isArray(raw) ? raw : Array.isArray(raw?.findings) ? raw.findings : [];
const findings = entries.map(item => ({
  rule: item.RuleID || item.ruleID || item.ruleId || "unknown",
  file: item.File || item.file || "unknown",
  line: item.StartLine || item.startLine || item.line || null,
  commit: item.Commit || item.commit || null,
  date: item.Date || item.date || null,
  fingerprint: item.Fingerprint || item.fingerprint || null
}));

process.stdout.write(JSON.stringify({
  fullHistoryFindings: findings.length,
  findings
}, null, 2) + "\n");
