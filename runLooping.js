// run-all-lighthouse.js
import fs from "fs";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { execSync } from "child_process";
import path from "path";

const CSV_PATH = path.resolve("./urls.csv");
const REPORT_DIR = path.resolve("./reports");

// Make sure reports dir exists
if (!fs.existsSync(REPORT_DIR)) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
}

// Read CSV (expects a header row in row 0)
const csv = fs.readFileSync(CSV_PATH, "utf8");
const records = parse(csv, { skip_empty_lines: true });

// Safety: require at least a header + 1 row
if (records.length < 2) {
  console.log("No URL rows found in CSV. Exiting.");
  process.exit(0);
}

// Optional: adjust timeout for lighthouse runs (ms). Set to null to not pass timeout.
const TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes (adjust if needed) OR set to null

// Helper to persist CSV to disk
function persistCsv() {
  const output = stringify(records);
  fs.writeFileSync(CSV_PATH, output, "utf8");
}

// Start processing (skip index 0 assuming header)
for (let i = 1; i < records.length; i++) {
  // normalize rows that might not have two columns yet
  if (!Array.isArray(records[i])) records[i] = [];

  const url = records[i][0] ? String(records[i][0]).trim() : "";
  const status = records[i][1] ? String(records[i][1]).trim() : "";

  if (!url) {
    console.log(`Row ${i}: empty URL — skipping.`);
    continue;
  }

  if (status === "DONE") {
    console.log(`Row ${i}: already DONE — skipping ${url}`);
    continue;
  }

  console.log(`\nRow ${i}: Running Lighthouse accessibility audit on: ${url}`);

  // Timestamped filenames so we don't overwrite previous reports
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const safeIndex = i;
  const htmlReportPath = path.join(REPORT_DIR, `report-${safeIndex}-${ts}.html`);

  // Build command; you can add --output=json if you want JSON (see comment below)
  const cmd = `lighthouse "${url}" --only-categories=accessibility --output=html --output-path="${htmlReportPath}"`;

  try {
    // execSync will throw on non-zero exit
    const execOptions = { stdio: "inherit" };
    if (TIMEOUT_MS && typeof TIMEOUT_MS === "number") {
      execOptions.timeout = TIMEOUT_MS;
    }
    execSync(cmd, execOptions);

    // success
    records[i][1] = "DONE";
    records[i][2] = htmlReportPath; // optional: store report path in 3rd column
    console.log(`Row ${i}: SUCCESS — report saved to ${htmlReportPath}`);
  } catch (err) {
    // mark failure but keep going
    // record a short error code/message in CSV to help debugging
    const shortMsg = (err && err.message) ? String(err.message).split("\n")[0].slice(0, 120) : "ERROR";
    records[i][1] = "ERROR";
    records[i][2] = shortMsg;
    console.error(`Row ${i}: ERROR running lighthouse for ${url}`);
    console.error(shortMsg);
  }

  // checkpoint: write CSV after each URL so progress is preserved
  try {
    persistCsv();
    console.log(`Row ${i}: CSV checkpoint written.`);
  } catch (writeErr) {
    console.error(`Row ${i}: Failed to write CSV checkpoint: ${writeErr.message}`);
    // don't throw — continue processing remaining rows
  }

  // continue to next row (no break)
}

console.log("\nAll rows processed (or attempted).");
console.log("Processing complete.");