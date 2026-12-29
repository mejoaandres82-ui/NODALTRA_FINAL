import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, ".cloudflare", "output", "v1", "workers", "default", "assets");
const htmlPath = path.join(dist, "index.html");
const html = await readFile(htmlPath, "utf8");

function assetPath(url) {
  if (!url || !url.startsWith("/") || url.startsWith("//")) {
    throw new Error("El documento inicial debe usar assets locales del mismo origen: " + url);
  }
  const target = path.resolve(dist, "." + url);
  if (!target.startsWith(dist + path.sep)) throw new Error("Ruta de asset fuera de dist.");
  return target;
}

const scripts = [...html.matchAll(/<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>/gi)].map(match => match[1]);
const linkedStyles = [...html.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi)].map(match => match[1]);
if (scripts.length === 0) throw new Error("No se encontró el entrypoint JavaScript inicial.");

async function collectCssAssets(directory = dist) {
  const files = await readdir(directory, { withFileTypes: true });
  const assets = [];
  for (const entry of files) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      assets.push(...await collectCssAssets(fullPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".css")) {
      assets.push("/" + path.relative(dist, fullPath).split(path.sep).join("/"));
    }
  }
  return assets;
}

// Vite may extract CSS imported by client-side entry modules into hashed files
// instead of adding stylesheet links to index.html. Include every emitted CSS
// asset as a conservative upper bound so route-specific styles are not missed.
const emittedStyles = await collectCssAssets();
const styles = [...new Set([...linkedStyles, ...emittedStyles])];
if (styles.length === 0) throw new Error("No se encontró ningún asset CSS emitido por el build.");

async function measure(urls) {
  let total = 0;
  for (const url of urls) {
    const file = assetPath(url);
    await stat(file);
    const content = await readFile(file);
    total += gzipSync(content, { level: 9 }).byteLength;
  }
  return total;
}

const jsGzip = await measure(scripts);
const cssGzip = await measure(styles);
const maxJs = 150 * 1024;
const maxCss = 30 * 1024;
process.stdout.write(JSON.stringify({
  initialJavaScriptGzipBytes: jsGzip,
  emittedCssGzipBytes: cssGzip,
  cssAssetsMeasured: styles.length,
  cssAccounting: "all emitted CSS assets plus HTML-linked stylesheets (conservative upper bound)",
  budgets: { javascript: maxJs, css: maxCss }
}, null, 2) + "\n");

const violations = [];
if (jsGzip > maxJs) violations.push("JavaScript inicial excede 150 KB gzip.");
if (cssGzip > maxCss) violations.push("CSS emitido excede 30 KB gzip.");
if (violations.length) {
  for (const violation of violations) process.stderr.write("BUDGET ERROR: " + violation + "\n");
  process.exit(1);
}
