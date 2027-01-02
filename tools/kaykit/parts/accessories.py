"""Swappable KayKit-style shoulders, belts, sashes, bandoliers, hip gear, and back packs/capes.

Every waist, hip, chest-strap, and back item reads ctx.clearance so it fits
cleanly outside whatever torso outfit (tunic, vest, robe, cuirass) is worn.
"""

import math
import kaykit_kit as kk
from . import register_part

try:
    import bmesh
    from mathutils import Matrix
except ImportError:
    bmesh = None
    Matrix = None


# ── SHOULDERS ───────────────────────────────────────────────────────────────
@register_part("shoulders", "asymmetric_leather", layer=3,
               description="Outlaw-style layered leather left pauldron with studs and lighter right shoulder cap")
def build_asymmetric_leather(ctx, opts):
    pad_col = opts.get("color", "leather_dark")
    trim_col = opts.get("trim_color", "leather")
    stud_col = opts.get("stud_color", "gold")
    sx_off = (ctx.body_scale["shoulder_x"] - 1.0) * 0.35

    ctx.add("ShoulderPad_L", kk.bm_superblock(0.165, 0.205, 0.125, u_segs=12, v_segs=6, exp_xy=0.76, exp_z=0.78),
            pad_col, "upperarm.l", loc=(0.355 + sx_off, 0.0, 1.215), rot=(0.0, math.radians(16), 0.0),
            grad_range=(1.08, 1.34), split_deg=50.0)
    ctx.add("ShoulderTrim_L", kk.bm_superblock(0.145, 0.192, 0.052, u_segs=10, v_segs=5, exp_xy=0.76, exp_z=0.74),
            trim_col, "upperarm.l", loc=(0.395 + sx_off, 0.0, 1.135), rot=(0.0, math.radians(22), 0.0),
            grad_range=(1.06, 1.20), split_deg=46.0)
    for ry in (-0.08, 0.08):
        ctx.add(f"ShoulderStud_L_{int((ry + 1) * 10)}", kk.bm_superblock(0.026, 0.026, 0.022, u_segs=6, v_segs=4),
                stud_col, "upperarm.l", loc=(0.415 + sx_off, ry, 1.292), solid_v=0.75, split_deg=None)

    ctx.add("ShoulderCap_R", kk.bm_superblock(0.145, 0.185, 0.095, u_segs=12, v_segs=6, exp_xy=0.78, exp_z=0.80),
            pad_col, "upperarm.r", loc=(-0.345 - sx_off, 0.0, 1.205), rot=(0.0, math.radians(-14), 0.0),
            grad_range=(1.10, 1.30), split_deg=50.0)


@register_part("shoulders", "knight_pauldrons", layer=3,
               description="Symmetric KayKit Knight layered steel pauldrons with gilded trim rims")
def build_knight_pauldrons(ctx, opts):
    metal_col = opts.get("color", "steel")
    trim_col = opts.get("trim_color", "gold")
    sx_off = (ctx.body_scale["shoulder_x"] - 1.0) * 0.35

    for sx, side, bone in ((1, "L", "upperarm.l"), (-1, "R", "upperarm.r")):
        ctx.add(f"Pauldron_{side}", kk.bm_superblock(0.185, 0.220, 0.145, u_segs=12, v_segs=7, exp_xy=0.74, exp_z=0.76),
                metal_col, bone, loc=(sx * (0.375 + sx_off), 0.0, 1.225), rot=(0.0, sx * math.radians(18), 0.0),
                grad_range=(1.08, 1.38), split_deg=44.0)
        ctx.add(f"PauldronRim_{side}", kk.bm_superblock(0.165, 0.210, 0.056, u_segs=12, v_segs=5, exp_xy=0.74, exp_z=0.72),
                trim_col, bone, loc=(sx * (0.415 + sx_off), 0.0, 1.132), rot=(0.0, sx * math.radians(24), 0.0),
                grad_range=(1.05, 1.20), split_deg=42.0)


@register_part("shoulders", "mantle", layer=3,
               description="Draped KayKit Mage/Herbalist cloth shoulder mantle with gold clasp")
