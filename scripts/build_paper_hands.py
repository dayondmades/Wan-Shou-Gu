import math
import os
import random
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

OUT_DIR = "/Users/apple/Documents/wan-shou-gu/art/characters/paper-hands"
TEX_DIR = os.path.join(OUT_DIR, "textures")
BLEND_OUT = os.path.join(OUT_DIR, "paper-hands_v001.blend")
GLB_OUT = "/Users/apple/Documents/wan-shou-gu/apps/web/public/models/paper-hands.glb"
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)

bpy.ops.wm.read_homefile(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30


def save_tex(arr_rgb_01: np.ndarray, path: str, name: str):
    h, w, _ = arr_rgb_01.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(arr_rgb_01, 0.0, 1.0)
    flipped = np.flipud(rgba)
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.pixels.foreach_set(flipped.ravel())
    img.file_format = "PNG"
    img.filepath_raw = path
    img.save()
    img.pack()
    return img


def make_textures():
    """Generate 2 crisp 512x512 atlases matching slasher & thrower sheets:
    1) paper_cloak_albedo.png: top half = tattered warm charcoal-grey cloth, bottom-left = pale bandage wraps, bottom-right = dark leather bandolier/rope
    2) paper_mask_albedo.png: left half = crumpled white paper mask with bold diagonal black ink slash + TWO dark eye gaps, right half = dark steel blade
    """
    rng = np.random.default_rng(404)
    W = H = 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    # 1. Cloak + Bandage + Leather Atlas
    cloak = np.zeros((H, W, 3), dtype=np.float32)
    weave = 0.5 + 0.5 * np.sin(xx * 0.65) * np.sin(yy * 0.65)
    noise = rng.normal(0.0, 0.035, (H, W)).astype(np.float32)

    # Top half (y: 0..256 -> UV v: 0.5..1.0): weathered ragged charcoal-brown/grey cloak
    base_val = 0.25 + weave * 0.04 + noise
    cloak[:256, :] = np.stack([base_val[:256] * 1.04, base_val[:256] * 0.99, base_val[:256] * 0.94], axis=-1)
    # Subtle tattered dark weathering blotches
    patch = np.sin(xx[:256] * 0.04) * np.cos(yy[:256] * 0.05) * 0.05
    cloak[:256, :] = np.clip(cloak[:256, :] + patch[..., None], 0.08, 0.55)

    # Bottom-left (y: 256..512, x: 0..256 -> UV u: 0..0.5, v: 0..0.5): pale cream-grey wrapped cloth bandages
    wrap_stripe = 0.5 + 0.5 * np.sin((yy[256:, :256] * 0.26 + xx[256:, :256] * 0.04))
    wrap_shadow = np.clip((wrap_stripe - 0.82) * 5.0, 0.0, 1.0) * 0.24
    band = 0.72 + noise[256:, :256] - wrap_shadow
    cloak[256:, :256] = np.stack([band * 1.04, band * 0.99, band * 0.88], axis=-1)

    # Bottom-right (y: 256..512, x: 256..512 -> UV u: 0.5..1.0, v: 0..0.5): worn brown leather bandolier & rope belt
    l_grain = 0.19 + weave[256:, 256:] * 0.04 + noise[256:, 256:]
    cloak[256:, 256:] = np.stack([l_grain * 1.38, l_grain * 0.96, l_grain * 0.68], axis=-1)

    img_cloak = save_tex(cloak, os.path.join(TEX_DIR, "paper_cloak_albedo.png"), "PaperCloakAlbedo")

    # 2. Crumpled Paper Mask (left half) + Steel Blade (right half)
    mask = np.ones((H, W, 3), dtype=np.float32)
    crease = (
        np.sin(xx * 0.08 + np.cos(yy * 0.07) * 2.4) * 0.07
        + np.cos(yy * 0.12 - xx * 0.06) * 0.05
        + rng.normal(0.0, 0.018, (H, W)).astype(np.float32)
    )
    paper_col = np.array([0.93, 0.90, 0.84], dtype=np.float32)
    mask[:, :256] = paper_col[None, None, :] + crease[:, :256, None]

    # Bold diagonal black calligraphic ink slash from top-right (186, 92) to bottom-left (68, 398)
    mx = xx[:, :256]
    my = yy[:, :256]
    x0, y0, x1, y1 = 186.0, 92.0, 68.0, 398.0
    vx, vy = x1 - x0, y1 - y0
    l2 = vx * vx + vy * vy
    t = np.clip(((mx - x0) * vx + (my - y0) * vy) / l2, 0.0, 1.0)
    dist = np.hypot(mx - (x0 + t * vx), my - (y0 + t * vy))
    brush_w = (11.0 + 9.0 * np.sin(t * math.pi)) * (1.0 - 0.15 * np.abs(t - 0.5))
    ink_slash = dist < brush_w

    # TWO sharp dark angled almond eye gaps flanking the slash (matching both reference sheets!)
    # Left eye gap around (84, 248) angled slightly inward-down
    ex_l = (mx - 84.0) * math.cos(0.32) + (my - 248.0) * math.sin(0.32)
    ey_l = -(mx - 84.0) * math.sin(0.32) + (my - 248.0) * math.cos(0.32)
    eye_l = ((ex_l / 22.0) ** 2 + (ey_l / 9.5) ** 2) < 1.0

    # Right eye gap around (174, 248) angled symmetrically inward-down
    ex_r = (mx - 174.0) * math.cos(-0.32) + (my - 248.0) * math.sin(-0.32)
    ey_r = -(mx - 174.0) * math.sin(-0.32) + (my - 248.0) * math.cos(-0.32)
    eye_r = ((ex_r / 22.0) ** 2 + (ey_r / 9.5) ** 2) < 1.0

    mask[:, :256][ink_slash | eye_l | eye_r] = np.array([0.04, 0.04, 0.05], dtype=np.float32)

    # Right half (x: 256..512): dark brushed steel curved blade + pale razor edge
    edge_grad = np.clip((xx[:, 256:] - 256.0) / 256.0, 0.0, 1.0)
    steel = 0.22 + edge_grad * 0.52 + crease[:, 256:] * 0.35
    mask[:, 256:] = np.stack([steel * 0.94, steel * 0.98, steel * 1.04], axis=-1)

    img_mask = save_tex(mask, os.path.join(TEX_DIR, "paper_mask_albedo.png"), "PaperMaskAlbedo")
    return img_cloak, img_mask


img_cloak, img_mask = make_textures()


def make_mat(name, img, rough=0.82, metal=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


# <= 2 shared materials!
mat_cloak = make_mat("Mat_PaperCloak", img_cloak, rough=0.88, metal=0.0)
mat_mask_blade = make_mat("Mat_PaperMaskBlade", img_mask, rough=0.52, metal=0.15)


# =============================================================================
# 1. BUILD RIG (reusing Ronin bone names!)
# =============================================================================
arm_data = bpy.data.armatures.new("PaperHands_Armature")
rig = bpy.data.objects.new("PaperHands_Rig", arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)

win = bpy.context.window_manager.windows[0]
area = next((a for a in win.screen.areas if a.type == "VIEW_3D"), win.screen.areas[0])
region = next((r for r in area.regions if r.type == "WINDOW"), area.regions[0])

with bpy.context.temp_override(window=win, area=area, region=region, active_object=rig, object=rig):
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connect=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = eb[parent]
            b.use_connect = connect
        return b

    add_bone("Pelvis", (0, 0, 0.78), (0, 0, 0.92))
    add_bone("Spine", (0, 0, 0.92), (0, -0.02, 1.12), "Pelvis", True)
    add_bone("Chest", (0, -0.02, 1.12), (0, -0.04, 1.36), "Spine", True)
    add_bone("Neck", (0, -0.04, 1.36), (0, -0.05, 1.46), "Chest", True)
    add_bone("Head", (0, -0.05, 1.46), (0, -0.05, 1.72), "Neck", True)

    for side, s in (("L", 1.0), ("R", -1.0)):
        add_bone(f"UpperArm.{side}", (s * 0.22, -0.02, 1.32), (s * 0.44, -0.04, 1.14), "Chest")
        add_bone(f"Forearm.{side}", (s * 0.44, -0.04, 1.14), (s * 0.56, -0.10, 0.94), f"UpperArm.{side}", True)
        add_bone(f"Hand.{side}", (s * 0.56, -0.10, 0.94), (s * 0.62, -0.14, 0.84), f"Forearm.{side}", True)

        add_bone(f"Thigh.{side}", (s * 0.12, 0, 0.78), (s * 0.14, 0.02, 0.42), "Pelvis")
        add_bone(f"Shin.{side}", (s * 0.14, 0.02, 0.42), (s * 0.14, 0.04, 0.08), f"Thigh.{side}", True)
        add_bone(f"Foot.{side}", (s * 0.14, 0.04, 0.08), (s * 0.14, -0.12, 0.02), f"Shin.{side}", True)

    bpy.ops.object.mode_set(mode="OBJECT")


# =============================================================================
# 2. BUILD PAPER HANDS BODY + RAGGED HOODED CLOAK (1 mesh, Mat_PaperCloak)
# =============================================================================
def add_tapered_limb(bm, uv_l, p0, p1, r0, r1, segs=8, rings=4, ragged=False, seed=1, uv_rect=(0.02, 0.52, 0.98, 0.98)):
    rng = random.Random(seed)
    axis = Vector(p1) - Vector(p0)
    length = axis.length
    z_dir = axis.normalized()
    ref = Vector((1, 0, 0)) if abs(z_dir.x) < 0.8 else Vector((0, 1, 0))
    x_dir = z_dir.cross(ref).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    ring_verts = []
    for ir in range(rings + 1):
        t = ir / rings
        r = r0 * (1 - t) + r1 * t
        c = Vector(p0) + z_dir * (length * t)
        rv = []
        for s in range(segs):
            ang = s * (2 * math.pi / segs)
            jag = (1.0 + rng.uniform(-0.22, 0.26)) if (ragged and ir == rings) else 1.0
            z_off = rng.uniform(-0.12, 0.05) if (ragged and ir == rings) else 0.0
            pt = c + (x_dir * math.cos(ang) + y_dir * math.sin(ang)) * (r * jag) + z_dir * z_off
            rv.append(bm.verts.new(pt))
        ring_verts.append(rv)

    u0, v0, u1, v1 = uv_rect
    for ir in range(rings):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((ring_verts[ir][s], ring_verts[ir][sn], ring_verts[ir + 1][sn], ring_verts[ir + 1][s]))
            ua = u0 + (s / segs) * (u1 - u0)
            ub = u0 + ((s + 1) / segs) * (u1 - u0)
            va = v0 + (ir / rings) * (v1 - v0)
            vb = v0 + ((ir + 1) / rings) * (v1 - v0)
            for l, uv_co in zip(f.loops, [(ua, va), (ub, va), (ub, vb), (ua, vb)]):
                l[uv_l].uv = uv_co
    return ring_verts


bm = bmesh.new()
uv_l = bm.loops.layers.uv.new("UVMap")

UV_CLOAK = (0.02, 0.52, 0.98, 0.98)
UV_BANDAGE = (0.02, 0.02, 0.48, 0.48)
UV_LEATHER = (0.52, 0.02, 0.98, 0.48)

# Ragged cloak torso + dramatic tattered long skirt hem (matching reference sheets!)
add_tapered_limb(bm, uv_l, (0, -0.02, 1.38), (0, 0.01, 0.36), 0.24, 0.42, segs=14, rings=6, ragged=True, seed=10, uv_rect=UV_CLOAK)
# Layered tattered shoulder poncho / cowl
add_tapered_limb(bm, uv_l, (0, -0.04, 1.44), (0, -0.01, 0.98), 0.16, 0.44, segs=14, rings=4, ragged=True, seed=20, uv_rect=UV_CLOAK)
# Rope waist belt
add_tapered_limb(bm, uv_l, (0, -0.01, 0.96), (0, -0.01, 0.87), 0.26, 0.27, segs=12, rings=2, ragged=False, seed=25, uv_rect=UV_LEATHER)
# Deep pointed hood enveloping head
res_h = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.23)
for v in res_h["verts"]:
    p = v.co
    back_pull = max(0.0, p.y) * 0.72
    v.co = Vector((p.x * 1.04, p.y * 1.14 + back_pull - 0.02, p.z * 1.18 + 1.57))
for f in {f for v in res_h["verts"] for f in v.link_faces}:
    for l in f.loops:
        l[uv_l].uv = (0.05 + ((l.vert.co.x + 0.3) % 0.9), 0.54 + ((l.vert.co.z * 0.4) % 0.42))

# Arms (tattered dark upper sleeves + pale BANDAGE-WRAPPED forearms!) & Legs (baggy trousers + BANDAGE-WRAPPED shins!)
for side, s in (("L", 1.0), ("R", -1.0)):
    add_tapered_limb(bm, uv_l, (s * 0.22, -0.02, 1.32), (s * 0.44, -0.04, 1.14), 0.105, 0.090, segs=8, rings=3, ragged=True, seed=30, uv_rect=UV_CLOAK)
    add_tapered_limb(bm, uv_l, (s * 0.44, -0.04, 1.14), (s * 0.58, -0.11, 0.88), 0.072, 0.052, segs=8, rings=3, ragged=False, seed=31, uv_rect=UV_BANDAGE)
    add_tapered_limb(bm, uv_l, (s * 0.12, 0, 0.78), (s * 0.14, 0.02, 0.42), 0.115, 0.088, segs=8, rings=3, ragged=False, seed=32, uv_rect=UV_CLOAK)
    add_tapered_limb(bm, uv_l, (s * 0.14, 0.02, 0.42), (s * 0.14, 0.04, 0.04), 0.070, 0.054, segs=8, rings=3, ragged=False, seed=33, uv_rect=UV_BANDAGE)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
mesh_body = bpy.data.meshes.new("PaperHands_Body")
bm.to_mesh(mesh_body)
bm.free()
mesh_body.polygons.foreach_set("use_smooth", [True] * len(mesh_body.polygons))
mesh_body.materials.append(mat_cloak)
obj_body = bpy.data.objects.new("PaperHands_Body", mesh_body)
scene.collection.objects.link(obj_body)

# Auto-skin Body to PaperHands_Rig by nearest bone segments
obj_body.parent = rig
mod = obj_body.modifiers.new("Armature", "ARMATURE")
mod.object = rig

bone_segs = []
for b in rig.data.bones:
    vg = obj_body.vertex_groups.new(name=b.name)
    bone_segs.append((vg, b.head_local.copy(), b.tail_local.copy()))

for v in mesh_body.vertices:
    co = v.co
    dists = []
    for vg, h, t in bone_segs:
        seg = t - h
        l2 = max(1e-6, seg.length_squared)
        proj = max(0.0, min(1.0, (co - h).dot(seg) / l2))
        d = (co - (h + seg * proj)).length
        dists.append((d, vg))
    dists.sort(key=lambda x: x[0])
    # Top 2 nearest bones with smooth inverse-distance weights
    top = dists[:2]
    ws = [1.0 / max(0.02, d ** 2) for d, _ in top]
    wsum = sum(ws)
    for (d, vg), w in zip(top, ws):
        vg.add([v.index], w / wsum, "REPLACE")


# =============================================================================
# 3. CRUMPLED PAPER MASK (parented to Head bone, Mat_PaperMaskBlade)
# =============================================================================
bm = bmesh.new()
uv_l = bm.loops.layers.uv.new("UVMap")
# Angular folded paper sheet facing -Y (front of character)
rng = random.Random(77)
cols, rows = 4, 4
grid = []
for iy in range(rows + 1):
    v_f = iy / rows
    z = 1.40 + v_f * 0.30
    row = []
    for ix in range(cols + 1):
        u_f = ix / cols
        tx = (u_f - 0.5) * 2.0  # -1..1
        x = tx * (0.145 - 0.025 * abs(v_f - 0.5))
        # Slight V-fold forward nose ridge + crisp paper crumple offsets
        y = -0.235 + abs(tx) * 0.065 + rng.uniform(-0.012, 0.012)
        row.append(bm.verts.new((x, y, z)))
    grid.append(row)

for iy in range(rows):
    for ix in range(cols):
        f = bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
        # Map cleanly to left half of Mat_PaperMaskBlade (u: 0.02..0.48, v: 0.02..0.98)
        u0 = 0.02 + (ix / cols) * 0.46
        u1 = 0.02 + ((ix + 1) / cols) * 0.46
        v0 = 0.02 + (iy / rows) * 0.96
        v1 = 0.02 + ((iy + 1) / rows) * 0.96
        for l, uv_co in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
            l[uv_l].uv = uv_co

bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.014)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
mesh_mask = bpy.data.meshes.new("PaperHands_Mask")
bm.to_mesh(mesh_mask)
bm.free()
mesh_mask.materials.append(mat_mask_blade)
obj_mask = bpy.data.objects.new("PaperHands_Mask", mesh_mask)
scene.collection.objects.link(obj_mask)
obj_mask.parent = rig
obj_mask.parent_type = "BONE"
obj_mask.parent_bone = "Head"
# Keep world position aligned when bone-parented
obj_mask.matrix_parent_inverse = (rig.matrix_world @ rig.pose.bones["Head"].matrix).inverted()


