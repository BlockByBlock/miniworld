"""Renders 1:1 side-by-side Cycles comparisons (front, back, tight close-up) between a new GLB and an in-game KayKit model.

Usage:
  blender --background --python tools/kaykit/compare-render.py -- \\
    --model path/to/new.glb \\
    --ref shared/heroes/mage.glb \\
    [--ref-weapon shared/weapons/staff.glb] \\
    [--out dist/kaykit-check] \\
    [--samples 16]
"""

import argparse
import math
import os
import subprocess
import sys
import tempfile
import bpy
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
UNPACK_SCRIPT = os.path.join(REPO_ROOT, "tools", "kaykit", "unpack-ref.mjs")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True, help="Path to newly built GLB")
    ap.add_argument("--model-weapon", default=None, help="Optional standalone weapon GLB mounted on model's handslot.r")
    ap.add_argument("--ref", default="shared/heroes/mage.glb", help="Bundled KayKit reference GLB")
    ap.add_argument("--ref-weapon", default=None, help="Optional bundled KayKit weapon mounted on handslot.r")
    ap.add_argument("--out", default=os.path.join(REPO_ROOT, "dist", "kaykit-compare"), help="Output folder")
    ap.add_argument("--samples", type=int, default=16, help="Cycles CPU samples per render")
    ap.add_argument("--spacing", type=float, default=2.56, help="Center-to-center distance between models")
    return ap.parse_args(argv)


def setup_scene(res_x, res_y, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Standard'

    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.17, 0.19, 0.24, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    for name, rot, en, col, ang in (
        ("Key", (math.radians(52), math.radians(8), math.radians(-30)), 2.8, (1.0, 0.96, 0.90), 8),
        ("Fill", (math.radians(65), 0, math.radians(145)), 1.05, (0.76, 0.86, 1.0), 18),
        ("Rim", (math.radians(65), 0, math.radians(-155)), 0.75, (0.95, 0.92, 1.0), 12),
    ):
        ld = bpy.data.lights.new(name, type='SUN')
        ld.energy, ld.color, ld.angle = en, col, math.radians(ang)
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = rot
        scene.collection.objects.link(lo)

    bpy.ops.mesh.primitive_plane_add(size=50, location=(0, 0, 0))
    fl = bpy.context.active_object
    mat = bpy.data.materials.new("Floor")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.24, 0.26, 0.31, 1.0)
    mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
    fl.data.materials.append(mat)
    return scene


def import_at(glb_path, x=0.0, rz_deg=0.0, weapon_glb=None):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    added = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in added if o.parent is None]
    arm = next((o for o in added if o.type == 'ARMATURE'), None)

    holder = bpy.data.objects.new("Holder", None)
    bpy.context.scene.collection.objects.link(holder)
    for r in roots:
        r.parent = holder

    if weapon_glb and arm and "handslot.r" in arm.data.bones:
        b = arm.data.bones["handslot.r"]
        before_w = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=weapon_glb)
        for rw in [o for o in bpy.data.objects if o not in before_w and o.parent is None]:
            rw.parent = arm
            rw.parent_type = 'BONE'
            rw.parent_bone = "handslot.r"
            rw.matrix_parent_inverse = Matrix.Translation((0, -b.length, 0))

    holder.location = (x, 0.0, 0.0)
    holder.rotation_euler = (0.0, 0.0, math.radians(rz_deg))
    bpy.context.view_layer.update()

    zs = []
    for o in added:
        if o.type == 'MESH' and o.name != 'Icosphere':
            for v in o.data.vertices:
                zs.append((o.matrix_world @ v.co).z)
    return (min(zs), max(zs)) if zs else (0.0, 2.0)


def set_cam(scene, loc, target, lens=44):
    cd = bpy.data.cameras.new("Cam")
    cd.lens = lens
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam


def main():
    args = parse_args()
    os.makedirs(args.out, exist_ok=True)
    half = args.spacing * 0.5

    with tempfile.TemporaryDirectory() as tmp:
        ref_glb = os.path.join(tmp, "ref.glb")
        subprocess.run(["node", UNPACK_SCRIPT, args.ref, ref_glb], check=True)
        model_glb = os.path.join(tmp, "model.glb")
        subprocess.run(["node", UNPACK_SCRIPT, os.path.abspath(args.model), model_glb], check=True)
        wep_glb = None
        if args.ref_weapon:
            wep_glb = os.path.join(tmp, "ref_weapon.glb")
            subprocess.run(["node", UNPACK_SCRIPT, args.ref_weapon, wep_glb], check=True)
        model_wep_glb = None
        if args.model_weapon:
            model_wep_glb = os.path.join(tmp, "model_weapon.glb")
            subprocess.run(["node", UNPACK_SCRIPT, os.path.abspath(args.model_weapon), model_wep_glb], check=True)

        # 1. Front 1:1 comparison
        scene = setup_scene(1500, 900, args.samples)
        z0 = import_at(ref_glb, x=-half, rz_deg=-12, weapon_glb=wep_glb)
        z1 = import_at(model_glb, x=half, rz_deg=12, weapon_glb=model_wep_glb)
        h = max(z0[1], z1[1], 1.2)
        mid = h * 0.48
        dist = max(4.2, h * 2.35)
        set_cam(scene, (0.0, -dist, mid + h * 0.28), (0.0, 0.0, mid), lens=44)
        scene.render.filepath = os.path.join(args.out, "front.png")
        bpy.ops.render.render(write_still=True)

        # 2. Back / 3/4 comparison
        scene = setup_scene(1500, 860, max(12, args.samples - 2))
        import_at(ref_glb, x=-half, rz_deg=160, weapon_glb=wep_glb)
        import_at(model_glb, x=half, rz_deg=-160, weapon_glb=model_wep_glb)
        set_cam(scene, (0.0, -dist, mid + h * 0.32), (0.0, 0.0, mid), lens=44)
        scene.render.filepath = os.path.join(args.out, "back.png")
        bpy.ops.render.render(write_still=True)

        # 3. Tight upper-body & face close-up
        scene = setup_scene(1400, 820, args.samples)
        tight = min(half, 1.05)
        import_at(ref_glb, x=-tight, rz_deg=-6, weapon_glb=wep_glb)
        import_at(model_glb, x=tight, rz_deg=6, weapon_glb=model_wep_glb)
        focus_z = h * 0.58
        set_cam(scene, (0.0, -max(2.6, h * 1.58), focus_z + 0.30), (0.0, 0.0, focus_z), lens=50)
        scene.render.filepath = os.path.join(args.out, "closeup.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