def build_mantle(ctx, opts):
    col = opts.get("color", "accent")
    trim_col = opts.get("trim_color", "gold")
    tx, ty = ctx.body_scale["torso_x"], ctx.body_scale["torso_y"]

    prof = [(0.455, 1.06), (0.478, 1.10), (0.440, 1.22), (0.340, 1.28), (0.240, 1.30)]
    ctx.add("ShoulderMantle", kk.bm_lathe(prof, segs=18, scale_x=tx, scale_y=0.92 * ty),
            col, "chest", grad_range=(1.06, 1.30), split_deg=52.0)
    ctx.add("MantleClasp", kk.bm_superblock(0.068, 0.042, 0.068, u_segs=10, v_segs=6, exp_xy=0.65, exp_z=0.65),
            trim_col, "chest", loc=(0.0, -0.435 * ty, 1.185), grad_range=(1.11, 1.26), split_deg=40.0)


# ── WAIST (MULTI-SLOT: BELT, SASH, BANDOLIER) ───────────────────────────────
@register_part("waist", "belt_buckle", layer=3,
               description="Chunky KayKit leather belt and rectangular frame buckle (auto-clears torso outerwear)")
def build_belt_buckle(ctx, opts):
    belt_col = opts.get("color", "leather")
    buckle_col = opts.get("buckle_color", "gold")
    dr = ctx.clearance["waist_r"]
    tx, ty = ctx.body_scale["torso_x"], ctx.body_scale["torso_y"]

    r_in = 0.348 + dr
    r_out = 0.405 + dr
    ctx.add("Belt", kk.bm_lathe([(r_in, 0.630), (r_out, 0.642), (r_out, 0.758), (r_in, 0.772)],
                                segs=16, scale_x=1.01 * tx, scale_y=0.91 * ty),
            belt_col, "hips", grad_range=(0.63, 0.77), split_deg=48.0)

    bk = bmesh.new()
    for off, dim in (
        ((0, 0, 0.068), (0.195, 0.055, 0.044)), ((0, 0, -0.068), (0.195, 0.055, 0.044)),
        ((-0.076, 0, 0), (0.044, 0.055, 0.180)), ((0.076, 0, 0), (0.044, 0.055, 0.180)),
        ((-0.020, -0.008, 0), (0.095, 0.036, 0.030)),
    ):
        bmesh.ops.create_cube(bk, size=1.0, matrix=Matrix.Translation(off) @ Matrix.Diagonal((*dim, 1.0)))
    bmesh.ops.bevel(bk, geom=list(bk.edges), offset=0.008, segments=1, affect='EDGES', clamp_overlap=True)
    y_buck = -(0.375 + dr * 0.91) * ty
    ctx.add("BeltBuckle", bk, buckle_col, "hips", loc=(0, y_buck, 0.702), split_deg=40.0)


@register_part("waist", "waist_sash", layer=3,
               description="Wrapped cloth waist sash peeking beneath belt with draped left-hip tail")
def build_waist_sash(ctx, opts):
    col = opts.get("color", "accent")
    dr = ctx.clearance["waist_r"]
    tx, ty = ctx.body_scale["torso_x"], ctx.body_scale["torso_y"]

    r_in = 0.347 + dr
    r_out = 0.397 + dr
    ctx.add("WaistSash", kk.bm_lathe([(r_in, 0.548), (r_out, 0.568), (r_out, 0.634), (r_in, 0.645)],
                                     segs=16, scale_x=1.01 * tx, scale_y=0.91 * ty),
            col, "hips", grad_range=(0.54, 0.65), split_deg=50.0)
    dx = (r_out - 0.397) * tx
    sash_pts = [
        (0.41 * tx + dx, -0.14, 0.60),
        (0.47 * tx + dx, -0.16, 0.49),
        (0.50 * tx + dx, -0.15, 0.37),
        (0.48 * tx + dx, -0.13, 0.27),
    ]
    ctx.add("WaistSashTail",
            kk.bm_sweep(sash_pts, [(0.028, 0.068), (0.032, 0.078), (0.030, 0.084), (0.018, 0.048)],
                        segs=6, subdivs=1, ref_up=(1, 0, 0)),
            col, "hips", grad_range=(0.26, 0.62), split_deg=50.0)


