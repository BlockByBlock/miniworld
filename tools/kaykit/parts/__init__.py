"""Registry and conflict/zone resolver for modular KayKit character parts.

Works both inside Blender and in plain Python (for fast recipe validation and
part catalog discovery without launching Blender).
"""

from dataclasses import dataclass, field

# Canonical slot order (base first, then body/outfit, then layered accessories & equipment).
SLOT_ORDER = (
    "base",
    "legs",
    "torso",
    "arms",
    "shoulders",
    "hair",
    "facial_hair",
    "headgear",
    "facewear",
    "waist",
    "hips",
    "back",
    "hand_r",
    "hand_l",
)

# Slots that accept a list of multiple simultaneously worn items.
MULTI_SLOTS = frozenset({"waist", "hips", "headgear", "facewear"})

HAIR_MODE_RANK = {"full": 0, "hat": 1, "tucked": 1, "hooded": 2, "hidden": 3}


@dataclass(frozen=True)
class PartSpec:
    slot: str
    part_id: str
    builder: object
    layer: int = 1
    hides_zones: tuple = ()
    hair_mode: str = None
    conflicts: tuple = ()
    clearance: dict = field(default_factory=dict)
    description: str = ""
    standalone_weapon: bool = False


_REGISTRY = {}


def register_part(
    slot,
    part_id,
    *,
    layer=1,
    hides_zones=(),
    hair_mode=None,
    conflicts=(),
    clearance=None,
    description="",
    standalone_weapon=False,
):
    """Decorator registering a modular part builder under (slot, part_id)."""
    if slot not in SLOT_ORDER and slot != "weapon":
        raise ValueError(f"Unknown part slot: {slot}")

    def _wrap(fn):
        spec = PartSpec(
            slot=slot,
            part_id=part_id,
            builder=fn,
            layer=layer,
            hides_zones=tuple(hides_zones),
            hair_mode=hair_mode,
            conflicts=tuple(conflicts),
            clearance=dict(clearance or {}),
            description=description,
            standalone_weapon=standalone_weapon,
        )
        _REGISTRY.setdefault(slot, {})[part_id] = spec
        return fn

    return _wrap


def load_all_parts():
    """Import every built-in part module so all @register_part decorators execute."""
    from . import accessories, base_body, hair, headgear, outfits, weapons  # noqa: F401


def get_part(slot, part_id):
    load_all_parts()
    # Weapons can be referenced by hand_r or hand_l slots using the shared 'weapon' registry.
    lookup_slot = "weapon" if slot in ("hand_r", "hand_l") else slot
    bucket = _REGISTRY.get(lookup_slot, {})
    if part_id not in bucket:
        avail = ", ".join(sorted(bucket.keys())) or "(none)"
        raise KeyError(f"Unknown part '{part_id}' for slot '{slot}'. Available: {avail}")
    return bucket[part_id]


def list_parts():
    """Return {slot: [{id, description, hides_zones, hair_mode, clearance}]} for all registered parts."""
    load_all_parts()
    out = {}
    slots = [s for s in SLOT_ORDER if s in _REGISTRY] + ([ "weapon" ] if "weapon" in _REGISTRY else [])
    for slot in slots:
        out[slot] = [
            {
                "id": spec.part_id,
                "description": spec.description,
                "layer": spec.layer,
                "hides_zones": list(spec.hides_zones),
                "hair_mode": spec.hair_mode,
                "conflicts": list(spec.conflicts),
                "clearance": dict(spec.clearance),
            }
            for _, spec in sorted(_REGISTRY[slot].items())
        ]
    return out


def _normalize_entry(entry):
    """Accept either 'part_id' string or {'id': 'part_id', ...options} dict."""
    if entry is None:
        return None
    if isinstance(entry, str):
        return {"id": entry, "options": {}}
    if isinstance(entry, dict) and "id" in entry:
        opts = {k: v for k, v in entry.items() if k != "id"}
        return {"id": entry["id"], "options": opts}
    raise ValueError(f"Invalid part entry: {entry!r}")


