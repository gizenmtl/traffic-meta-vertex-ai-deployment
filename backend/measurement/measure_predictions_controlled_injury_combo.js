const fs = require("fs");

const SERVICE_URL =
  process.env.SERVICE_URL ||
  "https://traffic-meta-backend-320546476729.us-central1.run.app";

const TEST_CASE_FILE = "test_cases_controlled_injury_combo.json";
const OUTPUT_JSON = "prediction_measurements_controlled_injury_combo.json";
const OUTPUT_CSV = "prediction_measurements_controlled_injury_combo.csv";

function byteSize(obj) {
  return Buffer.byteLength(JSON.stringify(obj), "utf8");
}

function toCsvValue(value) {
  if (value === null || value === undefined) return "";
  const str = String(value).replace(/"/g, '""');
  return `"${str}"`;
}

async function getModelStatus() {
  const response = await fetch(`${SERVICE_URL}/model/status`);
  return await response.json();
}

async function measurePrediction(testCase) {
  const payload = {
    instances: [testCase.instance]
  };

  const payloadBytes = byteSize(payload);
  const start = Date.now();

  let httpStatus = null;
  let responseBody = null;
  let errorMessage = "";

  try {
    const response = await fetch(`${SERVICE_URL}/predict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    httpStatus = response.status;
    responseBody = await response.json();
  } catch (error) {
    errorMessage = error.message;
  }

  const end = Date.now();
  const latencyMs = end - start;
  const responseBytes = responseBody ? byteSize(responseBody) : 0;

  const prediction = responseBody?.predictions?.[0] || {};

  return {
    timestamp: new Date().toISOString(),
    caseId: testCase.caseId,
    description: testCase.description,
    payloadBytes,
    responseBytes,
    latencyMs,
    httpStatus,
    total_dead: prediction.total_dead ?? "",
    total_injured: prediction.total_injured ?? "",
    driver_dead: prediction.driver_dead ?? "",
    driver_injured: prediction.driver_injured ?? "",
    error:
      errorMessage ||
      responseBody?.error ||
      responseBody?.detail ||
      ""
  };
}

function writeCsv(rows) {
  const headers = [
    "timestamp",
    "caseId",
    "description",
    "payloadBytes",
    "responseBytes",
    "latencyMs",
    "httpStatus",
    "total_dead",
    "total_injured",
    "driver_dead",
    "driver_injured",
    "error"
  ];

  const csv = [
    headers.join(","),
    ...rows.map((row) => headers.map((h) => toCsvValue(row[h])).join(","))
  ].join("\n");

  fs.writeFileSync(OUTPUT_CSV, csv, "utf8");
}

async function main() {
  console.log("Service URL:", SERVICE_URL);

  const status = await getModelStatus();
  console.log("Current model status:", status);

  if (status.status !== "READY") {
    console.error(
      "\nModel READY deÄŸil. Ã–nce /admin panelinden modeli baÅŸlatÄ±n.\n"
    );
    process.exit(1);
  }

  const rawTestCases = fs
  .readFileSync(TEST_CASE_FILE, "utf8")
  .replace(/^\uFEFF/, "")
  .trim();

  const testCases = JSON.parse(rawTestCases);

  const results = [];

  for (const testCase of testCases) {
    console.log(`Running ${testCase.caseId}...`);
    const result = await measurePrediction(testCase);
    results.push(result);
    console.log(result);
  }

  fs.writeFileSync(OUTPUT_JSON, JSON.stringify(results, null, 2), "utf8");
  writeCsv(results);

  const avgLatency =
    results.reduce((sum, row) => sum + Number(row.latencyMs || 0), 0) /
    results.length;

  console.log("\nMeasurement completed.");
  console.log(`JSON output: ${OUTPUT_JSON}`);
  console.log(`CSV output: ${OUTPUT_CSV}`);
  console.log(`Average latency: ${avgLatency.toFixed(2)} ms`);
}

main().catch((error) => {
  console.error("Measurement failed:", error);
  process.exit(1);
});
