"""Build the Master Assassin's bomb: a vial of red powder that lies on the floor, many at once.

It matches the vials on the belt of shared/heroes/rogue_master_assassin.glb. One mesh and one
material without a transform, so the game can draw all of them as one InstancedMesh.

Usage (Blender, or plain python3 with the bpy package):
  blender --background --python tools/kaykit/models/build_assassin_bomb.py -- [--out <out.glb>]
"""

import argparse
import math
import os
import subprocess
import sys
import tempfile

import bpy

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
TOOLS = os.path.join(REPO_ROOT, "tools", "kaykit")
DEFAULT_OUT = os.path.join(REPO_ROOT, "public", "assets", "models", "shared", "weapons", "assassin_bomb.glb")
CHART = "shared/villagers/vale.glb"

sys.path.insert(0, TOOLS)
import kaykit_kit as kk

# Cells of the shared 16x16 color chart, as (row, column).
RED = (11, 9)
IRON = (9, 2)
FUSE = (5, 15)

SIDES = 6
LYING = (0, math.radians(90), 0)  # what is turned around Z comes to lie along X, on a flat side


def build(mat):
    parts = []

    def add(name, profile, cell, grad, sides=SIDES, ends=(True, True), split=65.0, **place):
        bm = kk.bm_lathe(profile, segs=sides, cap_bot=ends[0], cap_top=ends[1])
        kk.make_obj(name, bm, cell, None, mat, parts, {}, cols=16, rows=16,
                    rot=place.pop("rot", LYING), grad_range=grad, split_deg=split, **place)

    # The gradient starts far below the glass, so that only the brightest third of the red shows.
    add("Glass", [(0.032, -0.140), (0.060, -0.108), (0.060, 0.052)], RED, (-0.260, 0.052), ends=(True, False))
    add("Cap", [(0.067, 0.044), (0.067, 0.088)], IRON, (-0.058, 0.058), split=50.0)
    # Short and thick, and bent up, so that it is seen from above.
    add("Fuse", [(0.025, 0.0), (0.025, 0.068)], FUSE, (-0.060, 0.040), sides=4, ends=(False, True),
        loc=(0.080, 0, 0.004), rot=(0, math.radians(52), 0), split=50.0)
    return parts


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=DEFAULT_OUT, help="Output GLB path")
    args = ap.parse_args(argv)

    with tempfile.TemporaryDirectory() as tmp:
        chart, raw = os.path.join(tmp, "chart.png"), os.path.join(tmp, "raw.glb")
        subprocess.run(["node", os.path.join(TOOLS, "unpack-ref.mjs"), CHART, os.path.join(tmp, "chart.glb"), "--png", chart], check=True)

        kk.clear_scene()
        mat = kk.get_material("painted", chart)
        mat.use_backface_culling = True  # a closed shape: nobody sees its inside
        parts = build(mat)
        bpy.context.view_layer.update()
        corners = [o.matrix_world @ v.co for o in parts for v in o.data.vertices]
        middle = (min(c.x for c in corners) + max(c.x for c in corners)) / 2
        lowest = min(c.z for c in corners)
        for o in parts:
            o.location.x -= middle
            o.location.z -= lowest
        kk.join_and_export("AssassinBomb", parts, {}, None, raw)
        subprocess.run(["node", os.path.join(TOOLS, "pack-model.mjs"), raw, args.out, "--map-from", f"/assets/models/{CHART}"], check=True)


if __name__ == "__main__":
    main()
