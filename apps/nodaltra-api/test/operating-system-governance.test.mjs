import test from "node:test";
import assert from "node:assert/strict";
import { parseOperatingCsv, parseOperatingCsvDate } from "../src/operating-system-governance.mjs";

test("CSV connector parses quoted RFC-4180 fields, commas and CRLF without changing metric cells", () => {
  const parsed = parseOperatingCsv(
    'Fecha,Producto,Merma %\r\n2026-12-20,"Maíz, blanco",4.5\r\n2026-12-21,"Cebada ""premium""",3.2\r\n',
    "comma"
  );
  assert.deepEqual(parsed.headers, ["Fecha", "Producto", "Merma %"]);
  assert.deepEqual(parsed.records, [
    ["2026-12-20", "Maíz, blanco", "4.5"],
    ["2026-12-21", 'Cebada "premium"', "3.2"]
  ]);
});

test("CSV connector supports semicolon and tab exports commonly emitted by spreadsheet tools", () => {
  const semicolon = parseOperatingCsv("Fecha;Merma %\n2026-12-20;4,5", "semicolon");
  assert.deepEqual(semicolon.records, [["2026-12-20", "4,5"]]);
  const tab = parseOperatingCsv("Fecha\tMerma %\n2026-12-20\t4.5", "tab");
  assert.deepEqual(tab.headers, ["Fecha", "Merma %"]);
  assert.deepEqual(tab.records, [["2026-12-20", "4.5"]]);
});

test("CSV connector rejects duplicate or empty headers and malformed row widths", () => {
  assert.throws(() => parseOperatingCsv("Fecha,fecha\n2026-12-20,4", "comma"), { code: "CSV_HEADERS_DUPLICATE" });
  assert.throws(() => parseOperatingCsv("Fecha,,Merma\n2026-12-20,4,3", "comma"), { code: "CSV_HEADERS_INVALID" });
  assert.throws(() => parseOperatingCsv("Fecha,Merma\n2026-12-20,4,extra", "comma"), { code: "CSV_COLUMN_COUNT_MISMATCH" });
  assert.throws(() => parseOperatingCsv('Fecha,Merma\n2026-12-20,"4', "comma"), { code: "CSV_QUOTE_UNCLOSED" });
  assert.throws(() => parseOperatingCsv("Fecha,Merma\n2026-12-20,4", "pipe"), { code: "CSV_DELIMITER_INVALID" });
});

test("CSV connector enforces its 32 KiB and 100-row safety bounds", () => {
  assert.throws(() => parseOperatingCsv("a,b\n" + "x".repeat(33 * 1024), "comma"), { code: "CSV_TOO_LARGE" });
  const content = "Fecha,Merma\n" + Array.from({ length: 101 }, (_, index) => "2026-12-20," + index).join("\n");
  assert.throws(() => parseOperatingCsv(content, "comma"), { code: "CSV_ROW_LIMIT" });
});

test("CSV date parser accepts explicit ISO timestamps and rejects impossible calendar dates or local time", () => {
  assert.equal(parseOperatingCsvDate("2026-12-30"), "2026-12-30T00:00:00.000Z");
  assert.equal(parseOperatingCsvDate("2026-12-30T15:30:00-06:00"), "2026-12-30T21:30:00.000Z");
  assert.throws(() => parseOperatingCsvDate("2026-02-31"), { code: "CSV_TIMESTAMP_INVALID" });
  assert.throws(() => parseOperatingCsvDate("2026-12-30T15:30:00"), { code: "CSV_TIMESTAMP_INVALID" });
});