# =============================================================================
# 4. VARIANT A: SLASHER BLADE + HANGING BELT PAPER TALISMANS
# =============================================================================
bm = bmesh.new()
uv_l = bm.loops.layers.uv.new("UVMap")
# Slender curved katana/tachi blade extending forward (-Y) from Hand.R + small guard & hilt
segs = 9
blade_rings = []
for i in range(segs + 1):
    t = i / segs
    y = -t * 1.02
    z = (t * t) * 0.20
    w = (0.036 * (1.0 - 0.72 * (t ** 1.6))) if i > 0 else 0.028
    th = 0.011 * (1.0 - 0.65 * t)
    v_top = bm.verts.new((0, y, z + w))
    v_bot = bm.verts.new((0, y, z - w * 0.45))
    v_l = bm.verts.new((th, y, z))
    v_r = bm.verts.new((-th, y, z))
    blade_rings.append((v_top, v_l, v_bot, v_r, t))

for i in range(segs):
    r0 = blade_rings[i]
    r1 = blade_rings[i + 1]
    for k in range(4):
        kn = (k + 1) % 4
        f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
        for l in f.loops:
            l[uv_l].uv = (0.56 + 0.40 * (k / 3.0), r0[4])

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
mesh_blade = bpy.data.meshes.new("PaperHands_Blade")
bm.to_mesh(mesh_blade)
bm.free()
mesh_blade.materials.append(mat_mask_blade)
obj_blade = bpy.data.objects.new("PaperHands_Blade", mesh_blade)
scene.collection.objects.link(obj_blade)
obj_blade.parent = rig
obj_blade.parent_type = "BONE"
obj_blade.parent_bone = "Hand.R"
obj_blade.location = (0, 0.06, 0)