@register_part("waist", "bandolier", layer=3,
               description="Diagonal leather chest bandolier strap with brass buckle and twin pouch loops")
def build_bandolier(ctx, opts):
    strap_col = opts.get("color", "leather_dark")
    pouch_col = opts.get("pouch_color", "leather")
    buckle_col = opts.get("buckle_color", "gold")
    dt = max(0.0, ctx.clearance["torso_r"] - 0.022)
    tx, ty = ctx.body_scale["torso_x"], ctx.body_scale["torso_y"]

    band_f = [
        (0.28 * tx, -(0.24 + dt) * ty, 1.24),
        (0.13 * tx, -(0.372 + dt) * ty, 1.07),
        (-0.05 * tx, -(0.398 + dt) * ty, 0.90),
        (-0.25 * tx, -(0.372 + dt) * ty, 0.74),
        (-0.37 * tx, -(0.24 + dt) * ty, 0.70),
    ]
    band_b = [
        (0.28 * tx, (0.24 + dt) * ty, 1.24),
        (0.13 * tx, (0.365 + dt) * ty, 1.07),
        (-0.06 * tx, (0.388 + dt) * ty, 0.90),
        (-0.26 * tx, (0.352 + dt) * ty, 0.74),
        (-0.37 * tx, (0.20 + dt) * ty, 0.70),
    ]
    ctx.add("BandolierFront", kk.bm_sweep(band_f, [(0.022, 0.056)] * len(band_f), segs=4, subdivs=1),
            strap_col, "chest", grad_range=(0.68, 1.26), split_deg=44.0)
    ctx.add("BandolierBack", kk.bm_sweep(band_b, [(0.022, 0.056)] * len(band_b), segs=4, subdivs=1),
            strap_col, "chest", grad_range=(0.68, 1.26), split_deg=44.0)
    band_top = [(0.28 * tx, -(0.24 + dt) * ty, 1.24), (0.29 * tx, 0.0, 1.292), (0.28 * tx, (0.24 + dt) * ty, 1.24)]
    ctx.add("BandolierTop", kk.bm_sweep(band_top, [(0.022, 0.056)] * 3, segs=4, subdivs=1),
            strap_col, "chest", grad_range=(1.22, 1.32), split_deg=44.0)
    ctx.add("BandolierBuckle", kk.bm_box(0.092, 0.044, 0.092, bevel=0.010),
            buckle_col, "chest", loc=(0.05 * tx, -(0.405 + dt) * ty, 0.985), rot=(0, math.radians(-40), 0),
            grad_range=(0.93, 1.05), split_deg=40.0)
    for pi, (px, py, pz) in enumerate(((-0.11, -0.412, 0.855), (-0.21, -0.398, 0.785))):
        ctx.add(f"BandolierPouch_{pi}", kk.bm_box(0.068, 0.050, 0.072, bevel=0.010),
                pouch_col, "chest", loc=(px * tx, (py - dt) * ty, pz), rot=(0, math.radians(-40), 0),
                grad_range=(0.74, 0.92), split_deg=44.0)


# ── HIPS (MULTI-SLOT: POUCHES, SATCHELS, FLASKS, TOMES) ─────────────────────
@register_part("hips", "hip_pouch_r", layer=4,
               description="Front-right leather belt pouch with flap and gold clasp")
def build_hip_pouch_r(ctx, opts):
    col = opts.get("color", "leather")
    flap_col = opts.get("flap_color", "leather_dark")
    clasp_col = opts.get("clasp_color", "gold")
    dr = max(0.0, ctx.clearance["waist_r"] - 0.033)

    ctx.add("HipPouch_R", kk.bm_box(0.145, 0.110, 0.170, bevel=0.018),
            col, "hips", loc=(-0.445 - dr, -0.140, 0.625), rot=(0, 0, math.radians(-18)),
            grad_range=(0.52, 0.72), split_deg=44.0)
    ctx.add("HipPouchFlap_R", kk.bm_box(0.152, 0.118, 0.072, bevel=0.014),
            flap_col, "hips", loc=(-0.448 - dr, -0.144, 0.684), rot=(0, 0, math.radians(-18)),
            grad_range=(0.64, 0.73), split_deg=44.0)
    ctx.add("HipPouchClasp_R", kk.bm_box(0.036, 0.036, 0.036, bevel=0.005),
            clasp_col, "hips", loc=(-0.498 - dr, -0.176, 0.652), rot=(0, 0, math.radians(-18)),
            solid_v=0.75, split_deg=40.0)


