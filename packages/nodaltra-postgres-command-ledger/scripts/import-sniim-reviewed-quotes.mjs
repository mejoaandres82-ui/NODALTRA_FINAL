#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parse } from "csv-parse/sync";
import { normalizeSniimReviewedQuote, validateSniimCsvHeaders } from "./sniim-reviewed-quote.mjs";

export async function parseReviewedSniimCsv(buffer, { reviewerActorId } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.byteLength < 80 || buffer.byteLength > 5_000_000) {
    throw new Error("El CSV SNIIM debe medir entre 80 bytes y 5 MB.");
  }
  const sourceSha256 = createHash("sha256").update(buffer).digest("hex");
  const rows = parse(buffer.toString("utf8"), { columns: true, bom: true, skip_empty_lines: true, trim: true });
  if (!rows.length || rows.length > 5000) throw new Error("El CSV SNIIM debe contener entre 1 y 5000 cotizaciones revisadas.");
  validateSniimCsvHeaders(Object.keys(rows[0]));
  const mapped = rows.map(row => normalizeSniimReviewedQuote(row, { sourceSha256, reviewerActorId }));
  const unique = new Set();
  for (const row of mapped) {
    const key = [row.observed_on,row.market_code,row.product_code,row.origin,row.quality_grade,row.presentation].join("|");
    if (unique.has(key)) throw new Error("El CSV contiene cotizaciones duplicadas para la misma plaza, producto, calidad y presentación.");
    unique.add(key);
  }
  return { sourceSha256, sourceBytes: buffer.byteLength, rowsSeen: rows.length, rowsLoaded: mapped.length, rowsRejected: 0, rows: mapped };
}

