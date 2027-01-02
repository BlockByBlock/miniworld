"""Swappable KayKit-style torso outfits, sleeves/arms, and legs/footwear.

Torso outfits declare clearance envelopes (waist_r, torso_r, back_y) and hidden
body zones (e.g. long_robe hides thighs) so layered belts, sashes, bandoliers,
pouches, and capes fit cleanly without manual offset math.
"""

import math
import kaykit_kit as kk
from . import register_part

try:
    import bmesh
    from mathutils import Euler, Matrix
except ImportError:
    bmesh = None
    Euler = None
    Matrix = None


def _bm_open_shell(z_rows, u_steps=14, thick=0.036, back_notch=0.0, sx_scale=1.0, sy_scale=1.0):
    bm = bmesh.new()
    grid = []
    for z, rx, ry, half_gap_deg in z_rows:
        a_start = math.radians(-90.0 + half_gap_deg)
        a_end = math.radians(270.0 - half_gap_deg)
        row = []
        for i in range(u_steps + 1):
            a = a_start + (a_end - a_start) * (i / u_steps)
            ca, sa = math.cos(a), math.sin(a)
            sx = math.copysign(abs(ca) ** 0.85, ca)
            sy = math.copysign(abs(sa) ** 0.85, sa)
            notch = back_notch * max(0.0, sa) ** 6 if z < 0.42 else 0.0
            row.append(bm.verts.new((rx * sx_scale * sx, ry * sy_scale * sy, z + notch)))
        grid.append(row)
    for r in range(len(grid) - 1):
        for i in range(u_steps):
            bm.faces.new((grid[r][i], grid[r][i + 1], grid[r + 1][i + 1], grid[r + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=thick)
    return bm


# ── TORSO OUTFITS ───────────────────────────────────────────────────────────
@register_part("torso", "open_vest", layer=1,
               clearance={"waist_r": 0.033, "torso_r": 0.022},
               description="Linen shirt under an open leather/cloth vest with lapels, studs, and split coattails")
def build_open_vest(ctx, opts):
    shirt_col = opts.get("shirt_color", "cloth")
    vest_col = opts.get("color", "primary")
    lapel_col = opts.get("lapel_color", "leather_dark")
    stud_col = opts.get("stud_color", "bronze")
    tx, ty = ctx.body_scale["torso_x"], ctx.body_scale["torso_y"]

    shirt_prof = [
        (0.28, 0.46), (0.352, 0.56), (0.352, 0.72), (0.372, 0.96),
        (0.388, 1.15), (0.328, 1.26), (0.200, 1.30),
    ]
    ctx.add("ShirtTorso", kk.bm_lathe(shirt_prof, segs=14, scale_x=tx, scale_y=0.88 * ty),
            shirt_col, "spine", grad_range=(0.48, 1.30), split_deg=54.0)
    ctx.add("ShirtCollar", kk.bm_lathe([(0.23, 1.21), (0.28, 1.24), (0.27, 1.30), (0.21, 1.31)],
                                       segs=14, scale_x=1.02 * tx, scale_y=0.95 * ty),
            shirt_col, "chest", grad_range=(1.20, 1.31), split_deg=50.0)

    vest_rows = [
        (0.68, 0.362, 0.318, 22.0), (0.86, 0.388, 0.340, 26.0),
        (1.06, 0.415, 0.360, 31.0), (1.23, 0.392, 0.335, 35.0), (1.29, 0.312, 0.278, 38.0),
    ]
    ctx.add("OutlawVest", _bm_open_shell(vest_rows, u_steps=14, thick=0.036, sx_scale=tx, sy_scale=ty),
            vest_col, "chest", grad_range=(0.68, 1.30), split_deg=50.0)

    for sx, side in ((1, "L"), (-1, "R")):
        lap_pts = [
            (sx * 0.155 * tx, -0.340 * ty, 0.70), (sx * 0.185 * tx, -0.352 * ty, 0.89),
            (sx * 0.220 * tx, -0.348 * ty, 1.08), (sx * 0.235 * tx, -0.280 * ty, 1.24),
        ]
        ctx.add(f"VestLapel_{side}", kk.bm_sweep(lap_pts, [(0.028, 0.032)] * 4, segs=6, subdivs=1),
                lapel_col, "chest", grad_range=(0.68, 1.26), split_deg=44.0)
        for bi, bz in enumerate((0.83, 0.99)):
            ctx.add(f"VestStud_{side}_{bi}", kk.bm_superblock(0.028, 0.022, 0.028, u_segs=6, v_segs=4),
                    stud_col, "chest", loc=(sx * (0.186 + bi * 0.022) * tx, -0.372 * ty, bz),
                    solid_v=0.75, split_deg=None)

    coat_rows = [(0.37, 0.432, 0.388, 42.0), (0.50, 0.402, 0.356, 36.0), (0.64, 0.368, 0.324, 30.0)]
    ctx.add("CoatTails", _bm_open_shell(coat_rows, u_steps=12, thick=0.038, back_notch=0.032, sx_scale=tx, sy_scale=ty),
            vest_col, "hips", grad_range=(0.36, 0.65), split_deg=50.0)


@register_part("torso", "tunic", layer=1,
               clearance={"waist_r": 0.012, "torso_r": 0.006},
               description="Classic KayKit Adventurer belted tunic with scarf collar and flared skirt hem")
def build_tunic(ctx, opts):
    col = opts.get("color", "primary")
    collar_col = opts.get("collar_color", "accent")
    lace_col = opts.get("lace_color", "leather")
    tx, ty = ctx.body_scale["torso_x"], ctx.body_scale["torso_y"]

    prof = [
        (0.415, 0.39), (0.435, 0.46), (0.395, 0.56), (0.365, 0.69),
        (0.392, 0.95), (0.408, 1.15), (0.340, 1.26), (0.210, 1.30),
    ]
    ctx.add("TunicBody", kk.bm_lathe(prof, segs=16, scale_x=tx, scale_y=0.90 * ty),
            col, "spine", grad_range=(0.38, 1.30), split_deg=52.0)

    # Chunky triangular front cowl/collar
    ctx.add("TunicCollar", kk.bm_lathe([(0.24, 1.18), (0.33, 1.23), (0.31, 1.30), (0.22, 1.31)],
                                       segs=16, scale_x=1.02 * tx, scale_y=0.96 * ty),
            collar_col, "chest", grad_range=(1.18, 1.32), split_deg=48.0)

    # Classic KayKit crossed chest lacing X
    for idx, angle in enumerate((math.radians(38), math.radians(-38))):
        ctx.add(f"TunicLace_{idx}", kk.bm_box(0.145, 0.042, 0.036, bevel=0.008),
                lace_col, "chest", loc=(0.0, -0.375 * ty, 0.94), rot=(0, angle, 0), split_deg=42.0)


@register_part("torso", "long_robe", layer=1, hides_zones=("thighs",),
               clearance={"waist_r": 0.018, "torso_r": 0.012},
               description="KayKit Mage/Cleric flared floor-length robe with front tabard stole and gold trim")
def build_long_robe(ctx, opts):
    col = opts.get("color", "primary")
    stole_col = opts.get("stole_color", "accent")
    trim_col = opts.get("trim_color", "gold")
    tx, ty = ctx.body_scale["torso_x"], ctx.body_scale["torso_y"]

    prof = [
        (0.450, 0.14), (0.475, 0.18), (0.455, 0.34), (0.405, 0.56),
        (0.365, 0.70), (0.388, 0.96), (0.405, 1.15), (0.335, 1.26), (0.210, 1.30),
    ]
    ctx.add("RobeBody", kk.bm_lathe(prof, segs=18, scale_x=tx, scale_y=0.92 * ty),
            col, "spine", grad_range=(0.14, 1.30), split_deg=54.0)

    # Chunky lower robe trim ring
    ctx.add("RobeHemTrim", kk.bm_lathe([(0.448, 0.14), (0.486, 0.16), (0.482, 0.235), (0.442, 0.245)],
                                       segs=18, scale_x=tx, scale_y=0.92 * ty),
            trim_col, "hips", grad_range=(0.14, 0.25), split_deg=46.0)

    # Front tabard / priest stole panel cinched cleanly underneath the belt at waist
    stole_pts = [(0.0, -0.365 * ty, 1.22), (0.0, -0.368 * ty, 0.90), (0.0, -0.355 * ty, 0.68), (0.0, -0.398 * ty, 0.45), (0.0, -0.442 * ty, 0.20)]
    ctx.add("RobeStole", kk.bm_sweep(stole_pts, [(0.028, 0.115), (0.028, 0.122), (0.024, 0.128), (0.028, 0.140), (0.028, 0.155)],
                                     segs=4, subdivs=1, ref_up=(0, 1, 0)),
            stole_col, "spine", grad_range=(0.18, 1.24), split_deg=44.0)

    ctx.add("RobeCollar", kk.bm_lathe([(0.24, 1.20), (0.35, 1.24), (0.32, 1.31), (0.21, 1.32)],
                                      segs=16, scale_x=1.02 * tx, scale_y=0.96 * ty),
            stole_col, "chest", grad_range=(1.20, 1.32), split_deg=48.0)


@register_part("torso", "cuirass", layer=1,
               clearance={"waist_r": 0.030, "torso_r": 0.032},
               description="Armored plate cuirass over dark gambeson with chest ridge, gorget, and waist tassets")
def build_cuirass(ctx, opts):
    metal_col = opts.get("color", "steel")
    gambeson_col = opts.get("under_color", "secondary")
    trim_col = opts.get("trim_color", "gold")
    tabard_col = opts.get("tabard_color", "primary")
    tx, ty = ctx.body_scale["torso_x"], ctx.body_scale["torso_y"]

    # Dark padded gambeson core
    g_prof = [(0.34, 0.44), (0.365, 0.60), (0.368, 0.72), (0.388, 0.96), (0.398, 1.15), (0.335, 1.26), (0.21, 1.30)]
    ctx.add("GambesonCore", kk.bm_lathe(g_prof, segs=14, scale_x=tx, scale_y=0.90 * ty),
            gambeson_col, "spine", grad_range=(0.44, 1.30), split_deg=52.0)

    # Chunky beveled steel breastplate shell
    plate_prof = [(0.385, 0.72), (0.422, 0.86), (0.438, 1.06), (0.415, 1.22), (0.330, 1.29)]
    ctx.add("CuirassPlate", kk.bm_lathe(plate_prof, segs=16, scale_x=1.01 * tx, scale_y=0.92 * ty),
            metal_col, "chest", grad_range=(0.72, 1.30), split_deg=44.0)

    # Center vertical armor ridge + gold gorget rim
    ctx.add("CuirassRidge", kk.bm_box(0.075, 0.095, 0.44, bevel=0.016),
            trim_col, "chest", loc=(0.0, -0.395 * ty, 1.00), split_deg=40.0)
    ctx.add("CuirassGorget", kk.bm_lathe([(0.24, 1.21), (0.34, 1.25), (0.32, 1.32), (0.22, 1.33)],
                                         segs=16, scale_x=1.04 * tx, scale_y=0.98 * ty),
            trim_col, "chest", grad_range=(1.21, 1.33), split_deg=42.0)

    # Front heraldic tabard + armored side tasset plates hanging below belt
    ctx.add("GuardTabard", kk.bm_box(0.26, 0.055, 0.28, bevel=0.012),
            tabard_col, "hips", loc=(0.0, -0.395 * ty, 0.48), rot=(math.radians(-8), 0, 0),
            grad_range=(0.34, 0.62), split_deg=44.0)
    for sx, side in ((1, "L"), (-1, "R")):
        ctx.add(f"Tasset_{side}", kk.bm_box(0.16, 0.28, 0.22, bevel=0.016),
                metal_col, "hips", loc=(sx * 0.375 * tx, 0.0, 0.51), rot=(0, sx * math.radians(-12), 0),
                grad_range=(0.38, 0.64), split_deg=42.0)


@register_part("torso", "apron_tunic", layer=1,
               clearance={"waist_r": 0.018, "torso_r": 0.014},
               description="Villager/artisan tunic with layered craft apron and front utility pocket")
def build_apron_tunic(ctx, opts):
    tunic_col = opts.get("color", "cloth")
    apron_col = opts.get("apron_color", "leather")
    trim_col = opts.get("trim_color", "leather_dark")
    tx, ty = ctx.body_scale["torso_x"], ctx.body_scale["torso_y"]

    prof = [(0.395, 0.42), (0.410, 0.50), (0.362, 0.68), (0.388, 0.96), (0.402, 1.15), (0.335, 1.26), (0.21, 1.30)]
    ctx.add("ArtisanTunic", kk.bm_lathe(prof, segs=16, scale_x=tx, scale_y=0.90 * ty),
            tunic_col, "spine", grad_range=(0.42, 1.30), split_deg=52.0)

    # Chunky front bib + lower apron panel
    ctx.add("ApronBib", kk.bm_box(0.38 * tx, 0.06, 0.44, bevel=0.012),
            apron_col, "chest", loc=(0.0, -0.372 * ty, 0.96), grad_range=(0.74, 1.18), split_deg=44.0)
    ctx.add("ApronSkirt", kk.bm_box(0.46 * tx, 0.07, 0.34, bevel=0.014),
            apron_col, "hips", loc=(0.0, -0.388 * ty, 0.47), rot=(math.radians(-6), 0, 0),
            grad_range=(0.30, 0.64), split_deg=44.0)
    ctx.add("ApronPocket", kk.bm_box(0.24 * tx, 0.055, 0.14, bevel=0.010),
            trim_col, "hips", loc=(0.0, -0.430 * ty, 0.49), grad_range=(0.42, 0.56), split_deg=42.0)


# ── ARMS & SLEEVES ──────────────────────────────────────────────────────────
def _add_hand(ctx, sx, s):
    ctx.add(f"Hand_{s}", kk.bm_superblock(0.105, 0.108, 0.105, u_segs=14, v_segs=8, exp_xy=0.80, exp_z=0.80),
            "skin", f"hand.{s}", loc=(sx * 0.878, 0.0, 1.102), grad_range=(0.98, 1.22), split_deg=None)


def _horiz_cyl(r1, r2, length, sx, segs=14):
    bm = kk.bm_cyl(r1, r2, length, segs=segs)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Euler((0, sx * math.pi * 0.5, 0), 'XYZ').to_matrix(), verts=bm.verts)
    return bm


@register_part("arms", "bracer_sleeves", layer=2,
               description="Cloth sleeves with leather wrist cuffs, studded forearm bracers, and hands")
def build_bracer_sleeves(ctx, opts):
    sleeve_col = opts.get("color", "cloth")
    cuff_col = opts.get("cuff_color", "leather")
    bracer_col = opts.get("bracer_color", "leather_dark")
    stud_col = opts.get("stud_color", "gold")

    for sx, s in ((1, "l"), (-1, "r")):
        ctx.add(f"SleeveU_{s}", _horiz_cyl(0.112, 0.145, 0.34, sx), sleeve_col, f"upperarm.{s}", loc=(sx * 0.34, 0, 1.107), grad_range=(0.96, 1.26))
        ctx.add(f"SleeveL_{s}", _horiz_cyl(0.132, 0.112, 0.28, sx), sleeve_col, f"lowerarm.{s}", loc=(sx * 0.59, 0, 1.107), grad_range=(0.96, 1.26))
        ctx.add(f"Cuff_{s}", _horiz_cyl(0.146, 0.140, 0.095, sx), cuff_col, f"wrist.{s}", loc=(sx * 0.745, 0, 1.107), grad_range=(0.95, 1.26), split_deg=50.0)
        ctx.add(f"CuffRim_{s}", _horiz_cyl(0.152, 0.148, 0.042, sx), bracer_col, f"wrist.{s}", loc=(sx * 0.798, 0, 1.107), grad_range=(0.95, 1.26), split_deg=48.0)
        ctx.add(f"Bracer_{s}", _horiz_cyl(0.140, 0.132, 0.130, sx, segs=12), bracer_col, f"lowerarm.{s}", loc=(sx * 0.655, 0, 1.107), grad_range=(0.96, 1.25), split_deg=48.0)
        ctx.add(f"BracerStud_{s}", kk.bm_superblock(0.026, 0.024, 0.026, u_segs=6, v_segs=4),
                stud_col, f"wrist.{s}", loc=(sx * 0.745, -0.145, 1.107), solid_v=0.75, split_deg=None)
        _add_hand(ctx, sx, s)


@register_part("arms", "cuffed_sleeves", layer=2,
               description="Classic KayKit Adventurer sleeves with thick beveled cuffs and rim trim")
def build_cuffed_sleeves(ctx, opts):
    sleeve_col = opts.get("color", "primary")
    cuff_col = opts.get("cuff_color", "leather")
    rim_col = opts.get("rim_color", "gold")

    for sx, s in ((1, "l"), (-1, "r")):
        ctx.add(f"SleeveU_{s}", _horiz_cyl(0.112, 0.145, 0.34, sx), sleeve_col, f"upperarm.{s}", loc=(sx * 0.34, 0, 1.107), grad_range=(0.96, 1.26))
        ctx.add(f"SleeveL_{s}", _horiz_cyl(0.132, 0.112, 0.28, sx), sleeve_col, f"lowerarm.{s}", loc=(sx * 0.59, 0, 1.107), grad_range=(0.96, 1.26))
        ctx.add(f"Cuff_{s}", _horiz_cyl(0.146, 0.140, 0.095, sx), cuff_col, f"wrist.{s}", loc=(sx * 0.745, 0, 1.107), grad_range=(0.95, 1.26), split_deg=50.0)
        if rim_col:
            ctx.add(f"CuffRim_{s}", _horiz_cyl(0.152, 0.148, 0.042, sx), rim_col, f"wrist.{s}", loc=(sx * 0.798, 0, 1.107), grad_range=(0.95, 1.26), split_deg=48.0)
        _add_hand(ctx, sx, s)


@register_part("arms", "robe_sleeves", layer=2,
               description="Wide flared KayKit Mage/Cleric robe sleeves with trim cuffs and hands")
def build_robe_sleeves(ctx, opts):
    sleeve_col = opts.get("color", "primary")
    trim_col = opts.get("trim_color", "gold")

    for sx, s in ((1, "l"), (-1, "r")):
        ctx.add(f"RobeSleeveU_{s}", _horiz_cyl(0.125, 0.152, 0.34, sx), sleeve_col, f"upperarm.{s}", loc=(sx * 0.34, 0, 1.107), grad_range=(0.95, 1.27))
        ctx.add(f"RobeSleeveL_{s}", _horiz_cyl(0.185, 0.132, 0.30, sx), sleeve_col, f"lowerarm.{s}", loc=(sx * 0.62, 0, 1.107), grad_range=(0.92, 1.29))
        ctx.add(f"RobeCuffRim_{s}", _horiz_cyl(0.194, 0.186, 0.055, sx), trim_col, f"wrist.{s}", loc=(sx * 0.775, 0, 1.107), grad_range=(0.91, 1.30), split_deg=46.0)
        _add_hand(ctx, sx, s)


@register_part("arms", "armored_sleeves", layer=2,
               description="Knight-style steel vambraces, elbow cops, and plated gauntlets")
def build_armored_sleeves(ctx, opts):
    under_col = opts.get("under_color", "secondary")
    metal_col = opts.get("color", "steel")
    trim_col = opts.get("trim_color", "gold")

    for sx, s in ((1, "l"), (-1, "r")):
        ctx.add(f"ArmUnderU_{s}", _horiz_cyl(0.112, 0.145, 0.34, sx), under_col, f"upperarm.{s}", loc=(sx * 0.34, 0, 1.107), grad_range=(0.96, 1.26))
        ctx.add(f"ElbowCop_{s}", kk.bm_superblock(0.088, 0.138, 0.138, u_segs=10, v_segs=6, exp_xy=0.72, exp_z=0.72),
                metal_col, f"lowerarm.{s}", loc=(sx * 0.51, 0, 1.107), grad_range=(0.96, 1.26), split_deg=44.0)
        ctx.add(f"Vambrace_{s}", _horiz_cyl(0.148, 0.136, 0.24, sx, segs=12), metal_col, f"lowerarm.{s}", loc=(sx * 0.65, 0, 1.107), grad_range=(0.95, 1.26), split_deg=44.0)
        ctx.add(f"GauntletRim_{s}", _horiz_cyl(0.158, 0.152, 0.052, sx, segs=12), trim_col, f"wrist.{s}", loc=(sx * 0.785, 0, 1.107), grad_range=(0.94, 1.27), split_deg=42.0)
        ctx.add(f"Gauntlet_{s}", kk.bm_superblock(0.112, 0.114, 0.110, u_segs=12, v_segs=8, exp_xy=0.72, exp_z=0.74),
                metal_col, f"hand.{s}", loc=(sx * 0.882, 0.0, 1.102), grad_range=(0.98, 1.23), split_deg=44.0)


# ── LEGS & FOOTWEAR ─────────────────────────────────────────────────────────
def _add_base_boots(ctx, trouser_col, boot_col, sole_col):
    for sx, s in ((1, "l"), (-1, "r")):
        if not ctx.is_hidden("thighs"):
            ctx.add(f"Thigh_{s}", kk.bm_cyl(0.105, 0.112, 0.28, segs=12, center=(sx * 0.171, 0.0, 0.39)),
                    trouser_col, f"upperleg.{s}", grad_range=(0.25, 0.53))
        ctx.add(f"BootCuff_{s}", kk.bm_cyl(0.125, 0.138, 0.092, segs=14, center=(sx * 0.171, -0.005, 0.268)),
                boot_col, f"lowerleg.{s}", grad_range=(0.20, 0.32), split_deg=50.0)
        ctx.add(f"BootShaft_{s}", kk.bm_cyl(0.112, 0.122, 0.16, segs=14, center=(sx * 0.171, -0.005, 0.165)),
                boot_col, f"lowerleg.{s}", grad_range=(0.08, 0.25), split_deg=50.0)
        ctx.add(f"BootFoot_{s}", kk.bm_superblock(0.120, 0.194, 0.088, u_segs=14, v_segs=8, exp_xy=0.78, exp_z=0.78, flatten_bot=0.28),
                boot_col, f"foot.{s}", loc=(sx * 0.171, -0.080, 0.082), grad_range=(0.02, 0.18), split_deg=None)
        ctx.add(f"BootSole_{s}", kk.bm_superblock(0.122, 0.198, 0.032, u_segs=14, v_segs=5, exp_xy=0.78, exp_z=0.60, flatten_bot=0.25),
                sole_col, f"foot.{s}", loc=(sx * 0.171, -0.080, 0.024), split_deg=48.0)


@register_part("legs", "leather_boots", layer=1,
               description="Standard KayKit trousers and rounded leather boots grounded at z=0")
def build_leather_boots(ctx, opts):
    _add_base_boots(ctx, opts.get("trouser_color", "secondary"), opts.get("color", "leather"), opts.get("sole_color", "leather_dark"))


@register_part("legs", "buckled_boots", layer=1,
               description="Cuffed outlaw/adventurer leather boots with ankle straps and brass buckles")
def build_buckled_boots(ctx, opts):
    _add_base_boots(ctx, opts.get("trouser_color", "secondary"), opts.get("color", "leather"), opts.get("sole_color", "leather_dark"))
    strap_col = opts.get("strap_color", "leather_dark")
    buckle_col = opts.get("buckle_color", "gold")
    for sx, s in ((1, "l"), (-1, "r")):
        ctx.add(f"BootStrap_{s}", kk.bm_cyl(0.136, 0.142, 0.036, segs=12, center=(sx * 0.171, -0.005, 0.245)),
                strap_col, f"lowerleg.{s}", grad_range=(0.22, 0.27), split_deg=46.0)
        ctx.add(f"BootBuckle_{s}", kk.bm_box(0.036, 0.056, 0.050, bevel=0.005),
                buckle_col, f"lowerleg.{s}", loc=(sx * 0.312, -0.015, 0.245), solid_v=0.75, split_deg=40.0)


@register_part("legs", "armored_greaves", layer=1,
               description="Knight-style steel greaves, knee plates, and reinforced sabatons")
def build_armored_greaves(ctx, opts):
    trouser_col = opts.get("trouser_color", "secondary")
    metal_col = opts.get("color", "steel")
    trim_col = opts.get("trim_color", "gold")
    sole_col = opts.get("sole_color", "iron")
    _add_base_boots(ctx, trouser_col, metal_col, sole_col)
    for sx, s in ((1, "l"), (-1, "r")):
        ctx.add(f"KneePlate_{s}", kk.bm_superblock(0.105, 0.072, 0.088, u_segs=10, v_segs=6, exp_xy=0.70, exp_z=0.72),
                trim_col, f"lowerleg.{s}", loc=(sx * 0.171, -0.118, 0.305), grad_range=(0.22, 0.39), split_deg=42.0)
        ctx.add(f"ToeCap_{s}", kk.bm_superblock(0.108, 0.086, 0.068, u_segs=10, v_segs=6, exp_xy=0.74, exp_z=0.74),
                trim_col, f"foot.{s}", loc=(sx * 0.171, -0.205, 0.082), grad_range=(0.02, 0.15), split_deg=42.0)