# Slasher waist paper talismans (parented to Pelvis, matching paper-hands-slasher-sheet.png!)
bm = bmesh.new()
uv_l = bm.loops.layers.uv.new("UVMap")
for ang_deg in (-55, -18, 22, 65, 145, -145):
    rad = math.radians(ang_deg)
    cx, cy = math.sin(rad) * 0.28, -math.cos(rad) * 0.28
    tx, ty = math.cos(rad) * 0.055, math.sin(rad) * 0.055
    v0 = bm.verts.new((cx - tx, cy - ty, 0.90))
    v1 = bm.verts.new((cx + tx, cy + ty, 0.90))
    v2 = bm.verts.new((cx + tx * 0.7 + math.sin(rad) * 0.04, cy + ty * 0.7 - math.cos(rad) * 0.04, 0.68))
    v3 = bm.verts.new((cx - tx * 0.7 + math.sin(rad) * 0.04, cy - ty * 0.7 - math.cos(rad) * 0.04, 0.66))
    f = bm.faces.new((v0, v1, v2, v3))
    for l, uv_co in zip(f.loops, [(0.04, 0.08), (0.18, 0.08), (0.18, 0.32), (0.04, 0.32)]):
        l[uv_l].uv = uv_co
bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.008)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
mesh_tal = bpy.data.meshes.new("PaperHands_SlasherExtras")
bm.to_mesh(mesh_tal)
bm.free()
mesh_tal.materials.append(mat_mask_blade)
obj_tal = bpy.data.objects.new("PaperHands_SlasherExtras", mesh_tal)
scene.collection.objects.link(obj_tal)
obj_tal.parent = rig
obj_tal.parent_type = "BONE"
obj_tal.parent_bone = "Pelvis"
obj_tal.matrix_parent_inverse = (rig.matrix_world @ rig.pose.bones["Pelvis"].matrix).inverted()


