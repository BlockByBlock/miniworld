"""Zone-aware KayKit base character presets (adventurer, sturdy, slender).

Builds the underlying head, ears, eyes, brows, nose, and mouth while skipping
any body zones hidden by equipped headgear/facewear/outfits (preventing nose,
mouth, ear, or thigh clipping at the source).
"""

import kaykit_kit as kk
from . import register_part

try:
    import math
except ImportError:
    math = None


def _build_head_zones(ctx, *, head_scale=(1.0, 1.0, 1.0), eye_style="classic"):
    sx_h, sy_h, sz_h = head_scale
    rx, ry, rz = kk.HERO["head_radii"]
    if not ctx.is_hidden("skull"):
        ctx.add(
            "HeadSkull",
            kk.bm_superblock(rx * sx_h, ry * sy_h, rz * sz_h, u_segs=14, v_segs=10, exp_xy=0.64, exp_z=0.68, taper_z=0.04),
            "skin", "head", loc=kk.HERO["head_center"], grad_range=(1.22, 1.96), split_deg=None,
        )

    for sx, side in ((1, "L"), (-1, "R")):
        if not ctx.is_hidden("ears"):
            ctx.add(
                f"Ear_{side}",
                kk.bm_superblock(0.088, 0.064, 0.132, u_segs=10, v_segs=6, exp_xy=0.72, exp_z=0.76),
                "skin", "head",
                loc=(sx * kk.HERO["ear_x"] * sx_h, 0.012, kk.HERO["ear_z"]),
                rot=(0, sx * 0.08, -sx * 0.16),
                grad_range=(1.36, 1.68), split_deg=None,
            )
        if not ctx.is_hidden("eyes"):
            # Flush KayKit low-poly oval eye (matches Knight/Mage y_front ~ -0.452)
            ctx.add(
                f"Eye_{side}",
                kk.bm_superblock(0.050, 0.026, 0.062, u_segs=10, v_segs=6, exp_xy=0.68, exp_z=0.68),
                "eyes", "head",
                loc=(sx * 0.190, -0.428 * sy_h, 1.606),
                rot=(0, 0, sx * 0.14), solid_v=0.30, split_deg=50.0,
            )
            if eye_style == "lash":
                ctx.add(
                    f"EyeLash_{side}",
                    kk.bm_box(0.036, 0.024, 0.022, bevel=0.004),
                    "eyes", "head",
                    loc=(sx * 0.236, -0.418 * sy_h, 1.644),
                    rot=(0, 0, sx * 0.24), solid_v=0.30, split_deg=44.0,
                )
        if not ctx.is_hidden("brows"):
            ctx.add(
                f"Brow_{side}",
                kk.bm_kaykit_brow(sx, expression=ctx.expression),
                "brows", "head", solid_v=0.38, split_deg=42.0,
            )

    if not ctx.is_hidden("nose"):
        ctx.add(
            "Nose",
            kk.bm_kaykit_nose(),
            "skin", "head", grad_range=(1.44, 1.64), split_deg=None,
        )

    if not ctx.is_hidden("mouth"):
        ctx.add(
            "Mouth",
            kk.bm_kaykit_mouth(expression=ctx.expression),
            "mouth", "head", solid_v=0.45, split_deg=38.0,
        )


@register_part("base", "adventurer", layer=0, description="Standard KayKit Adventurer proportions (matches Rogue/Mage/Ranger 1:1)")
def build_adventurer_base(ctx, opts):
    ctx.body_scale.update({"torso_x": 1.0, "torso_y": 1.0, "shoulder_x": 1.0})
    _build_head_zones(ctx, eye_style=opts.get("eye_style", "classic"))


@register_part("base", "sturdy", layer=0, clearance={"torso_r": 0.020, "waist_r": 0.016},
               description="Broader chest & shoulder proportions for guards, knights, and brutes")
