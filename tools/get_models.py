"""
Puts the SAVED models into backend/models (never trains). Called by RUN_AGE_EMOTION.bat.

When you download the Drive folder "Age & Emotion Detection/models", Google Drive gives you:
  - models-2026...-001.zip, -007.zip, -011.zip ...   (the small files, with their folders)
  - model-004.keras, best.weights-005.h5 ...          (every file bigger than ~2 GB comes alone,
                                                        WITHOUT its folder name)
This script:
  1. extracts only the 5 needed folders from the zips (skips best.weights checkpoints)
  2. opens every loose *.keras file, reads the model name saved inside it (age_bert, emotion_bert, ...)
     and moves it to backend/models/<name>/model.keras
best.weights*.h5 files are training checkpoints: not needed, you can delete them.

Usage: python get_models.py <backend/models>  [extra folder to search]
"""
import json
import os
import shutil
import sys
import zipfile

NEEDED = ["age_roberta", "age_bert", "age_ml", "emotion_bert", "emotion_bilstm"]
# files that must exist in each folder for the backend to load it
REQUIRED = {
    "age_roberta": ["config.json", "model.keras"],
    "age_bert": ["config.json", "model.keras"],
    "age_ml": ["config.json", "feature_extractors.joblib", "svm.joblib"],
    "emotion_bert": ["config.json", "model.keras"],
    "emotion_bilstm": ["config.json", "model.keras"],
}


def missing_files(models_dir):
    result = []
    for name in NEEDED:
        for f in REQUIRED[name]:
            if not os.path.exists(os.path.join(models_dir, name, f)):
                result.append(name + "/" + f)
    return result


def search_folders(extra):
    home = os.path.expanduser("~")
    folders = []
    if extra:
        folders.append(extra)
    for sub in ["Downloads", "Documents", "Desktop",
                os.path.join("OneDrive", "Downloads"), os.path.join("OneDrive", "Documents"),
                os.path.join("OneDrive", "Desktop")]:
        folders.append(os.path.join(home, sub))
    result = []
    for f in folders:
        if os.path.isdir(f) and os.path.realpath(f) not in [os.path.realpath(x) for x in result]:
            result.append(f)
    return result


def model_name_inside(keras_path):
    """A .keras file is a zip with config.json; the model name is the run name (age_bert, ...)."""
    try:
        with zipfile.ZipFile(keras_path) as z:
            cfg = json.loads(z.read("config.json"))
        return cfg.get("config", {}).get("name", "")
    except Exception:
        return ""


def extract_from_zip(zip_path, models_dir):
    count = 0
    try:
        z = zipfile.ZipFile(zip_path)
    except Exception:
        print("   [!] cannot open " + os.path.basename(zip_path) + " (not finished downloading?)")
        return 0
    with z:
        for member in z.infolist():
            parts = member.filename.replace("\\", "/").split("/")
            if member.is_dir() or os.path.basename(parts[-1]).startswith("best.weights"):
                continue
            # find the model folder name inside the path, e.g. models/age_bert/preprocessor/...
            idx = -1
            for i, p in enumerate(parts[:-1]):
                if p in NEEDED:
                    idx = i
                    break
            if idx < 0 or ".." in parts:
                continue
            target = os.path.join(models_dir, *parts[idx:])
            os.makedirs(os.path.dirname(target), exist_ok=True)
            with z.open(member) as src, open(target, "wb") as dst:
                shutil.copyfileobj(src, dst, 1024 * 1024)
            count += 1
    return count


def main():
    models_dir = os.path.abspath(sys.argv[1])
    extra = sys.argv[2] if len(sys.argv) > 2 else ""
    os.makedirs(models_dir, exist_ok=True)

    if not missing_files(models_dir):
        print(" [OK] Saved models found in 4_Menna_Backend\\models")
        return 0

    folders = search_folders(extra)
    print(" [..] Looking for the downloaded models in: " + ", ".join(folders))

    # 1) zips from Drive
    for folder in folders:
        for f in sorted(os.listdir(folder)):
            if f.lower().startswith("models") and f.lower().endswith(".zip"):
                n = extract_from_zip(os.path.join(folder, f), models_dir)
                if n:
                    print("   " + f + ": " + str(n) + " files")

    # 2) big *.keras files that Drive sent alone (model-004.keras, model.keras, ...)
    for folder in folders:
        for f in sorted(os.listdir(folder)):
            if not f.lower().endswith(".keras"):
                continue
            path = os.path.join(folder, f)
            name = model_name_inside(path)
            if name not in NEEDED:
                if name:
                    print("   " + f + " = " + name + " (not used by the app, you can delete it)")
                continue
            target = os.path.join(models_dir, name, "model.keras")
            if os.path.exists(target):
                continue
            os.makedirs(os.path.dirname(target), exist_ok=True)
            print("   " + f + " = " + name + "  -> 4_Menna_Backend\\models\\" + name + "\\model.keras")
            shutil.move(path, target)

    still = missing_files(models_dir)
    if not still:
        print(" [OK] All saved models are in 4_Menna_Backend\\models")
        return 0
    if len(still) == sum(len(v) for v in REQUIRED.values()):
        print(" [!!] No models found. Download the folder  Age & Emotion Detection\\models  from Google Drive")
        print("      (right click > Download) - ALL the files it gives you (zips + .keras) - then run this again.")
        return 1
    print(" [i] Still missing: " + ", ".join(still))
    print("     That model is skipped; the app still works with the others. To add it, download the missing")
    print("     file(s) from Drive into Downloads or Documents and run this again.")
    # the backend needs at least one age and one emotion model
    has_age = any(os.path.exists(os.path.join(models_dir, n, "config.json")) for n in NEEDED if n.startswith("age"))
    has_emo = any(os.path.exists(os.path.join(models_dir, n, "config.json")) for n in NEEDED if n.startswith("emotion"))
    return 0 if (has_age and has_emo) else 1


if __name__ == "__main__":
    sys.exit(main())
