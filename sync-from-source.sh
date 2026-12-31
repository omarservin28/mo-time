#!/usr/bin/env bash
# Refresh the repo's extension/ and tests/ from the Mo Time source.
#
# Source choice:
#   1. If a ../export/mo-time-v2.1.3*.zip exists, the newest one is unzipped to a
#      temp folder and used (the folder that contains manifest.json).
#   2. Otherwise ../focus-extension is copied as it is.
# Override with: SRC=/path/to/extension-folder ./sync-from-source.sh
#            or: SRC_ZIP=/path/to/file.zip ./sync-from-source.sh
#
# After copying, the script applies the repo-only adjustments:
#   - drops the internal README.md and START-HERE.txt from extension/
#   - removes personal names from code comments
#   - points unit tests at ../extension instead of the parent folder
#   - replaces hard-coded lab paths in browser tests with relative paths
# It never edits the source folder and never pushes anything.
set -euo pipefail

REPO="$(cd "$(dirname "$0")" && pwd)"
LAB="$(cd "$REPO/.." && pwd)"
TMP=""
cleanup() { [ -n "$TMP" ] && rm -rf "$TMP"; }
trap cleanup EXIT

ZIP_FOUND=""
if [ -z "${SRC:-}" ] && [ -z "${SRC_ZIP:-}" ]; then
  ZIP_FOUND="$(ls -t "$LAB"/export/mo-time-v2.1.3*.zip 2>/dev/null | head -1 || true)"
fi

if [ -n "${SRC:-}" ]; then
  SRC_DIR="$SRC"; SRC_LABEL="SRC=$SRC"
elif [ -n "${SRC_ZIP:-}" ] || [ -n "$ZIP_FOUND" ]; then
  Z="${SRC_ZIP:-$ZIP_FOUND}"
  TMP="$(mktemp -d)"
  python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$Z" "$TMP"
  SRC_DIR="$(dirname "$(find "$TMP" -name manifest.json -not -path '*/__MACOSX/*' | head -1)")"
  SRC_LABEL="zip $(basename "$Z")"
else
  SRC_DIR="$LAB/focus-extension"; SRC_LABEL="folder focus-extension (no v2.1.3 zip found)"
fi

[ -f "$SRC_DIR/manifest.json" ] || { echo "No manifest.json in $SRC_DIR" >&2; exit 1; }
VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$SRC_DIR/manifest.json")"
echo "Source: $SRC_LABEL (version $VERSION)"

rm -rf "$REPO/extension" "$REPO/tests"
mkdir -p "$REPO/extension" "$REPO/tests"
for f in "$SRC_DIR"/* "$SRC_DIR"/.[!.]*; do
  [ -e "$f" ] || continue
  b="$(basename "$f")"
  case "$b" in tests|README.md|START-HERE.txt|.git) continue ;; esac
  cp -r "$f" "$REPO/extension/"
done
[ -d "$SRC_DIR/tests" ] && cp -r "$SRC_DIR/tests/." "$REPO/tests/"

python3 - "$REPO" "$SRC_LABEL" "$VERSION" <<'PY'
import json, os, re, sys, datetime
repo, label, version = sys.argv[1:4]
ext = os.path.join(repo, "extension")
tests = os.path.join(repo, "tests")

# 1. Personal names in comments (repo copy only). Names are built from pieces so
#    this script itself contains none.
owner = "".join(["O", "mar"])
subs = {
    "background.js": [("(cash = " + owner + ")", "(cash stack)")],
    "floater.js": [("(cash stack for " + owner + ")", "(cash stack)")],
}
for name, pairs in subs.items():
    p = os.path.join(ext, name)
    if not os.path.exists(p):
        continue
    s = open(p, encoding="utf8").read()
    for a, b in pairs:
        s = s.replace(a, b)
    open(p, "w", encoding="utf8").write(s)
# Any other mention of the owner's name in text files becomes "the user".
for folder in (ext, tests):
    for root, _, names in os.walk(folder):
        for n in names:
            if not n.endswith((".js", ".mjs", ".html", ".css", ".json", ".md", ".txt")):
                continue
            p = os.path.join(root, n)
            s = open(p, encoding="utf8").read()
            t = re.sub(r"\b" + owner + r"\b", "the user", s)
            if t != s:
                open(p, "w", encoding="utf8").write(t)

# 2. Unit tests live in tests/ next to extension/, so point them at ../extension.
for name in os.listdir(tests):
    if not name.endswith(".test.js"):
        continue
    p = os.path.join(tests, name)
    s = open(p, encoding="utf8").read()
    s = s.replace('require("../', 'require("../extension/')
    s = s.replace('path.join(__dirname, "..")', 'path.join(__dirname, "..", "extension")')
    s = s.replace('path.join(__dirname, "..", "manifest.json")', 'path.join(__dirname, "..", "extension", "manifest.json")')
    open(p, "w", encoding="utf8").write(s)

# 3. Browser tests: relative imports and output folders inside the repo (ignored by git).
for name in os.listdir(tests):
    if not name.endswith(".mjs"):
        continue
    p = os.path.join(tests, name)
    s = open(p, encoding="utf8").read()
    s = s.replace('"/workspace/rd-lab/focus-extension/tests/cdp.mjs"', '"./cdp.mjs"')
    s = s.replace('process.env.EXT_DIR || "/workspace/rd-lab/focus-extension"',
                  'process.env.EXT_DIR || new URL("../extension", import.meta.url).pathname')
    s = re.sub(r'"/workspace/rd-lab/(?:mo-time-v2|focus-extension-preview)[^"]*"',
               lambda m: 'new URL("./output/' + m.group(0).strip('"').rstrip("/").rsplit("/", 1)[-1] + ('/' if m.group(0).rstrip('"').endswith('/') else '') + '", import.meta.url).pathname',
               s)
    s = s.replace("/workspace/rd-lab/mo-time-v2/", "tests/output/")
    s = s.replace("/workspace/rd-lab/focus-extension-preview", "tests/output")
    open(p, "w", encoding="utf8").write(s)

info = {
    "source": label,
    "version": version,
    "synced_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
}
json.dump(info, open(os.path.join(repo, ".source-version.json"), "w"), indent=2)
print("Synced", info)
PY

NAMES="$(python3 -c 'print(chr(92)+"b(" + "|".join(["O"+"mar","J"+"arvis","A"+"stro","M"+"omo","M"+"use","Ch"+"eryl"]) + ")"+chr(92)+"b")')"
LEFT="$(grep -rniE "$NAMES|/workspace/rd-lab" "$REPO/extension" "$REPO/tests" || true)"
if [ -n "$LEFT" ]; then
  echo "Review these lines before committing:" >&2
  echo "$LEFT" >&2
fi
echo "Done. Run unit tests with: node --test tests/*.test.js"
