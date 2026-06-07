from pathlib import Path
import json
import joblib

CONFIG_PATH = Path(r"C:\traffic-meta-vertex\model_artifacts\traffic_accident_model_v1\ensemble_config.joblib")
OUTPUT_PATH = Path(r"C:\traffic-meta-vertex\backend\measurement\test_cases_full_schema.json")

config = joblib.load(CONFIG_PATH)
features = config["features"]

def find_feature(*tokens):
    """
    Feature listesinden tokenların tamamını içeren ilk feature adını bulur.
    Böylece bozuk görünen Türkçe karakterleri elle yazmamıza gerek kalmaz.
    """
    for f in features:
        f_low = f.lower()
        if all(t.lower() in f_low for t in tokens):
            return f

    print(f"[WARNING] Feature bulunamadı: {tokens}")
    return None

def make_instance(active_keys, numeric_values=None):
    """
    Seçilen önemli one-hot feature'ları 0/1 olarak kurar.
    Numeric değerleri ayrıca ekler.
    """
    numeric_values = numeric_values or {}

    selected_keys = [
        F["rain"],
        F["wet"],
        F["curve"],
        F["night"],
        F["multi_vehicle"],
        F["single_vehicle"],
        F["motorcycle"],
        F["automobile"],
        F["truck"],
        F["bus"],
        F["heavy_damage"],
        F["immobile_damage"],
        F["light_damage"],
        F["undamaged"],
        F["rollover"],
        F["run_off_road"],
        F["pedestrian_crash"],
        F["head_on"],
        F["side_crash"],
        F["object_crash"],
        F["time_0"],
        F["time_2"],
    ]

    instance = {}

    for key in selected_keys:
        if key:
            instance[key] = 0

    for key in active_keys:
        if key:
            instance[key] = 1

    for key, value in numeric_values.items():
        instance[key] = value

    return instance

F = {
    "rain": find_feature("Havadurumu", "Yagmur"),
    "wet": find_feature("Islak"),
    "curve": find_feature("GeoYatay", "Viraj"),
    "night": find_feature("Gece"),

    "multi_vehicle": find_feature("KazaAracSay", "_3"),
    "single_vehicle": find_feature("KazaAracSay", "_1"),

    "motorcycle": find_feature("AracCinsi_4"),
    "automobile": find_feature("AracCinsi_5"),
    "truck": find_feature("AracCinsi_8"),
    "bus": find_feature("AracCinsi_10"),

    "heavy_damage": find_feature("AracHasarDerecesi_5"),
    "immobile_damage": find_feature("AracHasarDerecesi_4"),
    "light_damage": find_feature("AracHasarDerecesi_2"),
    "undamaged": find_feature("Hasarsiz"),

    "rollover": find_feature("KazaOlus", "11"),
    "run_off_road": find_feature("KazaOlus", "12"),
    "pedestrian_crash": find_feature("KazaOlus", "9"),
    "head_on": find_feature("Karsilikli"),
    "side_crash": find_feature("Yandan"),
    "object_crash": find_feature("Engel"),

    "time_0": find_feature("KazaSaatDilimi_Encoded_0"),
    "time_2": find_feature("KazaSaatDilimi_Encoded_2"),
}

print("Selected feature mapping:")
for k, v in F.items():
    print(f"{k}: {v}")

test_cases = [
    {
        "caseId": "FS-01",
        "description": "Baseline low-risk case: single automobile, undamaged/light condition",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["single_vehicle"],
                F["undamaged"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 1
            }
        )
    },
    {
        "caseId": "FS-02",
        "description": "Rainy wet-road automobile crash with light damage",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["rain"],
                F["wet"],
                F["light_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2
            }
        )
    },
    {
        "caseId": "FS-03",
        "description": "Night motorcycle crash with heavy damage and rollover",
        "instance": make_instance(
            active_keys=[
                F["motorcycle"],
                F["night"],
                F["heavy_damage"],
                F["rollover"],
                F["curve"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2
            }
        )
    },
    {
        "caseId": "FS-04",
        "description": "Multi-vehicle truck crash with immobile and heavy damage",
        "instance": make_instance(
            active_keys=[
                F["truck"],
                F["multi_vehicle"],
                F["heavy_damage"],
                F["immobile_damage"],
                F["run_off_road"],
                F["night"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 3
            }
        )
    },
    {
        "caseId": "FS-05",
        "description": "Pedestrian crash scenario",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["pedestrian_crash"],
                F["light_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 1
            }
        )
    },
    {
        "caseId": "FS-06",
        "description": "Head-on rainy wet-road crash with heavy damage",
        "instance": make_instance(
            active_keys=[
                F["automobile"],
                F["head_on"],
                F["rain"],
                F["wet"],
                F["heavy_damage"],
            ],
            numeric_values={
                "kazayaKarisanAracSayisi": 2
            }
        )
    },
    {
        "caseId": "FS-07",
        "description": "Extreme stress test: multi-vehicle motorcycle crash, night, wet road, heavy and immobile damage",
        "instance": make_instance(
            active_keys=[
                F["motorcycle"],
                F["multi_vehicle"],
                F["night"],
                F["rain"],
                F["wet"],
                F["curve"],
                F["heavy_damage"],
                F["immobile_damage"],
                F["rollover"],
                F["run_off_road"],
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