# =============================================================================
# 5. VARIANT B: THROWER PAPER DART FAN + CHEST BANDOLIER WITH PAPER DARTS
# =============================================================================
bm = bmesh.new()
uv_l = bm.loops.layers.uv.new("UVMap")
# Fan of 4 crisp folded white origami paper darts held in Hand.R (matching paper-hands-thrower-sheet.png!)
for fi, ang_deg in enumerate((-32, -11, 11, 32)):
    rad = math.radians(ang_deg)
    dx, dy = math.sin(rad), -math.cos(rad)
    px, py = math.cos(rad), math.sin(rad)
    v_base = bm.verts.new((0, 0, 0))
    v_tip = bm.verts.new((dx * 0.28, dy * 0.28, 0.01))
    v_l = bm.verts.new((dx * 0.14 - px * 0.055, dy * 0.14 - py * 0.055, 0.022))
    v_r = bm.verts.new((dx * 0.14 + px * 0.055, dy * 0.14 + py * 0.055, -0.010))
    for tri in ((v_base, v_l, v_tip), (v_base, v_tip, v_r)):
        f = bm.faces.new(tri)
        for l in f.loops:
            l[uv_l].uv = (0.08, 0.12)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
mesh_shuriken = bpy.data.meshes.new("PaperHands_Shuriken")
bm.to_mesh(mesh_shuriken)
bm.free()
mesh_shuriken.materials.append(mat_mask_blade)
obj_shuriken = bpy.data.objects.new("PaperHands_Shuriken", mesh_shuriken)
scene.collection.objects.link(obj_shuriken)
obj_shuriken.parent = rig
obj_shuriken.parent_type = "BONE"
obj_shuriken.parent_bone = "Hand.R"
obj_shuriken.location = (0, 0.06, 0)

