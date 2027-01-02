"""Character assembly context for modular KayKit-style character generation.

Manages semantic color palettes (compiled into an 8x4 KayKit vertical-gradient
atlas), body-zone masking, layered clearance envelopes, Blender collections for
editable .blend masters, and hybrid attachment of external/bundled GLB parts.
"""

import math
import os
import subprocess
import tempfile

try:
    import bpy
    import bmesh
    from mathutils import Euler, Matrix
except ImportError:
    bpy = None
    bmesh = None
    Euler = None
    Matrix = None

# Semantic role -> (row, col) slot in the standard 8x4 KayKit vertical-gradient atlas.
SEMANTIC_SLOTS = {
    "skin": (0, 0),
    "eyes": (0, 1),
    "mouth": (0, 2),
    "steel": (0, 3),
    "iron": (0, 4),
    "hair": (0, 5),
    "leather": (0, 6),
    "leather_dark": (0, 7),

    "cloth": (1, 0),
    "primary": (1, 1),
    "secondary": (1, 2),
    "lining": (1, 3),
    "gold": (1, 4),
    "bronze": (1, 5),
    "amber": (1, 6),
    "gem": (1, 7),

    "wood": (2, 0),
    "brows": (2, 1),
    "purple": (2, 2),
    "magenta": (2, 3),
    "olive": (2, 4),
    "accent": (2, 5),
    "arcane": (2, 6),
    "feather": (2, 7),
}

# Friendly aliases so recipe authors can write natural color names.
SEMANTIC_ALIASES = {
    "metal": "steel",
    "metal_dark": "iron",
    "shirt": "cloth",
    "trousers": "secondary",
    "boots": "leather",
    "trim": "gold",
    "grip": "wood",
    "flask": "olive",
}

DEFAULT_SEMANTIC_PALETTE = {
    "skin": ("#f5ccab", "#f2a87e"),
    "eyes": ("#393139", "#0b0b0e"),
    "mouth": ("#e69f79", "#c87b58"),
    "steel": ("#c4cdd6", "#646e78"),
    "iron": ("#757e86", "#353c42"),
    "hair": ("#8f5436", "#462315"),
    "leather": ("#b2704f", "#763928"),
    "leather_dark": ("#7d4833", "#46231a"),

    "cloth": ("#f7f6f2", "#bcc5cc"),
    "primary": ("#4375bd", "#1d315e"),
    "secondary": ("#3a404f", "#1d2029"),
    "lining": ("#2c4880", "#131e3d"),
    "gold": ("#fbd262", "#b87424"),
    "bronze": ("#d99d3b", "#8a4d19"),
    "amber": ("#fff6a6", "#e89226"),
    "gem": ("#54c2e8", "#1d5b8c"),

    "wood": ("#b8764c", "#6b3822"),
    "brows": ("#633520", "#2f170e"),
    "purple": ("#706899", "#1d1d36"),
    "magenta": ("#ce186b", "#781d4f"),
    "olive": ("#5a8249", "#284522"),
    "accent": ("#c9382e", "#6b151e"),
    "arcane": ("#c8d854", "#268999"),
    "feather": ("#f2a23a", "#9e4918"),
}


def _darken_hex(hex_str, factor=0.58):
    h = hex_str.lstrip("#")
    r = max(0, min(255, int(round(int(h[0:2], 16) * factor))))
    g = max(0, min(255, int(round(int(h[2:4], 16) * factor))))
    b = max(0, min(255, int(round(int(h[4:6], 16) * factor))))
    return f"#{r:02x}{g:02x}{b:02x}"


def resolve_role(role):
    if isinstance(role, tuple):
        return role
    key = SEMANTIC_ALIASES.get(role, role)
    if key not in SEMANTIC_SLOTS:
        raise KeyError(f"Unknown palette color role '{role}'. Known roles: {', '.join(sorted(SEMANTIC_SLOTS))}")
    return SEMANTIC_SLOTS[key]


def build_atlas_palette(overrides=None):
    """Compile semantic color overrides into an {(row, col): (top_hex, bot_hex)} atlas table."""
    merged = dict(DEFAULT_SEMANTIC_PALETTE)
    for raw_key, val in (overrides or {}).items():
        key = SEMANTIC_ALIASES.get(raw_key, raw_key)
        if key not in SEMANTIC_SLOTS:
            raise KeyError(f"Unknown palette override '{raw_key}'. Known roles: {', '.join(sorted(SEMANTIC_SLOTS))}")
        if isinstance(val, str):
            merged[key] = (val, _darken_hex(val))
        elif isinstance(val, (list, tuple)) and len(val) == 2:
            merged[key] = (str(val[0]), str(val[1]))
        else:
            raise ValueError(f"Palette color '{raw_key}' must be '#hex' or ['#top', '#bot'], got {val!r}")
    return {SEMANTIC_SLOTS[k]: v for k, v in merged.items()}


