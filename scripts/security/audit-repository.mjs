#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import { resolve, relative, extname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const ignoredDirectories = new Set([
  ".git", "node_modules", "dist", "build", "coverage", ".wrangler",
  ".next", ".cache", ".turbo", ".venv", "__pycache__", "vendor"
]);
const textExtensions = new Set([
  ".mjs", ".cjs", ".js", ".jsx", ".ts", ".tsx", ".json", ".jsonc",
  ".yml", ".yaml", ".toml", ".ini", ".cfg", ".conf", ".sh", ".sql",
  ".py", ".md", ".txt", ".html", ".css", ".xml", ".csv", ".example"
]);
const secretPatterns = [
  ["private-key", /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----\s*[A-Za-z0-9+/=\r\n]{64,}\s*-----END (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g],
  ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/g],
  ["aws-access-key", /\bAKIA[0-9A-Z]{16}\b/g],
  ["stripe-live-secret", /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/g],
  ["openai-secret", /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/g],
  ["slack-token", /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g],
  ["google-api-key", /\bAIza[0-9A-Za-z_-]{30,}\b/g],
  ["supabase-secret-key", /\bsb_secret_[A-Za-z0-9_-]{20,}\b/g],
  ["postgres-credential-uri", /\bpostgres(?:ql)?:\/\/[^:\s/'"]+:[^@\s/'"]{8,}@[^/\s'"]+/gi]
];
const manualReviewPatterns = [
  ["dom-innerhtml", /\.innerHTML\s*=/g],
  ["dynamic-code-eval", /\beval\s*\(|\bnew\s+Function\s*\(/g],
  ["shell-execution", /\b(?:execSync|execFileSync|spawnSync)\s*\(/g],
  ["react-raw-html", /dangerouslySetInnerHTML/g]
];
const placeholder = value =>
  /(?:example|sample|dummy|fake|placeholder|replace[_ -]?me|your[_-]|localhost|127\.0\.0\.1|\.invalid\b|\.example\b|(?:^|[-_])test(?:[-_]|$))/i.test(value) ||
  /<[^>]+>|\[[^\]]+\]/.test(value);
const isExampleFile = path =>
  /(?:^|[/\\])\.env\.(?:example|sample|template)(?:$|[.])/i.test(path) ||
  /(?:^|[/\\])(?:fixtures?|testdata)(?:[/\\])/i.test(path);

async function walk(directory, files = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) await walk(resolve(directory, entry.name), files);
      continue;
    }
    if (!entry.isFile()) continue;
    const path = resolve(directory, entry.name);
    const rel = relative(root, path);
    const ext = extname(entry.name).toLowerCase();
    const envName = basename(entry.name);
    const envFile = /^\.env(?:$|\.)/.test(envName) &&
      !/^\.env\.(?:example|sample|template|test)$/.test(envName);
    if (envFile || textExtensions.has(ext)) files.push({ path, rel, envFile });
  }
  return files;
}

const files = await walk(root);
const findings = [];
const reviewFiles = new Map();
let scanned = 0;

for (const file of files) {
  if (file.envFile) {
    findings.push({ file: file.rel, line: 1, type: "environment-file-in-repository" });
    continue;
  }
  let content;
  try {
    const buffer = await readFile(file.path);
    if (buffer.byteLength > 2 * 1024 * 1024) continue;
    content = buffer.toString("utf8");
    if (content.includes("\u0000")) continue;
  } catch {
    continue;
  }
  scanned++;
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    for (const [type, pattern] of secretPatterns) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(line))) {
        if (isExampleFile(file.rel) || placeholder(match[0])) continue;
        findings.push({ file: file.rel, line: index + 1, type });
      }
    }
    for (const [type, pattern] of manualReviewPatterns) {
      // This file contains the literal signature strings used by the scanner,
      // not executable DOM/shell sinks. Do not flag the detector itself.
      if (file.rel === "scripts/security/audit-repository.mjs" && type === "react-raw-html") continue;
      pattern.lastIndex = 0;
      if (pattern.test(line)) {
        reviewFiles.set(type + ":" + file.rel, true);
      }
    }
    const jwtMatches = line.match(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g) || [];
    for (const token of jwtMatches) {
      try {
        const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
        if (payload?.role === "service_role" && !isExampleFile(file.rel)) {
          findings.push({ file: file.rel, line: index + 1, type: "supabase-service-role-jwt" });
        }
      } catch {}
    }
  }
}
findings.sort((a,b)=>a.file.localeCompare(b.file)||a.line-b.line||a.type.localeCompare(b.type));
const uniqueFindings = [...new Map(findings.map(item => [JSON.stringify(item), item])).values()];
const reviewCounts = {};
for (const key of reviewFiles.keys()) {
  const type = key.split(":")[0];
  reviewCounts[type] = (reviewCounts[type] || 0) + 1;
}
console.log(JSON.stringify({
  scanner: "NODALTRA static repository secret review",
  scannedFiles: scanned,
  secretFindings: uniqueFindings.length,
  findings: uniqueFindings,
  manualReviewFilesByCategory: reviewCounts,
  manualReviewFiles: [...reviewFiles.keys()].sort().map(key => {
    const separator = key.indexOf(":");
    return { category: key.slice(0, separator), file: key.slice(separator + 1) };
  }),
  limitation: "Static scan only. It does not inspect Git history, external secrets, deployed Worker bindings, runtime traffic, dependency CVEs, or database policies."
}, null, 2));
if (process.argv.includes("--ci") && uniqueFindings.length > 0) process.exitCode = 1;
