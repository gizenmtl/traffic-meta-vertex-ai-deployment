const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");

const SERVICE_URL =
  process.env.SERVICE_URL ||
  "https://traffic-meta-backend-320546476729.us-central1.run.app";

const timestamp = new Date()
  .toISOString()
  .replace(/[:.]/g, "-");

const OUT_DIR = path.join(__dirname, "results", timestamp);
fs.mkdirSync(OUT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function csvEscape(value) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (text.includes(",") || text.includes('"') || text.includes("\n")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function writeCsv(filename, rows) {
  if (!rows.length) return;

  const headers = Object.keys(rows[0]);

  const csv = [
    headers.join(","),
    ...rows.map((row) =>
      headers.map((header) => csvEscape(row[header])).join(",")
    ),
  ].join("\n");

  fs.writeFileSync(path.join(OUT_DIR, filename), csv, "utf8");
}

function byteLength(value) {
  if (!value) return 0;
  return Buffer.byteLength(value, "utf8");
}

function normalizePrediction(pred) {
  if (!pred || typeof pred !== "object") {
    return {
      total_dead: "",
      total_injured: "",
      driver_dead: "",
      driver_injured: "",
      scenario_guard: "",
    };
  }

  return {
    total_dead: pred.total_dead ?? pred.Toplam_Olu ?? "",
    total_injured: pred.total_injured ?? pred.Toplam_Yarali ?? "",
    driver_dead: pred.driver_dead ?? pred.Surucu_Olu ?? "",
    driver_injured: pred.driver_injured ?? pred.Surucu_Yarali ?? "",
    scenario_guard: pred.scenario_guard ?? "",
  };
}

async function sendRequest({ method, endpoint, payload }) {
  const url = `${SERVICE_URL}${endpoint}`;
  const bodyText = payload ? JSON.stringify(payload) : undefined;

  const started = performance.now();

  try {
    const response = await fetch(url, {
      method,
      headers: payload
        ? { "Content-Type": "application/json; charset=utf-8" }
        : {},
      body: bodyText,
    });

    const responseText = await response.text();
    const latencyMs = performance.now() - started;

    let parsed = null;

    try {
      parsed = JSON.parse(responseText);
    } catch {
      parsed = null;
    }

    return {
      ok: response.ok,
      httpStatus: response.status,
      latencyMs: Number(latencyMs.toFixed(2)),
      requestBytes: byteLength(bodyText),
      responseBytes: byteLength(responseText),
      responseText,
      parsed,
      error: "",
    };
  } catch (err) {
    const latencyMs = performance.now() - started;

    return {
      ok: false,
      httpStatus: 0,
      latencyMs: Number(latencyMs.toFixed(2)),
      requestBytes: byteLength(bodyText),
      responseBytes: 0,
      responseText: "",
      parsed: null,
      error: err.message,
    };
  }
}

const scenarioCases = [
  {
    testId: "TC-01",
    scenario: "NO_CASUALTY_SCENARIO",
    inputSummary: "30 km/s, otomobil, tek araç, hasarsız, güneşli, gündüz",
    expectedBehavior: "Ölü ve yaralı çıktılarının sıfıra yakın/guard ile sıfır olması beklenir",
    payload: {
      instances: [
        {
          hiz_limiti: 30,
          surucu_yasi: 45,
          hava_durumu: "Güneşli",
          yol_tipi: "Asfalt",
          arac_turu: "Otomobil",
          kaza_saati: 13,
          arac_sayisi: 1,
          hasar_derecesi: "Hasarsız",
          kaza_olus_turu: "Yandan Çarpma",
        },
      ],
    },
  },
  {
    testId: "TC-02",
    scenario: "LOW_RISK",
    inputSummary: "50 km/s, otomobil, tek araç, hafif hasar, güneşli",
    expectedBehavior: "Ölü beklenmez; yaralı düşük düzeyde olabilir",
    payload: {
      instances: [
        {
          hiz_limiti: 50,
          surucu_yasi: 35,
          hava_durumu: "Güneşli",
          yol_tipi: "Asfalt",
          arac_turu: "Otomobil",
          kaza_saati: 12,
          arac_sayisi: 1,
          hasar_derecesi: "Hafif Hasar",
          kaza_olus_turu: "Yandan Çarpma",
        },
      ],
    },
  },
  {
    testId: "TC-03",
    scenario: "MODERATE_INJURY",
    inputSummary: "70 km/s, iki araç, fonksiyonel hasar, arkadan çarpma",
    expectedBehavior: "Yaralı çıktısı oluşabilir; ölüm beklenmez veya düşük olasılıklıdır",
    payload: {
      instances: [
        {
          hiz_limiti: 70,
          surucu_yasi: 40,
          hava_durumu: "Güneşli",
          yol_tipi: "Asfalt",
          arac_turu: "Otomobil",
          kaza_saati: 16,
          arac_sayisi: 2,
          hasar_derecesi: "Fonksiyonel Hasar",
          kaza_olus_turu: "Arkadan Çarpma",
        },
      ],
    },
  },
  {
    testId: "TC-04",
    scenario: "HIGH_RISK",
    inputSummary: "110 km/s, motosiklet, ağır hasar, gece, devrilme/takla",
    expectedBehavior: "Ölüm ve/veya çoklu yaralanma riski artmalıdır",
    payload: {
      instances: [
        {
          hiz_limiti: 110,
          surucu_yasi: 25,
          hava_durumu: "Yağmurlu",
          yol_tipi: "Asfalt",
          arac_turu: "Motosiklet",
          kaza_saati: 23,
          arac_sayisi: 2,
          hasar_derecesi: "Ağır Hasar",
          kaza_olus_turu: "Devrilme/Savrulma/Takla",
        },
      ],
    },
  },
  {
    testId: "TC-05",
    scenario: "VERY_HIGH_RISK",
    inputSummary: "120 km/s, motosiklet, üç araç, ağır hasar, gece, yayaya çarpma",
    expectedBehavior: "En yüksek riskli manuel senaryo; ölüm/çoklu yaralı çıktısı beklenir",
    payload: {
      instances: [
        {
          hiz_limiti: 120,
          surucu_yasi: 22,
          hava_durumu: "Yağmurlu",
          yol_tipi: "Asfalt",
          arac_turu: "Motosiklet",
          kaza_saati: 2,
          arac_sayisi: 3,
          hasar_derecesi: "Ağır Hasar",
          kaza_olus_turu: "Yayaya Çarpma",
        },
      ],
    },
  },
  {
    testId: "TC-06",
    scenario: "MULTI_VEHICLE_RISK",
    inputSummary: "90 km/s, kamyon, üç araç, yağmurlu, hareket edemez hasar",
    expectedBehavior: "Çoklu yaralanma veya ölüm riski artmalıdır",
    payload: {
      instances: [
        {
          hiz_limiti: 90,
          surucu_yasi: 65,
          hava_durumu: "Yağmurlu",
          yol_tipi: "Asfalt",
          arac_turu: "Kamyon",
          kaza_saati: 18,
          arac_sayisi: 3,
          hasar_derecesi: "Hareket Edemez",
          kaza_olus_turu: "Karşılıklı Çarpışma",
        },
      ],
    },
  },
];

async function runWarmup() {
  console.log("Warm-up başlatılıyor...");

  await sendRequest({
    method: "GET",
    endpoint: "/health",
  });

  await sendRequest({
    method: "POST",
    endpoint: "/predict",
    payload: scenarioCases[0].payload,
  });

  await sleep(500);
}

async function runManualScenarioTests() {
  console.log("Manual scenario testleri çalışıyor...");

  const rows = [];

  for (const item of scenarioCases) {
    const result = await sendRequest({
      method: "POST",
      endpoint: "/predict",
      payload: item.payload,
    });

    const predRaw = result.parsed?.predictions?.[0] || {};
    const pred = normalizePrediction(predRaw);

    rows.push({
      test_id: item.testId,
      scenario: item.scenario,
      input_summary: item.inputSummary,
      payload_type: "manual_web_form",
      http_status: result.httpStatus,
      request_bytes: result.requestBytes,
      response_bytes: result.responseBytes,
      latency_ms: result.latencyMs,
      total_dead: pred.total_dead,
      total_injured: pred.total_injured,
      driver_dead: pred.driver_dead,
      driver_injured: pred.driver_injured,
      scenario_guard: pred.scenario_guard,
      expected_behavior: item.expectedBehavior,
      result: result.ok ? "PASS" : "FAIL",
      error: result.error,
    });

    await sleep(300);
  }

  writeCsv("final_manual_scenario_tests.csv", rows);
  return rows;
}

async function runEndpointMeasurements() {
  console.log("Endpoint ölçümleri çalışıyor...");

  const endpointCases = [
    {
      testId: "EP-01",
      endpoint: "/health",
      method: "GET",
      payloadType: "none",
      payload: null,
      notes: "Cloud Run health check",
    },
    {
      testId: "EP-02",
      endpoint: "/model/status",
      method: "GET",
      payloadType: "none",
      payload: null,
      notes: "Vertex AI endpoint status",
    },
    {
      testId: "EP-03",
      endpoint: "/predict",
      method: "POST",
      payloadType: "manual_low_risk",
      payload: scenarioCases[1].payload,
      notes: "Manual web form low-risk prediction",
    },
    {
      testId: "EP-04",
      endpoint: "/predict",
      method: "POST",
      payloadType: "manual_high_risk",
      payload: scenarioCases[3].payload,
      notes: "Manual web form high-risk prediction",
    },
    {
      testId: "EP-05",
      endpoint: "/predict",
      method: "POST",
      payloadType: "manual_very_high_risk",
      payload: scenarioCases[4].payload,
      notes: "Manual web form very-high-risk prediction",
    },
    {
      testId: "EP-06",
      endpoint: "/demo/golden-cases",
      method: "GET",
      payloadType: "none",
      payload: null,
      notes: "Golden case list",
    },
    {
      testId: "EP-07",
      endpoint: "/demo/golden-cases/GOLD-001/predict",
      method: "POST",
      payloadType: "golden_case",
      payload: {},
      notes: "Golden case parity API sanity check",
    },
  ];

  const rows = [];

  for (const item of endpointCases) {
    const result = await sendRequest({
      method: item.method,
      endpoint: item.endpoint,
      payload: item.payload,
    });

    const predRaw = result.parsed?.predictions?.[0] || result.parsed?.vertex_prediction || {};
    const pred = normalizePrediction(predRaw);

    rows.push({
      test_id: item.testId,
      endpoint: item.endpoint,
      method: item.method,
      payload_type: item.payloadType,
      request_bytes: result.requestBytes,
      response_bytes: result.responseBytes,
      latency_ms: result.latencyMs,
      http_status: result.httpStatus,
      total_dead: pred.total_dead,
      total_injured: pred.total_injured,
      driver_dead: pred.driver_dead,
      driver_injured: pred.driver_injured,
      scenario_guard: pred.scenario_guard,
      result: result.ok ? "PASS" : "FAIL",
      notes: item.notes,
      error: result.error,
    });

    await sleep(300);
  }

  writeCsv("final_endpoint_measurements.csv", rows);
  return rows;
}

function summarizeLatencies(results) {
  const successful = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  const latencies = successful.map((r) => r.latencyMs).sort((a, b) => a - b);

  const mean =
    latencies.length > 0
      ? latencies.reduce((a, b) => a + b, 0) / latencies.length
      : 0;

  const median =
    latencies.length > 0
      ? latencies[Math.floor(latencies.length / 2)]
      : 0;

  return {
    successCount: successful.length,
    errorCount: failed.length,
    successRate:
      results.length > 0
        ? Number(((successful.length / results.length) * 100).toFixed(2))
        : 0,
    meanLatency: Number(mean.toFixed(2)),
    medianLatency: Number(median.toFixed(2)),
    minLatency: latencies.length ? Math.min(...latencies) : 0,
    maxLatency: latencies.length ? Math.max(...latencies) : 0,
  };
}

async function runLoadCase({ testName, totalRequests, concurrency, payload }) {
  const results = [];
  let sent = 0;

  while (sent < totalRequests) {
    const batchSize = Math.min(concurrency, totalRequests - sent);

    const batch = Array.from({ length: batchSize }).map(() =>
      sendRequest({
        method: "POST",
        endpoint: "/predict",
        payload,
      })
    );

    const batchResults = await Promise.all(batch);
    results.push(...batchResults);

    sent += batchSize;

    await sleep(500);
  }

  const summary = summarizeLatencies(results);

  return {
    test_type: testName,
    endpoint: "/predict",
    payload_type: "manual_web_form",
    number_of_requests: totalRequests,
    concurrency,
    success_count: summary.successCount,
    error_count: summary.errorCount,
    success_rate_percent: summary.successRate,
    mean_latency_ms: summary.meanLatency,
    median_latency_ms: summary.medianLatency,
    min_latency_ms: summary.minLatency,
    max_latency_ms: summary.maxLatency,
    result: summary.errorCount === 0 ? "PASS" : "PARTIAL/FAIL",
  };
}

async function runMiniLoadTests() {
  console.log("Mini load testleri çalışıyor...");

  const rows = [];

  rows.push(
    await runLoadCase({
      testName: "SEQUENTIAL_10",
      totalRequests: 10,
      concurrency: 1,
      payload: scenarioCases[3].payload,
    })
  );

  rows.push(
    await runLoadCase({
      testName: "CONCURRENT_5",
      totalRequests: 5,
      concurrency: 5,
      payload: scenarioCases[3].payload,
    })
  );

  rows.push(
    await runLoadCase({
      testName: "CONCURRENT_10",
      totalRequests: 10,
      concurrency: 10,
      payload: scenarioCases[4].payload,
    })
  );

  writeCsv("final_mini_load_test.csv", rows);
  return rows;
}

async function main() {
  console.log("SERVICE_URL:", SERVICE_URL);
  console.log("Output directory:", OUT_DIR);

  await runWarmup();

  const manualRows = await runManualScenarioTests();
  const endpointRows = await runEndpointMeasurements();
  const loadRows = await runMiniLoadTests();

  const raw = {
    serviceUrl: SERVICE_URL,
    generatedAt: new Date().toISOString(),
    manualScenarioTests: manualRows,
    endpointMeasurements: endpointRows,
    miniLoadTests: loadRows,
  };

  fs.writeFileSync(
    path.join(OUT_DIR, "all_measurements_raw.json"),
    JSON.stringify(raw, null, 2),
    "utf8"
  );

  console.log("\nTamamlandı.");
  console.log("Oluşan klasör:");
  console.log(OUT_DIR);
  console.log("\nOluşan dosyalar:");
  console.log("- final_manual_scenario_tests.csv");
  console.log("- final_endpoint_measurements.csv");
  console.log("- final_mini_load_test.csv");
  console.log("- all_measurements_raw.json");
}

main().catch((err) => {
  console.error("Measurement script failed:", err);
  process.exit(1);
});