def build_sturdy_base(ctx, opts):
    ctx.body_scale.update({"torso_x": 1.06, "torso_y": 1.05, "shoulder_x": 1.04})
    _build_head_zones(ctx, eye_style=opts.get("eye_style", "classic"))


@register_part("base", "slender", layer=0,
               description="Slightly trimmer torso proportions for robed casters, clerics, and villagers")
def build_slender_base(ctx, opts):
    ctx.body_scale.update({"torso_x": 0.95, "torso_y": 0.95, "shoulder_x": 0.98})
    _build_head_zones(ctx, eye_style=opts.get("eye_style", "classic"))


def build_base_mannequin(ctx):
    """Add neutral mannequin torso, sleeves, hands, trousers, and boots for --base-only exports."""
    import bmesh
    from mathutils import Euler

    ctx.current_slot = "base"
    tx = ctx.body_scale["torso_x"]
    ty = ctx.body_scale["torso_y"]
    torso_prof = [
        (0.29, 0.46), (0.355, 0.56), (0.355, 0.72),
        (0.378, 0.96), (0.392, 1.15), (0.330, 1.26), (0.205, 1.30),
    ]
    ctx.add("BaseTorso", kk.bm_lathe(torso_prof, segs=14, scale_x=tx, scale_y=0.88 * ty),
            "cloth", "spine", grad_range=(0.46, 1.30), split_deg=54.0)
    for sx, s in ((1, "l"), (-1, "r")):
        u = kk.bm_cyl(0.110, 0.142, 0.34, segs=14)
        bmesh.ops.rotate(u, cent=(0, 0, 0), matrix=Euler((0, sx * math.pi * 0.5, 0), 'XYZ').to_matrix(), verts=u.verts)
        ctx.add(f"BaseArmU_{s}", u, "cloth", f"upperarm.{s}", loc=(sx * 0.34, 0, 1.107), grad_range=(0.96, 1.26))
        lo = kk.bm_cyl(0.126, 0.106, 0.32, segs=14)
        bmesh.ops.rotate(lo, cent=(0, 0, 0), matrix=Euler((0, sx * math.pi * 0.5, 0), 'XYZ').to_matrix(), verts=lo.verts)
        ctx.add(f"BaseArmL_{s}", lo, "skin", f"lowerarm.{s}", loc=(sx * 0.61, 0, 1.107), grad_range=(0.96, 1.26), split_deg=None)
        ctx.add(f"BaseHand_{s}", kk.bm_superblock(0.105, 0.108, 0.105, u_segs=14, v_segs=8, exp_xy=0.80, exp_z=0.80),
                "skin", f"hand.{s}", loc=(sx * 0.878, 0.0, 1.102), grad_range=(0.98, 1.22), split_deg=None)
        ctx.add(f"BaseThigh_{s}", kk.bm_cyl(0.105, 0.112, 0.28, segs=12, center=(sx * 0.171, 0.0, 0.39)),
                "secondary", f"upperleg.{s}", grad_range=(0.25, 0.53))
        ctx.add(f"BaseShin_{s}", kk.bm_cyl(0.110, 0.118, 0.24, segs=12, center=(sx * 0.171, -0.005, 0.20)),
                "leather", f"lowerleg.{s}", grad_range=(0.08, 0.32))
        ctx.add(f"BaseFoot_{s}", kk.bm_superblock(0.120, 0.194, 0.088, u_segs=14, v_segs=8, exp_xy=0.78, exp_z=0.78, flatten_bot=0.28),
                "leather", f"foot.{s}", loc=(sx * 0.171, -0.080, 0.082), grad_range=(0.02, 0.18), split_deg=None)
        ctx.add(f"BaseSole_{s}", kk.bm_superblock(0.122, 0.198, 0.032, u_segs=14, v_segs=5, exp_xy=0.78, exp_z=0.60, flatten_bot=0.25),
                "leather_dark", f"foot.{s}", loc=(sx * 0.171, -0.080, 0.024), split_deg=48.0)
