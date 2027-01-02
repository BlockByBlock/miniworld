"""Swappable KayKit-style hairstyles and facial hair.

Every hairstyle automatically respects ctx.hair_mode ('full', 'tucked', or
'hidden') so wearing a hat, hood, or closed helmet never causes hair clipping.
"""

import math
import kaykit_kit as kk
from . import register_part


@register_part("hair", "tousled_short", layer=2,
               description="Rugged short hair with side locks and brow sweep (auto-tucks cleanly under hats/hoods)")
def build_tousled_short(ctx, opts):
    if ctx.hair_mode == "hidden":
        return
    col = opts.get("color", "hair")
    hat_mode = ctx.hair_mode in ("hat", "tucked", "hooded")
    hooded = ctx.hair_mode == "hooded"

    if hat_mode:
        rx = 0.455 if hooded else 0.482
        ctx.add("HairBack", kk.bm_superblock(rx, 0.340, 0.285, u_segs=14, v_segs=8, exp_xy=0.72, exp_z=0.74),
                col, "head", loc=(0.0, 0.135, 1.685), grad_range=(1.40, 1.94), split_deg=None)
    else:
        ctx.add("HairCrown", kk.bm_superblock(0.495, 0.458, 0.355, u_segs=14, v_segs=10, exp_xy=0.68, exp_z=0.72),
                col, "head", loc=(0.0, 0.045, 1.715), grad_range=(1.36, 2.08), split_deg=None)
        # Sculpted faceted top sweeps for open-air silhouette
        for idx, (pts, rads) in enumerate((
            ([(-0.22, -0.26, 1.96), (-0.06, -0.36, 2.05), (0.14, -0.32, 2.02)], [(0.055, 0.050), (0.088, 0.072), (0.048, 0.044)]),
            ([(0.04, -0.14, 2.04), (0.20, -0.18, 2.08), (0.36, -0.08, 1.98)], [(0.060, 0.052), (0.082, 0.066), (0.048, 0.044)]),
        )):
            ctx.add(f"HairTuft_{idx}", kk.bm_sweep(pts, rads, segs=8, subdivs=1),
                    col, "head", grad_range=(1.88, 2.12), split_deg=44.0)

    for sx, side in ((1, "L"), (-1, "R")):
        h_pts = [
            (sx * 0.33, -0.27, 1.81),
            (sx * 0.43, -0.13, 1.72),
            (sx * 0.45,  0.05, 1.63),
            (sx * 0.41,  0.22, 1.54),
        ]
        ctx.add(f"HairSide_{side}",
                kk.bm_sweep(h_pts, [(0.072, 0.062), (0.088, 0.072), (0.086, 0.068), (0.058, 0.052)],
                            segs=8, subdivs=1),
                col, "head", grad_range=(1.48, 1.88), split_deg=None)

    if hat_mode:
        bang_pts = [(-0.28, -0.35, 1.84), (-0.08, -0.442, 1.82), (0.14, -0.432, 1.81), (0.31, -0.34, 1.82)]
        ctx.add("HairBang",
                kk.bm_sweep(bang_pts, [(0.055, 0.050), (0.068, 0.058), (0.062, 0.052), (0.045, 0.044)],
                            segs=8, subdivs=1),
                col, "head", grad_range=(1.75, 1.90), split_deg=None)
    else:
        # Clean asymmetric swept forelock framing the forehead instead of a flat cylinder bar
        bang_l = [(-0.08, -0.41, 1.93), (0.14, -0.44, 1.88), (0.34, -0.35, 1.82)]
        bang_r = [(-0.06, -0.41, 1.93), (-0.24, -0.41, 1.88), (-0.37, -0.31, 1.81)]
        ctx.add("HairBang_L", kk.bm_sweep(bang_l, [(0.062, 0.052), (0.074, 0.058), (0.046, 0.042)], segs=8, subdivs=1),
                col, "head", grad_range=(1.76, 1.98), split_deg=48.0)
        ctx.add("HairBang_R", kk.bm_sweep(bang_r, [(0.058, 0.048), (0.066, 0.052), (0.044, 0.040)], segs=8, subdivs=1),
                col, "head", grad_range=(1.76, 1.98), split_deg=48.0)


