"""Extract the existing trusted inference archive and verify its selection record."""
import argparse, zipfile, hashlib, json, shutil, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parent
def main():
    p = argparse.ArgumentParser()
    p.add_argument("archive", nargs="?", default=str(ROOT/"whiteboard_inference_export.zip"))
    args = p.parse_args()
    dest = ROOT/"models"
    if dest.exists():
        raise SystemExit("models/ already exists. Keep it or rename it before extracting again.")
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        stage = Path(tmp)/"models"
        stage.mkdir()
        with zipfile.ZipFile(args.archive) as z:
            for member in z.infolist():
                if not (stage/member.filename).resolve().is_relative_to(stage.resolve()):
                    raise ValueError("Unsafe archive path")
            z.extractall(stage)
        selection = json.loads((stage/"selection_lock.json").read_text())
        for key in selection["winners"].values():
            f = stage/"weights"/f"{key}_v3_best.pt"
            with f.open("rb") as src:
                digest = hashlib.file_digest(src, "sha256").hexdigest()
            if digest != selection["all_candidate_sha"][key]:
                raise ValueError(f"Hash mismatch: {key}")
            print("VERIFIED", key)
        shutil.move(str(stage), str(dest))
    print("Models ready:", dest)
if __name__ == "__main__":
    main()
