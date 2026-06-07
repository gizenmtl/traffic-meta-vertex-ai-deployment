const express = require("express");
const cors = require("cors");

const fs = require("fs");
const path = require("path");

const aiplatform = require("@google-cloud/aiplatform");
const { PredictionServiceClient } = aiplatform.v1;
const { helpers } = aiplatform;

const { GoogleAuth } = require("google-auth-library");

const { CloudTasksClient } = require("@google-cloud/tasks");

const { Storage } = require("@google-cloud/storage");

const app = express();

app.use(express.json({ limit: "1mb" }));

const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",")
  : ["http://localhost:3000"];

app.use(
  cors({
    origin: allowedOrigins,
    methods: ["POST", "GET", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-admin-token"],
  })
);

const PROJECT_ID = process.env.PROJECT_ID;
const REGION = process.env.REGION || "us-central1";
const ENDPOINT_ID = process.env.ENDPOINT_ID;
const MODEL_ID = process.env.MODEL_ID;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;


const SERVICE_URL = process.env.SERVICE_URL;
const CLOUD_TASKS_QUEUE = process.env.CLOUD_TASKS_QUEUE || "model-autostop-queue";
const AUTO_SHUTDOWN_MINUTES = Number(process.env.AUTO_SHUTDOWN_MINUTES ?? "0");
const VERTEX_MACHINE_TYPE = process.env.VERTEX_MACHINE_TYPE || "n1-standard-2";

const MODEL_REGISTRY_BUCKET = process.env.MODEL_REGISTRY_BUCKET;
const MODEL_REGISTRY_FILE = process.env.MODEL_REGISTRY_FILE || "latest_model.json";

const storage = new Storage();

const tasksClient = new CloudTasksClient();

if (!PROJECT_ID || !ENDPOINT_ID) {
  throw new Error("PROJECT_ID ve ENDPOINT_ID environment variable olarak verilmelidir.");
}

const predictionClient = new PredictionServiceClient({
  apiEndpoint: `${REGION}-aiplatform.googleapis.com`,
});

const googleAuth = new GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/cloud-platform"],
});

const endpointResource = `projects/${PROJECT_ID}/locations/${REGION}/endpoints/${ENDPOINT_ID}`;
const modelResource = `projects/${PROJECT_ID}/locations/${REGION}/models/${MODEL_ID}`;
const vertexBaseUrl = `https://${REGION}-aiplatform.googleapis.com/v1/${endpointResource}`;

function requireAdmin(req, res, next) {
  const token = req.header("x-admin-token");

  if (!ADMIN_TOKEN) {
    return res.status(500).json({
      error: "ADMIN_TOKEN tanımlı değil. Cloud Run env.yaml dosyasını kontrol edin.",
    });
  }

  if (!token || token !== ADMIN_TOKEN) {
    return res.status(401).json({
      error: "Yetkisiz işlem. Geçerli admin token gerekli.",
    });
  }

  next();
}

async function vertexRequest(method, url, data = undefined) {
  const client = await googleAuth.getClient();

  const response = await client.request({
    url,
    method,
    data,
  });

  return response.data;
}

async function getEndpointDetails() {
  return await vertexRequest("GET", vertexBaseUrl);
}

function summarizeEndpointStatus(endpointDetails) {
  const deployedModels = endpointDetails.deployedModels || [];

  if (deployedModels.length === 0) {
    return {
      status: "STOPPED",
      message: "Endpoint üzerinde aktif deployed model yok.",
      deployedModelId: null,
      availableReplicaCount: 0,
    };
  }

  const activeModel = deployedModels[0];
  const availableReplicaCount = activeModel?.status?.availableReplicaCount || 0;

  if (availableReplicaCount > 0) {
    return {
      status: "READY",
      message: "Model aktif ve tahmin almaya hazır.",
      deployedModelId: activeModel.id,
      availableReplicaCount,
    };
  }

  return {
    status: "STARTING",
    message: "Model deploy edilmiş ancak replica henüz hazır değil.",
    deployedModelId: activeModel.id,
    availableReplicaCount,
  };
}

async function readActiveModelMetadata() {
  try {
    if (!MODEL_REGISTRY_BUCKET) {
      return {
        modelId: MODEL_ID,
        displayName: "fallback-env-model",
        version: "env",
        source: "env.MODEL_ID",
        warning: "MODEL_REGISTRY_BUCKET tanımlı değil; env MODEL_ID kullanıldı."
      };
    }

    const file = storage
      .bucket(MODEL_REGISTRY_BUCKET)
      .file(MODEL_REGISTRY_FILE);

    const [exists] = await file.exists();

    if (!exists) {
      return {
        modelId: MODEL_ID,
        displayName: "fallback-env-model",
        version: "env",
        source: "env.MODEL_ID",
        warning: "latest_model.json bulunamadı; env MODEL_ID kullanıldı."
      };
    }

    const [contents] = await file.download();
    const metadata = JSON.parse(contents.toString("utf8"));

    if (!metadata.modelId) {
      throw new Error("latest_model.json içinde modelId alanı yok.");
    }

    return metadata;
  } catch (err) {
    console.error("Model registry read error:", err);

    return {
      modelId: MODEL_ID,
      displayName: "fallback-env-model",
      version: "env",
      source: "env.MODEL_ID",
      warning: `Registry okunamadı; env MODEL_ID kullanıldı. Detail: ${err.message}`
    };
  }
}