@register_part("hips", "back_satchel", layer=4,
               description="Back-left chunky leather loot satchel with flap and clasp")
def build_back_satchel(ctx, opts):
    col = opts.get("color", "leather")
    flap_col = opts.get("flap_color", "leather_dark")
    clasp_col = opts.get("clasp_color", "gold")
    dr = max(0.0, ctx.clearance["waist_r"] - 0.033)

    ctx.add("BackSatchel", kk.bm_box(0.220, 0.132, 0.200, bevel=0.024),
            col, "hips", loc=(0.255, 0.398 + dr, 0.625), rot=(math.radians(8), 0, math.radians(-24)),
            grad_range=(0.50, 0.74), split_deg=44.0)
    ctx.add("BackSatchelFlap", kk.bm_box(0.228, 0.140, 0.080, bevel=0.016),
            flap_col, "hips", loc=(0.262, 0.405 + dr, 0.695), rot=(math.radians(8), 0, math.radians(-24)),
            grad_range=(0.64, 0.75), split_deg=44.0)
    ctx.add("BackSatchelClasp", kk.bm_box(0.044, 0.040, 0.044, bevel=0.006),
            clasp_col, "hips", loc=(0.290, 0.465 + dr, 0.656), rot=(math.radians(8), 0, math.radians(-24)),
            solid_v=0.75, split_deg=40.0)


@register_part("hips", "back_flask", layer=4,
               description="Back-right rounded canteen/potion flask with cork neck")
def build_back_flask(ctx, opts):
    col = opts.get("color", "olive")
    neck_col = opts.get("neck_color", "wood")
    dr = max(0.0, ctx.clearance["waist_r"] - 0.033)

    ctx.add("BackFlask", kk.bm_superblock(0.105, 0.072, 0.115, u_segs=10, v_segs=6, exp_xy=0.80, exp_z=0.80),
            col, "hips", loc=(-0.235, 0.408 + dr, 0.638), rot=(math.radians(10), 0, math.radians(22)),
            grad_range=(0.52, 0.76), split_deg=None)
    ctx.add("BackFlaskNeck", kk.bm_cyl(0.032, 0.038, 0.062, segs=8),
            neck_col, "hips", loc=(-0.235, 0.418 + dr, 0.760), rot=(math.radians(10), 0, math.radians(22)),
            grad_range=(0.72, 0.80), split_deg=48.0)


@register_part("hips", "hip_tome", layer=4,
               description="KayKit Mage/Cleric thick strapped spellbook or herbal ledger on the left hip")
def build_hip_tome(ctx, opts):
    cover_col = opts.get("color", "leather_dark")
    page_col = opts.get("page_color", "cloth")
    clasp_col = opts.get("clasp_color", "gold")
    dr = ctx.clearance["waist_r"]

    x = 0.435 + dr
    ctx.add("HipTomeCover", kk.bm_box(0.092, 0.210, 0.255, bevel=0.014),
            cover_col, "hips", loc=(x, -0.06, 0.56), rot=(math.radians(6), math.radians(-10), math.radians(10)),
            grad_range=(0.43, 0.70), split_deg=42.0)
    ctx.add("HipTomePages", kk.bm_box(0.062, 0.188, 0.228, bevel=0.006),
            page_col, "hips", loc=(x + 0.012, -0.072, 0.56), rot=(math.radians(6), math.radians(-10), math.radians(10)),
            grad_range=(0.44, 0.68), split_deg=42.0)
    ctx.add("HipTomeClasp", kk.bm_box(0.042, 0.056, 0.058, bevel=0.006),
            clasp_col, "hips", loc=(x + 0.042, -0.155, 0.56), rot=(math.radians(6), math.radians(-10), math.radians(10)),
            solid_v=0.75, split_deg=40.0)


# ── BACK (CAPES & PACKS) ────────────────────────────────────────────────────
@register_part("back", "shield_cape", layer=5,
               conflicts=("backpack",),
               description="Classic KayKit full curved shield-cape reaching down near the boots")
