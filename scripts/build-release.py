#!/usr/bin/env python3
"""Build a release zip of the Mo Time extension.

Usage: python3 scripts/build-release.py
Output: dist/mo-time-v<version>.zip, with a top-level mo-time/ folder that
contains manifest.json, ready to unzip and Load unpacked.
"""
import json
import os
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = os.path.join(ROOT, "extension")
DIST = os.path.join(ROOT, "dist")
SKIP_NAMES = {".DS_Store", "Thumbs.db"}
SKIP_DIRS = {"tests", "__pycache__", ".git"}


def main() -> int:
    manifest_path = os.path.join(EXT, "manifest.json")
    with open(manifest_path, encoding="utf8") as f:
        manifest = json.load(f)
    version = manifest["version"]
    os.makedirs(DIST, exist_ok=True)
    out = os.path.join(DIST, f"mo-time-v{version}.zip")

    files = []
    for folder, dirs, names in os.walk(EXT):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for name in sorted(names):
            if name in SKIP_NAMES:
                continue
            full = os.path.join(folder, name)
            rel = os.path.relpath(full, EXT)
            files.append((full, "mo-time/" + rel.replace(os.sep, "/")))

    # Check that every file the manifest points to is included.
    included = {arc.split("/", 1)[1] for _, arc in files}
    refs = set()
    for group in (manifest.get("icons", {}), manifest.get("action", {}).get("default_icon", {})):
        refs.update(group.values())
    if manifest.get("background", {}).get("service_worker"):
        refs.add(manifest["background"]["service_worker"])
    for cs in manifest.get("content_scripts", []):
        refs.update(cs.get("js", []))
        refs.update(cs.get("css", []))
    if manifest.get("action", {}).get("default_popup"):
        refs.add(manifest["action"]["default_popup"])
    if manifest.get("options_ui", {}).get("page"):
        refs.add(manifest["options_ui"]["page"])
    missing = sorted(r for r in refs if r not in included)
    if missing:
        print("Missing files referenced by manifest.json:", ", ".join(missing), file=sys.stderr)
        return 1

    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for full, arc in files:
            z.write(full, arc)

    with zipfile.ZipFile(out) as z:
        bad = z.testzip()
        count = len(z.namelist())
    if bad:
        print("Corrupt entry in zip:", bad, file=sys.stderr)
        return 1
    print(f"Built {os.path.relpath(out, ROOT)} ({count} files, version {version})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