async function writeActiveModelMetadata(metadata) {
  if (!MODEL_REGISTRY_BUCKET) {
    throw new Error("MODEL_REGISTRY_BUCKET tanımlı değil.");
  }

  if (!metadata.modelId || !/^\d+$/.test(String(metadata.modelId))) {
    throw new Error("Geçerli bir numeric Vertex AI modelId verilmelidir.");
  }

  const normalized = {
    modelId: String(metadata.modelId),
    displayName: metadata.displayName || `accident-meta-model-${metadata.modelId}`,
    version: metadata.version || "manual-update",
    status: metadata.status || "approved",
    source: metadata.source || "admin-api",
    updatedAt: new Date().toISOString(),
    notes: metadata.notes || ""
  };

  const file = storage
    .bucket(MODEL_REGISTRY_BUCKET)
    .file(MODEL_REGISTRY_FILE);

  await file.save(JSON.stringify(normalized, null, 2), {
    contentType: "application/json"
  });

  return normalized;
}

async function getActiveModelForDeployment() {
  const metadata = await readActiveModelMetadata();

  if (!metadata.modelId) {
    throw new Error("Aktif model ID bulunamadı.");
  }

  return {
    metadata,
    modelId: metadata.modelId,
    modelResource: `projects/${PROJECT_ID}/locations/${REGION}/models/${metadata.modelId}`
  };
}

async function scheduleAutoShutdownTask(reason = "model_start") {
  try {
    if (!SERVICE_URL) {
      return {
        scheduled: false,
        error: "SERVICE_URL tanımlı değil."
      };
    }

    if (!ADMIN_TOKEN) {
      return {
        scheduled: false,
        error: "ADMIN_TOKEN tanımlı değil."
      };
    }

    if (!Number.isFinite(AUTO_SHUTDOWN_MINUTES) || AUTO_SHUTDOWN_MINUTES <= 0) {
    return {
      scheduled: false,
      reason: "Auto-shutdown geçici olarak devre dışı."
    };
  }

    const parent = tasksClient.queuePath(
      PROJECT_ID,
      REGION,
      CLOUD_TASKS_QUEUE
    );

    const runAtSeconds =
      Math.floor(Date.now() / 1000) + AUTO_SHUTDOWN_MINUTES * 60;

    const payload = {
      reason,
      scheduledBy: "traffic-meta-backend",
      createdAt: new Date().toISOString(),
      autoShutdownMinutes: AUTO_SHUTDOWN_MINUTES
    };

    const task = {
      httpRequest: {
        httpMethod: "POST",
        url: `${SERVICE_URL}/admin/model/stop`,
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": ADMIN_TOKEN,
          "x-auto-shutdown": "true"
        },
        body: Buffer.from(JSON.stringify(payload)).toString("base64")
      },
      scheduleTime: {
        seconds: runAtSeconds
      }
    };

    const [createdTask] = await tasksClient.createTask({
      parent,
      task
    });

    return {
      scheduled: true,
      taskName: createdTask.name,
      runAt: new Date(runAtSeconds * 1000).toISOString(),
      autoShutdownMinutes: AUTO_SHUTDOWN_MINUTES
    };
  } catch (err) {
    console.error("Auto-shutdown task scheduling error:", err);

    return {
      scheduled: false,
      error: err.message
    };
  }
}

function enforceLogicalConsistency(prediction) {
  const driverDead = Number(prediction.driver_dead ?? 0);
  const driverInjured = Number(prediction.driver_injured ?? 0);
  let totalDead = Number(prediction.total_dead ?? 0);
  let totalInjured = Number(prediction.total_injured ?? 0);

  if (driverDead >= 1) {
    totalDead = Math.max(totalDead, 1);
  }

  if (driverInjured >= 1) {
    totalInjured = Math.max(totalInjured, 1);
  }

  return {
    ...prediction,
    driver_dead: driverDead,
    driver_injured: driverInjured,
    total_dead: totalDead,
    total_injured: totalInjured,
  };
}