# Thrower diagonal chest bandolier studded with white paper dart spikes (parented to Chest!)
bm = bmesh.new()
uv_l = bm.loops.layers.uv.new("UVMap")
for di in range(7):
    t = di / 6.0
    # Runs diagonally from left shoulder (+X, high Z) to right hip (-X, lower Z) across front chest
    bx = 0.20 - t * 0.40
    bz = 1.32 - t * 0.34
    by = -0.22 - math.sin(t * math.pi) * 0.04
    v0 = bm.verts.new((bx - 0.025, by, bz - 0.02))
    v1 = bm.verts.new((bx + 0.025, by, bz - 0.02))
    v2 = bm.verts.new((bx, by - 0.055, bz + 0.075))
    v3 = bm.verts.new((bx, by + 0.025, bz + 0.02))
    for tri in ((v0, v1, v2), (v1, v3, v2), (v3, v0, v2)):
        f = bm.faces.new(tri)
        for l in f.loops:
            l[uv_l].uv = (0.08, 0.15)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
mesh_bando = bpy.data.meshes.new("PaperHands_ThrowerExtras")
bm.to_mesh(mesh_bando)
bm.free()
mesh_bando.materials.append(mat_mask_blade)
obj_bando = bpy.data.objects.new("PaperHands_ThrowerExtras", mesh_bando)
scene.collection.objects.link(obj_bando)
obj_bando.parent = rig
obj_bando.parent_type = "BONE"
obj_bando.parent_bone = "Chest"
obj_bando.matrix_parent_inverse = (rig.matrix_world @ rig.pose.bones["Chest"].matrix).inverted()


