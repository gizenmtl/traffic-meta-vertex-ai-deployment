from pathlib import Path
import json
import joblib

CONFIG_PATH = Path(r"C:\traffic-meta-vertex\model_artifacts\traffic_accident_model_v1\ensemble_config.joblib")
OUTPUT_PATH = Path(r"C:\traffic-meta-vertex\backend\measurement\test_cases_injury_focused.json")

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
    "automobile": find_feature("AracCinsi_5"),
    "motorcycle": find_feature("AracCinsi_4"),
    "truck": find_feature("AracCinsi_8"),
    "bus": find_feature("AracCinsi_10"),
    "minibus": find_feature("AracCinsi_6"),

    "multi_vehicle": find_feature("KazaAracSay", "_3"),
    "single_vehicle": find_feature("KazaAracSay", "_1"),

    "night": find_feature("Gece"),
    "rain": find_feature("Havadurumu", "Yagmur"),
    "wet": find_feature("Islak"),
    "curve": find_feature("Viraj"),

    "heavy_damage": find_feature("AracHasarDerecesi_5"),
    "immobile_damage": find_feature("AracHasarDerecesi_4"),
    "light_damage": find_feature("AracHasarDerecesi_2"),

    "rollover": find_feature("KazaOlus", "11"),
    "run_off_road": find_feature("KazaOlus", "12"),
    "pedestrian_crash": find_feature("KazaOlus", "9"),
    "head_on": find_feature("Karsilikli"),
    "side_crash": find_feature("Yandan"),

    "passenger_victim": find_feature("Yoya_Kazazede_1"),
    "pedestrian_victim": find_feature("Yoya_Kazazede_2"),

    "seatbelt_unknown": find_feature("Yolcu_KemerKask_0"),
    "helmet_used": find_feature("Yolcu_KemerKask_4"),

    "front_seat": find_feature("Yolcu_Yeri_1"),
    "rear_seat": find_feature("Yolcu_Yeri_3"),
    "cargo_area": find_feature("Yolcu_Yeri_4"),

    "pedestrian_fault": find_feature("Yaya_Kusuru1_Trafik"),
    "pedestrian_movement_unknown": find_feature("Yaya_Hareketi_4"),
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
        "caseId": "INJ-01",
        "description": "Low-injury baseline: single automobile, light damage",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["single_vehicle"],
                F["light_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 1
            }
        )
    },
    {
        "caseId": "INJ-02",
        "description": "Passenger involved: automobile crash with passenger victim",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["passenger_victim"],
                F["rear_seat"],
                F["light_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2
            }
        )
    },
    {
        "caseId": "INJ-03",
        "description": "Pedestrian involved: pedestrian crash with pedestrian victim",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["pedestrian_crash"],
                F["pedestrian_victim"],
                F["pedestrian_fault"],
                F["light_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 1
            }
        )
    },
    {
        "caseId": "INJ-04",
        "description": "Bus/minibus passenger injury scenario",
        "instance": make_instance(
            active_keys=[
                F["bus"],
                F["passenger_victim"],
                F["front_seat"],
                F["rear_seat"],
                F["seatbelt_unknown"],
                F["side_crash"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2
            }
        )
    },
    {
        "caseId": "INJ-05",
        "description": "Multi-vehicle crash with passengers and heavy damage",
        "instance": make_instance(
            active_keys=[
                F["multi_vehicle"],
                F["automobile"],
                F["truck"],
                F["passenger_victim"],
                F["rear_seat"],
                F["heavy_damage"],
                F["immobile_damage"],
                F["head_on"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 3
            }
        )
    },
    {
        "caseId": "INJ-06",
        "description": "Motorcycle crash with helmet and rollover",
        "instance": make_instance(
            active_keys=[
                F["motorcycle"],
                F["helmet_used"],
                F["rollover"],
                F["run_off_road"],
                F["heavy_damage"],
                F["night"],
                F["wet"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2
            }
        )
    },
    {
        "caseId": "INJ-07",
        "description": "Extreme injury stress test: multi-vehicle, pedestrian, passenger, heavy damage",
        "instance": make_instance(
            active_keys=[
                F["multi_vehicle"],
                F["bus"],
                F["truck"],
                F["pedestrian_crash"],
                F["pedestrian_victim"],
                F["passenger_victim"],
                F["cargo_area"],
                F["seatbelt_unknown"],
                F["heavy_damage"],
                F["immobile_damage"],
                F["rollover"],
                F["night"],
                F["rain"],
                F["wet"],
                F["curve"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 4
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