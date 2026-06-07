const fs = require("fs");

const SERVICE_URL =
  process.env.SERVICE_URL ||
  "https://traffic-meta-backend-320546476729.us-central1.run.app";

const INPUT_FILE = "golden_cases_local.json";
const OUTPUT_CSV = "golden_case_parity_results.csv";
const OUTPUT_JSON = "golden_case_parity_results.json";

function normalizePrediction(pred) {
  return {
    driver_dead: Number(
      pred.driver_dead ?? pred.Surucu_Olu ?? pred.surucu_olu ?? pred["Surucu_Olu"]
    ),
    driver_injured: Number(
      pred.driver_injured ?? pred.Surucu_Yarali ?? pred.surucu_yarali ?? pred["Surucu_Yarali"]
    ),
    total_dead: Number(
      pred.total_dead ?? pred.Toplam_Olu ?? pred.toplam_olu ?? pred["Toplam_Olu"]
    ),
    total_injured: Number(
      pred.total_injured ?? pred.Toplam_Yarali ?? pred.toplam_yarali ?? pred["Toplam_Yarali"]
    ),
  };
}

function allMatch(local, vertex) {
  return (
    Number(local.driver_dead) === Number(vertex.driver_dead) &&
    Number(local.driver_injured) === Number(vertex.driver_injured) &&
    Number(local.total_dead) === Number(vertex.total_dead) &&
    Number(local.total_injured) === Number(vertex.total_injured)
  );
}

function csvEscape(value) {
  if (value === undefined || value === null) return "";
  const s = String(value);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function main() {
  console.log("Service URL:", SERVICE_URL);

  const statusRes = await fetch(`${SERVICE_URL}/model/status`);
  const status = await statusRes.json();
  console.log("Current model status:", status);

  if (status.status !== "READY") {
    throw new Error("Model READY değil. Önce modeli başlatmalısın.");
  }

  const raw = fs.readFileSync(INPUT_FILE, "utf8").replace(/^\uFEFF/, "").trim();
  const cases = JSON.parse(raw);

  const results = [];

  for (const gc of cases) {
    console.log(`Running ${gc.caseId}...`);

    const payload = {
      instances: [gc.instance],
    };

    const started = Date.now();

    let httpStatus = "";
    let responseText = "";
    let vertexPrediction = null;
    let error = "";

    try {
      const res = await fetch(`${SERVICE_URL}/predict`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      httpStatus = res.status;
      responseText = await res.text();

      if (!res.ok) {
        error = responseText;
      } else {
        const body = JSON.parse(responseText);

        const predRaw = Array.isArray(body.predictions)
          ? body.predictions[0]
          : body.predictions ?? body;

        vertexPrediction = normalizePrediction(predRaw);
      }
    } catch (e) {
      error = e.message;
    }

    const latencyMs = Date.now() - started;
    const localPrediction = gc.local_prediction;

    const matched =
      vertexPrediction !== null ? allMatch(localPrediction, vertexPrediction) : false;

    const row = {
      caseId: gc.caseId,
      sourceRowIndex: gc.sourceRowIndex,
      httpStatus,
      latencyMs,
      local_driver_dead: localPrediction.driver_dead,
      vertex_driver_dead: vertexPrediction?.driver_dead ?? "",
      match_driver_dead:
        vertexPrediction ? Number(localPrediction.driver_dead) === Number(vertexPrediction.driver_dead) : false,

      local_driver_injured: localPrediction.driver_injured,
      vertex_driver_injured: vertexPrediction?.driver_injured ?? "",
      match_driver_injured:
        vertexPrediction ? Number(localPrediction.driver_injured) === Number(vertexPrediction.driver_injured) : false,

      local_total_dead: localPrediction.total_dead,
      vertex_total_dead: vertexPrediction?.total_dead ?? "",
      match_total_dead:
        vertexPrediction ? Number(localPrediction.total_dead) === Number(vertexPrediction.total_dead) : false,

      local_total_injured: localPrediction.total_injured,
      vertex_total_injured: vertexPrediction?.total_injured ?? "",
      match_total_injured:
        vertexPrediction ? Number(localPrediction.total_injured) === Number(vertexPrediction.total_injured) : false,

      all_match: matched,
      error,
    };

    console.log(row);
    results.push(row);
  }

  fs.writeFileSync(OUTPUT_JSON, JSON.stringify(results, null, 2), "utf8");

  const headers = Object.keys(results[0]);
  const csv = [
    headers.join(","),
    ...results.map((r) => headers.map((h) => csvEscape(r[h])).join(",")),
  ].join("\n");

  fs.writeFileSync(OUTPUT_CSV, csv, "utf8");

  const matchCount = results.filter((r) => r.all_match).length;

  console.log("");
  console.log("Golden parity completed.");
  console.log(`Matched cases: ${matchCount}/${results.length}`);
  console.log("CSV output:", OUTPUT_CSV);
  console.log("JSON output:", OUTPUT_JSON);
}

main().catch((err) => {
  console.error("Golden parity failed:", err);
  process.exit(1);
});