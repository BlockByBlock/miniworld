"""Reusable Blender 4.x library for building KayKit-style models for Forgotten Crypt.

Matches the measured proportions, smooth-organic + EdgeSplit-bevel shading,
single vertical-gradient atlas finish (roughness=0.5, metallic=0.0), and
23-bone Rig_Medium skeleton of KayKit's bundled models in public/assets/models/.
"""

import math
import os
import subprocess
import tempfile
try:
    import bpy
    import bmesh
    from mathutils import Euler, Matrix, Vector
except ImportError:
    bpy = None
    bmesh = None
    Euler = None
    Matrix = None
    Vector = None

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
UNPACK_SCRIPT = os.path.join(REPO_ROOT, "tools", "kaykit", "unpack-ref.mjs")

# Measured KayKit Adventure Hero anchor dimensions (Blender Z-up, facing -Y).
HERO = {
    "wingspan_x": 0.971,
    "head_center": (0.0, -0.025, 1.585),
    "head_radii": (0.450, 0.425, 0.368),
    "eye_x": 0.184, "eye_y": -0.436, "eye_z": 1.598,
    "nose_pos": (0.0, -0.452, 1.525), "nose_radii": (0.078, 0.072, 0.058),
    "mouth_z": 1.404, "ear_x": 0.460, "ear_z": 1.520,
    "torso_z": (0.354, 1.309), "torso_x": 0.426,
    "belt_z": (0.625, 0.768), "hem_z": (0.354, 0.518),
    "arm_z": 1.107, "hand_x": 0.878, "handslot_r": (-0.883, 0.0, 1.049),
    "leg_x": 0.171, "boot_z": (0.0, 0.320), "boot_front_y": -0.280,
    "cape_z": (0.080, 1.210),
}

# Default 8x4 KayKit-matched vertical-gradient swatch table: (row, col) -> (top_hex, bot_hex).
# Callers can copy and override slots for character-specific colors while keeping skin/leather consistent.
KAYKIT_BASE_PALETTE = {
    (0, 0): ("#f5ccab", "#f2a87e"),  # Skin (1:1 matched to KayKit Adventurers)
    (0, 1): ("#393139", "#0b0b0e"),  # Matte dark charcoal (eyes / shadow)
    (0, 2): ("#e69f79", "#c87b58"),  # Subtle lip / mouth shadow
    (0, 3): ("#b5bec6", "#5e686d"),  # Steel / silver metal
    (0, 4): ("#757e86", "#3d4448"),  # Dark iron
    (0, 5): ("#8f5436", "#462315"),  # Warm chestnut hair
    (0, 6): ("#b2704f", "#763928"),  # Leather boots / belt (matched to KayKit)
    (0, 7): ("#7d4833", "#46231a"),  # Dark leather soles / straps

    (1, 0): ("#f7f6f2", "#bcc5cc"),  # Crisp alabaster white cloth
    (1, 1): ("#ece6d8", "#b9b09e"),  # Parchment / bone / book pages
    (1, 2): ("#4375bd", "#1d315e"),  # Royal sapphire blue
    (1, 3): ("#2c4880", "#131e3d"),  # Deep navy shadow / trousers
    (1, 4): ("#fbd262", "#b87424"),  # Burnished gold
    (1, 5): ("#d99d3b", "#8a4d19"),  # Antique gold
    (1, 6): ("#fff6a6", "#e89226"),  # Sunlit crystal / amber orb
    (1, 7): ("#54c2e8", "#1d5b8c"),  # Cerulean gem

    (2, 0): ("#b8764c", "#6b3822"),  # Polished wood shaft
    (2, 1): ("#633520", "#2f170e"),  # Dark brown brows / wood
    (2, 2): ("#706899", "#1d1d36"),  # KayKit arcane purple
    (2, 3): ("#ce186b", "#781d4f"),  # KayKit magenta cape
    (2, 4): ("#4d8c4a", "#224a28"),  # Forest green tunic
    (2, 5): ("#c9382e", "#6b151e"),  # Crimson banner / cloak
    (2, 6): ("#c8d854", "#268999"),  # KayKit arcane green orb
    (2, 7): ("#e67b39", "#80361d"),  # KayKit warm orange band
}


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def generate_gradient_atlas(out_png_path, palette=None, cols=8, rows=4, size=512):
    """Write a crisp KayKit-style vertical-gradient PNG atlas (requires Pillow or Blender image API)."""
    pal = palette or KAYKIT_BASE_PALETTE
    os.makedirs(os.path.dirname(os.path.abspath(out_png_path)), exist_ok=True)
    cw, ch = size // cols, size // rows

    def hex2rgb(h):
        h = h.lstrip("#")
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

    try:
        from PIL import Image
        img = Image.new("RGB", (size, size), (128, 128, 128))
        px = img.load()
        for (r, c), (ct, cb) in pal.items():
            rt, gt, bt = hex2rgb(ct)
            rb, gb, bb = hex2rgb(cb)
            x0, y0 = c * cw, r * ch
            for dy in range(ch):
                t = dy / max(ch - 1, 1)
                rgb = (int(round(rt * (1 - t) + rb * t)),
                       int(round(gt * (1 - t) + gb * t)),
                       int(round(bt * (1 - t) + bb * t)))
                for dx in range(cw):
                    px[x0 + dx, y0 + dy] = rgb
        img.save(out_png_path)
    except ImportError:
        # Pure-Blender fallback if Pillow is absent in Blender's embedded Python.
        bimg = bpy.data.images.new("_atlas_tmp", width=size, height=size, alpha=False)
        buf = [0.5, 0.5, 0.5, 1.0] * (size * size)
        for (r, c), (ct, cb) in pal.items():
            rt, gt, bt = [v / 255.0 for v in hex2rgb(ct)]
            rb, gb, bb = [v / 255.0 for v in hex2rgb(cb)]
            x0, y0 = c * cw, r * ch
            for dy in range(ch):
                t = dy / max(ch - 1, 1)
                py = size - 1 - (y0 + dy)
                cr, cg, cb_v = rt * (1 - t) + rb * t, gt * (1 - t) + gb * t, bt * (1 - t) + bb * t
                row_off = py * size
                for dx in range(cw):
                    idx = (row_off + x0 + dx) * 4
                    buf[idx] = cr; buf[idx + 1] = cg; buf[idx + 2] = cb_v; buf[idx + 3] = 1.0
        bimg.pixels.foreach_set(buf)
        bimg.filepath_raw = out_png_path
        bimg.file_format = 'PNG'
        bimg.save()
        bpy.data.images.remove(bimg)
    return out_png_path