export async function importReviewedSniimCsv({
  file, databaseUrl = process.env.NODALTRA_AGRO_INGEST_DATABASE_URL,
  reviewerActorId = process.env.NODALTRA_SNIIM_REVIEWER_ACTOR_ID, dryRun = false
} = {}) {
  if (!file) throw new TypeError("Debes indicar --file=<captura-revisada.csv>.");
  const buffer = await readFile(file);
  const parsed = await parseReviewedSniimCsv(buffer, { reviewerActorId });
  if (dryRun) {
    return {
      dryRun: true, sourceSha256: parsed.sourceSha256, sourceBytes: parsed.sourceBytes,
      rowsSeen: parsed.rowsSeen, rowsLoaded: parsed.rowsLoaded, rowsRejected: 0,
      normalizedPerKg: parsed.rows.filter(row => row.normalized_mode_per_kg != null).length
    };
  }
  if (!databaseUrl) throw new Error("Falta NODALTRA_AGRO_INGEST_DATABASE_URL (rol dedicado).");
  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 10000,
    application_name: "nodaltra-sniim-reviewed-capture"
  });
  const client = await pool.connect();
  let runId = null;
  try {
    await client.query("SET ROLE nodaltra_agro_ingest");
    const previous = await client.query(
      "SELECT run_id,status FROM public.nodaltra_agro_ref_ingestion_runs WHERE source_code=$1 AND source_sha256=$2 LIMIT 1",
      ["SNIIM_REVIEWED_CAPTURE", parsed.sourceSha256]
    );
    if (previous.rows[0]?.status === "succeeded") {
      return { skipped: true, reason: "El mismo archivo revisado ya se importó.", sourceSha256: parsed.sourceSha256, runId: previous.rows[0].run_id };
    }
    const year = Math.max(...parsed.rows.map(row => Number(row.observed_on.slice(0,4))));
    const created = await client.query(
      "INSERT INTO public.nodaltra_agro_ref_ingestion_runs (source_code,reference_year,source_sha256,source_bytes,rows_seen,rows_loaded,rows_rejected,status,metadata) " +
      "VALUES ($1,$2,$3,$4,$5,0,0,'running',$6::jsonb) " +
      "ON CONFLICT (source_code,source_sha256) DO UPDATE SET status='running',rows_seen=EXCLUDED.rows_seen,rows_loaded=0,rows_rejected=0,started_at=now(),completed_at=NULL,error_summary='',metadata=EXCLUDED.metadata RETURNING run_id",
      ["SNIIM_REVIEWED_CAPTURE",year,parsed.sourceSha256,parsed.sourceBytes,parsed.rowsSeen,JSON.stringify({captureMode:"human_reviewed_csv",schemaVersion:1,normalizedRows:parsed.rowsLoaded})]
    );
    runId = created.rows[0].run_id;
    await client.query("BEGIN");
    try {
      const columns = Object.keys(parsed.rows[0]);
      for (let offset = 0; offset < parsed.rows.length; offset += 100) {
        const batch = parsed.rows.slice(offset, offset + 100), values = [];
        const tuples = batch.map(row => {
          const cells = columns.map(key => row[key]), start = values.length;
          values.push(...cells);
          return "(" + cells.map((_, index) => "$" + (start + index + 1)).join(",") + ")";
        });
        const sql = "INSERT INTO public.nodaltra_agro_ref_market_quotes (" + columns.join(",") + ") VALUES " + tuples.join(",") +
          " ON CONFLICT (source_code,observed_on,market_code,product_code,origin,quality_grade,presentation) DO UPDATE SET " +
          "published_at=EXCLUDED.published_at,market_name=EXCLUDED.market_name,state_code=EXCLUDED.state_code," +
          "product_name=EXCLUDED.product_name,product_category=EXCLUDED.product_category,presentation_quantity=EXCLUDED.presentation_quantity," +
          "presentation_unit=EXCLUDED.presentation_unit,price_min=EXCLUDED.price_min,price_max=EXCLUDED.price_max,price_mode=EXCLUDED.price_mode," +
          "currency_code=EXCLUDED.currency_code,normalized_min_per_kg=EXCLUDED.normalized_min_per_kg,normalized_max_per_kg=EXCLUDED.normalized_max_per_kg," +
          "normalized_mode_per_kg=EXCLUDED.normalized_mode_per_kg,normalization_method=EXCLUDED.normalization_method,source_url=EXCLUDED.source_url," +
          "notes=EXCLUDED.notes,source_sha256=EXCLUDED.source_sha256,source_record_id=EXCLUDED.source_record_id,reviewed_at=EXCLUDED.reviewed_at," +
          "reviewed_by_hash=EXCLUDED.reviewed_by_hash,review_status=EXCLUDED.review_status,imported_at=now()";
        await client.query(sql, values);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    await client.query(
      "UPDATE public.nodaltra_agro_ref_ingestion_runs SET status='succeeded',rows_loaded=$2,rows_rejected=0,completed_at=now(),error_summary='' WHERE run_id=$1",
      [runId, parsed.rowsLoaded]
    );
    return { runId, sourceSha256: parsed.sourceSha256, rowsLoaded: parsed.rowsLoaded, rowsRejected: 0 };
  } catch (error) {
    if (runId) {
      try {
        await client.query(
          "UPDATE public.nodaltra_agro_ref_ingestion_runs SET status='failed',completed_at=now(),error_summary=$2 WHERE run_id=$1",
          [runId,error.message.slice(0,2000)]
        );
      } catch {}
    }
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

function parseArgs(argv) {
  const args = { file: null, dryRun: false };
  for (const value of argv) {
    if (value === "--dry-run") args.dryRun = true;
    else if (value.startsWith("--file=")) args.file = value.slice(7);
    else throw new Error("Argumento no reconocido: " + value);
  }
  return args;
}
async function main() {
  const result = await importReviewedSniimCsv(parseArgs(process.argv.slice(2)));
  process.stdout.write(JSON.stringify(result,null,2) + "\n");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    process.stderr.write("[SNIIM reviewed capture] " + error.message + "\n");
    process.exitCode = 1;
  });
}
