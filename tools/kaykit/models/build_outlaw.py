"""Build the KayKit-style Outlaw / Bandit model via the modular character assembler.

Thin convenience wrapper around tools/kaykit/assemble.py and
tools/kaykit/recipes/outlaw.json so both direct invocation and declarative
recipe workflows produce the exact same model with zero duplicated geometry.
"""

import argparse
import json
import os
import sys

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
DEFAULT_OUT = os.path.join(REPO_ROOT, "dist", "models", "outlaw.glb")
RECIPE_PATH = os.path.join(REPO_ROOT, "tools", "kaykit", "recipes", "outlaw.json")

sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "kaykit"))
from assemble import assemble_character


def build_outlaw():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=DEFAULT_OUT, help="Output GLB path")
    ap.add_argument("--blend", default=None, help="Optional editable .blend output path")
    ap.add_argument("--manifest", default=None, help="Optional build manifest JSON path")
    args = ap.parse_args(argv)

    with open(RECIPE_PATH, "r", encoding="utf-8") as fh:
        recipe = json.load(fh)
    assemble_character(recipe, args.out, out_blend=args.blend, manifest_path=args.manifest)


if __name__ == "__main__":
    build_outlaw()