def get_material(name, tex_path, roughness=0.5, metallic=0.0):
    """Create or reuse a KayKit-matched Principled BSDF material (roughness=0.5, metallic=0.0)."""
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(tex_path, check_existing=True)
    img.name = f"{name}_texture"
    img.pack()
    tex.image = img
    tex.extension = 'EXTEND'
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def get_glow_material(rgb=(1.0, 0.78, 0.28), strength=1.8, name="Glow"):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (rgb[0] * 0.55, rgb[1] * 0.55, rgb[2] * 0.55, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.25
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def assign_uv(obj, rc, mat, cols=8, rows=4, grad_range=None, solid_v=None, flip=False):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    row, col = rc
    inset = 0.12
    u_mid = (col + 0.5) / float(cols)
    v_bot = 1.0 - (row + 1.0 - inset) / float(rows)
    v_top = 1.0 - (row + inset) / float(rows)

    if solid_v is not None:
        vv = v_bot + (v_top - v_bot) * solid_v
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                uv_layer[li].uv = (u_mid, vv)
        return

    bpy.context.view_layer.update()
    zs = [(obj.matrix_world @ v.co).z for v in mesh.vertices]
    zmin, zmax = grad_range if grad_range else (min(zs), max(zs))
    span = max(zmax - zmin, 1e-5)
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            t = max(0.0, min(1.0, (zs[vi] - zmin) / span))
            if flip:
                t = 1.0 - t
            uv_layer[li].uv = (u_mid, v_bot + (v_top - v_bot) * t)


def make_obj(name, bm, rc, bone, mat, parts, tags, cols=8, rows=4,
             loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1),
             grad_range=None, solid_v=None, flip=False, split_deg=54.0, flat_all=False):
    """Finalize bmesh into a Blender object with KayKit smooth-wall + EdgeSplit-bevel shading."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    if rc is not None:
        assign_uv(obj, rc, mat, cols=cols, rows=rows, grad_range=grad_range, solid_v=solid_v, flip=flip)
    else:
        obj.data.materials.append(mat)
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")

    if flat_all:
        mesh.polygons.foreach_set("use_smooth", [False] * len(mesh.polygons))
    else:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        if split_deg is not None:
            bpy.ops.object.select_all(action='DESELECT')
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            mod = obj.modifiers.new("EdgeSplit", 'EDGE_SPLIT')
            mod.use_edge_angle = True
            mod.split_angle = math.radians(split_deg)
            bpy.ops.object.modifier_apply(modifier=mod.name)
            obj.select_set(False)
    mesh.update()
    parts.append(obj)
    if bone is not None:
        tags[obj.name] = bone
    return obj


# ── PRIMITIVES ──────────────────────────────────────────────────────────────
def bm_superblock(rx, ry, rz, u_segs=16, v_segs=10, exp_xy=0.78, exp_z=0.78, taper_z=0.0,
                  flatten_bot=0.0, flatten_top=0.0):
    bm = bmesh.new()
    rings = []

    def spow(v, e):
        return math.copysign(abs(v) ** e, v)

    for iv in range(1, v_segs):
        phi = -math.pi * 0.5 + math.pi * (iv / v_segs)
        cp, sp = math.cos(phi), math.sin(phi)
        z = rz * spow(sp, exp_z)
        if flatten_bot > 0 and z < -rz * (1.0 - flatten_bot):
            z = -rz * (1.0 - flatten_bot)
        if flatten_top > 0 and z > rz * (1.0 - flatten_top):
            z = rz * (1.0 - flatten_top)
        sc = 1.0 + taper_z * (z / max(rz, 1e-5))
        ring = []
        for iu in range(u_segs):
            theta = 2.0 * math.pi * ((iu + 0.5) / u_segs)
            x = rx * sc * spow(cp, exp_z) * spow(math.cos(theta), exp_xy)
            y = ry * sc * spow(cp, exp_z) * spow(math.sin(theta), exp_xy)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    zb = max(-rz, -rz * (1.0 - flatten_bot)) if flatten_bot > 0 else -rz
    zt = min(rz, rz * (1.0 - flatten_top)) if flatten_top > 0 else rz
    vb = bm.verts.new((0, 0, zb))
    vt = bm.verts.new((0, 0, zt))
    for iu in range(u_segs):
        ni = (iu + 1) % u_segs
        bm.faces.new((vb, rings[0][ni], rings[0][iu]))
        bm.faces.new((vt, rings[-1][iu], rings[-1][ni]))
    for r in range(len(rings) - 1):
        for iu in range(u_segs):
            ni = (iu + 1) % u_segs
            bm.faces.new((rings[r][iu], rings[r][ni], rings[r + 1][ni], rings[r + 1][iu]))
    return bm


def bm_lathe(profile, segs=16, scale_x=1.0, scale_y=1.0, cap_bot=True, cap_top=True):
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            ring = []
            for i in range(segs):
                a = 2.0 * math.pi * ((i + 0.5) / segs)
                ring.append(bm.verts.new((r * scale_x * math.cos(a), r * scale_y * math.sin(a), z)))
            rings.append(ring)
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        if len(r0) == 1:
            for i in range(segs):
                bm.faces.new((r0[0], r1[(i + 1) % segs], r1[i]))
        elif len(r1) == 1:
            for i in range(segs):
                bm.faces.new((r0[i], r0[(i + 1) % segs], r1[0]))
        else:
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    if cap_bot and len(rings[0]) > 2:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top and len(rings[-1]) > 2:
        bm.faces.new(rings[-1])
    return bm


def bm_box(sx, sy, sz, bevel=0.0, segs=1, center=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(center) @ Matrix.Diagonal((sx, sy, sz, 1.0)))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs,
                        affect='EDGES', clamp_overlap=True, profile=0.5)
    return bm


def bm_cyl(r1, r2, h, segs=14, center=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r1, radius2=r2, depth=h, matrix=Matrix.Translation(center))
    return bm


def bm_extrude(pts_2d, thick=0.05, bevel=0.01, segs=1):
    bm = bmesh.new()
    f = [bm.verts.new((x, -thick * 0.5, z)) for (x, z) in pts_2d]
    b = [bm.verts.new((x, thick * 0.5, z)) for (x, z) in pts_2d]
    bm.faces.new(f)
    bm.faces.new(list(reversed(b)))
    n = len(pts_2d)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((f[i], b[i], b[ni], f[ni]))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs,
                        affect='EDGES', clamp_overlap=True, profile=0.5)
    return bm


def _catmull(pts, subdivs=2):
    if len(pts) < 2 or subdivs <= 1:
        return [Vector(p) for p in pts]
    vp = [Vector(p) for p in pts]
    ext = [vp[0] + (vp[0] - vp[1])] + vp + [vp[-1] + (vp[-1] - vp[-2])]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        steps = subdivs if i < len(ext) - 3 else subdivs + 1
        for s in range(steps):
            t = s / subdivs
            if i == len(ext) - 3 and s == subdivs:
                out.append(p2.copy())
                continue
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return out


def bm_sweep(pts, radii, segs=8, subdivs=1, cap_start=True, cap_end=True, ref_up=None):
    vpts = _catmull(pts, subdivs)
    rads = []
    if len(radii) < 2 or subdivs <= 1:
        rads = list(radii)
    else:
        for i in range(len(radii) - 1):
            a, b = radii[i], radii[i + 1]
            for s in range(subdivs):
                t = s / subdivs
                rads.append((a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t) if isinstance(a, tuple) else a * (1 - t) + b * t)
        rads.append(radii[-1])
    bm = bmesh.new()
    rings = []
    prev_n, prev_t = None, None
    for i, p in enumerate(vpts):
        t = (vpts[1] - vpts[0]).normalized() if i == 0 else ((vpts[-1] - vpts[-2]).normalized() if i == len(vpts) - 1 else (vpts[i + 1] - vpts[i - 1]).normalized())
        if prev_n is None:
            up = Vector(ref_up) if ref_up else (Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((0, 1, 0)))
            n = (up - t * up.dot(t)).normalized()
        else:
            n = prev_t.rotation_difference(t) @ prev_n
            n = (n - t * n.dot(t)).normalized()
        b = t.cross(n).normalized()
        prev_n, prev_t = n, t
        rx, ry = rads[i] if isinstance(rads[i], tuple) else (rads[i], rads[i])
        ring = [bm.verts.new(p + n * (math.cos(2 * math.pi * ((s + 0.5) / segs)) * rx) + b * (math.sin(2 * math.pi * ((s + 0.5) / segs)) * ry)) for s in range(segs)]
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    if cap_start:
        bm.faces.new(list(reversed(rings[0])))
    if cap_end:
        bm.faces.new(rings[-1])
    return bm


# ── REUSABLE KAYKIT HERO BODY BUILDERS ──────────────────────────────────────
def bm_kaykit_nose():
    """Sloped KayKit nose bridge blending smoothly out of the upper face down to a soft beveled tip."""
    bm = bmesh.new()
    # Cross-section stations from top bridge (flush at y=-0.435) -> protruding tip -> tucked underside
    stations = [
        # (z, y_back, y_front, half_w_back, half_w_front)
        (1.615, -0.410, -0.448, 0.056, 0.036),
        (1.560, -0.412, -0.486, 0.068, 0.048),
        (1.512, -0.412, -0.506, 0.076, 0.056),
        (1.482, -0.410, -0.484, 0.066, 0.046),
        (1.464, -0.410, -0.448, 0.048, 0.030),
    ]
    rings = []
    for z, yb, yf, wb, wf in stations:
        ym = 0.5 * (yb + yf)
        wm = max(wb, wf) * 0.96
        rings.append([
            bm.verts.new((-wb, yb, z)),
            bm.verts.new((-wm, ym, z)),
            bm.verts.new((-wf, yf, z)),
            bm.verts.new((+wf, yf, z)),
            bm.verts.new((+wm, ym, z)),
            bm.verts.new((+wb, yb, z)),
        ])
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        n = len(r0)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bm_kaykit_mouth(expression="calm"):
    """Flush two-lip KayKit mouth wedge matching real Mage/Knight/Rogue lip crease geometry."""
    bm = bmesh.new()
    # Slight curve across X, flush with skull front (y ~ -0.448..-0.456), crisp center lip crease
    xs = [-0.092, -0.048, 0.0, 0.048, 0.092]
    if expression == "smile":
        zc_curve = [1.421, 1.412, 1.409, 1.412, 1.421]
    elif expression == "stern":
        zc_curve = [1.407, 1.415, 1.418, 1.415, 1.407]
    else:
        zc_curve = [1.414, 1.413, 1.412, 1.413, 1.414]

    # 4 vertical profile rows: top edge (flush), upper-lip ridge, center crease, lower-lip edge
    prof = [
        (+0.015, -0.436),
        (+0.004, -0.454),
        (-0.002, -0.442),
        (-0.016, -0.451),
        (-0.022, -0.436),
    ]
    grid = []
    for dz, y_base in prof:
        row = []
        for x, zc in zip(xs, zc_curve):
            # Pull corners slightly back to follow curved jaw surface
            t_edge = (abs(x) / 0.092) ** 2
            y = y_base + 0.014 * t_edge
            scale_h = 1.0 - 0.55 * t_edge
            row.append(bm.verts.new((x, y, zc + dz * scale_h)))
        grid.append(row)
    for r in range(len(grid) - 1):
        for i in range(len(xs) - 1):
            bm.faces.new((grid[r][i], grid[r][i + 1], grid[r + 1][i + 1], grid[r + 1][i]))
    # Close back into skull so manifold
    for i in range(len(xs) - 1):
        bm.faces.new((grid[-1][i], grid[-1][i + 1], grid[0][i + 1], grid[0][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bm_kaykit_brow(sx, expression="calm"):
    """Chunky KayKit flat-beveled brow block matching real Knight/Mage/Rogue eyebrows."""
    bm = bmesh.new()
    # 4 stations along X from inner brow to temple, following curved forehead
    if expression == "stern":
        pts = [
            (sx * 0.105, -0.446, 1.706, 0.030),
            (sx * 0.180, -0.442, 1.732, 0.036),
            (sx * 0.255, -0.415, 1.744, 0.034),
            (sx * 0.312, -0.372, 1.730, 0.024),
        ]
    elif expression == "smile":
        pts = [
            (sx * 0.112, -0.446, 1.732, 0.028),
            (sx * 0.185, -0.442, 1.750, 0.033),
            (sx * 0.258, -0.414, 1.742, 0.030),
            (sx * 0.312, -0.372, 1.720, 0.022),
        ]
    else:
        pts = [
            (sx * 0.108, -0.446, 1.722, 0.029),
            (sx * 0.184, -0.442, 1.740, 0.034),
            (sx * 0.256, -0.414, 1.736, 0.031),
            (sx * 0.312, -0.372, 1.718, 0.023),
        ]
    rings = []
    for x, yf, z, hz in pts:
        yb = yf + 0.060
        rings.append([
            bm.verts.new((x, yf, z - hz)),
            bm.verts.new((x, yf, z + hz)),
            bm.verts.new((x, yb, z + hz)),
            bm.verts.new((x, yb, z - hz)),
        ])
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(4):
            ni = (i + 1) % 4
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]) if sx > 0 else (r0[ni], r0[i], r1[i], r1[ni]))
    bm.faces.new(list(reversed(rings[0])) if sx > 0 else rings[0])
    bm.faces.new(rings[-1] if sx > 0 else list(reversed(rings[-1])))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.010, segments=1, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def add_kaykit_head(mat, parts, tags, sw_skin=(0, 0), sw_eye=(0, 1), sw_brow=(2, 1), sw_mouth=(0, 2),
                    expression="calm", eye_style="classic", cols=8, rows=4):
    """Build KayKit-matched head, ears, flush faceted eyes, chunky brows, sloped nose bridge, and flush lip crease."""
    kw = dict(mat=mat, parts=parts, tags=tags, cols=cols, rows=rows)
    make_obj("HeadSkull", bm_superblock(*HERO["head_radii"], u_segs=14, v_segs=10, exp_xy=0.64, exp_z=0.68, taper_z=0.04),
             sw_skin, "head", loc=HERO["head_center"], grad_range=(1.22, 1.96), split_deg=None, **kw)
    for sx, side in ((1, "L"), (-1, "R")):
        make_obj(f"Ear_{side}", bm_superblock(0.088, 0.064, 0.132, u_segs=10, v_segs=6, exp_xy=0.72, exp_z=0.76),
                 sw_skin, "head", loc=(sx * HERO["ear_x"], 0.012, HERO["ear_z"]), rot=(0, sx * 0.08, -sx * 0.16),
                 grad_range=(1.36, 1.68), split_deg=None, **kw)
        # Flush low-poly oval eye (matches Knight/Mage y_front ~ -0.452 instead of bulging outward)
        make_obj(f"Eye_{side}", bm_superblock(0.050, 0.026, 0.062, u_segs=10, v_segs=6, exp_xy=0.68, exp_z=0.68),
                 sw_eye, "head", loc=(sx * 0.190, -0.428, 1.606),
                 rot=(0, 0, sx * 0.14), solid_v=0.30, split_deg=50.0, **kw)
        if eye_style == "lash":
            make_obj(f"EyeLash_{side}", bm_box(0.036, 0.024, 0.022, bevel=0.004),
                     sw_eye, "head", loc=(sx * 0.236, -0.418, 1.644),
                     rot=(0, 0, sx * 0.24), solid_v=0.30, split_deg=44.0, **kw)
        make_obj(f"Brow_{side}", bm_kaykit_brow(sx, expression=expression),
                 sw_brow, "head", solid_v=0.38, split_deg=42.0, **kw)
    make_obj("Nose", bm_kaykit_nose(), sw_skin, "head", grad_range=(1.44, 1.64), split_deg=None, **kw)
    make_obj("Mouth", bm_kaykit_mouth(expression=expression), sw_mouth, "head", solid_v=0.45, split_deg=38.0, **kw)


def add_kaykit_arms(mat, parts, tags, sw_sleeve, sw_cuff, sw_skin=(0, 0), sw_cuff_rim=None, cols=8, rows=4):
    """Build KayKit T-pose sleeves, beveled wrist cuffs, and single-piece rounded-mitten hands."""
    kw = dict(mat=mat, parts=parts, tags=tags, cols=cols, rows=rows)
    for sx, s in ((1, "l"), (-1, "r")):
        u = bm_cyl(0.112, 0.145, 0.34, segs=14)
        bmesh.ops.rotate(u, cent=(0, 0, 0), matrix=Euler((0, sx * math.pi * 0.5, 0), 'XYZ').to_matrix(), verts=u.verts)
        make_obj(f"SleeveU_{s}", u, sw_sleeve, f"upperarm.{s}", loc=(sx * 0.34, 0, 1.107), grad_range=(0.96, 1.26), split_deg=54.0, **kw)
        lo = bm_cyl(0.132, 0.112, 0.28, segs=14)
        bmesh.ops.rotate(lo, cent=(0, 0, 0), matrix=Euler((0, sx * math.pi * 0.5, 0), 'XYZ').to_matrix(), verts=lo.verts)
        make_obj(f"SleeveL_{s}", lo, sw_sleeve, f"lowerarm.{s}", loc=(sx * 0.59, 0, 1.107), grad_range=(0.96, 1.26), split_deg=54.0, **kw)
        cb = bm_cyl(0.146, 0.140, 0.095, segs=14)
        bmesh.ops.rotate(cb, cent=(0, 0, 0), matrix=Euler((0, sx * math.pi * 0.5, 0), 'XYZ').to_matrix(), verts=cb.verts)
        make_obj(f"Cuff_{s}", cb, sw_cuff, f"wrist.{s}", loc=(sx * 0.745, 0, 1.107), grad_range=(0.95, 1.26), split_deg=50.0, **kw)
        if sw_cuff_rim is not None:
            cr = bm_cyl(0.152, 0.148, 0.042, segs=14)
            bmesh.ops.rotate(cr, cent=(0, 0, 0), matrix=Euler((0, sx * math.pi * 0.5, 0), 'XYZ').to_matrix(), verts=cr.verts)
            make_obj(f"CuffRim_{s}", cr, sw_cuff_rim, f"wrist.{s}", loc=(sx * 0.798, 0, 1.107), grad_range=(0.95, 1.26), split_deg=48.0, **kw)
        make_obj(f"Hand_{s}", bm_superblock(0.105, 0.108, 0.105, u_segs=14, v_segs=8, exp_xy=0.80, exp_z=0.80),
                 sw_skin, f"hand.{s}", loc=(sx * 0.878, 0.0, 1.102), grad_range=(0.98, 1.22), split_deg=None, **kw)


def add_kaykit_boots(mat, parts, tags, sw_trouser=(1, 3), sw_boot=(0, 6), sw_sole=(0, 7), cols=8, rows=4):
    """Build KayKit trousers and smooth rounded leather boots grounded cleanly at z=0."""
    kw = dict(mat=mat, parts=parts, tags=tags, cols=cols, rows=rows)
    for sx, s in ((1, "l"), (-1, "r")):
        make_obj(f"Thigh_{s}", bm_cyl(0.105, 0.112, 0.28, segs=12, center=(sx * 0.171, 0.0, 0.39)),
                 sw_trouser, f"upperleg.{s}", grad_range=(0.25, 0.53), split_deg=54.0, **kw)
        make_obj(f"BootCuff_{s}", bm_cyl(0.125, 0.138, 0.092, segs=14, center=(sx * 0.171, -0.005, 0.268)),
                 sw_boot, f"lowerleg.{s}", grad_range=(0.20, 0.32), split_deg=50.0, **kw)
        make_obj(f"BootShaft_{s}", bm_cyl(0.112, 0.122, 0.16, segs=14, center=(sx * 0.171, -0.005, 0.165)),
                 sw_boot, f"lowerleg.{s}", grad_range=(0.08, 0.25), split_deg=50.0, **kw)
        make_obj(f"BootFoot_{s}", bm_superblock(0.120, 0.194, 0.088, u_segs=14, v_segs=8, exp_xy=0.78, exp_z=0.78, flatten_bot=0.28),
                 sw_boot, f"foot.{s}", loc=(sx * 0.171, -0.080, 0.082), grad_range=(0.02, 0.18), split_deg=None, **kw)
        make_obj(f"BootSole_{s}", bm_superblock(0.122, 0.198, 0.032, u_segs=14, v_segs=5, exp_xy=0.78, exp_z=0.60, flatten_bot=0.25),
                 sw_sole, f"foot.{s}", loc=(sx * 0.171, -0.080, 0.024), split_deg=48.0, **kw)


def add_kaykit_cape(mat, parts, tags, sw_cape, sw_trim=None, y_offset=0.0, cols=8, rows=4):
    """Build KayKit's smooth curved shield-cape reaching down near the boots."""
    kw = dict(mat=mat, parts=parts, tags=tags, cols=cols, rows=rows)
    cape_bm = bmesh.new()
    c_rows = [(1.19, 0.36, 0.30 + y_offset), (0.86, 0.45, 0.42 + y_offset),
              (0.46, 0.49, 0.45 + y_offset), (0.11, 0.43, 0.44 + y_offset)]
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
    make_obj("Cape", cape_bm, sw_cape, "spine", grad_range=(0.07, 1.22), split_deg=55.0, **kw)
    if sw_trim is not None:
        pts = [(u * 0.43, 0.44 + y_offset + (1.0 - u * u) * 0.09, 0.11 - (1.0 - u * u) * 0.045) for u in (-1, -0.66, -0.33, 0, 0.33, 0.66, 1)]
        make_obj("CapeTrim", bm_sweep(pts, [(0.028, 0.032)] * 7, segs=4, subdivs=1), sw_trim, "spine", split_deg=45.0, **kw)