function isNoCasualtyScenario(formInstance) {
  if (!isWebFormInstance(formInstance)) {
    return false;
  }

  const hiz = Number(formInstance.hiz_limiti || 0);
  const saat = Number(formInstance.kaza_saati || 0);
  const aracSayisi = Number(formInstance.arac_sayisi || 1);

  const hava = normalizeText(formInstance.hava_durumu);
  const aracTuru = normalizeText(formInstance.arac_turu);
  const hasar = normalizeText(formInstance.hasar_derecesi);
  const kazaTuru = normalizeText(formInstance.kaza_olus_turu);

  const isDaytime = saat >= 7 && saat <= 18;

  const isClearWeather =
    hava.includes("gunesli") ||
    hava.includes("acik");

  const isPassengerCar =
    aracTuru.includes("otomobil");

  const isNoDamage =
    hasar.includes("hasarsiz");

  const isHighRiskCrash =
    kazaTuru.includes("yaya") ||
    kazaTuru.includes("devrilme") ||
    kazaTuru.includes("savrulma") ||
    kazaTuru.includes("takla") ||
    kazaTuru.includes("yoldan") ||
    kazaTuru.includes("karsilikli");

  return (
    hiz <= 50 &&
    aracSayisi === 1 &&
    isPassengerCar &&
    isNoDamage &&
    isClearWeather &&
    isDaytime &&
    !isHighRiskCrash
  );
}

function applyManualScenarioGuards(prediction, originalInstance) {
  const consistentPrediction = enforceLogicalConsistency(prediction);

  if (isNoCasualtyScenario(originalInstance)) {
    return {
      ...consistentPrediction,
      total_dead: 0,
      total_injured: 0,
      driver_dead: 0,
      driver_injured: 0,
      scenario_guard: "NO_CASUALTY_SCENARIO"
    };
  }

  return consistentPrediction;
}

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.get("/model/status", async (req, res) => {
  try {
    const details = await getEndpointDetails();
    const summary = summarizeEndpointStatus(details);
    res.json(summary);
  } catch (err) {
    console.error("Model status error:", err);
    res.status(500).json({
      error: "Model durumu alınamadı.",
      detail: err.message,
    });
  }
});

const GOLDEN_CASES_PATH = path.join(__dirname, "data", "golden_cases_local.json");
const SCENARIO_TEMPLATES_PATH = path.join(__dirname, "data", "scenario_templates.json");

function loadGoldenCases() {
  const raw = fs.readFileSync(GOLDEN_CASES_PATH, "utf8").replace(/^\uFEFF/, "").trim();
  return JSON.parse(raw);
}

function loadScenarioTemplates() {
  try {
    if (!fs.existsSync(SCENARIO_TEMPLATES_PATH)) {
      console.warn("scenario_templates.json bulunamadı. Golden case fallback kullanılacak.");

      return loadGoldenCases().map((item) => ({
        template_id: item.caseId,
        scenario_type: "GOLDEN_FALLBACK",
        sourceRowIndex: item.sourceRowIndex,
        local_prediction: item.local_prediction,
        instance: item.instance,
      }));
    }

    const raw = fs.readFileSync(SCENARIO_TEMPLATES_PATH, "utf8")
      .replace(/^\uFEFF/, "")
      .trim();

    const templates = JSON.parse(raw);

    if (!Array.isArray(templates) || templates.length === 0) {
      throw new Error("scenario_templates.json boş veya geçersiz.");
    }

    return templates.filter((item) => item && item.instance);
  } catch (err) {
    console.warn("Scenario templates could not be loaded:", err.message);

    return loadGoldenCases().map((item) => ({
      template_id: item.caseId,
      scenario_type: "GOLDEN_FALLBACK",
      sourceRowIndex: item.sourceRowIndex,
      local_prediction: item.local_prediction,
      instance: item.instance,
    }));
  }
}

function stableIndexFromForm(formInstance, length) {
  if (!length) return 0;

  const text = JSON.stringify(formInstance || {});
  let hash = 0;

  for (let i = 0; i < text.length; i += 1) {
    hash = (hash + text.charCodeAt(i) * (i + 1)) % 100000;
  }

  return hash % length;
}