def build_shield_cape(ctx, opts):
    col = opts.get("color", "accent")
    trim_col = opts.get("trim_color", "gold")
    y_off = 0.04 + ctx.clearance["torso_r"] * 0.8 + ctx.clearance["back_y"]

    cape_bm = bmesh.new()
    c_rows = [(1.19, 0.36, 0.30 + y_off), (0.86, 0.45, 0.42 + y_off),
              (0.46, 0.49, 0.45 + y_off), (0.11, 0.43, 0.44 + y_off)]
    grid = []
    for rz, hw, y0 in c_rows:
        row = []
        for ic in range(7):
            u = (ic / 6.0) * 2.0 - 1.0
            row.append(cape_bm.verts.new((u * hw, y0 + (1.0 - u * u) * 0.09, rz - (1.0 - u * u) * (0.045 if rz < 0.2 else 0.0))))
        grid.append(row)
    for r in range(len(grid) - 1):
        for ic in range(6):
            cape_bm.faces.new((grid[r][ic], grid[r][ic + 1], grid[r + 1][ic + 1], grid[r + 1][ic]))
    bmesh.ops.solidify(cape_bm, geom=list(cape_bm.faces), thickness=0.055)
    ctx.add("ShieldCape", cape_bm, col, "spine", grad_range=(0.07, 1.22), split_deg=55.0)
    if trim_col:
        pts = [(u * 0.43, 0.44 + y_off + (1.0 - u * u) * 0.09, 0.11 - (1.0 - u * u) * 0.045) for u in (-1, -0.66, -0.33, 0, 0.33, 0.66, 1)]
        ctx.add("ShieldCapeTrim", kk.bm_sweep(pts, [(0.028, 0.032)] * 7, segs=4, subdivs=1), trim_col, "spine", split_deg=45.0)


@register_part("back", "backpack", layer=5,
               conflicts=("shield_cape",),
               description="Chunky KayKit traveler/herbalist leather backpack with rolled bedroll and brass clasps")
def build_backpack(ctx, opts):
    pack_col = opts.get("color", "leather")
    flap_col = opts.get("flap_color", "leather_dark")
    roll_col = opts.get("roll_color", "accent")
    clasp_col = opts.get("clasp_color", "gold")
    y_base = 0.48 + ctx.clearance["torso_r"] * 0.8 + ctx.clearance["back_y"]

    ctx.add("BackpackBody", kk.bm_superblock(0.285, 0.155, 0.265, u_segs=14, v_segs=8, exp_xy=0.68, exp_z=0.72),
            pack_col, "chest", loc=(0.0, y_base, 0.96), grad_range=(0.68, 1.24), split_deg=48.0)
    ctx.add("BackpackFlap", kk.bm_box(0.54, 0.28, 0.13, bevel=0.026),
            flap_col, "chest", loc=(0.0, y_base + 0.02, 1.155), grad_range=(1.08, 1.24), split_deg=44.0)
    for sx, side in ((1, "L"), (-1, "R")):
        ctx.add(f"BackpackClasp_{side}", kk.bm_box(0.056, 0.044, 0.072, bevel=0.008),
                clasp_col, "chest", loc=(sx * 0.15, y_base + 0.165, 1.07), solid_v=0.75, split_deg=40.0)
    # Chunky rolled bedroll strapped on top of backpack
    roll = kk.bm_cyl(0.095, 0.095, 0.56, segs=12)
    bmesh.ops.rotate(roll, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi * 0.5, 3, 'Y'), verts=roll.verts)
    ctx.add("BackpackBedroll", roll, roll_col, "chest", loc=(0.0, y_base + 0.03, 1.285), grad_range=(1.18, 1.38), split_deg=50.0)
    for sx, side in ((1, "L"), (-1, "R")):
        strap = kk.bm_cyl(0.104, 0.104, 0.048, segs=12)
        bmesh.ops.rotate(strap, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi * 0.5, 3, 'Y'), verts=strap.verts)
        ctx.add(f"BedrollStrap_{side}", strap, flap_col, "chest", loc=(sx * 0.17, y_base + 0.03, 1.285), split_deg=44.0)