# =============================================================================
# 6. ALL 12 ANIMATIONS (30 fps NLA tracks!)
# =============================================================================
rig.animation_data_create()


def reset_pose():
    for pb in rig.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)


def key_pose(pb_map, frame):
    for bname, (loc, rot_deg) in pb_map.items():
        pb = rig.pose.bones.get(bname)
        if not pb:
            continue
        pb.rotation_mode = "XYZ"
        if loc is not None:
            pb.location = loc
            pb.keyframe_insert("location", frame=frame)
        if rot_deg is not None:
            pb.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
            pb.keyframe_insert("rotation_euler", frame=frame)


def make_clip(name, fn):
    act = bpy.data.actions.new(name=name)
    rig.animation_data.action = act
    reset_pose()
    fn()
    rig.animation_data.action = None
    tr = rig.animation_data.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, int(act.frame_range[0]), act).name = name
    tr.mute = False


# 1. idle (48f loop): hunched sneaky stance
def c_idle():
    a = {"Pelvis": ((0, 0, -0.04), (10, 0, 0)), "Spine": (None, (14, 0, 0)), "Head": (None, (-16, 0, 0)),
         "UpperArm.L": (None, (-25, 0, 22)), "Forearm.L": (None, (-45, 0, 0)),
         "UpperArm.R": (None, (-32, 0, -24)), "Forearm.R": (None, (-52, 0, 0)),
         "Thigh.L": (None, (-16, 0, 6)), "Shin.L": (None, (24, 0, 0)),
         "Thigh.R": (None, (-16, 0, -6)), "Shin.R": (None, (24, 0, 0))}
    b = dict(a)
    b["Pelvis"] = ((0, 0, -0.07), (12, 0, 0))
    b["Chest"] = (None, (6, 4, 0))
    key_pose(a, 1); key_pose(b, 25); key_pose(a, 49)


# 2. walk (30f loop)
def c_walk():
    s1 = {"Pelvis": ((0, 0, -0.05), (12, 5, 0)), "Spine": (None, (14, -4, 0)), "Head": (None, (-16, 0, 0)),
          "Thigh.L": (None, (-36, 0, 0)), "Shin.L": (None, (26, 0, 0)),
          "Thigh.R": (None, (22, 0, 0)), "Shin.R": (None, (14, 0, 0)),
          "UpperArm.L": (None, (15, 0, 18)), "UpperArm.R": (None, (-38, 0, -20)), "Forearm.R": (None, (-45, 0, 0))}
    s2 = {"Pelvis": ((0, 0, -0.05), (12, -5, 0)), "Spine": (None, (14, 4, 0)), "Head": (None, (-16, 0, 0)),
          "Thigh.L": (None, (22, 0, 0)), "Shin.L": (None, (14, 0, 0)),
          "Thigh.R": (None, (-36, 0, 0)), "Shin.R": (None, (26, 0, 0)),
          "UpperArm.L": (None, (-38, 0, 18)), "UpperArm.R": (None, (12, 0, -20)), "Forearm.R": (None, (-45, 0, 0))}
    key_pose(s1, 1); key_pose(s2, 16); key_pose(s1, 31)


