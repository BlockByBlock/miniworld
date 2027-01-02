"""Swappable KayKit-style headgear and facewear (hats, hoods, helmets, masks, circlets).

Each part declares hair_mode ('tucked' or 'hidden') and hides_zones (e.g. 'nose',
'mouth', 'ears', 'brows') so underlying hair and face parts never clip.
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


def _bm_hat_brim():
    bm = bmesh.new()
    u_segs = 18
    rad_steps = [
        (0.36, 0.028), (0.50, 0.022), (0.76, 0.004), (0.82, -0.018),
        (0.76, -0.044), (0.50, -0.042), (0.36, -0.028),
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
            ring.append(bm.verts.new((x, y, z_off + front_dip + right_curl + left_lift)))
        rings.append(ring)
    for k in range(len(rings)):
        r0, r1 = rings[k], rings[(k + 1) % len(rings)]
        for iu in range(u_segs):
            ni = (iu + 1) % u_segs
            bm.faces.new((r0[iu], r0[ni], r1[ni], r1[iu]))
    return bm


def _bm_hat_crown():
    bm = bmesh.new()
    u_segs = 16
    profile = [
        (0.455, 0.430, 0.00, 0.00), (0.458, 0.434, 0.12, 0.00),
        (0.422, 0.402, 0.30, 0.00), (0.365, 0.355, 0.45, 0.018),
        (0.285, 0.290, 0.51, 0.042), (0.115, 0.145, 0.48, 0.078),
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


@register_part("headgear", "slouch_hat", layer=4, hair_mode="hat",
               conflicts=("wizard_hat", "hood", "knight_helm"),
               description="Wide-brimmed feathered slouch hat with ribbon band and buckle")
def build_slouch_hat(ctx, opts):
    hat_col = opts.get("color", "primary")
    band_col = opts.get("band_color", "accent")
    buckle_col = opts.get("buckle_color", "gold")
    feather_col = opts.get("feather_color", "feather")
    show_feather = opts.get("feather", True)

    hat_loc = (0.0, -0.015, 1.865)
    hat_rot = (math.radians(-6.0), math.radians(-5.5), math.radians(3.0))
    hat_mat = Matrix.Translation(hat_loc) @ Euler(hat_rot, 'XYZ').to_matrix().to_4x4()

    ctx.add("HatBrim", _bm_hat_brim(), hat_col, "head", loc=hat_loc, rot=hat_rot, grad_range=(1.76, 2.02), split_deg=54.0)
    ctx.add("HatCrown", _bm_hat_crown(), hat_col, "head", loc=hat_loc, rot=hat_rot, grad_range=(1.85, 2.40), split_deg=54.0)

    band_bm = kk.bm_lathe([(0.466, 0.015), (0.486, 0.032), (0.474, 0.165), (0.448, 0.178)], segs=16, scale_x=1.00, scale_y=0.95)
    ctx.add("HatBand", band_bm, band_col, "head", loc=hat_loc, rot=hat_rot, grad_range=(1.86, 2.08), split_deg=48.0)

    hb = bmesh.new()
    for off, dim in (
        ((0, 0, 0.052), (0.145, 0.044, 0.034)), ((0, 0, -0.052), (0.145, 0.044, 0.034)),
        ((-0.056, 0, 0), (0.034, 0.044, 0.135)), ((0.056, 0, 0), (0.034, 0.044, 0.135)),
    ):
        bmesh.ops.create_cube(hb, size=1.0, matrix=Matrix.Translation(off) @ Matrix.Diagonal((*dim, 1.0)))
    bmesh.ops.bevel(hb, geom=list(hb.edges), offset=0.006, segments=1, affect='EDGES', clamp_overlap=True)
    buck_local = Matrix.Translation((0.23, -0.395, 0.098)) @ Euler((0, 0, math.radians(28)), 'XYZ').to_matrix().to_4x4()
    bmesh.ops.transform(hb, matrix=hat_mat @ buck_local, verts=hb.verts)
    ctx.add("HatBuckle", hb, buckle_col, "head", grad_range=(1.88, 2.08), split_deg=40.0)

    if show_feather:
        f_pts = [(0.42, -0.08, 0.10), (0.51, -0.04, 0.25), (0.58, 0.04, 0.43), (0.60, 0.16, 0.59), (0.56, 0.29, 0.69)]
        f_bm = kk.bm_sweep(f_pts, [(0.022, 0.030), (0.032, 0.068), (0.034, 0.085), (0.026, 0.062), (0.012, 0.024)],
                           segs=6, subdivs=1, ref_up=(1, 0, 0))
        bmesh.ops.transform(f_bm, matrix=hat_mat, verts=f_bm.verts)
        ctx.add("HatFeather", f_bm, feather_col, "head", grad_range=(1.95, 2.60), split_deg=54.0)


@register_part("headgear", "wizard_hat", layer=4, hair_mode="hat",
               conflicts=("slouch_hat", "hood", "knight_helm"),
               description="KayKit Mage-style crooked tall pointed hat with chunky faceted brim and band")
def build_wizard_hat(ctx, opts):
    hat_col = opts.get("color", "primary")
    band_col = opts.get("band_color", "accent")
    buckle_col = opts.get("buckle_color", "gold")

    # Chunky drooping faceted brim matching KayKit Mage_Hat thickness (~0.10)
    brim = kk.bm_lathe([
        (0.38, 1.80), (0.72, 1.74), (0.88, 1.72), (0.90, 1.80),
        (0.76, 1.88), (0.46, 1.94),
    ], segs=10, scale_x=1.03, scale_y=0.98)
    ctx.add("WizBrim", brim, hat_col, "head", rot=(math.radians(-6.0), 0, math.radians(18.0)), grad_range=(1.72, 1.96), split_deg=34.0)

    cone_pts = [(0.0, -0.02, 1.89), (0.02, 0.03, 2.15), (0.05, 0.13, 2.40), (0.11, 0.28, 2.59), (0.16, 0.42, 2.64)]
    cone_rads = [(0.45, 0.43), (0.31, 0.30), (0.19, 0.18), (0.085, 0.085), (0.022, 0.022)]
    ctx.add("WizCone", kk.bm_sweep(cone_pts, cone_rads, segs=10, subdivs=1, ref_up=(1, 0, 0)),
            hat_col, "head", grad_range=(1.89, 2.66), split_deg=38.0)

    band = kk.bm_lathe([(0.44, 1.90), (0.482, 1.918), (0.448, 2.045), (0.408, 2.055)], segs=10, scale_x=1.01, scale_y=0.96)
    ctx.add("WizBand", band, band_col, "head", grad_range=(1.90, 2.06), split_deg=36.0)
    ctx.add("WizBuckle", kk.bm_box(0.165, 0.062, 0.145, bevel=0.014), buckle_col, "head",
            loc=(0.0, -0.468, 1.978), split_deg=38.0)


@register_part("headgear", "hood", layer=4, hides_zones=("ears",), hair_mode="hooded",
               conflicts=("slouch_hat", "wizard_hat", "knight_helm"),
               description="Draped KayKit adventurer/herbalist cloth hood with brow lip and rear point")
def build_hood(ctx, opts):
    hood_col = opts.get("color", "primary")
    trim_col = opts.get("trim_color", "gold")

    bm = bmesh.new()
    u_segs = 18
    # Open-front spherical cowl wrapping cleanly around back, sides, and brow of head
    # Stations from back tip (t=0) forward to front face opening (t=1)
    stations = [
        # (y_center, z_center, rx, rz, open_front_arc)
        (0.56, 1.62, 0.10, 0.12, False),
        (0.45, 1.64, 0.36, 0.34, False),
        (0.24, 1.63, 0.535, 0.448, False),
        (0.00, 1.61, 0.542, 0.455, False),
        (-0.22, 1.60, 0.530, 0.446, False),
        (-0.36, 1.59, 0.486, 0.422, False),
    ]
    rings = []
    for yc, zc, rx, rz, _ in stations:
        ring = []
        for iu in range(u_segs):
            a = 2.0 * math.pi * (iu / u_segs)
            ca, sa = math.cos(a), math.sin(a)
            sx = math.copysign(abs(ca) ** 0.78, ca)
            sz = math.copysign(abs(sa) ** 0.78, sa)
            # Lift bottom slightly at chin so hood drapes cleanly onto collar/shoulders
            z = zc + rz * sz
            if z < 1.24:
                z = 1.24 + (z - 1.24) * 0.25
            ring.append(bm.verts.new((rx * sx, yc, z)))
        rings.append(ring)

    # Close back tip + connect rings; leave front face opening open!
    tip = bm.verts.new((0.0, 0.64, 1.58))
    for iu in range(u_segs):
        ni = (iu + 1) % u_segs
        bm.faces.new((tip, rings[0][ni], rings[0][iu]))
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for iu in range(u_segs):
            ni = (iu + 1) % u_segs
            bm.faces.new((r0[iu], r0[ni], r1[ni], r1[iu]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.048)
    ctx.add("HoodCowl", bm, hood_col, "head", grad_range=(1.22, 2.08), split_deg=54.0)

    # Seamless trim lip wrapping from chin up around brow and back to chin
    lip_pts = []
    for iu in range(21):
        a = math.radians(-90.0 + 360.0 * (iu / 20.0))
        ca, sa = math.cos(a), math.sin(a)
        sx = math.copysign(abs(ca) ** 0.78, ca)
        sz = math.copysign(abs(sa) ** 0.78, sa)
        z = max(1.255, 1.59 + 0.428 * sz)
        lip_pts.append((0.492 * sx, -0.376, z))
    ctx.add("HoodTrim", kk.bm_sweep(lip_pts, [(0.025, 0.030)] * len(lip_pts), segs=6, subdivs=1),
            trim_col, "head", grad_range=(1.24, 2.06), split_deg=48.0)


@register_part("headgear", "knight_helm", layer=4, hides_zones=("ears", "brows"), hair_mode="hidden",
               conflicts=("slouch_hat", "wizard_hat", "hood"),
               description="KayKit Knight-style open-visor steel helmet with crest ridge and plume")
def build_knight_helm(ctx, opts):
    metal_col = opts.get("color", "steel")
    trim_col = opts.get("trim_color", "gold")
    plume_col = opts.get("plume_color", "accent")
    show_plume = opts.get("plume", True)

    # Main dome wrapping skull cleanly while leaving face window open in front
    dome = kk.bm_superblock(0.510, 0.485, 0.340, u_segs=18, v_segs=10, exp_xy=0.72, exp_z=0.74, flatten_bot=0.18)
    ctx.add("HelmDome", dome, metal_col, "head", loc=(0.0, 0.015, 1.790), grad_range=(1.50, 2.16), split_deg=50.0)

    # Back & side cheek plates framing the face cleanly
    bm_cheek = bmesh.new()
    z_rows = [(1.25, 0.495, 0.460, 42.0), (1.46, 0.505, 0.470, 46.0), (1.66, 0.510, 0.475, 50.0)]
    u_steps = 14
    grid = []
    for z, rx, ry, gap_deg in z_rows:
        a0 = math.radians(-90.0 + gap_deg)
        a1 = math.radians(270.0 - gap_deg)
        row = []
        for i in range(u_steps + 1):
            a = a0 + (a1 - a0) * (i / u_steps)
            ca, sa = math.cos(a), math.sin(a)
            sx = math.copysign(abs(ca) ** 0.75, ca)
            sy = math.copysign(abs(sa) ** 0.75, sa)
            row.append(bm_cheek.verts.new((rx * sx, -0.015 + ry * sy, z)))
        grid.append(row)
    for r in range(len(grid) - 1):
        for i in range(u_steps):
            bm_cheek.faces.new((grid[r][i], grid[r][i + 1], grid[r + 1][i + 1], grid[r + 1][i]))
    bmesh.ops.recalc_face_normals(bm_cheek, faces=bm_cheek.faces)
    bmesh.ops.solidify(bm_cheek, geom=list(bm_cheek.faces), thickness=0.042)
    ctx.add("HelmCheeks", bm_cheek, metal_col, "head", grad_range=(1.24, 1.72), split_deg=46.0)

    # Raised brow visor bar + gold forehead trim + continuous center crest ridge
    visor_pts = [(-0.46, -0.22, 1.69), (-0.28, -0.47, 1.71), (0.0, -0.52, 1.70), (0.28, -0.47, 1.71), (0.46, -0.22, 1.69)]
    ctx.add("HelmVisorRim", kk.bm_sweep(visor_pts, [(0.042, 0.055)] * len(visor_pts), segs=6, subdivs=1),
            trim_col, "head", grad_range=(1.64, 1.78), split_deg=42.0)

    crest_pts = [
        (0.0, -0.485, 1.74), (0.0, -0.455, 1.98), (0.0, -0.22, 2.135),
        (0.0, 0.04, 2.165), (0.0, 0.30, 2.135), (0.0, 0.485, 1.96), (0.0, 0.505, 1.75),
    ]
    ctx.add("HelmCrest", kk.bm_sweep(crest_pts, [(0.040, 0.044), (0.048, 0.050), (0.054, 0.056), (0.058, 0.060), (0.052, 0.054), (0.044, 0.046), (0.036, 0.038)],
                                     segs=6, subdivs=1, ref_up=(1, 0, 0)),
            trim_col, "head", grad_range=(1.74, 2.22), split_deg=42.0)

    if show_plume:
        p_pts = [(0.0, -0.02, 2.18), (0.0, 0.18, 2.34), (0.0, 0.44, 2.32), (0.0, 0.62, 2.12), (0.0, 0.66, 1.88)]
        ctx.add("HelmPlume", kk.bm_sweep(p_pts, [(0.055, 0.045), (0.095, 0.075), (0.115, 0.088), (0.088, 0.065), (0.038, 0.030)],
                                         segs=8, subdivs=2, ref_up=(1, 0, 0)),
                plume_col, "head", grad_range=(1.84, 2.42), split_deg=None)


@register_part("headgear", "circlet", layer=4,
               description="Gilded brow circlet with center faceted gem (keeps full hair visible)")
def build_circlet(ctx, opts):
    band_col = opts.get("color", "gold")
    gem_col = opts.get("gem_color", "gem")
    band = kk.bm_lathe([(0.478, 1.765), (0.502, 1.775), (0.502, 1.835), (0.478, 1.845)], segs=18, scale_x=1.01, scale_y=0.95)
    ctx.add("CircletBand", band, band_col, "head", loc=(0.0, -0.015, 0.0), grad_range=(1.76, 1.85), split_deg=44.0)
    ctx.add("CircletGem", kk.bm_superblock(0.062, 0.044, 0.082, u_segs=8, v_segs=5, exp_xy=0.45, exp_z=0.50),
            gem_col, "head", loc=(0.0, -0.495, 1.815), grad_range=(1.73, 1.90), split_deg=35.0)


def _bm_bandana_wrap():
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
            ct, st = math.cos(theta), math.sin(theta)
            front, back = max(0.0, -st), max(0.0, st)
            z_top = 1.430 + 0.095 * (front ** 1.5) - 0.025 * (back ** 1.3)
            z_bot = 1.255 - 0.200 * (front ** 2.3) + 0.045 * (back ** 1.2)
            z = z_bot + (z_top - z_bot) * t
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
            ring.append(bm.verts.new((rx * spow(ct, 0.78), -0.025 + ry * spow(st, 0.78), z)))
        rings.append(ring)

    for r in range(len(rings) - 1):
        for iu in range(u_segs):
            ni = (iu + 1) % u_segs
            bm.faces.new((rings[r][iu], rings[r][ni], rings[r + 1][ni], rings[r + 1][iu]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.030)
    return bm


@register_part("facewear", "bandana_mask", layer=4, hides_zones=("nose", "mouth"),
               description="Sculpted lower-face bandana mask with V-bib, back knot, and twin tails")
def build_bandana_mask(ctx, opts):
    col = opts.get("color", "accent")
    ctx.add("BandanaMask", _bm_bandana_wrap(), col, "head", grad_range=(1.05, 1.54), split_deg=52.0)
    ctx.add("BandanaKnot", kk.bm_superblock(0.095, 0.078, 0.072, u_segs=10, v_segs=6, exp_xy=0.80, exp_z=0.80),
            col, "head", loc=(0.0, 0.430, 1.385), grad_range=(1.30, 1.47), split_deg=None)
    for sx, side, dz_end, dx_end in ((1, "L", 1.07, 0.22), (-1, "R", 1.13, -0.18)):
        t_pts = [
            (sx * 0.03, 0.435, 1.38),
            (sx * 0.11, 0.495, 1.28),
            (dx_end * 0.85, 0.540, (1.28 + dz_end) * 0.5),
            (dx_end, 0.562, dz_end),
        ]
        ctx.add(f"BandanaTail_{side}",
                kk.bm_sweep(t_pts, [(0.030, 0.024), (0.048, 0.022), (0.056, 0.020), (0.018, 0.014)],
                            segs=6, subdivs=1, ref_up=(0, 1, 0)),
                col, "head", grad_range=(1.05, 1.42), split_deg=52.0)


@register_part("facewear", "eyepatch", layer=4,
               description="Leather eye patch with diagonal head strap over the right eye")
def build_eyepatch(ctx, opts):
    col = opts.get("color", "leather_dark")
    ctx.add("EyePatchCup", kk.bm_superblock(0.088, 0.042, 0.082, u_segs=10, v_segs=6, exp_xy=0.78, exp_z=0.78),
            col, "head", loc=(-0.188, -0.448, 1.600), rot=(0, 0, -0.18), split_deg=46.0)
    strap_pts = [
        (-0.46, -0.15, 1.56), (-0.36, -0.37, 1.59), (-0.18, -0.46, 1.61),
        (0.08, -0.45, 1.72), (0.36, -0.32, 1.80), (0.46, 0.02, 1.76),
    ]
    ctx.add("EyePatchStrap", kk.bm_sweep(strap_pts, [(0.018, 0.022)] * len(strap_pts), segs=4, subdivs=1),
            col, "head", split_deg=44.0)