class CharacterContext:
    """Shared build state passed to every modular part builder during character assembly."""

    def __init__(self, name, mat, arm, *, expression="calm", hidden_zones=(), hair_mode="full",
                 clearance=None, body_scale=None, cols=8, rows=4, glow_mat=None):
        self.name = name
        self.mat = mat
        self.glow_mat = glow_mat
        self.arm = arm
        self.expression = expression
        self.hidden_zones = set(hidden_zones)
        self.hair_mode = hair_mode
        self.clearance = {
            "torso_r": 0.0,
            "waist_r": 0.0,
            "back_y": 0.0,
            "shoulder_z": 0.0,
            "boot_r": 0.0,
            **(clearance or {}),
        }
        self.body_scale = {
            "torso_x": 1.0,
            "torso_y": 1.0,
            "shoulder_x": 1.0,
            **(body_scale or {}),
        }
        self.cols = cols
        self.rows = rows
        self.parts = []
        self.glow_parts = []
        self.tags = {}
        self.slot_tris = {}
        self.current_slot = "base"
        self._collections = {}

    def is_hidden(self, zone):
        return zone in self.hidden_zones

    def get_collection(self, col_name):
        if col_name in self._collections:
            return self._collections[col_name]
        col = bpy.data.collections.get(col_name) or bpy.data.collections.new(col_name)
        if col.name not in bpy.context.scene.collection.children:
            bpy.context.scene.collection.children.link(col)
        self._collections[col_name] = col
        return col

    def _move_to_collection(self, obj, col_name):
        col = self.get_collection(col_name)
        for existing in list(obj.users_collection):
            existing.objects.unlink(obj)
        col.objects.link(obj)

    def add(self, name, bm, color, bone, *, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1),
            grad_range=None, solid_v=None, flip=False, split_deg=54.0, flat_all=False,
            glow=False, collection=None):
        """Finalize a bmesh into the active character using a semantic color role or (row, col)."""
        import kaykit_kit as kk

        target_list = self.glow_parts if glow else self.parts
        use_mat = (self.glow_mat or kk.get_glow_material()) if glow else self.mat
        rc = None if glow else resolve_role(color)

        obj = kk.make_obj(
            name, bm, rc, bone, use_mat, target_list, self.tags,
            cols=self.cols, rows=self.rows,
            loc=loc, rot=rot, scale=scale,
            grad_range=grad_range, solid_v=solid_v, flip=flip,
            split_deg=split_deg, flat_all=flat_all,
        )
        col_name = collection or f"Slot_{self.current_slot}"
        self._move_to_collection(obj, col_name)
        tris = sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
        self.slot_tris[self.current_slot] = self.slot_tris.get(self.current_slot, 0) + tris
        return obj

    def attach_glb(self, model_path, bone, *, loc=(0, 0, 0), rot_deg=(0, 0, 0), scale=1.0,
                   recolor=None, grad_range=None, name_prefix="Attached"):
        """Hybrid kitbash helper: import an external or bundled GLB and bind it to a bone socket."""
        import kaykit_kit as kk

        with tempfile.TemporaryDirectory() as tmp:
            unpacked = os.path.join(tmp, "part.glb")
            subprocess.run(["node", kk.UNPACK_SCRIPT, model_path, unpacked], check=True, stdout=subprocess.DEVNULL)
            before = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=unpacked)
            added = [o for o in bpy.data.objects if o not in before]

        meshes = [o for o in added if o.type == 'MESH']
        for o in added:
            if o.type != 'MESH':
                bpy.data.objects.remove(o, do_unlink=True)

        sx, sy, sz = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
        rot_rad = tuple(math.radians(a) for a in rot_deg)
        xf = Matrix.Translation(loc) @ Euler(rot_rad, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))

        attached = []
        for idx, obj in enumerate(meshes):
            obj.parent = None
            for mod in list(obj.modifiers):
                if mod.type == 'ARMATURE':
                    obj.modifiers.remove(mod)
            obj.vertex_groups.clear()
            obj.matrix_world = xf @ obj.matrix_world
            obj.name = f"{name_prefix}_{idx}"
            if recolor is not None:
                kk.assign_uv(obj, resolve_role(recolor), self.mat, cols=self.cols, rows=self.rows, grad_range=grad_range)
            self.parts.append(obj)
            if bone:
                self.tags[obj.name] = bone
            self._move_to_collection(obj, "Slot_attachments")
            tris = sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
            self.slot_tris["attachments"] = self.slot_tris.get("attachments", 0) + tris
            attached.append(obj)
        return attached