@register_part("hair", "parted_bob", layer=2,
               description="KayKit Adventurer-style parted bob framing an open forehead (full drape under hats, tight tuck under hoods)")
def build_parted_bob(ctx, opts):
    if ctx.hair_mode == "hidden":
        return
    col = opts.get("color", "hair")
    hooded = ctx.hair_mode == "hooded"
    under_hat = ctx.hair_mode in ("hat", "tucked")

    if hooded:
        ctx.add("HairBackTucked", kk.bm_superblock(0.450, 0.295, 0.245, u_segs=14, v_segs=8, exp_xy=0.74, exp_z=0.76),
                col, "head", loc=(0.0, 0.125, 1.655), grad_range=(1.40, 1.90), split_deg=None)
    elif under_hat:
        # Full KayKit Mage-style rear bob + side curtains draping cleanly below the hat brim!
        ctx.add("HairBackBob", kk.bm_superblock(0.492, 0.360, 0.345, u_segs=14, v_segs=8, exp_xy=0.70, exp_z=0.74),
                col, "head", loc=(0.0, 0.125, 1.545), grad_range=(1.18, 1.88), split_deg=None)
        for sx, side in ((1, "L"), (-1, "R")):
            curtain = [
                (sx * 0.34, -0.30, 1.82), (sx * 0.45, -0.18, 1.62),
                (sx * 0.47, -0.12, 1.38), (sx * 0.45, -0.16, 1.18),
            ]
            ctx.add(f"HairCurtain_{side}",
                    kk.bm_sweep(curtain, [(0.075, 0.068), (0.092, 0.082), (0.088, 0.078), (0.048, 0.042)],
                                segs=8, subdivs=1),
                    col, "head", grad_range=(1.15, 1.86), split_deg=44.0)
    else:
        ctx.add("HairCap", kk.bm_superblock(0.492, 0.460, 0.345, u_segs=16, v_segs=10, exp_xy=0.72, exp_z=0.74),
                col, "head", loc=(0.0, 0.030, 1.740), grad_range=(1.40, 2.08), split_deg=None)
        ctx.add("HairBackBob", kk.bm_superblock(0.490, 0.340, 0.320, u_segs=14, v_segs=8, exp_xy=0.74, exp_z=0.76),
                col, "head", loc=(0.0, 0.165, 1.545), grad_range=(1.22, 1.86), split_deg=None)

    # Clean asymmetric parted front sweeps framing the open forehead
    x_side = 0.395 if hooded else 0.425
    left_sweep = [(0.06, -0.37, 1.88), (0.25, -0.40, 1.83), (x_side, -0.25, 1.66), (x_side + 0.01, -0.05, 1.46)]
    right_sweep = [(-0.04, -0.38, 1.88), (-0.24, -0.41, 1.82), (-x_side, -0.24, 1.65), (-x_side - 0.01, -0.05, 1.45)]
    for name, pts in (("HairSweep_L", left_sweep), ("HairSweep_R", right_sweep)):
        rads = [(0.068, 0.058), (0.084, 0.066), (0.078 if hooded else 0.092, 0.065 if hooded else 0.075), (0.058 if hooded else 0.068, 0.052 if hooded else 0.060)]
        ctx.add(name, kk.bm_sweep(pts, rads, segs=8, subdivs=2), col, "head", grad_range=(1.38, 1.95), split_deg=None)


@register_part("hair", "ponytail", layer=2,
               description="Swept-back hair with chunky high ponytail (auto-tucks tail under hats/hoods)")
