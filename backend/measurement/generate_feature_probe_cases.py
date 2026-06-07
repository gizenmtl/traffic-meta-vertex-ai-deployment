from pathlib import Path
import json
import joblib

CONFIG_PATH = Path(r"C:\traffic-meta-vertex\model_artifacts\traffic_accident_model_v1\ensemble_config.joblib")
OUTPUT_PATH = Path(r"C:\traffic-meta-vertex\backend\measurement\test_cases_feature_probe.json")

config = joblib.load(CONFIG_PATH)
features = config["features"]

def find_feature(*tokens):
    for f in features:
        f_low = f.lower()
        if all(t.lower() in f_low for t in tokens):
            return f
    print(f"[WARNING] Feature bulunamadı: {tokens}")
    return None

def make_instance(extra_feature=None):
    instance = {
        "kazayaKarisanAracSayisi": 1,
        "YolunYasalHızLimiti": 50,
        find_feature("AracCinsi_5"): 1,
        find_feature("AracHasarDerecesi_2"): 1,
    }

    if extra_feature:
        instance[extra_feature] = 1

    return {k: v for k, v in instance.items() if k}

candidate_features = {
    "single_vehicle": find_feature("KazaAracSay", "_1"),
    "multi_vehicle": find_feature("KazaAracSay", "_3"),
    "passenger_victim": find_feature("Yoya_Kazazede_1"),
    "pedestrian_victim": find_feature("Yoya_Kazazede_2"),
    "front_seat": find_feature("Yolcu_Yeri_1"),
    "rear_seat": find_feature("Yolcu_Yeri_3"),
    "cargo_area": find_feature("Yolcu_Yeri_4"),
    "seatbelt_unknown": find_feature("Yolcu_KemerKask_0"),
    "helmet_used": find_feature("Yolcu_KemerKask_4"),
    "pedestrian_fault": find_feature("Yaya_Kusuru1_Trafik"),
    "pedestrian_movement_unknown": find_feature("Yaya_Hareketi_4"),
    "pedestrian_crash": find_feature("KazaOlus", "9"),
    "rollover": find_feature("KazaOlus", "11"),
    "run_off_road": find_feature("KazaOlus", "12"),
    "head_on": find_feature("Karsilikli"),
    "side_crash": find_feature("Yandan"),
    "night": find_feature("Gece"),
    "rain": find_feature("Havadurumu", "Yagmur"),
    "wet": find_feature("Islak"),
}

print("Candidate feature mapping:")
for k, v in candidate_features.items():
    print(f"{k}: {v}")

test_cases = [
    {
        "caseId": "PROBE-BASE",
        "description": "Known-good baseline: automobile, light damage",
        "instance": make_instance()
    }
]

for name, feature in candidate_features.items():
    test_cases.append({
        "caseId": f"PROBE-{name}",
        "description": f"Baseline plus feature: {name}",
        "instance": make_instance(feature)
    })

OUTPUT_PATH.write_text(
    json.dumps(test_cases, ensure_ascii=False, indent=2),
    encoding="utf-8"
)

print(f"\nCreated: {OUTPUT_PATH}")
print(f"Number of test cases: {len(test_cases)}")