"""Build a KayKit-style Outlaw / Bandit hero character in Blender 4.x.

Uses tools/kaykit/kaykit_kit.py to lock 1:1 proportions, shading, single
vertical-gradient atlas finish (roughness=0.5, metallic=0.0), and the exact
23-bone Rig_Medium skeleton from the bundled KayKit characters.
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

import argparse
import tempfile

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
DEFAULT_OUT = os.path.join(REPO_ROOT, "dist", "models", "outlaw.glb")

sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "kaykit"))
import kaykit_kit as kk


def make_outlaw_palette():
    pal = dict(kk.KAYKIT_BASE_PALETTE)
    pal.update({
        (0, 3): ("#d8e1e8", "#6d7884"),  # Polished blade steel (crisp bevels)
        (0, 4): ("#66707a", "#2b3138"),  # Dark forged iron
        (0, 5): ("#6c3f26", "#30170c"),  # Rugged dark chestnut hair
        (0, 7): ("#6e3f2b", "#3a1d13"),  # Dark weathered leather straps/soles
        (1, 0): ("#f3ecdf", "#bbb19e"),  # Rugged cream linen shirt
        (1, 1): ("#505766", "#232833"),  # Weathered charcoal-slate vest & hat
        (1, 2): ("#423c47", "#1e1b24"),  # Dark bandit trousers
        (1, 3): ("#3b5a66", "#1a2e38"),  # Deep slate-teal lining
        (1, 5): ("#d48d44", "#7a4218"),  # Aged bronze studs & clasps
        (2, 0): ("#a8643c", "#542a16"),  # Leather-wrapped weapon grip
        (2, 1): ("#4a2818", "#1f0f08"),  # Dark stern brows
        (2, 4): ("#5f8048", "#2d4521"),  # Weathered olive flask
        (2, 5): ("#d83931", "#73161e"),  # Iconic crimson outlaw bandana & sash
        (2, 7): ("#f5ab3d", "#a85118"),  # Amber-gold hat plume feather
    })
    return pal


def bm_bandana_wrap():
    """Sculpted lower-face bandana mask wrapping cleanly around head with front V-bib."""
    bm = bmesh.new()
    u_segs = 18
    rings = []
    z_steps = [0.0, 0.30, 0.66, 1.0]

    def spow(v, e):
        return math.copysign(abs(v) ** e, v)

    for t in z_steps:
        ring = []
        for iu in range(u_segs):
            theta = 2.0 * math.pi * (iu / u_segs)
            ct = math.cos(theta)
            st = math.sin(theta)  # -1 at front (-Y), +1 at back (+Y)
            front = max(0.0, -st)
            back = max(0.0, st)

            # Smooth nose-bridge rise at front, tucked neatly beneath eyes & ears at sides
            z_top = 1.430 + 0.095 * (front ** 1.5) - 0.025 * (back ** 1.3)
            # Chunky triangular V-bib dipping over chest collar in front
            z_bot = 1.255 - 0.200 * (front ** 2.3) + 0.045 * (back ** 1.2)
            z = z_bot + (z_top - z_bot) * t

            # Gentle horizontal cloth fold fullness around mid-mask
            bulge = 0.028 + 0.020 * math.sin(t * math.pi)
            if t < 0.42 and front > 0.25:
                bib_pull = (1.0 - t / 0.42) * (front ** 1.8)
                rx = 0.452 * (1.0 - 0.14 * bib_pull)
                ry = 0.448 + 0.026 * bib_pull
            else:
                dz_head = max(-0.34, min(0.10, z - 1.585))
                head_scale = max(0.66, (1.0 - (dz_head / 0.368) ** 2) ** 0.34)
                rx = 0.445 * head_scale + bulge + 0.014 * front
                ry = 0.422 * head_scale + bulge + 0.028 * (front ** 1.8)

            x = rx * spow(ct, 0.78)
            y = -0.025 + ry * spow(st, 0.78)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for r in range(len(rings) - 1):
        for iu in range(u_segs):
            ni = (iu + 1) % u_segs
            bm.faces.new((rings[r][iu], rings[r][ni], rings[r + 1][ni], rings[r + 1][iu]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.030)
    return bm


def bm_hat_brim():
    """Chunky wide-brimmed outlaw slouch hat with rakish upward curl on the right side (-X)."""
    bm = bmesh.new()
    u_segs = 18
    rad_steps = [
        (0.36, 0.028),
        (0.50, 0.022),
        (0.76, 0.004),
        (0.82, -0.018),
        (0.76, -0.044),
        (0.50, -0.042),
        (0.36, -0.028),
    ]
    rings = []
    for r_base, z_off in rad_steps:
        ring = []
        edge_t = max(0.0, (r_base - 0.44) / 0.38)
        for iu in range(u_segs):
            a = 2.0 * math.pi * (iu / u_segs)
            ca, sa = math.cos(a), math.sin(a)
            x = r_base * 1.04 * ca
            y = r_base * 0.98 * sa
            front_dip = -0.082 * (sa * sa) * (edge_t ** 1.4)
            right_curl = 0.132 * max(0.0, -ca) ** 1.5 * (edge_t ** 1.5)
            left_lift = 0.048 * max(0.0, ca) ** 1.5 * (edge_t ** 1.5)
            z = z_off + front_dip + right_curl + left_lift
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for k in range(len(rings)):
        r0 = rings[k]
        r1 = rings[(k + 1) % len(rings)]
        for iu in range(u_segs):
            ni = (iu + 1) % u_segs
            bm.faces.new((r0[iu], r0[ni], r1[ni], r1[iu]))
    return bm


def bm_hat_crown():
    """Tapered outlaw hat crown with subtle pinched center crease at the top."""
    bm = bmesh.new()
    u_segs = 16
    profile = [
        (0.455, 0.430, 0.00, 0.00),
        (0.458, 0.434, 0.12, 0.00),
        (0.422, 0.402, 0.30, 0.00),
        (0.365, 0.355, 0.45, 0.018),
        (0.285, 0.290, 0.51, 0.042),
        (0.115, 0.145, 0.48, 0.078),
    ]
    rings = []
    for rx, ry, z, dent in profile:
        ring = []
        for iu in range(u_segs):
            a = 2.0 * math.pi * (iu / u_segs)
            ca, sa = math.cos(a), math.sin(a)
            crease = dent * (1.0 - ca * ca)
            pinch = 1.0 - 0.06 * max(0.0, -sa) * max(0.0, (z - 0.20) / 0.32)
            ring.append(bm.verts.new((rx * pinch * ca, ry * sa, z - crease)))
        rings.append(ring)

    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for iu in range(u_segs):
            ni = (iu + 1) % u_segs
            bm.faces.new((r0[iu], r0[ni], r1[ni], r1[iu]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return bm


def bm_vest_shell():
    """Open-front rugged leather outlaw vest tucking cleanly inside the belt at the waist."""
    bm = bmesh.new()
    # Waist tapers slightly inside belt (outer ry <= 0.355 vs belt outer ry = 0.400 -> zero back clipping!)
    z_rows = [
        (0.68, 0.362, 0.318, 22.0),
        (0.86, 0.388, 0.340, 26.0),
        (1.06, 0.415, 0.360, 31.0),
        (1.23, 0.392, 0.335, 35.0),
        (1.29, 0.312, 0.278, 38.0),
    ]
    u_steps = 14
    grid = []
    for z, rx, ry, half_gap_deg in z_rows:
        a_start = math.radians(-90.0 + half_gap_deg)
        a_end = math.radians(270.0 - half_gap_deg)
        row = []
        for i in range(u_steps + 1):
            t = i / u_steps
            a = a_start + (a_end - a_start) * t
            ca, sa = math.cos(a), math.sin(a)
            sx = math.copysign(abs(ca) ** 0.85, ca)
            sy = math.copysign(abs(sa) ** 0.85, sa)
            row.append(bm.verts.new((rx * sx, ry * sy, z)))
        grid.append(row)

    for r in range(len(grid) - 1):
        for i in range(u_steps):
            bm.faces.new((grid[r][i], grid[r][i + 1], grid[r + 1][i + 1], grid[r + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.036)
    return bm


def bm_coattails():
    """Chunky flared outlaw half-coat skirt tucked cleanly under the waist sash and belt."""
    bm = bmesh.new()
    z_rows = [
        (0.37, 0.432, 0.388, 42.0),
        (0.50, 0.402, 0.356, 36.0),
        (0.64, 0.368, 0.324, 30.0),
    ]
    u_steps = 12
    grid = []
    for z, rx, ry, half_gap_deg in z_rows:
        a_start = math.radians(-90.0 + half_gap_deg)
        a_end = math.radians(270.0 - half_gap_deg)
        row = []
        for i in range(u_steps + 1):
            t = i / u_steps
            a = a_start + (a_end - a_start) * t
            ca, sa = math.cos(a), math.sin(a)
            sx = math.copysign(abs(ca) ** 0.85, ca)
            sy = math.copysign(abs(sa) ** 0.85, sa)
            back_notch = 0.032 * max(0.0, sa) ** 6 if z < 0.42 else 0.0
            row.append(bm.verts.new((rx * sx, ry * sy, z + back_notch)))
        grid.append(row)

    for r in range(len(grid) - 1):
        for i in range(u_steps):
            bm.faces.new((grid[r][i], grid[r][i + 1], grid[r + 1][i + 1], grid[r + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.038)
    return bm


def bm_cutlass_blade():
    """Bold chunky KayKit curved cutlass blade facing the camera (X-Z plane, sweeping outward -X)."""
    bm = bmesh.new()
    # Spine along +X (inner side toward head), sharp curved cutting edge along -X (outer side)!
    # Thickness along Y so the broad dramatic curved silhouette reads 100% from front & back!
    # Stations: (z, x_spine, x_edge, half_thick_spine, half_thick_ridge, ridge_frac)
    stations = [
        (0.00,  0.072, -0.095, 0.028, 0.034, 0.42),
        (0.22,  0.074, -0.112, 0.028, 0.034, 0.42),
        (0.44,  0.064, -0.145, 0.027, 0.033, 0.40),
        (0.62,  0.042, -0.188, 0.025, 0.031, 0.38),
        # Subtle combat notch on cutting edge (iconic KayKit blade storytelling!)
        (0.69,  0.026, -0.152, 0.024, 0.029, 0.42),
        (0.75,  0.012, -0.212, 0.023, 0.028, 0.38),
        (0.88, -0.038, -0.224, 0.018, 0.022, 0.42),
        (0.98, -0.115, -0.205, 0.010, 0.012, 0.48),
    ]
    rings = []
    for z, xs, xe, ts, tr, frac in stations:
        xm = xs + (xe - xs) * frac
        ring = [
            bm.verts.new((xs, -ts * 0.72, z)),
            bm.verts.new((xs, +ts * 0.72, z)),
            bm.verts.new((xm, +tr, z)),
            bm.verts.new((xe, 0.0, z)),
            bm.verts.new((xm, -tr, z)),
        ]
        rings.append(ring)

    tip = bm.verts.new((-0.215, 0.0, 1.05))
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        n = len(r0)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    last = rings[-1]
    for i in range(len(last)):
        ni = (i + 1) % len(last)
        bm.faces.new((last[i], last[ni], tip))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bm_dagger_blade():
    """Bold chunky KayKit reverse-grip bandit dirk blade facing camera (X-Z plane, pointing -Z)."""
    bm = bmesh.new()
    # Broad diamond blade in X-Z plane so both bevel facets gleam in front & back views!
    stations = [
        ( 0.00, -0.072,  0.078, 0.030),
        (-0.14, -0.068,  0.088, 0.029),
        (-0.28, -0.052,  0.082, 0.024),
        (-0.41, -0.022,  0.058, 0.016),
    ]
    rings = []
    for z, x0, x1, ht in stations:
        xm = 0.5 * (x0 + x1)
        ring = [
            bm.verts.new((x0, 0.0, z)),
            bm.verts.new((xm, +ht, z)),
            bm.verts.new((x1, 0.0, z)),
            bm.verts.new((xm, -ht, z)),
        ]
        rings.append(ring)
    tip = bm.verts.new((0.028, 0.0, -0.54))
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(4):
            ni = (i + 1) % 4
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(rings[0])
    last = rings[-1]
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new((last[i], tip, last[ni]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def build_outlaw():
    kk.clear_scene()
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=DEFAULT_OUT, help="Output GLB path")
    ap.add_argument("--blend", default=None, help="Optional .blend output path")
    args = ap.parse_args(argv)
    out_glb = os.path.abspath(args.out)
    out_blend = os.path.abspath(args.blend) if args.blend else None
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    tmp_dir = tempfile.TemporaryDirectory()
    tex_path = os.path.join(tmp_dir.name, "outlaw_tex.png")

    kk.generate_gradient_atlas(tex_path, palette=make_outlaw_palette())
    mat = kk.get_material("outlaw", tex_path, roughness=0.5, metallic=0.0)
    arm = kk.load_rig_from_repo("chars/players/rogue.glb")

    parts, tags = [], {}
    kw = dict(mat=mat, parts=parts, tags=tags, cols=8, rows=4)

    # Swatch aliases
    SW_SKIN = (0, 0)
    SW_EYE = (0, 1)
    SW_STEEL = (0, 3)
    SW_IRON = (0, 4)
    SW_HAIR = (0, 5)
    SW_LEATHER = (0, 6)
    SW_DLEATHER = (0, 7)
    SW_SHIRT = (1, 0)
    SW_VEST = (1, 1)
    SW_TROUSER = (1, 2)
    SW_GOLD = (1, 4)
    SW_BRONZE = (1, 5)
    SW_GRIP = (2, 0)
    SW_BROW = (2, 1)
    SW_FLASK = (2, 4)
    SW_CRIMSON = (2, 5)
    SW_FEATHER = (2, 7)

    # ── 1. HEAD, STERN FACE & BANDANA MASK ──────────────────────────────────
    kk.add_kaykit_head(mat, parts, tags, sw_skin=SW_SKIN, sw_eye=SW_EYE, sw_brow=SW_BROW, expression="stern")
    for drop_name in ("Nose", "Mouth"):
        for o in list(parts):
            if o.name == drop_name:
                parts.remove(o)
                tags.pop(o.name, None)
                bpy.data.objects.remove(o, do_unlink=True)

    # Lower-face crimson bandit bandana mask + V-bib (clean smooth nose bridge, no awkward mustache ridge)
    kk.make_obj("BandanaMask", bm_bandana_wrap(), SW_CRIMSON, "head",
                grad_range=(1.05, 1.54), split_deg=52.0, **kw)

    # Back bandana knot + two chunky fluttering cloth tails
    kk.make_obj("BandanaKnot", kk.bm_superblock(0.095, 0.078, 0.072, u_segs=10, v_segs=6, exp_xy=0.80, exp_z=0.80),
                SW_CRIMSON, "head", loc=(0.0, 0.430, 1.385), grad_range=(1.30, 1.47), split_deg=None, **kw)
    for sx, side, dz_end, dx_end in ((1, "L", 1.07, 0.22), (-1, "R", 1.13, -0.18)):
        t_pts = [
            (sx * 0.03, 0.435, 1.38),
            (sx * 0.11, 0.495, 1.28),
            (dx_end * 0.85, 0.540, (1.28 + dz_end) * 0.5),
            (dx_end, 0.562, dz_end),
        ]
        kk.make_obj(f"BandanaTail_{side}",
                    kk.bm_sweep(t_pts, [(0.030, 0.024), (0.048, 0.022), (0.056, 0.020), (0.018, 0.014)],
                                segs=6, subdivs=1, ref_up=(0, 1, 0)),
                    SW_CRIMSON, "head", grad_range=(1.05, 1.42), split_deg=52.0, **kw)

    # ── 2. RUGGED HAIR UNDER HAT (ZERO BACK/SIDE SKIN GAPS) ─────────────────
    # Full smooth rear hair mass matching HeadSkull's squared superblock corners so zero skull peeks out
    kk.make_obj("HairBack", kk.bm_superblock(0.482, 0.340, 0.285, u_segs=14, v_segs=8, exp_xy=0.72, exp_z=0.74),
                SW_HAIR, "head", loc=(0.0, 0.135, 1.685), grad_range=(1.40, 1.94), split_deg=None, **kw)
    for sx, side in ((1, "L"), (-1, "R")):
        h_pts = [
            (sx * 0.33, -0.27, 1.81),
            (sx * 0.43, -0.13, 1.72),
            (sx * 0.45,  0.05, 1.63),
            (sx * 0.41,  0.22, 1.54),
        ]
        kk.make_obj(f"HairSide_{side}",
                    kk.bm_sweep(h_pts, [(0.072, 0.062), (0.088, 0.072), (0.086, 0.068), (0.058, 0.052)],
                                segs=8, subdivs=1),
                    SW_HAIR, "head", grad_range=(1.48, 1.88), split_deg=None, **kw)
    bang_pts = [(-0.28, -0.35, 1.84), (-0.08, -0.442, 1.82), (0.14, -0.432, 1.81), (0.31, -0.34, 1.82)]
    kk.make_obj("HairBang", kk.bm_sweep(bang_pts, [(0.055, 0.050), (0.068, 0.058), (0.062, 0.052), (0.045, 0.044)],
                                        segs=8, subdivs=1),
                SW_HAIR, "head", grad_range=(1.75, 1.90), split_deg=None, **kw)

    # ── 3. WIDE-BRIMMED OUTLAW SLOUCH HAT ───────────────────────────────────
    hat_loc = (0.0, -0.015, 1.865)
    hat_rot = (math.radians(-6.0), math.radians(-5.5), math.radians(3.0))
    hat_mat = Matrix.Translation(hat_loc) @ Euler(hat_rot, 'XYZ').to_matrix().to_4x4()

    kk.make_obj("HatBrim", bm_hat_brim(), SW_VEST, "head",
                loc=hat_loc, rot=hat_rot, grad_range=(1.76, 2.02), split_deg=54.0, **kw)
    kk.make_obj("HatCrown", bm_hat_crown(), SW_VEST, "head",
                loc=hat_loc, rot=hat_rot, grad_range=(1.85, 2.40), split_deg=54.0, **kw)

    band_bm = kk.bm_lathe([(0.466, 0.015), (0.486, 0.032), (0.474, 0.165), (0.448, 0.178)],
                          segs=16, scale_x=1.00, scale_y=0.95)
    kk.make_obj("HatBand", band_bm, SW_CRIMSON, "head",
                loc=hat_loc, rot=hat_rot, grad_range=(1.86, 2.08), split_deg=48.0, **kw)

    hb = bmesh.new()
    for off, dim in (
        ((0, 0, 0.052), (0.145, 0.044, 0.034)), ((0, 0, -0.052), (0.145, 0.044, 0.034)),
        ((-0.056, 0, 0), (0.034, 0.044, 0.135)), ((0.056, 0, 0), (0.034, 0.044, 0.135)),
    ):
        bmesh.ops.create_cube(hb, size=1.0, matrix=Matrix.Translation(off) @ Matrix.Diagonal((*dim, 1.0)))
    bmesh.ops.bevel(hb, geom=list(hb.edges), offset=0.006, segments=1, affect='EDGES', clamp_overlap=True)
    buck_local = Matrix.Translation((0.23, -0.395, 0.098)) @ Euler((0, 0, math.radians(28)), 'XYZ').to_matrix().to_4x4()
    bmesh.ops.transform(hb, matrix=hat_mat @ buck_local, verts=hb.verts)
    kk.make_obj("HatBuckle", hb, SW_GOLD, "head", grad_range=(1.88, 2.08), split_deg=40.0, **kw)

    f_pts = [
        (0.42, -0.08, 0.10),
        (0.51, -0.04, 0.25),
        (0.58,  0.04, 0.43),
        (0.60,  0.16, 0.59),
        (0.56,  0.29, 0.69),
    ]
    f_bm = kk.bm_sweep(f_pts, [(0.022, 0.030), (0.032, 0.068), (0.034, 0.085), (0.026, 0.062), (0.012, 0.024)],
                       segs=6, subdivs=1, ref_up=(1, 0, 0))
    bmesh.ops.transform(f_bm, matrix=hat_mat, verts=f_bm.verts)
    kk.make_obj("HatFeather", f_bm, SW_FEATHER, "head", grad_range=(1.95, 2.60), split_deg=54.0, **kw)

    # ── 4. TORSO: CREAM LINEN SHIRT, LEATHER VEST, COATTAILS & BANDOLIER ───
    shirt_prof = [
        (0.28, 0.46),
        (0.352, 0.56),
        (0.352, 0.72),
        (0.372, 0.96),
        (0.388, 1.15),
        (0.328, 1.26),
        (0.200, 1.30),
    ]
    kk.make_obj("ShirtTorso", kk.bm_lathe(shirt_prof, segs=14, scale_x=1.00, scale_y=0.88),
                SW_SHIRT, "spine", grad_range=(0.48, 1.30), split_deg=54.0, **kw)

    kk.make_obj("ShirtCollar", kk.bm_lathe([(0.23, 1.21), (0.28, 1.24), (0.27, 1.30), (0.21, 1.31)],
                                           segs=14, scale_x=1.02, scale_y=0.95),
                SW_SHIRT, "chest", grad_range=(1.20, 1.31), split_deg=50.0, **kw)

    kk.make_obj("OutlawVest", bm_vest_shell(), SW_VEST, "chest",
                grad_range=(0.68, 1.30), split_deg=50.0, **kw)

    for sx, side in ((1, "L"), (-1, "R")):
        lap_pts = [
            (sx * 0.155, -0.340, 0.70),
            (sx * 0.185, -0.352, 0.89),
            (sx * 0.220, -0.348, 1.08),
            (sx * 0.235, -0.280, 1.24),
        ]
        kk.make_obj(f"VestLapel_{side}",
                    kk.bm_sweep(lap_pts, [(0.028, 0.032)] * 4, segs=6, subdivs=1),
                    SW_DLEATHER, "chest", grad_range=(0.68, 1.26), split_deg=44.0, **kw)
        for bi, bz in enumerate((0.83, 0.99)):
            kk.make_obj(f"VestStud_{side}_{bi}",
                        kk.bm_superblock(0.028, 0.022, 0.028, u_segs=6, v_segs=4),
                        SW_BRONZE, "chest", loc=(sx * (0.186 + bi * 0.022), -0.372, bz),
                        solid_v=0.75, split_deg=None, **kw)

    kk.make_obj("CoatTails", bm_coattails(), SW_VEST, "hips",
                grad_range=(0.36, 0.65), split_deg=50.0, **kw)

    # Asymmetric leather shoulder guards
    kk.make_obj("ShoulderPad_L",
                kk.bm_superblock(0.165, 0.205, 0.125, u_segs=12, v_segs=6, exp_xy=0.76, exp_z=0.78),
                SW_DLEATHER, "upperarm.l", loc=(0.355, 0.0, 1.215), rot=(0.0, math.radians(16), 0.0),
                grad_range=(1.08, 1.34), split_deg=50.0, **kw)
    kk.make_obj("ShoulderTrim_L",
                kk.bm_superblock(0.145, 0.192, 0.052, u_segs=10, v_segs=5, exp_xy=0.76, exp_z=0.74),
                SW_LEATHER, "upperarm.l", loc=(0.395, 0.0, 1.135), rot=(0.0, math.radians(22), 0.0),
                grad_range=(1.06, 1.20), split_deg=46.0, **kw)
    for ry in (-0.08, 0.08):
        kk.make_obj(f"ShoulderStud_L_{int((ry+1)*10)}",
                    kk.bm_superblock(0.026, 0.026, 0.022, u_segs=6, v_segs=4),
                    SW_GOLD, "upperarm.l", loc=(0.415, ry, 1.292), solid_v=0.75, split_deg=None, **kw)

    kk.make_obj("ShoulderCap_R",
                kk.bm_superblock(0.145, 0.185, 0.095, u_segs=12, v_segs=6, exp_xy=0.78, exp_z=0.80),
                SW_DLEATHER, "upperarm.r", loc=(-0.345, 0.0, 1.205), rot=(0.0, math.radians(-14), 0.0),
                grad_range=(1.10, 1.30), split_deg=50.0, **kw)

    # Crossed leather bandolier strap (front + back) with clean chest buckle & bronze studs
    band_f = [
        (0.28, -0.24, 1.24),
        (0.13, -0.372, 1.07),
        (-0.05, -0.398, 0.90),
        (-0.25, -0.372, 0.74),
        (-0.37, -0.24, 0.70),
    ]
    band_b = [
        (0.28, 0.24, 1.24),
        (0.13, 0.365, 1.07),
        (-0.06, 0.388, 0.90),
        (-0.26, 0.352, 0.74),
        (-0.37, 0.20, 0.70),
    ]
    kk.make_obj("BandolierFront", kk.bm_sweep(band_f, [(0.022, 0.056)] * len(band_f), segs=4, subdivs=1),
                SW_DLEATHER, "chest", grad_range=(0.68, 1.26), split_deg=44.0, **kw)
    kk.make_obj("BandolierBack", kk.bm_sweep(band_b, [(0.022, 0.056)] * len(band_b), segs=4, subdivs=1),
                SW_DLEATHER, "chest", grad_range=(0.68, 1.26), split_deg=44.0, **kw)
    band_top = [(0.28, -0.24, 1.24), (0.29, 0.0, 1.292), (0.28, 0.24, 1.24)]
    kk.make_obj("BandolierTop", kk.bm_sweep(band_top, [(0.022, 0.056)] * 3, segs=4, subdivs=1),
                SW_DLEATHER, "chest", grad_range=(1.22, 1.32), split_deg=44.0, **kw)
    # Chunky brass bandolier buckle resting cleanly in front of strap
    kk.make_obj("BandolierBuckle", kk.bm_box(0.092, 0.044, 0.092, bevel=0.010),
                SW_GOLD, "chest", loc=(0.05, -0.405, 0.985), rot=(0, math.radians(-40), 0),
                grad_range=(0.93, 1.05), split_deg=40.0, **kw)
    # Two chunky leather bandolier pouch-loops with gold studs along lower strap
    for pi, (px, py, pz) in enumerate(((-0.11, -0.412, 0.855), (-0.21, -0.398, 0.785))):
        kk.make_obj(f"BandolierPouch_{pi}", kk.bm_box(0.068, 0.050, 0.072, bevel=0.010),
                    SW_LEATHER, "chest", loc=(px, py, pz), rot=(0, math.radians(-40), 0),
                    grad_range=(0.74, 0.92), split_deg=44.0, **kw)

    # ── 5. BELT, CRIMSON WAIST SASH, POUCHES & LOOT CANTEEN ────────────────
    # Belt sized to wrap cleanly OUTSIDE vest bottom & sash top (zero back z-fighting!)
    kk.make_obj("Belt", kk.bm_lathe([(0.382, 0.630), (0.438, 0.642), (0.438, 0.758), (0.382, 0.772)],
                                    segs=16, scale_x=1.01, scale_y=0.91),
                SW_LEATHER, "hips", grad_range=(0.63, 0.77), split_deg=48.0, **kw)
    bk = bmesh.new()
    for off, dim in (
        ((0, 0, 0.068), (0.195, 0.055, 0.044)), ((0, 0, -0.068), (0.195, 0.055, 0.044)),
        ((-0.076, 0, 0), (0.044, 0.055, 0.180)), ((0.076, 0, 0), (0.044, 0.055, 0.180)),
        ((-0.020, -0.008, 0), (0.095, 0.036, 0.030)),
    ):
        bmesh.ops.create_cube(bk, size=1.0, matrix=Matrix.Translation(off) @ Matrix.Diagonal((*dim, 1.0)))
    bmesh.ops.bevel(bk, geom=list(bk.edges), offset=0.008, segments=1, affect='EDGES', clamp_overlap=True)
    kk.make_obj("BeltBuckle", bk, SW_GOLD, "hips", loc=(0, -0.404, 0.702), split_deg=40.0, **kw)

    # Crimson waist sash peeking cleanly beneath leather belt + draped left-hip sash tail
    kk.make_obj("WaistSash", kk.bm_lathe([(0.380, 0.548), (0.430, 0.568), (0.430, 0.634), (0.382, 0.645)],
                                         segs=16, scale_x=1.01, scale_y=0.91),
                SW_CRIMSON, "hips", grad_range=(0.54, 0.65), split_deg=50.0, **kw)
    sash_pts = [
        (0.41, -0.14, 0.60),
        (0.47, -0.16, 0.49),
        (0.50, -0.15, 0.37),
        (0.48, -0.13, 0.27),
    ]
    kk.make_obj("WaistSashTail",
                kk.bm_sweep(sash_pts, [(0.028, 0.068), (0.032, 0.078), (0.030, 0.084), (0.018, 0.048)],
                            segs=6, subdivs=1, ref_up=(1, 0, 0)),
                SW_CRIMSON, "hips", grad_range=(0.26, 0.62), split_deg=50.0, **kw)

    # Front-right hip leather pouch (clear of bandolier!)
    kk.make_obj("HipPouch_R", kk.bm_box(0.145, 0.110, 0.170, bevel=0.018),
                SW_LEATHER, "hips", loc=(-0.445, -0.140, 0.625), rot=(0, 0, math.radians(-18)),
                grad_range=(0.52, 0.72), split_deg=44.0, **kw)
    kk.make_obj("HipPouchFlap_R", kk.bm_box(0.152, 0.118, 0.072, bevel=0.014),
                SW_DLEATHER, "hips", loc=(-0.448, -0.144, 0.684), rot=(0, 0, math.radians(-18)),
                grad_range=(0.64, 0.73), split_deg=44.0, **kw)
    kk.make_obj("HipPouchClasp_R", kk.bm_box(0.036, 0.036, 0.036, bevel=0.005),
                SW_GOLD, "hips", loc=(-0.498, -0.176, 0.652), rot=(0, 0, math.radians(-18)),
                solid_v=0.75, split_deg=40.0, **kw)

    # Back-left chunky bandit loot satchel / coin sack
    kk.make_obj("BackSatchel", kk.bm_box(0.220, 0.132, 0.200, bevel=0.024),
                SW_LEATHER, "hips", loc=(0.255, 0.398, 0.625), rot=(math.radians(8), 0, math.radians(-24)),
                grad_range=(0.50, 0.74), split_deg=44.0, **kw)
    kk.make_obj("BackSatchelFlap", kk.bm_box(0.228, 0.140, 0.080, bevel=0.016),
                SW_DLEATHER, "hips", loc=(0.262, 0.405, 0.695), rot=(math.radians(8), 0, math.radians(-24)),
                grad_range=(0.64, 0.75), split_deg=44.0, **kw)
    kk.make_obj("BackSatchelClasp", kk.bm_box(0.044, 0.040, 0.044, bevel=0.006),
                SW_GOLD, "hips", loc=(0.290, 0.465, 0.656), rot=(math.radians(8), 0, math.radians(-24)),
                solid_v=0.75, split_deg=40.0, **kw)

    # Back-right rugged outlaw canteen / flask with leather band & cork stopper
    kk.make_obj("BackFlask", kk.bm_superblock(0.105, 0.072, 0.115, u_segs=10, v_segs=6, exp_xy=0.80, exp_z=0.80),
                SW_FLASK, "hips", loc=(-0.235, 0.408, 0.638), rot=(math.radians(10), 0, math.radians(22)),
                grad_range=(0.52, 0.76), split_deg=None, **kw)
    kk.make_obj("BackFlaskNeck", kk.bm_cyl(0.032, 0.038, 0.062, segs=8),
                SW_GRIP, "hips", loc=(-0.235, 0.418, 0.760), rot=(math.radians(10), 0, math.radians(22)),
                grad_range=(0.72, 0.80), split_deg=48.0, **kw)

    # ── 6. ARMS, BRACERS & HANDS ────────────────────────────────────────────
    kk.add_kaykit_arms(mat, parts, tags, sw_sleeve=SW_SHIRT, sw_cuff=SW_LEATHER, sw_skin=SW_SKIN, sw_cuff_rim=SW_DLEATHER)
    for sx, s in ((1, "l"), (-1, "r")):
        br = kk.bm_cyl(0.140, 0.132, 0.130, segs=12)
        bmesh.ops.rotate(br, cent=(0, 0, 0), matrix=Euler((0, sx * math.pi * 0.5, 0), 'XYZ').to_matrix(), verts=br.verts)
        kk.make_obj(f"Bracer_{s}", br, SW_DLEATHER, f"lowerarm.{s}",
                    loc=(sx * 0.655, 0.0, 1.107), grad_range=(0.96, 1.25), split_deg=48.0, **kw)
        kk.make_obj(f"BracerStud_{s}", kk.bm_superblock(0.026, 0.024, 0.026, u_segs=6, v_segs=4),
                    SW_GOLD, f"wrist.{s}", loc=(sx * 0.745, -0.145, 1.107), solid_v=0.75, split_deg=None, **kw)

    # ── 7. TROUSERS & CHUNKY CUFFED OUTLAW BOOTS ────────────────────────────
    kk.add_kaykit_boots(mat, parts, tags, sw_trouser=SW_TROUSER, sw_boot=SW_LEATHER, sw_sole=SW_DLEATHER)
    for sx, s in ((1, "l"), (-1, "r")):
        kk.make_obj(f"BootStrap_{s}", kk.bm_cyl(0.136, 0.142, 0.036, segs=12, center=(sx * 0.171, -0.005, 0.245)),
                    SW_DLEATHER, f"lowerleg.{s}", grad_range=(0.22, 0.27), split_deg=46.0, **kw)
        kk.make_obj(f"BootBuckle_{s}", kk.bm_box(0.036, 0.056, 0.050, bevel=0.005),
                    SW_GOLD, f"lowerleg.{s}", loc=(sx * 0.312, -0.015, 0.245), solid_v=0.75, split_deg=40.0, **kw)

    # ── 8. RIGHT-HAND WEAPON: BOLD CURVED BANDIT CUTLASS (handslot.r) ──────
    # Broad curved blade in X-Z plane (rotated ~14 deg yaw for 3/4 gleam) so full silhouette reads front & back!
    hx, hy, hz = (-0.883, -0.010, 1.075)
    w_rot = (0.0, 0.0, math.radians(-14.0))
    w_mat = Matrix.Translation((hx, hy, hz)) @ Euler(w_rot, 'XYZ').to_matrix().to_4x4()

    kk.make_obj("CutlassGrip", kk.bm_cyl(0.044, 0.048, 0.26, segs=10),
                SW_GRIP, "handslot.r", loc=(hx, hy, hz), rot=w_rot, grad_range=(0.94, 1.21), split_deg=50.0, **kw)
    kk.make_obj("CutlassPommel", kk.bm_superblock(0.068, 0.068, 0.056, u_segs=10, v_segs=6, exp_xy=0.78, exp_z=0.78),
                SW_GOLD, "handslot.r", loc=(hx, hy, hz - 0.155), rot=w_rot, grad_range=(0.86, 0.98), split_deg=46.0, **kw)
    kk.make_obj("CutlassGuard", kk.bm_box(0.275, 0.118, 0.068, bevel=0.014),
                SW_GOLD, "handslot.r", loc=(hx, hy, hz + 0.148), rot=w_rot, grad_range=(1.18, 1.27), split_deg=42.0, **kw)

    # Iconic sweeping brass cutlass knuckle-bow wrapping outside (-X) of the fist!
    bow_local = [
        (-0.115, 0.0,  0.145),
        (-0.205, 0.0,  0.075),
        (-0.215, 0.0, -0.035),
        (-0.155, 0.0, -0.135),
        (-0.045, 0.0, -0.158),
    ]
    bow_bm = kk.bm_sweep(bow_local, [(0.026, 0.028)] * len(bow_local), segs=6, subdivs=1, ref_up=(0, 1, 0))
    bmesh.ops.transform(bow_bm, matrix=w_mat, verts=bow_bm.verts)
    kk.make_obj("CutlassKnuckleBow", bow_bm, SW_GOLD, "handslot.r", grad_range=(0.90, 1.24), split_deg=44.0, **kw)

    # Bold curved scimitar/cutlass blade rising up and sweeping outward (-X)
    blade_bm = bm_cutlass_blade()
    bmesh.ops.transform(blade_bm, matrix=Matrix.Translation((0, 0, 0.172)), verts=blade_bm.verts)
    bmesh.ops.transform(blade_bm, matrix=w_mat, verts=blade_bm.verts)
    kk.make_obj("CutlassBlade", blade_bm, SW_STEEL, "handslot.r", grad_range=(1.22, 2.30), split_deg=22.0, **kw)

    bolster_bm = kk.bm_box(0.165, 0.076, 0.095, bevel=0.010, center=(-0.012, 0.0, 0.210))
    bmesh.ops.transform(bolster_bm, matrix=w_mat, verts=bolster_bm.verts)
    kk.make_obj("CutlassBolster", bolster_bm, SW_IRON, "handslot.r", grad_range=(1.22, 1.35), split_deg=42.0, **kw)

    # ── 9. LEFT-HAND WEAPON: BOLD REVERSE-GRIP BANDIT DAGGER (handslot.l) ──
    lx, ly, lz = (0.883, -0.010, 1.080)
    d_rot = (0.0, 0.0, math.radians(14.0))
    d_mat = Matrix.Translation((lx, ly, lz)) @ Euler(d_rot, 'XYZ').to_matrix().to_4x4()

    kk.make_obj("DaggerGrip", kk.bm_cyl(0.044, 0.040, 0.22, segs=10),
                SW_GRIP, "handslot.l", loc=(lx, ly, lz), rot=d_rot, grad_range=(0.96, 1.20), split_deg=50.0, **kw)
    kk.make_obj("DaggerPommel", kk.bm_superblock(0.060, 0.060, 0.050, u_segs=8, v_segs=5, exp_xy=0.78, exp_z=0.78),
                SW_BRONZE, "handslot.l", loc=(lx, ly, lz + 0.132), rot=d_rot, grad_range=(1.16, 1.26), split_deg=46.0, **kw)
    kk.make_obj("DaggerGuard", kk.bm_box(0.245, 0.096, 0.056, bevel=0.012),
                SW_GOLD, "handslot.l", loc=(lx, ly, lz - 0.125), rot=d_rot, grad_range=(0.92, 1.00), split_deg=42.0, **kw)

    db_bm = bm_dagger_blade()
    bmesh.ops.transform(db_bm, matrix=Matrix.Translation((0, 0, -0.148)), verts=db_bm.verts)
    bmesh.ops.transform(db_bm, matrix=d_mat, verts=db_bm.verts)
    kk.make_obj("DaggerBlade", db_bm, SW_STEEL, "handslot.l", grad_range=(0.40, 0.96), flip=True, split_deg=40.0, **kw)

    # Print per-part tri breakdown before join
    total_est = 0
    for o in parts:
        t = sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
        total_est += t
    print(f"PRE-JOIN PARTS={len(parts)} TOTAL_TRIS={total_est}")

    # ── 10. JOIN & EXPORT ───────────────────────────────────────────────────
    kk.join_and_export("Outlaw", parts, tags, arm, out_glb, out_blend)
    tmp_dir.cleanup()


if __name__ == "__main__":
    build_outlaw()