def add_kaykit_belt(mat, parts, tags, sw_belt=(0, 6), sw_buckle=(1, 4), radius_offset=0.0, cols=8, rows=4):
    """Build KayKit's chunky beveled leather belt and rectangular frame buckle."""
    kw = dict(mat=mat, parts=parts, tags=tags, cols=cols, rows=rows)
    r_in = 0.345 + radius_offset
    r_out = 0.405 + radius_offset
    make_obj("Belt", bm_lathe([(r_in, 0.625), (r_out, 0.638), (r_out, 0.755), (r_in, 0.768)], segs=16, scale_x=1.01, scale_y=0.90),
             sw_belt, "hips", grad_range=(0.62, 0.77), split_deg=48.0, **kw)
    bk = bmesh.new()
    for off, dim in (
        ((0, 0, 0.068), (0.195, 0.055, 0.044)), ((0, 0, -0.068), (0.195, 0.055, 0.044)),
        ((-0.076, 0, 0), (0.044, 0.055, 0.180)), ((0.076, 0, 0), (0.044, 0.055, 0.180)),
        ((-0.020, -0.008, 0), (0.095, 0.036, 0.030)),
    ):
        bmesh.ops.create_cube(bk, size=1.0, matrix=Matrix.Translation(off) @ Matrix.Diagonal((*dim, 1.0)))
    bmesh.ops.bevel(bk, geom=list(bk.edges), offset=0.008, segments=1, affect='EDGES', clamp_overlap=True)
    make_obj("BeltBuckle", bk, sw_buckle, "hips", loc=(0, -0.375 - radius_offset * 0.90, 0.698), split_deg=40.0, **kw)