# 3. run (20f loop)
def c_run():
    s1 = {"Pelvis": ((0, 0, -0.10), (22, 8, 0)), "Spine": (None, (20, -8, 0)), "Head": (None, (-24, 0, 0)),
          "Thigh.L": (None, (-58, 0, 0)), "Shin.L": (None, (52, 0, 0)),
          "Thigh.R": (None, (38, 0, 0)), "Shin.R": (None, (28, 0, 0)),
          "UpperArm.L": (None, (35, 0, 24)), "UpperArm.R": (None, (-55, 0, -26)), "Forearm.R": (None, (-50, 0, 0))}
    s2 = {"Pelvis": ((0, 0, -0.10), (22, -8, 0)), "Spine": (None, (20, 8, 0)), "Head": (None, (-24, 0, 0)),
          "Thigh.L": (None, (38, 0, 0)), "Shin.L": (None, (28, 0, 0)),
          "Thigh.R": (None, (-58, 0, 0)), "Shin.R": (None, (52, 0, 0)),
          "UpperArm.L": (None, (-55, 0, 24)), "UpperArm.R": (None, (32, 0, -26)), "Forearm.R": (None, (-50, 0, 0))}
    key_pose(s1, 1); key_pose(s2, 11); key_pose(s1, 21)


# 4. telegraph_high (18f = 0.6s RED warning: blade raised high!)
def c_telegraph_high():
    a = {"Pelvis": ((0, 0, -0.04), (6, -15, 0)), "Chest": (None, (-12, -24, 0)), "Head": (None, (6, 18, 0)),
         "UpperArm.R": (None, (-148, 0, -32)), "Forearm.R": (None, (-28, 0, 0)),
         "UpperArm.L": (None, (-45, 0, 28))}
    b = dict(a)
    b["Chest"] = (None, (-18, -32, 0))
    b["UpperArm.R"] = (None, (-158, 0, -38))
    key_pose(a, 1); key_pose(b, 18)


# 5. swing_high (15f: wide head-height horizontal slash)
def c_swing_high():
    start = {"Chest": (None, (-14, -34, 0)), "UpperArm.R": (None, (-125, 0, -45)), "Forearm.R": (None, (-20, 0, 0))}
    mid = {"Chest": (None, (14, 48, 0)), "UpperArm.R": (None, (-72, 0, 48)), "Forearm.R": (None, (-18, 0, 0)),
           "UpperArm.L": (None, (24, 0, 32))}
    end = {"Chest": (None, (10, 24, 0)), "UpperArm.R": (None, (-42, 0, 12)), "Forearm.R": (None, (-35, 0, 0))}
    key_pose(start, 1); key_pose(mid, 7); key_pose(end, 15)


# 6. telegraph_low (18f = 0.6s YELLOW warning: crouched low for ankle sweep!)
def c_telegraph_low():
    a = {"Pelvis": ((0, 0, -0.22), (24, -22, 0)), "Spine": (None, (24, -18, 0)),
         "Thigh.L": (None, (-52, 0, 12)), "Shin.L": (None, (66, 0, 0)),
         "Thigh.R": (None, (-44, 0, -12)), "Shin.R": (None, (58, 0, 0)),
         "UpperArm.R": (None, (28, 0, -48)), "Forearm.R": (None, (-25, 0, 0))}
    key_pose(a, 1); key_pose(a, 18)


# 7. sweep_low (15f: low sweeping ankle slash)
def c_sweep_low():
    a = {"Pelvis": ((0, 0, -0.24), (28, -24, 0)), "Chest": (None, (22, -26, 0)),
         "UpperArm.R": (None, (20, 0, -52)), "Forearm.R": (None, (-15, 0, 0))}
    b = {"Pelvis": ((0, 0, -0.22), (26, 44, 0)), "Chest": (None, (20, 52, 0)),
         "UpperArm.R": (None, (-42, 0, 54)), "Forearm.R": (None, (-12, 0, 0))}
    key_pose(a, 1); key_pose(b, 8); key_pose(b, 15)


# 8. throw (20f: snappy shuriken / purple heavy wind-up & release)
def c_throw():
    w = {"Chest": (None, (-8, -42, 0)), "UpperArm.R": (None, (-96, 0, -55)), "Forearm.R": (None, (-62, 0, 0))}
    r = {"Chest": (None, (18, 42, 0)), "UpperArm.R": (None, (-82, 0, 18)), "Forearm.R": (None, (-8, 0, 0))}
    key_pose(w, 1); key_pose(w, 9); key_pose(r, 14); key_pose(r, 20)