def resolve_recipe(recipe):
    """Validate a character recipe and resolve part specs, hidden zones, hair mode, and clearances.

    Returns a dict with:
      - name, rig, expression, base_id, base_options
      - selections: list of (slot, PartSpec, options) in deterministic build order
      - hidden_zones: sorted list of masked base-body zones
      - hair_mode: 'full' | 'tucked' | 'hidden'
      - clearance: merged clearance dict (max per key across all equipped parts)
      - attachments: list of external GLB attachment dicts
      - errors: list of validation error strings (empty if valid)
    """
    load_all_parts()
    errors = []
    if not isinstance(recipe, dict):
        return {"errors": ["Recipe must be a JSON object"]}

    name = recipe.get("name") or "Character"
    rig = recipe.get("rig", "shared/heroes/rogue.glb")
    expression = recipe.get("expression", "calm")
    if expression not in ("calm", "stern", "smile"):
        errors.append(f"Invalid expression '{expression}' (expected calm, stern, or smile)")

    parts_cfg = recipe.get("parts") or {}
    if not isinstance(parts_cfg, dict):
        errors.append("'parts' must be an object mapping slot -> part id (or list of part ids)")
        parts_cfg = {}

    # Validate base preset
    base_entry = _normalize_entry(recipe.get("base", "adventurer"))
    base_spec = None
    try:
        base_spec = get_part("base", base_entry["id"])
    except KeyError as exc:
        errors.append(str(exc))

    # Validate all slot entries
    chosen = []
    chosen_ids = set()
    for slot, raw in parts_cfg.items():
        if slot not in SLOT_ORDER or slot == "base":
            errors.append(f"Unknown part slot '{slot}'. Valid slots: {', '.join(s for s in SLOT_ORDER if s != 'base')}")
            continue
        if raw is None:
            continue
        if isinstance(raw, list):
            if slot not in MULTI_SLOTS:
                errors.append(f"Slot '{slot}' only accepts a single part, not a list")
                continue
            entries = raw
        else:
            entries = [raw]
        for item in entries:
            try:
                norm = _normalize_entry(item)
            except ValueError as exc:
                errors.append(str(exc))
                continue
            if norm is None or norm["id"] == "none":
                continue
            try:
                spec = get_part(slot, norm["id"])
            except KeyError as exc:
                errors.append(str(exc))
                continue
            chosen.append((slot, spec, norm["options"]))
            chosen_ids.add(f"{slot}:{spec.part_id}")
            chosen_ids.add(spec.part_id)

    # Check mutual-exclusion conflicts declared by parts
    for slot, spec, _ in chosen:
        for conflict in spec.conflicts:
            if conflict in chosen_ids and conflict != spec.part_id and conflict != f"{slot}:{spec.part_id}":
                errors.append(f"Part '{slot}:{spec.part_id}' conflicts with '{conflict}'")

    # Aggregate hidden zones, strictest hair mode, and max clearance envelope
    hidden_zones = set()
    hair_mode = "full"
    clearance = {"torso_r": 0.0, "waist_r": 0.0, "back_y": 0.0, "shoulder_z": 0.0, "boot_r": 0.0}

    for _, spec, _ in chosen:
        hidden_zones.update(spec.hides_zones)
        if spec.hair_mode and HAIR_MODE_RANK.get(spec.hair_mode, 0) > HAIR_MODE_RANK[hair_mode]:
            hair_mode = spec.hair_mode
        for k, v in spec.clearance.items():
            clearance[k] = max(clearance.get(k, 0.0), float(v))

    # Deterministic build order: SLOT_ORDER index, then layer
    slot_idx = {s: i for i, s in enumerate(SLOT_ORDER)}
    chosen.sort(key=lambda item: (item[1].layer, slot_idx.get(item[0], 99)))

    attachments = recipe.get("attachments") or []
    if not isinstance(attachments, list):
        errors.append("'attachments' must be a list of GLB attachment objects")
        attachments = []

    return {
        "name": name,
        "rig": rig,
        "expression": expression,
        "base_spec": base_spec,
        "base_options": base_entry["options"] if base_entry else {},
        "selections": chosen,
        "hidden_zones": sorted(hidden_zones),
        "hair_mode": hair_mode,
        "clearance": clearance,
        "attachments": attachments,
        "errors": errors,
    }