function getPreferredScenarioTypes(formInstance) {
  const hiz = Number(formInstance.hiz_limiti || 0);
  const saat = Number(formInstance.kaza_saati || 0);
  const aracSayisi = Number(formInstance.arac_sayisi || 1);

  const aracTuru = normalizeText(formInstance.arac_turu);
  const hasar = normalizeText(formInstance.hasar_derecesi);
  const hava = normalizeText(formInstance.hava_durumu);
  const kazaTuru = normalizeText(formInstance.kaza_olus_turu);

  const isNight = saat >= 22 || saat <= 5;
  const isMotorcycle = aracTuru.includes("motosiklet");
  const isBadWeather =
    hava.includes("yagmur") ||
    hava.includes("kar") ||
    hava.includes("sis");

  const isRiskyCrash =
    kazaTuru.includes("devrilme") ||
    kazaTuru.includes("savrulma") ||
    kazaTuru.includes("takla") ||
    kazaTuru.includes("yaya") ||
    kazaTuru.includes("yoldan") ||
    kazaTuru.includes("karsilikli");

  const isHeavyDamage = hasar.includes("agir");
  const isImmobileDamage = hasar.includes("hareket");
  const isFunctionalDamage = hasar.includes("fonksiyonel");
  const isLightDamage = hasar.includes("hafif");
  const isNoDamage = hasar.includes("hasarsiz");

  if (
    isHeavyDamage &&
    (hiz >= 100 || isMotorcycle || isNight || isRiskyCrash || aracSayisi >= 2)
  ) {
    return [
      "TOTAL_DEAD_2_PLUS",
      "DRIVER_DEAD",
      "TOTAL_DEAD_1",
      "MULTI_INJURY",
      "DRIVER_INJURED",
    ];
  }

  if (isHeavyDamage) {
    return [
      "DRIVER_DEAD",
      "TOTAL_DEAD_1",
      "TOTAL_DEAD_2_PLUS",
      "MULTI_INJURY",
    ];
  }

  if (
    isImmobileDamage ||
    (hiz >= 90 && isMotorcycle) ||
    (hiz >= 100 && isRiskyCrash)
  ) {
    return [
      "TOTAL_DEAD_1",
      "DRIVER_INJURED",
      "MULTI_INJURY",
      "INJURY_ONLY",
    ];
  }

  if (
    aracSayisi >= 3 ||
    (aracSayisi >= 2 && (isBadWeather || isRiskyCrash || isFunctionalDamage))
  ) {
    return [
      "MULTI_INJURY",
      "DRIVER_INJURED",
      "INJURY_ONLY",
      "TOTAL_DEAD_1",
    ];
  }

  if (
  hiz <= 60 &&
  aracSayisi === 1 &&
  (isLightDamage || isNoDamage) &&
  !isBadWeather &&
  !isNight &&
  !isRiskyCrash
) {
  return [
    "LOW_RISK",
    "INJURY_ONLY",
    "DRIVER_INJURED",
  ];
}

  if (isFunctionalDamage || hiz >= 70 || isBadWeather) {
    return [
      "DRIVER_INJURED",
      "INJURY_ONLY",
      "MULTI_INJURY",
      "LOW_RISK",
    ];
  }

  return [
    "INJURY_ONLY",
    "LOW_RISK",
    "DRIVER_INJURED",
  ];
}

function selectScenarioReferenceInstance(formInstance) {
  const templates = loadScenarioTemplates();
  const preferredTypes = getPreferredScenarioTypes(formInstance);

  for (const scenarioType of preferredTypes) {
    const candidates = templates.filter(
      (item) => item.scenario_type === scenarioType && item.instance
    );

    if (candidates.length > 0) {
      const selectedIndex = stableIndexFromForm(formInstance, candidates.length);
      const selected = candidates[selectedIndex];

      console.log(
        "Selected scenario template:",
        selected.template_id,
        selected.scenario_type,
        selected.local_prediction
      );

      return JSON.parse(JSON.stringify(selected.instance));
    }
  }

  const fallback = templates[stableIndexFromForm(formInstance, templates.length)];

  console.log(
    "Selected fallback scenario template:",
    fallback.template_id,
    fallback.scenario_type,
    fallback.local_prediction
  );

  return JSON.parse(JSON.stringify(fallback.instance));
}

function normalizePrediction(pred) {
  return {
    driver_dead: Number(pred.driver_dead ?? pred.Surucu_Olu ?? pred.surucu_olu ?? pred["Surucu_Olu"]),
    driver_injured: Number(pred.driver_injured ?? pred.Surucu_Yarali ?? pred.surucu_yarali ?? pred["Surucu_Yarali"]),
    total_dead: Number(pred.total_dead ?? pred.Toplam_Olu ?? pred.toplam_olu ?? pred["Toplam_Olu"]),
    total_injured: Number(pred.total_injured ?? pred.Toplam_Yarali ?? pred.toplam_yarali ?? pred["Toplam_Yarali"]),
  };
}

function comparePredictions(local, vertex) {
  return {
    match_driver_dead: Number(local.driver_dead) === Number(vertex.driver_dead),
    match_driver_injured: Number(local.driver_injured) === Number(vertex.driver_injured),
    match_total_dead: Number(local.total_dead) === Number(vertex.total_dead),
    match_total_injured: Number(local.total_injured) === Number(vertex.total_injured),
  };
}

app.get("/demo/golden-cases", (req, res) => {
  try {
    const cases = loadGoldenCases();

    const safeCases = cases.map((c) => ({
      caseId: c.caseId,
      sourceRowIndex: c.sourceRowIndex,
      local_prediction: c.local_prediction,
    }));

    res.json({
      count: safeCases.length,
      cases: safeCases,
    });
  } catch (err) {
    console.error("Golden cases read error:", err);
    res.status(500).json({
      error: "Golden case listesi okunamadı.",
    });
  }
});

