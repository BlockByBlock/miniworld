"""Swappable KayKit-style weapons and off-hand equipment.

Every weapon is authored in canonical local weapon space (grip at (0, 0, 0),
blade/head pointing +Z, broad-side in the X-Z plane) so it works BOTH:
  - Mounted directly in a character's hand_r / hand_l slot (weighted to handslot.r/l)
  - Exported standalone via `assemble.py --weapon <id>` for public/assets/models/shared/weapons/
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


def _mount_transform(slot, opts):
    """Return (matrix, bone_name, is_standalone) for a weapon mounted in hand_r, hand_l, or standalone."""
    if slot == "weapon" or opts.get("standalone"):
        return Matrix.Identity(4), None, True
    if slot == "hand_r":
        hx, hy, hz = opts.get("loc", (-0.883, -0.010, 1.075))
        yaw = opts.get("yaw_deg", -14.0)
        return Matrix.Translation((hx, hy, hz)) @ Euler((0.0, 0.0, math.radians(yaw)), 'XYZ').to_matrix().to_4x4(), "handslot.r", False
    # hand_l
    lx, ly, lz = opts.get("loc", (0.883, -0.010, 1.080))
    yaw = opts.get("yaw_deg", 14.0)
    return Matrix.Translation((lx, ly, lz)) @ Euler((0.0, 0.0, math.radians(yaw)), 'XYZ').to_matrix().to_4x4(), "handslot.l", False


def _add_weapon_piece(ctx, name, bm, color, xf, bone, *, split_deg=44.0, grad_range=None, flip=False, glow=False):
    bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
    ctx.add(name, bm, color, bone, grad_range=grad_range, flip=flip, split_deg=split_deg, glow=glow)


def _bm_cutlass_blade():
    bm = bmesh.new()
    stations = [
        (0.00,  0.072, -0.095, 0.028, 0.034, 0.42),
        (0.22,  0.074, -0.112, 0.028, 0.034, 0.42),
        (0.44,  0.064, -0.145, 0.027, 0.033, 0.40),
        (0.62,  0.042, -0.188, 0.025, 0.031, 0.38),
        (0.69,  0.026, -0.152, 0.024, 0.029, 0.42),
        (0.75,  0.012, -0.212, 0.023, 0.028, 0.38),
        (0.88, -0.038, -0.224, 0.018, 0.022, 0.42),
        (0.98, -0.115, -0.205, 0.010, 0.012, 0.48),
    ]
    rings = []
    for z, xs, xe, ts, tr, frac in stations:
        xm = xs + (xe - xs) * frac
        rings.append([
            bm.verts.new((xs, -ts * 0.72, z)),
            bm.verts.new((xs, +ts * 0.72, z)),
            bm.verts.new((xm, +tr, z)),
            bm.verts.new((xe, 0.0, z)),
            bm.verts.new((xm, -tr, z)),
        ])
    tip = bm.verts.new((-0.215, 0.0, 1.05))
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(len(r0)):
            ni = (i + 1) % len(r0)
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    for i in range(len(rings[-1])):
        ni = (i + 1) % len(rings[-1])
        bm.faces.new((rings[-1][i], rings[-1][ni], tip))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


@register_part("weapon", "cutlass", layer=5, standalone_weapon=True,
               description="Curved notched outlaw cutlass with sweeping brass knuckle-bow")
def build_cutlass(ctx, opts):
    xf, bone, _ = _mount_transform(ctx.current_slot, opts)
    blade_col = opts.get("blade_color", "steel")
    guard_col = opts.get("guard_color", "gold")
    grip_col = opts.get("grip_color", "wood")
    bolster_col = opts.get("bolster_color", "iron")

    _add_weapon_piece(ctx, "CutlassGrip", kk.bm_cyl(0.044, 0.048, 0.26, segs=10), grip_col, xf, bone, split_deg=50.0)
    pom = kk.bm_superblock(0.068, 0.068, 0.056, u_segs=10, v_segs=6, exp_xy=0.78, exp_z=0.78)
    bmesh.ops.transform(pom, matrix=Matrix.Translation((0, 0, -0.155)), verts=pom.verts)
    _add_weapon_piece(ctx, "CutlassPommel", pom, guard_col, xf, bone, split_deg=46.0)
    _add_weapon_piece(ctx, "CutlassGuard", kk.bm_box(0.275, 0.118, 0.068, bevel=0.014, center=(0, 0, 0.148)), guard_col, xf, bone, split_deg=42.0)

    bow_local = [(-0.115, 0.0, 0.145), (-0.205, 0.0, 0.075), (-0.215, 0.0, -0.035), (-0.155, 0.0, -0.135), (-0.045, 0.0, -0.158)]
    _add_weapon_piece(ctx, "CutlassKnuckleBow", kk.bm_sweep(bow_local, [(0.026, 0.028)] * len(bow_local), segs=6, subdivs=1, ref_up=(0, 1, 0)),
                      guard_col, xf, bone, split_deg=44.0)

    blade = _bm_cutlass_blade()
    bmesh.ops.transform(blade, matrix=Matrix.Translation((0, 0, 0.172)), verts=blade.verts)
    _add_weapon_piece(ctx, "CutlassBlade", blade, blade_col, xf, bone, split_deg=22.0)
    _add_weapon_piece(ctx, "CutlassBolster", kk.bm_box(0.165, 0.076, 0.095, bevel=0.010, center=(-0.012, 0.0, 0.210)), bolster_col, xf, bone, split_deg=42.0)


def _bm_dagger_blade(sign=1.0):
    bm = bmesh.new()
    stations = [
        (0.00, -0.072, 0.078, 0.030),
        (sign * 0.14, -0.068, 0.088, 0.029),
        (sign * 0.28, -0.052, 0.082, 0.024),
        (sign * 0.41, -0.022, 0.058, 0.016),
    ]
    rings = []
    for z, x0, x1, ht in stations:
        xm = 0.5 * (x0 + x1)
        rings.append([
            bm.verts.new((x0, 0.0, z)), bm.verts.new((xm, +ht, z)),
            bm.verts.new((x1, 0.0, z)), bm.verts.new((xm, -ht, z)),
        ])
    tip = bm.verts.new((0.028, 0.0, sign * 0.54))
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(4):
            ni = (i + 1) % 4
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(rings[0] if sign < 0 else list(reversed(rings[0])))
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new((rings[-1][i], tip, rings[-1][ni]) if sign < 0 else (rings[-1][i], rings[-1][ni], tip))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


@register_part("weapon", "dagger_reverse", layer=5, standalone_weapon=True,
               description="Reverse-grip bandit dirk pointing downward for off-hand dual-wielding")
def build_dagger_reverse(ctx, opts):
    xf, bone, _ = _mount_transform(ctx.current_slot, opts)
    blade_col = opts.get("blade_color", "steel")
    guard_col = opts.get("guard_color", "gold")
    pommel_col = opts.get("pommel_color", "bronze")
    grip_col = opts.get("grip_color", "wood")

    _add_weapon_piece(ctx, "DaggerGrip", kk.bm_cyl(0.044, 0.040, 0.22, segs=10), grip_col, xf, bone, split_deg=50.0)
    pom = kk.bm_superblock(0.060, 0.060, 0.050, u_segs=8, v_segs=5, exp_xy=0.78, exp_z=0.78)
    bmesh.ops.transform(pom, matrix=Matrix.Translation((0, 0, 0.132)), verts=pom.verts)
    _add_weapon_piece(ctx, "DaggerPommel", pom, pommel_col, xf, bone, split_deg=46.0)
    _add_weapon_piece(ctx, "DaggerGuard", kk.bm_box(0.245, 0.096, 0.056, bevel=0.012, center=(0, 0, -0.125)), guard_col, xf, bone, split_deg=42.0)
    db = _bm_dagger_blade(sign=-1.0)
    bmesh.ops.transform(db, matrix=Matrix.Translation((0, 0, -0.148)), verts=db.verts)
    _add_weapon_piece(ctx, "DaggerBlade", db, blade_col, xf, bone, flip=True, split_deg=40.0)


@register_part("weapon", "dagger", layer=5, standalone_weapon=True,
               description="Upright chunky KayKit dagger (grip at origin, blade +Z)")
def build_dagger(ctx, opts):
    xf, bone, _ = _mount_transform(ctx.current_slot, opts)
    blade_col = opts.get("blade_color", "steel")
    guard_col = opts.get("guard_color", "gold")
    grip_col = opts.get("grip_color", "wood")

    _add_weapon_piece(ctx, "DaggerGrip", kk.bm_cyl(0.042, 0.044, 0.22, segs=10), grip_col, xf, bone, split_deg=50.0)
    pom = kk.bm_superblock(0.058, 0.058, 0.048, u_segs=8, v_segs=5, exp_xy=0.78, exp_z=0.78)
    bmesh.ops.transform(pom, matrix=Matrix.Translation((0, 0, -0.132)), verts=pom.verts)
    _add_weapon_piece(ctx, "DaggerPommel", pom, guard_col, xf, bone, split_deg=46.0)
    _add_weapon_piece(ctx, "DaggerGuard", kk.bm_box(0.240, 0.092, 0.056, bevel=0.012, center=(0, 0, 0.125)), guard_col, xf, bone, split_deg=42.0)
    db = _bm_dagger_blade(sign=1.0)
    bmesh.ops.transform(db, matrix=Matrix.Translation((0, 0, 0.148)), verts=db.verts)
    _add_weapon_piece(ctx, "DaggerBlade", db, blade_col, xf, bone, split_deg=35.0)


@register_part("weapon", "sword_1h", layer=5, standalone_weapon=True,
               description="Chunky KayKit Knight broadsword with beveled crossguard and faceted diamond blade")
def build_sword_1h(ctx, opts):
    xf, bone, _ = _mount_transform(ctx.current_slot, opts)
    blade_col = opts.get("blade_color", "steel")
    guard_col = opts.get("guard_color", "gold")
    grip_col = opts.get("grip_color", "leather_dark")

    _add_weapon_piece(ctx, "SwordGrip", kk.bm_cyl(0.046, 0.048, 0.28, segs=10), grip_col, xf, bone, split_deg=50.0)
    pom = kk.bm_superblock(0.078, 0.078, 0.068, u_segs=10, v_segs=6, exp_xy=0.72, exp_z=0.72)
    bmesh.ops.transform(pom, matrix=Matrix.Translation((0, 0, -0.175)), verts=pom.verts)
    _add_weapon_piece(ctx, "SwordPommel", pom, guard_col, xf, bone, split_deg=42.0)
    _add_weapon_piece(ctx, "SwordGuard", kk.bm_box(0.36, 0.105, 0.078, bevel=0.014, center=(0, 0, 0.155)), guard_col, xf, bone, split_deg=40.0)

    bm = bmesh.new()
    stations = [(0.19, 0.105, 0.036), (0.55, 0.098, 0.034), (0.98, 0.086, 0.028), (1.16, 0.056, 0.018)]
    rings = []
    for z, hw, ht in stations:
        rings.append([bm.verts.new((-hw, 0, z)), bm.verts.new((0, ht, z)), bm.verts.new((hw, 0, z)), bm.verts.new((0, -ht, z))])
    tip = bm.verts.new((0, 0, 1.32))
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(4):
            ni = (i + 1) % 4
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new((rings[-1][i], rings[-1][ni], tip))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _add_weapon_piece(ctx, "SwordBlade", bm, blade_col, xf, bone, split_deg=26.0)


@register_part("weapon", "round_shield", layer=5, standalone_weapon=True,
               description="Chunky rimmed KayKit wood-and-steel round shield with central boss and rivets")
def build_round_shield(ctx, opts):
    xf, bone, is_standalone = _mount_transform(ctx.current_slot, opts)
    body_col = opts.get("color", "primary")
    rim_col = opts.get("rim_color", "steel")
    boss_col = opts.get("boss_color", "gold")

    # In left hand, face the shield forward/outward so emblem reads from front 3/4 view!
    if not is_standalone:
        side_sign = 1.0 if ctx.current_slot == "hand_l" else -1.0
        local_xf = Matrix.Translation((side_sign * 0.14, -0.05, -0.04)) @ Euler((math.radians(90), 0, side_sign * math.radians(-22)), 'XYZ').to_matrix().to_4x4()
        xf = xf @ local_xf

    _add_weapon_piece(ctx, "ShieldDisk", kk.bm_cyl(0.41, 0.41, 0.078, segs=16), body_col, xf, bone, split_deg=48.0)
    rim = kk.bm_lathe([
        (0.365, -0.048), (0.455, -0.042), (0.455, 0.042),
        (0.365, 0.048), (0.365, -0.048),
    ], segs=16, cap_bot=False, cap_top=False)
    _add_weapon_piece(ctx, "ShieldRim", rim, rim_col, xf, bone, split_deg=44.0)
    boss = kk.bm_superblock(0.145, 0.145, 0.078, u_segs=12, v_segs=6, exp_xy=0.78, exp_z=0.78)
    bmesh.ops.transform(boss, matrix=Matrix.Translation((0, 0, 0.058)), verts=boss.verts)
    _add_weapon_piece(ctx, "ShieldBoss", boss, boss_col, xf, bone, split_deg=48.0)
    for i in range(6):
        a = i * math.pi / 3.0
        riv = kk.bm_superblock(0.028, 0.028, 0.022, u_segs=6, v_segs=4)
        bmesh.ops.transform(riv, matrix=Matrix.Translation((0.408 * math.cos(a), 0.408 * math.sin(a), 0.048)), verts=riv.verts)
        _add_weapon_piece(ctx, f"ShieldRivet_{i}", riv, boss_col, xf, bone, split_deg=None)


@register_part("weapon", "staff", layer=5, standalone_weapon=True,
               description="KayKit Mage/Herbalist wooden staff with banded ferrule and bright crystal orb")
def build_staff(ctx, opts):
    xf, bone, _ = _mount_transform(ctx.current_slot, opts)
    wood_col = opts.get("wood_color", "wood")
    metal_col = opts.get("metal_color", "gold")
    orb_col = opts.get("orb_color", "arcane")

    _add_weapon_piece(ctx, "StaffShaft", kk.bm_cyl(0.046, 0.054, 1.98, segs=12, center=(0, 0, 0.12)), wood_col, xf, bone, split_deg=54.0)
    _add_weapon_piece(ctx, "StaffCapBot", kk.bm_cyl(0.056, 0.048, 0.14, segs=10, center=(0, 0, -0.84)), metal_col, xf, bone, split_deg=44.0)
    _add_weapon_piece(ctx, "StaffCollar", kk.bm_cyl(0.074, 0.095, 0.14, segs=12, center=(0, 0, 1.06)), metal_col, xf, bone, split_deg=44.0)

    # Four chunky prongs cradling the orb
    for i in range(4):
        a = i * math.pi * 0.5 + math.pi * 0.25
        ca, sa = math.cos(a), math.sin(a)
        pts = [(0.07 * ca, 0.07 * sa, 1.10), (0.17 * ca, 0.17 * sa, 1.24), (0.14 * ca, 0.14 * sa, 1.40)]
        _add_weapon_piece(ctx, f"StaffProng_{i}", kk.bm_sweep(pts, [(0.026, 0.026), (0.028, 0.028), (0.018, 0.018)], segs=6, subdivs=1),
                          metal_col, xf, bone, split_deg=42.0)

    orb = kk.bm_superblock(0.135, 0.135, 0.145, u_segs=14, v_segs=10, exp_xy=0.92, exp_z=0.92)
    bmesh.ops.transform(orb, matrix=Matrix.Translation((0, 0, 1.28)), verts=orb.verts)
    _add_weapon_piece(ctx, "StaffOrb", orb, orb_col, xf, bone, split_deg=None)


@register_part("weapon", "lantern", layer=5, standalone_weapon=True,
               description="Wrought-iron adventurer/herbalist hanging lantern with warm sunlit glass core")
def build_lantern(ctx, opts):
    xf, bone, is_standalone = _mount_transform(ctx.current_slot, opts)
    frame_col = opts.get("frame_color", "iron")
    core_col = opts.get("core_color", "amber")

    # Hang neatly below hand grip when held
    offset = Matrix.Translation((0, 0, -0.34)) if not is_standalone else Matrix.Identity(4)
    xf = xf @ offset

    _add_weapon_piece(ctx, "LanternHandle", kk.bm_box(0.15, 0.045, 0.05, bevel=0.010, center=(0, 0, 0.34)), frame_col, xf, bone, split_deg=42.0)
    _add_weapon_piece(ctx, "LanternRoof", kk.bm_cyl(0.18, 0.055, 0.14, segs=8, center=(0, 0, 0.20)), frame_col, xf, bone, split_deg=40.0)
    _add_weapon_piece(ctx, "LanternBase", kk.bm_cyl(0.15, 0.16, 0.065, segs=8, center=(0, 0, -0.16)), frame_col, xf, bone, split_deg=40.0)
    _add_weapon_piece(ctx, "LanternCore", kk.bm_cyl(0.105, 0.115, 0.26, segs=8, center=(0, 0, 0.00)), core_col, xf, bone, split_deg=50.0)
    for i in range(4):
        a = i * math.pi * 0.5 + math.pi * 0.25
        _add_weapon_piece(ctx, f"LanternBar_{i}", kk.bm_box(0.032, 0.032, 0.29, bevel=0.005, center=(0.125 * math.cos(a), 0.125 * math.sin(a), 0.00)),
                          frame_col, xf, bone, split_deg=40.0)


@register_part("weapon", "hand_axe", layer=5, standalone_weapon=True,
               description="Chunky KayKit bearded hand axe with banded wooden haft and broad steel blade")
def build_hand_axe(ctx, opts):
    xf, bone, _ = _mount_transform(ctx.current_slot, opts)
    wood_col = opts.get("wood_color", "wood")
    metal_col = opts.get("blade_color", "steel")
    iron_col = opts.get("collar_color", "iron")
    trim_col = opts.get("trim_color", "gold")

    _add_weapon_piece(ctx, "AxeHaft", kk.bm_cyl(0.044, 0.052, 1.18, segs=10, center=(0, 0, 0.28)), wood_col, xf, bone, split_deg=48.0)
    _add_weapon_piece(ctx, "AxePommel", kk.bm_cyl(0.060, 0.054, 0.10, segs=10, center=(0, 0, -0.32)), trim_col, xf, bone, split_deg=42.0)
    _add_weapon_piece(ctx, "AxeSocket", kk.bm_box(0.145, 0.125, 0.24, bevel=0.016, center=(0, 0, 0.72)), iron_col, xf, bone, split_deg=40.0)

    # Broad faceted axe blade sweeping outward (-X) in the X-Z plane
    blade_2d = [
        (-0.05, 0.62), (-0.18, 0.56), (-0.36, 0.48),
        (-0.42, 0.66), (-0.40, 0.86), (-0.32, 0.96),
        (-0.15, 0.86), (-0.05, 0.82),
    ]
    blade = kk.bm_extrude(blade_2d, thick=0.072, bevel=0.018, segs=1)
    _add_weapon_piece(ctx, "AxeBlade", blade, metal_col, xf, bone, split_deg=32.0)
    # Back counter-hammer poll (+X)
    _add_weapon_piece(ctx, "AxePoll", kk.bm_box(0.12, 0.11, 0.15, bevel=0.014, center=(0.11, 0, 0.72)), iron_col, xf, bone, split_deg=40.0)