# 9. hurt (12f)
def c_hurt():
    a = {"Pelvis": ((0, 0.08, -0.04), (-16, 0, 0)), "Chest": (None, (-26, 12, 0)), "Head": (None, (-22, 0, 0)),
         "UpperArm.L": (None, (-35, 0, 48)), "UpperArm.R": (None, (-35, 0, -48))}
    b = {"Pelvis": ((0, 0, 0), (0, 0, 0)), "Chest": (None, (0, 0, 0))}
    key_pose(a, 1); key_pose(a, 5); key_pose(b, 12)


# 10. stagger (24f)
def c_stagger():
    a = {"Pelvis": ((0, 0.06, -0.10), (-14, -18, 0)), "Chest": (None, (18, -22, 12)), "Head": (None, (24, 0, 0))}
    b = {"Pelvis": ((0, 0.06, -0.12), (-10, 18, 0)), "Chest": (None, (22, 22, -12)), "Head": (None, (28, 0, 0))}
    key_pose(a, 1); key_pose(b, 12); key_pose(a, 24)


# 11. defeated (20f: crumple & collapse to ground)
def c_defeated():
    a = {"Pelvis": ((0, 0, -0.12), (-18, 0, 0)), "Chest": (None, (-20, 0, 0))}
    b = {"Pelvis": ((0, 0.12, -0.68), (82, 0, 0)), "Chest": (None, (18, 0, 0)),
         "UpperArm.L": (None, (-60, 0, 62)), "UpperArm.R": (None, (-60, 0, -62)),
         "Thigh.L": (None, (-22, 0, 18)), "Thigh.R": (None, (-18, 0, -20))}
    key_pose(a, 1); key_pose(b, 14); key_pose(b, 20)


# 12. flee (18f loop: frantic cowardly sprint with arms raised!)
def c_flee():
    s1 = {"Pelvis": ((0, 0, -0.06), (26, 12, 0)), "Chest": (None, (16, -12, 0)), "Head": (None, (-20, 28, 0)),
          "UpperArm.L": (None, (-125, 0, 38)), "UpperArm.R": (None, (-110, 0, -38)),
          "Thigh.L": (None, (-64, 0, 0)), "Shin.L": (None, (62, 0, 0)),
          "Thigh.R": (None, (42, 0, 0)), "Shin.R": (None, (32, 0, 0))}
    s2 = {"Pelvis": ((0, 0, -0.06), (26, -12, 0)), "Chest": (None, (16, 12, 0)), "Head": (None, (-20, -28, 0)),
          "UpperArm.L": (None, (-110, 0, 38)), "UpperArm.R": (None, (-125, 0, -38)),
          "Thigh.L": (None, (42, 0, 0)), "Shin.L": (None, (32, 0, 0)),
          "Thigh.R": (None, (-64, 0, 0)), "Shin.R": (None, (62, 0, 0))}
    key_pose(s1, 1); key_pose(s2, 10); key_pose(s1, 19)


for cname, cfn in [
    ("idle", c_idle), ("walk", c_walk), ("run", c_run),
    ("telegraph_high", c_telegraph_high), ("swing_high", c_swing_high),
    ("telegraph_low", c_telegraph_low), ("sweep_low", c_sweep_low),
    ("throw", c_throw), ("hurt", c_hurt), ("stagger", c_stagger),
    ("defeated", c_defeated), ("flee", c_flee),
]:
    make_clip(cname, cfn)

# Audit tris & materials
total_tris = sum(
    sum(max(1, len(p.vertices) - 2) for p in o.data.polygons)
    for o in bpy.data.objects if o.type == "MESH"
)
print(f"Paper Hands total tris: {total_tris} (budget <= 6000), materials: {len(bpy.data.materials)} (budget <= 2)")
print("Clips:", [t.name for t in rig.animation_data.nla_tracks])

bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

# Export Draco + WebP GLB
win = bpy.context.window_manager.windows[0]
area = next((a for a in win.screen.areas if a.type == "VIEW_3D"), win.screen.areas[0])
region = next((r for r in area.regions if r.type == "WINDOW"), area.regions[0])
with bpy.context.temp_override(window=win, area=area, region=region):
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_visible=True,
        export_animation_mode="NLA_TRACKS",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=85,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )

print(f"Exported {GLB_OUT}: {os.path.getsize(GLB_OUT)/(1024*1024):.2f} MB (budget < 1.0 MB)")