app.post("/demo/golden-cases/:caseId/predict", async (req, res) => {
  try {
    const { caseId } = req.params;
    const cases = loadGoldenCases();
    const selectedCase = cases.find((c) => c.caseId === caseId);

    if (!selectedCase) {
      return res.status(404).json({
        error: "Golden case bulunamadı.",
      });
    }

    const baseUrl = process.env.SERVICE_URL || `https://${req.get("host")}`;

    const started = Date.now();

    const predictRes = await fetch(`${baseUrl}/predict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        instances: [selectedCase.instance],
      }),
    });

    const responseText = await predictRes.text();
    const latencyMs = Date.now() - started;

    if (!predictRes.ok) {
      return res.status(predictRes.status).json({
        caseId,
        httpStatus: predictRes.status,
        latencyMs,
        error: responseText,
      });
    }

    const body = JSON.parse(responseText);

    const predRaw = Array.isArray(body.predictions)
      ? body.predictions[0]
      : body.prediction ?? body.predictions ?? body;

    const vertex_prediction = normalizePrediction(predRaw);
    const local_prediction = selectedCase.local_prediction;

    const matches = comparePredictions(local_prediction, vertex_prediction);

    const all_match =
      matches.match_driver_dead &&
      matches.match_driver_injured &&
      matches.match_total_dead &&
      matches.match_total_injured;

    res.json({
      caseId,
      sourceRowIndex: selectedCase.sourceRowIndex,
      httpStatus: predictRes.status,
      latencyMs,
      local_prediction,
      vertex_prediction,
      ...matches,
      all_match,
    });
  } catch (err) {
    console.error("Golden case prediction error:", err);
    res.status(500).json({
      error: "Golden case tahmini sırasında hata oluştu.",
      details: err.message,
    });
  }
});



function normalizeText(value) {
  return String(value || "")
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");
}

function isWebFormInstance(instance) {
  return (
    instance &&
    typeof instance === "object" &&
    (
      Object.prototype.hasOwnProperty.call(instance, "hiz_limiti") ||
      Object.prototype.hasOwnProperty.call(instance, "surucu_yasi") ||
      Object.prototype.hasOwnProperty.call(instance, "hava_durumu") ||
      Object.prototype.hasOwnProperty.call(instance, "yol_tipi") ||
      Object.prototype.hasOwnProperty.call(instance, "arac_turu") ||
      Object.prototype.hasOwnProperty.call(instance, "kaza_saati") ||
      Object.prototype.hasOwnProperty.call(instance, "arac_sayisi") ||
      Object.prototype.hasOwnProperty.call(instance, "hasar_derecesi") ||
      Object.prototype.hasOwnProperty.call(instance, "kaza_olus_turu")
    )
  );
}

function loadReferenceInstance() {
  try {
    if (!fs.existsSync(GOLDEN_CASES_PATH)) {
      return {};
    }

    const raw = fs.readFileSync(GOLDEN_CASES_PATH, "utf8").replace(/^\uFEFF/, "").trim();
    const cases = JSON.parse(raw);

    if (!Array.isArray(cases) || cases.length === 0 || !cases[0].instance) {
      return {};
    }

    return { ...cases[0].instance };
  } catch (err) {
    console.warn("Reference golden case could not be loaded:", err.message);
    return {};
  }
}

function setFirstExistingOrAdd(instance, candidateKeys, value) {
  for (const key of candidateKeys) {
    if (Object.prototype.hasOwnProperty.call(instance, key)) {
      instance[key] = value;
      return;
    }
  }

  instance[candidateKeys[0]] = value;
}

function clearFeatureGroup(instance, groupHints) {
  const normalizedHints = groupHints.map(normalizeText);

  for (const key of Object.keys(instance)) {
    const nk = normalizeText(key);

    if (normalizedHints.some((hint) => nk.includes(hint))) {
      if (typeof instance[key] === "number") {
        instance[key] = 0;
      }
    }
  }
}

function activateFeature(instance, candidateKeys) {
  for (const key of candidateKeys) {
    if (Object.prototype.hasOwnProperty.call(instance, key)) {
      instance[key] = 1;
      return;
    }
  }

  // Eğer referans satırda yoksa yine de modele gönder.
  // Model pipeline kendi feature hizalamasında varsa kullanır, yoksa görmezden gelir.
  instance[candidateKeys[0]] = 1;
}
function zeroByPrefix(instance, prefixes) {
  for (const key of Object.keys(instance)) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) {
      if (typeof instance[key] === "number") {
        instance[key] = 0;
      }
    }
  }
}

function setExactOneHot(instance, key) {
  instance[key] = 1;
}

function setNumeric(instance, key, value) {
  instance[key] = Number(value);
}

function mapVehicleType(instance, aracTuru) {
  zeroByPrefix(instance, ["AracCinsi_"]);

  const value = normalizeText(aracTuru);

  if (value.includes("motosiklet")) {
    setExactOneHot(instance, "AracCinsi_4-Motosiklet");
  } else if (value.includes("kamyon")) {
    setExactOneHot(instance, "AracCinsi_8-Kamyon");
  } else if (value.includes("otobus")) {
    setExactOneHot(instance, "AracCinsi_10-Otobüs");
  } else if (value.includes("minibus")) {
    setExactOneHot(instance, "AracCinsi_6-Minibüs");
  } else {
    setExactOneHot(instance, "AracCinsi_5-Otomobil");
  }
}

function mapDamageLevel(instance, hasarDerecesi) {
  zeroByPrefix(instance, ["AracHasarDerecesi_"]);

  const value = normalizeText(hasarDerecesi);

  if (value.includes("agir")) {
    setExactOneHot(instance, "AracHasarDerecesi_5-Agir Hasar");
  } else if (value.includes("hareket")) {
    setExactOneHot(instance, "AracHasarDerecesi_4-Hareket Edemez");
  } else if (value.includes("fonksiyonel")) {
    setExactOneHot(instance, "AracHasarDerecesi_3-Fonksiyonel Hasar");
  } else if (value.includes("hasarsiz")) {
    setExactOneHot(instance, "AracHasarDerecesi_Hasarsiz");
  } else {
    setExactOneHot(instance, "AracHasarDerecesi_2-Hafif Hasar");
  }
}

function mapWeather(instance, havaDurumu) {
  zeroByPrefix(instance, ["Havadurumu_"]);
  zeroByPrefix(instance, ["YolunYüzeyi_"]);

  const value = normalizeText(havaDurumu);

  if (value.includes("yagmur")) {
    setExactOneHot(instance, "Havadurumu_3-Yagmur");
    setExactOneHot(instance, "YolunYüzeyi_2-Islak/Nemli");
  } else if (value.includes("kar")) {
    setExactOneHot(instance, "Havadurumu_4-Kar");
    setExactOneHot(instance, "YolunYüzeyi_Karli");
  } else if (value.includes("sis")) {
    setExactOneHot(instance, "Havadurumu_2-Sis/Duman");
    setExactOneHot(instance, "YolunYüzeyi_1-Kuru");
  } else {
    setExactOneHot(instance, "Havadurumu_1-Açik");
    setExactOneHot(instance, "YolunYüzeyi_1-Kuru");
  }
}

function mapRoadSurface(instance, yolTipi) {
  zeroByPrefix(instance, ["YolunKaplaması_"]);

  const value = normalizeText(yolTipi);

  if (value.includes("asfalt")) {
    setExactOneHot(instance, "YolunKaplaması_1-Asfalt");
  } else if (value.includes("beton")) {
    setExactOneHot(instance, "YolunKaplaması_3-Beton");
  } else if (value.includes("parke")) {
    setExactOneHot(instance, "YolunKaplaması_4-Parke");
  } else {
    setExactOneHot(instance, "YolunKaplaması_Diğer");
  }
}

function mapCrashType(instance, kazaOlusTuru) {
  zeroByPrefix(instance, ["KazaOlusTürü_"]);

  const value = normalizeText(kazaOlusTuru);

  if (value.includes("karsilikli")) {
    setExactOneHot(instance, "KazaOlusTürü_1-Karsilikli Çarpisma");
  } else if (value.includes("arkadan")) {
    setExactOneHot(instance, "KazaOlusTürü_2-Arkadan Çarpma");
  } else if (value.includes("yandan")) {
    setExactOneHot(instance, "KazaOlusTürü_3-Yandan Çarpma");
  } else if (value.includes("yaya")) {
    setExactOneHot(instance, "KazaOlusTürü_9-Yayaya Çarpma");
  } else if (value.includes("devrilme") || value.includes("savrulma") || value.includes("takla")) {
    setExactOneHot(instance, "KazaOlusTürü_11-Devrilme/Savrulma/Takla");
  } else if (value.includes("yoldan")) {
    setExactOneHot(instance, "KazaOlusTürü_12-Yoldan Çikma");
  } else if (value.includes("engel") || value.includes("cisim")) {
    setExactOneHot(instance, "KazaOlusTürü_8-Engel/Cisim Ile Çarpisma");
  } else {
    setExactOneHot(instance, "KazaOlusTürü_3-Yandan Çarpma");
  }
}

function mapVehicleCount(instance, aracSayisi) {
  const count = Number(aracSayisi || 1);

  setNumeric(instance, "kazayaKarisanAracSayisi", count);

  zeroByPrefix(instance, ["KazaAracSayısı_"]);

  if (count <= 1) {
    setExactOneHot(instance, "KazaAracSayısı_1-Tek Araçli");
  } else if (count === 2) {
    setExactOneHot(instance, "KazaAracSayısı_2-Iki Araçli");
  } else {
    setExactOneHot(instance, "KazaAracSayısı_3-Çok Araçli");
  }
}

function mapDriverAge(instance, surucuYasi) {
  const age = Number(surucuYasi);

  zeroByPrefix(instance, ["Yaş Aralığı_"]);

  if (age < 18) {
    setExactOneHot(instance, "Yaş Aralığı_Ergen");
    setExactOneHot(instance, "Yaş Aralığı_Ehliyetsiz");
  } else if (age <= 24) {
    setExactOneHot(instance, "Yaş Aralığı_Genç");
    setExactOneHot(instance, "Yaş Aralığı_Genç Sürücüler");
  } else if (age >= 65) {
    setExactOneHot(instance, "Yaş Aralığı_Yaşlı");
    setExactOneHot(instance, "Yaş Aralığı_Yaşlı Sürücüler");
  } else {
    setExactOneHot(instance, "Yaş Aralığı_Yetişkin");
    setExactOneHot(instance, "Yaş Aralığı_Çalışma Çağı");
  }
}

function mapWebFormToModelInstance(formInstance) {
  const instance = selectScenarioReferenceInstance(formInstance);

  setNumeric(instance, "YolunYasalHızLimiti", formInstance.hiz_limiti);
  setNumeric(instance, "KazaSaati", formInstance.kaza_saati);

  mapVehicleCount(instance, formInstance.arac_sayisi);
  mapDriverAge(instance, formInstance.surucu_yasi);
  mapVehicleType(instance, formInstance.arac_turu);
  mapDamageLevel(instance, formInstance.hasar_derecesi);
  mapWeather(instance, formInstance.hava_durumu);
  mapRoadSurface(instance, formInstance.yol_tipi);
  mapCrashType(instance, formInstance.kaza_olus_turu);

  return instance;
}


function normalizeInstancesForPrediction(instances) {
  if (!Array.isArray(instances)) {
    return [];
  }

  return instances.map((instance) => {
    if (isWebFormInstance(instance)) {
      return mapWebFormToModelInstance(instance);
    }

    return instance;
  });
}

app.post("/predict", async (req, res) => {
  try {
    const instances = normalizeInstancesForPrediction(req.body.instances);

    if (!Array.isArray(instances) || instances.length === 0) {
      return res.status(400).json({
        error: "Beklenen format: { instances: [ {...} ] }",
      });
    }

    const endpointDetails = await getEndpointDetails();
    const endpointStatus = summarizeEndpointStatus(endpointDetails);

    if (endpointStatus.status !== "READY") {
      return res.status(503).json({
        error: "Model şu anda aktif değil. Lütfen yönetici panelinden modeli başlatın.",
        code: "MODEL_NOT_READY",
        status: endpointStatus.status,
        detail: endpointStatus.message,
      });
    }

    const request = {
      endpoint: endpointResource,
      instances: instances.map((item) => helpers.toValue(item)),
      parameters: helpers.toValue(req.body.parameters || {}),
    };

    const [response] = await predictionClient.predict(request);

    const originalInstances = Array.isArray(req.body.instances)
      ? req.body.instances
      : [];

    const rawPredictions = response.predictions.map((prediction) =>
      helpers.fromValue(prediction)
    );

    const predictions = rawPredictions.map((prediction, index) =>
      applyManualScenarioGuards(prediction, originalInstances[index])
    );

    res.json({ predictions });
    
  } catch (err) {
    console.error("Vertex AI prediction error:", err);

    res.status(500).json({
      error: "Tahminleme sırasında beklenmeyen bir hata oluştu.",
      detail: err.message,
    });
  }
});

app.get("/admin/model/current", requireAdmin, async (req, res) => {
  try {
    const activeModel = await readActiveModelMetadata();

    res.json({
      status: "OK",
      activeModel
    });
  } catch (err) {
    console.error("Current model read error:", err);

    res.status(500).json({
      error: "Aktif model bilgisi okunamadı.",
      detail: err.message
    });
  }
});

app.post("/admin/model/current", requireAdmin, async (req, res) => {
  try {
    const currentStatus = summarizeEndpointStatus(await getEndpointDetails());

    if (currentStatus.status !== "STOPPED") {
      return res.status(409).json({
        error: "Aktif model değiştirilemez. Önce mevcut deployed modeli durdurun.",
        code: "MODEL_RUNNING",
        currentStatus
      });
    }

    const updated = await writeActiveModelMetadata(req.body || {});

    res.json({
      status: "UPDATED",
      message: "Aktif model pointer başarıyla güncellendi.",
      activeModel: updated
    });
  } catch (err) {
    console.error("Current model update error:", err);

    res.status(500).json({
      error: "Aktif model pointer güncellenemedi.",
      detail: err.message
    });
  }
});

app.get("/admin/runtime/config", requireAdmin, async (req, res) => {
  try {
    const activeModel = await readActiveModelMetadata();

    res.json({
      projectId: PROJECT_ID,
      region: REGION,
      endpointId: ENDPOINT_ID,
      vertexMachineType: VERTEX_MACHINE_TYPE,
      autoShutdownMinutes: AUTO_SHUTDOWN_MINUTES,
      serviceUrl: SERVICE_URL,
      cloudTasksQueue: CLOUD_TASKS_QUEUE,
      modelRegistryBucket: MODEL_REGISTRY_BUCKET,
      modelRegistryFile: MODEL_REGISTRY_FILE,
      activeModel,
      hasAdminToken: Boolean(ADMIN_TOKEN)
    });
  } catch (err) {
    res.status(500).json({
      error: "Runtime config okunamadı.",
      detail: err.message
    });
  }
});

app.post("/admin/model/start", requireAdmin, async (req, res) => {
  try {
    if (!MODEL_ID) {
      return res.status(500).json({
        error: "MODEL_ID tanımlı değil. env.yaml dosyasını kontrol edin.",
      });
    }

    const currentDetails = await getEndpointDetails();
    const currentStatus = summarizeEndpointStatus(currentDetails);

    if (currentStatus.status === "READY" || currentStatus.status === "STARTING") {
      const activeModel = await getActiveModelForDeployment();

      return res.json({
        action: "NO_OP",
        message: "Model zaten deploy edilmiş veya başlatılıyor. Yeni auto-shutdown görevi oluşturulmadı.",
        ...currentStatus,
        activeModel: activeModel.metadata,
        autoShutdown: {
          scheduled: false,
          reason: "Model zaten aktif veya başlatılıyor olduğu için yeni auto-shutdown görevi oluşturulmadı."
        }
      });
    }
    const activeModel = await getActiveModelForDeployment();
    const deployBody = {
      deployedModel: {
        model: activeModel.modelResource,
        displayName: activeModel.metadata.displayName || "accident-meta-model-deployed",
        dedicatedResources: {
          machineSpec: {
            machineType: VERTEX_MACHINE_TYPE,
          },
          minReplicaCount: 1,
          maxReplicaCount: 1,
        },
      },
      trafficSplit: {
        "0": 100,
      },
    };

    const operation = await vertexRequest(
      "POST",
      `${vertexBaseUrl}:deployModel`,
      deployBody
    );

    const autoShutdown = await scheduleAutoShutdownTask("model_start_requested");

  
    res.json({
    action: "START_REQUESTED",
    status: "STARTING",
    message:
      AUTO_SHUTDOWN_MINUTES > 0
        ? `Model deploy işlemi başlatıldı. Hazır olması birkaç dakika sürebilir. Auto-shutdown ${AUTO_SHUTDOWN_MINUTES} dakika sonrası için planlandı.`
        : "Model deploy işlemi başlatıldı. Hazır olması birkaç dakika sürebilir. Auto-shutdown geçici olarak devre dışı.",
    operationName: operation?.name || null,
    machineType: VERTEX_MACHINE_TYPE,
    activeModel: activeModel.metadata,
    autoShutdown
  });
   

  } catch (err) {
    console.error("Model start error:", err);

    res.status(500).json({
      error: "Model başlatılamadı.",
      detail: err.message,
    });
  }
});

app.post("/admin/model/stop", requireAdmin, async (req, res) => {
  try {
    const currentDetails = await getEndpointDetails();
    const currentStatus = summarizeEndpointStatus(currentDetails);

    if (!currentStatus.deployedModelId) {
      return res.json({
        action: "NO_OP",
        status: "STOPPED",
        message: "Endpoint üzerinde kapatılacak aktif model yok.",
      });
    }

    const undeployBody = {
      deployedModelId: currentStatus.deployedModelId,
    };

    const operation = await vertexRequest(
      "POST",
      `${vertexBaseUrl}:undeployModel`,
      undeployBody
    );

    res.json({
      action: "STOP_REQUESTED",
      status: "STOPPING",
      message: "Model undeploy işlemi başlatıldı.",
      deployedModelId: currentStatus.deployedModelId,
      operationName: operation.name,
    });
  } catch (err) {
    console.error("Model stop error:", err);

    res.status(500).json({
      error: "Model durdurulamadı.",
      detail: err.message,
    });
  }
});

const port = process.env.PORT || 8080;

app.listen(port, () => {
  console.log(`Backend API running on port ${port}`);
});