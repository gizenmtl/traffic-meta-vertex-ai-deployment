from pathlib import Path
import json
import joblib

CONFIG_PATH = Path(r"C:\traffic-meta-vertex\model_artifacts\traffic_accident_model_v1\ensemble_config.joblib")
OUTPUT_PATH = Path(r"C:\traffic-meta-vertex\backend\measurement\test_cases_controlled_injury_combo.json")

config = joblib.load(CONFIG_PATH)
features = config["features"]

def find_feature(*tokens):
    for f in features:
        f_low = f.lower()
        if all(t.lower() in f_low for t in tokens):
            return f
    print(f"[WARNING] Feature bulunamadı: {tokens}")
    return None

F = {
    # vehicle type
    "automobile": find_feature("AracCinsi_5"),
    "motorcycle": find_feature("AracCinsi_4"),
    "truck": find_feature("AracCinsi_8"),
    "bus": find_feature("AracCinsi_10"),

    # crash count/type
    "single_vehicle": find_feature("KazaAracSay", "_1"),
    "multi_vehicle": find_feature("KazaAracSay", "_3"),

    # environment
    "night": find_feature("Gece"),
    "rain": find_feature("Havadurumu", "Yagmur"),
    "wet": find_feature("Islak"),
    "curve": find_feature("Viraj"),

    # crash formation
    "pedestrian_crash": find_feature("KazaOlus", "9"),
    "rollover": find_feature("KazaOlus", "11"),
    "run_off_road": find_feature("KazaOlus", "12"),
    "head_on": find_feature("Karsilikli"),
    "side_crash": find_feature("Yandan"),

    # damage
    "light_damage": find_feature("AracHasarDerecesi_2"),
    "heavy_damage": find_feature("AracHasarDerecesi_5"),
    "immobile_damage": find_feature("AracHasarDerecesi_4"),

    # victim/passenger/pedestrian
    "passenger_victim": find_feature("Yoya_Kazazede_1"),
    "pedestrian_victim": find_feature("Yoya_Kazazede_2"),
    "rear_seat": find_feature("Yolcu_Yeri_3"),
    "front_seat": find_feature("Yolcu_Yeri_1"),
    "seatbelt_unknown": find_feature("Yolcu_KemerKask_0"),
    "helmet_used": find_feature("Yolcu_KemerKask_4"),
    "pedestrian_fault": find_feature("Yaya_Kusuru1_Trafik"),
}

print("Selected feature mapping:")
for k, v in F.items():
    print(f"{k}: {v}")

def make_instance(active_keys, numeric_values=None):
    instance = {}

    for key in active_keys:
        if key:
            instance[key] = 1

    if numeric_values:
        instance.update(numeric_values)

    return instance

test_cases = [
    {
        "caseId": "CINJ-01",
        "description": "Baseline: automobile, light damage, one vehicle",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["light_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 1,
                "YolunYasalHızLimiti": 50
            }
        )
    },
    {
        "caseId": "CINJ-02",
        "description": "Automobile with passenger victim and rear-seat passenger",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["light_damage"],
                F["passenger_victim"],
                F["rear_seat"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2,
                "YolunYasalHızLimiti": 70
            }
        )
    },
    {
        "caseId": "CINJ-03",
        "description": "Pedestrian crash with pedestrian victim",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["pedestrian_crash"],
                F["pedestrian_victim"],
                F["pedestrian_fault"],
                F["light_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 1,
                "YolunYasalHızLimiti": 50
            }
        )
    },
    {
        "caseId": "CINJ-04",
        "description": "Motorcycle rollover with night and wet road",
        "instance": make_instance(
            active_keys=[
                F["motorcycle"],
                F["rollover"],
                F["night"],
                F["wet"],
                F["heavy_damage"],
                F["helmet_used"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 1,
                "YolunYasalHızLimiti": 90
            }
        )
    },
    {
        "caseId": "CINJ-05",
        "description": "Multi-vehicle automobile crash with head-on collision and heavy damage",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["multi_vehicle"],
                F["head_on"],
                F["heavy_damage"],
                F["immobile_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 3,
                "YolunYasalHızLimiti": 90
            }
        )
    },
    {
        "caseId": "CINJ-06",
        "description": "Bus passenger scenario with side crash",
        "instance": make_instance(
            active_keys=[
                F["bus"],
                F["side_crash"],
                F["passenger_victim"],
                F["front_seat"],
                F["rear_seat"],
                F["seatbelt_unknown"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2,
                "YolunYasalHızLimiti": 70
            }
        )
    },
    {
        "caseId": "CINJ-07",
        "description": "Truck crash with run-off-road, heavy damage and night conditions",
        "instance": make_instance(
            active_keys=[
                F["truck"],
                F["run_off_road"],
                F["night"],
                F["rain"],
                F["wet"],
                F["heavy_damage"],
                F["immobile_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2,
                "YolunYasalHızLimiti": 110
            }
        )
    },
    {
        "caseId": "CINJ-08",
        "description": "High-risk pedestrian plus passenger scenario without contradictory vehicle types",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["pedestrian_crash"],
                F["pedestrian_victim"],
                F["passenger_victim"],
                F["rear_seat"],
                F["heavy_damage"],
                F["night"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2,
                "YolunYasalHızLimiti": 70
            }
        )
    }
]

OUTPUT_PATH.write_text(
    json.dumps(test_cases, ensure_ascii=False, indent=2),
    encoding="utf-8"
)

print(f"\nCreated: {OUTPUT_PATH}")
print(f"Number of test cases: {len(test_cases)}")