# ── RIG IMPORT & EXPORT ─────────────────────────────────────────────────────
def load_rig_from_repo(ref_model="shared/heroes/mage.glb"):
    """Unpack an in-game KayKit model into a temp file and keep only its clean Armature."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp_glb = os.path.join(tmp, "rig_ref.glb")
        subprocess.run(["node", UNPACK_SCRIPT, ref_model, tmp_glb], check=True, stdout=subprocess.DEVNULL)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=tmp_glb)
        added = [o for o in bpy.data.objects if o not in before]
        arm = next((o for o in added if o.type == 'ARMATURE'), None)
        for o in added:
            if o != arm:
                bpy.data.objects.remove(o, do_unlink=True)
        if arm is None:
            raise RuntimeError(f"No armature found in {ref_model}")
        return arm


def join_and_export(name, parts, tags, arm, out_glb, out_blend=None, glow_parts=None, save_unjoined_blend=False):
    """Assign bone vertex groups, join body (and optional glow) into 1-2 draw calls, and export GLB."""
    def prepare_parts(objs):
        for o in objs:
            if arm is not None:
                vg = o.vertex_groups.get(tags.get(o.name, "spine")) or o.vertex_groups.new(name=tags.get(o.name, "spine"))
                vg.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
            bpy.ops.object.select_all(action='DESELECT')
            bpy.context.view_layer.objects.active = o
            o.select_set(True)
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            o.select_set(False)
            if save_unjoined_blend and arm is not None:
                mod = o.modifiers.get("Armature") or o.modifiers.new("Armature", 'ARMATURE')
                mod.object = arm
                o.parent = arm

    def join_group(objs, mesh_name):
        if not objs:
            return None
        for o in objs:
            mod = o.modifiers.get("Armature")
            if mod:
                o.modifiers.remove(mod)
            o.parent = None
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        joined = bpy.context.active_object
        joined.name = mesh_name
        joined.data.name = mesh_name
        if arm is not None:
            mod = joined.modifiers.new("Armature", 'ARMATURE')
            mod.object = arm
            joined.parent = arm
        return joined

    glow_list = list(glow_parts or [])
    prepare_parts(parts)
    prepare_parts(glow_list)

    os.makedirs(os.path.dirname(os.path.abspath(out_glb)), exist_ok=True)
    if out_blend and save_unjoined_blend:
        os.makedirs(os.path.dirname(os.path.abspath(out_blend)), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=out_blend)

    body = join_group(parts, f"{name}_Body" if arm else name)
    glow = join_group(glow_list, f"{name}_Glow")

    if out_blend and not save_unjoined_blend:
        os.makedirs(os.path.dirname(os.path.abspath(out_blend)), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=out_blend)

    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format='GLB',
        use_selection=False,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_skins=bool(arm),
        export_all_influences=False,
        export_def_bones=False,
    )
    tris = sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in (body, glow) if o)
    print(f"EXPORTED {name}: tris={tris} -> {out_glb}")
    return body, glow, tris