def build_ponytail(ctx, opts):
    if ctx.hair_mode == "hidden":
        return
    col = opts.get("color", "hair")
    band_col = opts.get("band_color", "accent")
    tucked = ctx.hair_mode in ("hat", "tucked", "hooded")

    ctx.add("HairCrown",
            kk.bm_superblock(0.486, 0.442, 0.295 if tucked else 0.335, u_segs=16, v_segs=10, exp_xy=0.72, exp_z=0.74),
            col, "head", loc=(0.0, 0.038, 1.705 if tucked else 1.735), grad_range=(1.42, 2.06), split_deg=None)
    for sx, side in ((1, "L"), (-1, "R")):
        pts = [(sx * 0.16, -0.38, 1.86), (sx * 0.36, -0.30, 1.78), (sx * 0.44, -0.08, 1.66)]
        ctx.add(f"HairTemple_{side}", kk.bm_sweep(pts, [(0.060, 0.052), (0.076, 0.064), (0.068, 0.058)], segs=8, subdivs=1),
                col, "head", grad_range=(1.58, 1.90), split_deg=None)

    z_tie = 1.62 if tucked else 1.74
    ctx.add("PonytailBand", kk.bm_cyl(0.086, 0.086, 0.065, segs=12),
            band_col, "head", loc=(0.0, 0.465, z_tie), rot=(math.radians(72), 0, 0), split_deg=48.0)
    tail_pts = [
        (0.0, 0.47, z_tie),
        (0.0, 0.59, z_tie - 0.07),
        (0.0, 0.65, z_tie - 0.25),
        (0.0, 0.60, z_tie - 0.46),
    ]
    ctx.add("PonytailDrop",
            kk.bm_sweep(tail_pts, [(0.065, 0.065), (0.115, 0.105), (0.125, 0.110), (0.048, 0.045)], segs=10, subdivs=2),
            col, "head", grad_range=(z_tie - 0.50, z_tie + 0.06), split_deg=None)


@register_part("facial_hair", "beard_full", layer=3,
               description="Chunky KayKit jaw-hugging faceted beard and mustache (skipped if mouth is masked)")
def build_beard_full(ctx, opts):
    if ctx.is_hidden("mouth"):
        return
    import bmesh
    col = opts.get("color", "hair")

    # Jaw-hugging faceted wrap from ear to ear with chunky tapered KayKit beard point
    bm = bmesh.new()
    # u_angles across front jaw (-155 deg to -25 deg where -90 is center front -Y)
    u_steps = 10
    z_rows = [
        # (z_center, rx, ry, front_drop)
        (1.485, 0.462, 0.448, -0.020),
        (1.365, 0.478, 0.472, -0.065),
        (1.235, 0.415, 0.478, -0.115),
        (1.135, 0.240, 0.468, -0.125),
    ]
    grid = []
    for zc, rx, ry, fdrop in z_rows:
        row = []
        for i in range(u_steps + 1):
            a = math.radians(-162.0 + 144.0 * (i / u_steps))
            ca, sa = math.cos(a), math.sin(a)
            front = max(0.0, -sa)
            sx = math.copysign(abs(ca) ** 0.72, ca)
            sy = math.copysign(abs(sa) ** 0.72, sa)
            z = zc + fdrop * (front ** 1.6)
            row.append(bm.verts.new((rx * sx, -0.020 + ry * sy, z)))
        grid.append(row)
    for r in range(len(grid) - 1):
        for i in range(u_steps):
            bm.faces.new((grid[r][i], grid[r][i + 1], grid[r + 1][i + 1], grid[r + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.075)
    ctx.add("BeardJaw", bm, col, "head", grad_range=(1.02, 1.50), split_deg=36.0)

    # Chunky beveled mustache sitting just below the nose
    for sx, side in ((1, "L"), (-1, "R")):
        m_pts = [(0.0, -0.478, 1.452), (sx * 0.12, -0.474, 1.442), (sx * 0.24, -0.432, 1.396)]
        ctx.add(f"Mustache_{side}", kk.bm_sweep(m_pts, [(0.042, 0.036), (0.048, 0.040), (0.028, 0.024)], segs=6, subdivs=1),
                col, "head", grad_range=(1.36, 1.49), split_deg=40.0)


@register_part("facial_hair", "mustache", layer=3,
               description="Chunky curved KayKit mustache (skipped if mouth is masked)")
def build_mustache(ctx, opts):
    if ctx.is_hidden("mouth"):
        return
    col = opts.get("color", "hair")
    for sx, side in ((1, "L"), (-1, "R")):
        m_pts = [(0.0, -0.468, 1.452), (sx * 0.10, -0.462, 1.444), (sx * 0.20, -0.420, 1.418)]
        ctx.add(f"Mustache_{side}", kk.bm_sweep(m_pts, [(0.038, 0.032), (0.044, 0.036), (0.022, 0.020)], segs=6, subdivs=1),
                col, "head", grad_range=(1.39, 1.49), split_deg=40.0)
