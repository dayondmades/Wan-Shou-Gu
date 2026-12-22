import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

TEX_DIR = "/Users/apple/Documents/wan-shou-gu/art/environment/textures"
BLEND_OUT = "/Users/apple/Documents/wan-shou-gu/art/environment/environment-kit_v001.blend"
os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)

bpy.ops.wm.read_homefile(use_empty=True)
scene = bpy.context.scene

# Create clean collection for the kit
kit_col = bpy.data.collections.new("EnvironmentKit")
scene.collection.children.link(kit_col)


def load_img(name: str, non_color: bool = False):
    path = os.path.join(TEX_DIR, name)
    img = bpy.data.images.load(path, check_existing=True)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    img.pack()
    return img


# --- 5 Shared Materials (<= 6 budget) ---
def make_pbr_mat(name: str, albedo_file: str, rough_file: str | None = None, bump_file: str | None = None, bump_strength: float = 0.28):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = load_img(albedo_file, non_color=False)
    nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    if rough_file:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = load_img(rough_file, non_color=True)
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = 0.85

    if bump_file:
        tex_b = nt.nodes.new("ShaderNodeTexImage")
        tex_b.image = load_img(bump_file, non_color=True)
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.05
        nt.links.new(tex_b.outputs["Color"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


mat_stone = make_pbr_mat("Mat_StoneMoss", "env_stone_moss_albedo.png", "env_stone_moss_rough.png", "env_stone_moss_bump.png", 0.35)
mat_wood_roof = make_pbr_mat("Mat_WoodRoof", "env_wood_roof_albedo.png", "env_wood_roof_rough.png", "env_wood_roof_bump.png", 0.25)

# Mat_Foliage (alpha cutout MASK)
mat_foliage = bpy.data.materials.new("Mat_Foliage")
mat_foliage.use_nodes = True
mat_foliage.use_backface_culling = False
if hasattr(mat_foliage, "blend_method"):
    mat_foliage.blend_method = "CLIP"
    mat_foliage.alpha_threshold = 0.45
nt = mat_foliage.node_tree
nt.nodes.clear()
out_f = nt.nodes.new("ShaderNodeOutputMaterial")
bsdf_f = nt.nodes.new("ShaderNodeBsdfPrincipled")
bsdf_f.inputs["Roughness"].default_value = 0.68
tex_f = nt.nodes.new("ShaderNodeTexImage")
tex_f.image = load_img("env_foliage_atlas.png", non_color=False)
nt.links.new(tex_f.outputs["Color"], bsdf_f.inputs["Base Color"])
nt.links.new(tex_f.outputs["Alpha"], bsdf_f.inputs["Alpha"])
nt.links.new(bsdf_f.outputs["BSDF"], out_f.inputs["Surface"])

# Mat_EmissiveLantern
mat_emissive = bpy.data.materials.new("Mat_EmissiveLantern")
mat_emissive.use_nodes = True
nt = mat_emissive.node_tree
nt.nodes.clear()
out_e = nt.nodes.new("ShaderNodeOutputMaterial")
bsdf_e = nt.nodes.new("ShaderNodeBsdfPrincipled")
bsdf_e.inputs["Base Color"].default_value = (1.0, 0.74, 0.30, 1.0)
bsdf_e.inputs["Roughness"].default_value = 0.35
if "Emission Color" in bsdf_e.inputs:
    bsdf_e.inputs["Emission Color"].default_value = (1.0, 0.66, 0.20, 1.0)
    bsdf_e.inputs["Emission Strength"].default_value = 3.2
nt.links.new(bsdf_e.outputs["BSDF"], out_e.inputs["Surface"])

# Mat_Waterfall
mat_water = bpy.data.materials.new("Mat_Waterfall")
mat_water.use_nodes = True
mat_water.use_backface_culling = False
if hasattr(mat_water, "blend_method"):
    mat_water.blend_method = "BLEND"
nt = mat_water.node_tree
nt.nodes.clear()
out_w = nt.nodes.new("ShaderNodeOutputMaterial")
bsdf_w = nt.nodes.new("ShaderNodeBsdfPrincipled")
bsdf_w.inputs["Roughness"].default_value = 0.15
tex_w = nt.nodes.new("ShaderNodeTexImage")
tex_w.image = load_img("env_waterfall_albedo.png", non_color=False)
nt.links.new(tex_w.outputs["Color"], bsdf_w.inputs["Base Color"])
nt.links.new(tex_w.outputs["Alpha"], bsdf_w.inputs["Alpha"])
if "Emission Color" in bsdf_w.inputs:
    nt.links.new(tex_w.outputs["Color"], bsdf_w.inputs["Emission Color"])
    bsdf_w.inputs["Emission Strength"].default_value = 0.35
nt.links.new(bsdf_w.outputs["BSDF"], out_w.inputs["Surface"])


# --- Helper utilities ---
def finish_mesh(bm: bmesh.types.BMesh, name: str, mats: list, smooth: bool = True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    kit_col.objects.link(obj)
    return obj


def set_face_uv_rect(face, uv_layer, u0, v0, u1, v1):
    """Map face loops cleanly into [u0..u1] x [v0..v1] using planar projection along dominant axis."""
    n = face.normal
    ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
    coords = []
    for l in face.loops:
        co = l.vert.co
        if az >= ax and az >= ay:
            coords.append((co.x, co.y))
        elif ax >= ay:
            coords.append((co.y, co.z))
        else:
            coords.append((co.x, co.z))
    xs = [c[0] for c in coords]
    ys = [c[1] for c in coords]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    dx = max(1e-4, max_x - min_x)
    dy = max(1e-4, max_y - min_y)
    for l, (cx, cy) in zip(face.loops, coords):
        tx = (cx - min_x) / dx
        ty = (cy - min_y) / dy
        l[uv_layer].uv = (u0 + tx * (u1 - u0), v0 + ty * (v1 - v0))


def apply_stone_moss_uv(bm: bmesh.types.BMesh, uv_layer, scale: float = 0.42, edge_moss_only: bool = False):
    """Clean triplanar UV projection: warm light-grey stone everywhere, soft moss ONLY on bevelled top edges/crowns."""
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        is_top = n.z > 0.72
        is_rim = 0.35 < n.z <= 0.72
        for l in f.loops:
            co = l.vert.co
            if is_top:
                u = (co.x * scale) % 1.0
                # Flat walking tops stay pure warm light-grey stone (v: 0.12..0.68)
                v = 0.12 + ((co.y * scale) % 0.56)
            elif is_rim and not edge_moss_only:
                # Top bevel rim catches soft moss band (v: 0.84..0.96)
                u = ((co.x + co.y) * scale) % 1.0
                v = 0.84 + ((co.z * scale) % 0.12)
            elif ax >= ay and ax >= az:
                u = (co.y * scale) % 1.0
                v = 0.05 + ((co.z * scale) % 0.65)
            else:
                u = (co.x * scale) % 1.0
                v = 0.05 + ((co.z * scale) % 0.65)
            l[uv_layer].uv = (u, max(0.02, min(0.98, v)))


def add_bevelled_slab(bm, center, size, rot_z=0.0, seed=1, mat_idx=0):
    rng = random.Random(seed)
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    edges = list({e for v in verts for e in v.link_edges})
    bev = bmesh.ops.bevel(bm, geom=edges, offset=0.14, segments=1, affect="EDGES", clamp_overlap=True)
    all_v = {v for v in verts if v.is_valid}
    for elem in bev.get("verts", []):
        if elem.is_valid:
            all_v.add(elem)
    rot_m = Matrix.Rotation(rot_z, 3, "Z")
    for v in all_v:
        nx = v.co.x * size[0] + rng.uniform(-0.025, 0.025) * size[0]
        ny = v.co.y * size[1] + rng.uniform(-0.025, 0.025) * size[1]
        nz = v.co.z * size[2] + rng.uniform(-0.015, 0.015) * size[2]
        p = rot_m @ Vector((nx, ny, nz)) + Vector(center)
        v.co = p
    for v in all_v:
        for f in v.link_faces:
            f.material_index = mat_idx


# =============================================================================
# 1. STONE STEPS (3 variants: Straight, Curved, Landing)
# =============================================================================
def build_stone_steps():
    # Straight (3 mossy steps rising 0.42m over 1.65m)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for s in range(3):
        y = (s - 1) * 0.54
        z = 0.08 + s * 0.14
        # 2 wide irregular slabs side by side per step
        add_bevelled_slab(bm, (-0.72, y, z), (1.42, 0.58, 0.22), rot_z=0.02 * (s - 1), seed=10 + s * 2)
        add_bevelled_slab(bm, (0.72, y + 0.03, z), (1.46, 0.56, 0.22), rot_z=-0.02 * s, seed=11 + s * 2)
    apply_stone_moss_uv(bm, uv)
    step_straight = finish_mesh(bm, "Env_Step_Straight", [mat_stone])

    # Curved (3 steps fanning 20 deg)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for s in range(3):
        ang = (s - 1) * math.radians(9.0)
        y = (s - 1) * 0.54
        x_off = (s - 1) * 0.14
        z = 0.08 + s * 0.14
        add_bevelled_slab(bm, (-0.68 + x_off, y, z), (1.38, 0.58, 0.22), rot_z=ang, seed=30 + s * 2)
        add_bevelled_slab(bm, (0.68 + x_off, y + 0.06, z), (1.40, 0.58, 0.22), rot_z=ang - 0.03, seed=31 + s * 2)
    apply_stone_moss_uv(bm, uv)
    step_curved = finish_mesh(bm, "Env_Step_Curved", [mat_stone])

    # Landing (broad mossy stone terrace pad)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    slabs = [
        (-0.85, -0.65, 1.55, 1.25, 0.04),
        (0.82, -0.60, 1.50, 1.22, -0.05),
        (-0.80, 0.65, 1.52, 1.28, -0.03),
        (0.85, 0.62, 1.54, 1.24, 0.04),
    ]
    for i, (cx, cy, sx, sy, rz) in enumerate(slabs):
        add_bevelled_slab(bm, (cx, cy, 0.11), (sx, sy, 0.24), rot_z=rz, seed=50 + i)
    apply_stone_moss_uv(bm, uv)
    step_landing = finish_mesh(bm, "Env_Step_Landing", [mat_stone])

    return [step_straight, step_curved, step_landing]


# =============================================================================
# 2. REAL ROCKS & BOULDERS (5 sculpted organic variants with mossy tops)
# =============================================================================
def make_sculpted_rock(name: str, radii: tuple, seed: int, cuts: int = 2, flatten_top: float = 0.0):
    rng = random.Random(seed)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    bmesh.ops.create_icosphere(bm, subdivisions=cuts, radius=1.0)
    # Generate 5 random directional rock cleavage planes
    planes = []
    for _ in range(5):
        d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.4, 1))).normalized()
        planes.append((d, rng.uniform(0.72, 0.92)))

    for v in bm.verts:
        p = v.co.copy()
        # Multi-frequency organic rock displacement
        n = (
            math.sin(p.x * 2.7 + seed) * math.cos(p.y * 2.3 - seed * 0.5) * 0.18
            + math.sin(p.y * 5.1 + p.z * 4.3 + seed) * 0.08
            + math.cos(p.z * 3.8 - p.x * 4.1) * 0.07
        )
        p *= 1.0 + n
        # Clip slightly against cleavage planes for natural rock facets
        for pn, pd in planes:
            dot = p.dot(pn)
            if dot > pd:
                p -= pn * (dot - pd) * 0.55
        if flatten_top > 0.0 and p.z > flatten_top:
            p.z = flatten_top + (p.z - flatten_top) * 0.28
        # Flatten bottom so boulder seats solidly into terrain
        p.x *= radii[0]
        p.y *= radii[1]
        p.z *= radii[2]
        if p.z < -radii[2] * 0.28:
            p.z = -radii[2] * 0.28
        v.co = p

    # Shift so bottom sits at Z = 0
    min_z = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.z -= min_z

    apply_stone_moss_uv(bm, uv, scale=0.38)
    return finish_mesh(bm, name, [mat_stone], smooth=True)


def build_rocks():
    r1 = make_sculpted_rock("Env_Rock_01", (1.45, 1.15, 0.95), seed=101, cuts=3)
    r2 = make_sculpted_rock("Env_Rock_02", (1.20, 1.05, 1.85), seed=202, cuts=3)  # tall cliff rock
    r3 = make_sculpted_rock("Env_Rock_03", (1.65, 1.30, 0.65), seed=303, cuts=3, flatten_top=0.35)  # flat mossy ledge
    r4 = make_sculpted_rock("Env_Rock_04", (0.95, 0.85, 0.72), seed=404, cuts=3)
    # Cluster of 3 small mossy stones
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for idx, (ox, oy, rx, ry, rz) in enumerate([
        (-0.42, -0.18, 0.48, 0.40, 0.34),
        (0.38, 0.14, 0.42, 0.36, 0.28),
        (0.05, -0.45, 0.32, 0.28, 0.22),
    ]):
        res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for v in res["verts"]:
            p = v.co
            n = 1.0 + math.sin(p.x * 3.1 + idx * 2) * math.cos(p.y * 2.9) * 0.18
            v.co = Vector((p.x * rx * n + ox, p.y * ry * n + oy, max(0.0, (p.z + 0.55) * rz * n)))
    apply_stone_moss_uv(bm, uv, scale=0.6)
    r5 = finish_mesh(bm, "Env_Rock_05", [mat_stone], smooth=True)
    return [r1, r2, r3, r4, r5]


# =============================================================================
# 3. BAMBOO (3 stalk variants + LOD2, alpha-cutout leaf cards)
# =============================================================================
def add_bamboo_stalk(bm, uv_layer, base_xy, height, radius, lean_xy, segs=7, sides=6, add_leaves=True, leaf_count=14, seed=1):
    rng = random.Random(seed)
    rings = []
    for i in range(segs + 1):
        t = i / segs
        z = t * height
        # Gentle natural arch
        bend = t * t
        cx = base_xy[0] + lean_xy[0] * bend
        cy = base_xy[1] + lean_xy[1] * bend
        r = radius * (1.0 - 0.42 * t)
        # Slight swell at bamboo nodes
        node_bump = 1.12 if (0 < i < segs) else 1.0
        ring = []
        for s in range(sides):
            ang = s * (2 * math.pi / sides)
            v = bm.verts.new((cx + math.cos(ang) * r * node_bump, cy + math.sin(ang) * r * node_bump, z))
            ring.append(v)
        rings.append((ring, Vector((cx, cy, z)), t))

    for i in range(segs):
        r0 = rings[i][0]
        r1 = rings[i + 1][0]
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = 0
            u0 = (s / sides) * 0.31
            u1 = ((s + 1) / sides) * 0.31
            v0 = (i / segs) * 2.0 % 1.0
            v1 = v0 + 0.45
            for l, uv_co in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                l[uv_layer].uv = uv_co

    # Add arched bamboo leaf spray cards on upper 60%
    if add_leaves:
        for k in range(leaf_count):
            t = 0.36 + (k / max(1, leaf_count - 1)) * 0.62
            z = t * height
            bend = t * t
            cx = base_xy[0] + lean_xy[0] * bend
            cy = base_xy[1] + lean_xy[1] * bend
            ang = k * 2.399 + rng.uniform(-0.3, 0.3)  # golden angle fan
            card_len = rng.uniform(1.05, 1.65)
            card_w = rng.uniform(0.70, 1.05)
            droop = rng.uniform(-0.22, 0.25)

            dir_v = Vector((math.cos(ang), math.sin(ang), droop)).normalized()
            side_v = Vector((-math.sin(ang), math.cos(ang), 0.0)).normalized()
            up_v = side_v.cross(dir_v).normalized()

            p0 = Vector((cx, cy, z))
            p_mid = p0 + dir_v * (card_len * 0.52) + up_v * 0.14
            p_tip = p0 + dir_v * card_len - up_v * 0.18

            v0 = bm.verts.new(p0 - side_v * (card_w * 0.32))
            v1 = bm.verts.new(p0 + side_v * (card_w * 0.32))
            v2 = bm.verts.new(p_mid + side_v * (card_w * 0.52))
            v3 = bm.verts.new(p_mid - side_v * (card_w * 0.52))
            v4 = bm.verts.new(p_tip + side_v * (card_w * 0.36))
            v5 = bm.verts.new(p_tip - side_v * (card_w * 0.36))

            # Map to top-right bamboo leaf spray region (UV u: 0.36..0.99, v: 0.51..0.99)
            f1 = bm.faces.new((v0, v1, v2, v3))
            f2 = bm.faces.new((v3, v2, v4, v5))
            for l, uv_co in zip(f1.loops, [(0.36, 0.51), (0.68, 0.51), (0.82, 0.75), (0.50, 0.75)]):
                l[uv_layer].uv = uv_co
            for l, uv_co in zip(f2.loops, [(0.50, 0.75), (0.82, 0.75), (0.99, 0.99), (0.66, 0.99)]):
                l[uv_layer].uv = uv_co


def build_bamboo():
    # Variant 1: Tall straight hero stalk
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    add_bamboo_stalk(bm, uv, (0, 0), 7.6, 0.085, (0.35, 0.18), segs=7, sides=6, leaf_count=14, seed=11)
    b1 = finish_mesh(bm, "Env_Bamboo_01", [mat_foliage])

    # Variant 2: Gracefully arching taller stalk
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    add_bamboo_stalk(bm, uv, (0, 0), 8.8, 0.095, (1.15, -0.45), segs=8, sides=6, leaf_count=16, seed=22)
    b2 = finish_mesh(bm, "Env_Bamboo_02", [mat_foliage])

    # Variant 3: Twin slender cluster
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    add_bamboo_stalk(bm, uv, (-0.16, -0.08), 6.2, 0.070, (-0.42, 0.38), segs=6, sides=6, leaf_count=10, seed=33)
    add_bamboo_stalk(bm, uv, (0.18, 0.12), 5.4, 0.062, (0.55, -0.25), segs=6, sides=5, leaf_count=8, seed=44)
    b3 = finish_mesh(bm, "Env_Bamboo_03", [mat_foliage])

    # Variant 4 (Thick): Mature chunky hero bamboo culm for dense groves
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    add_bamboo_stalk(bm, uv, (0, 0), 9.6, 0.145, (0.65, 0.25), segs=8, sides=7, leaf_count=16, seed=66)
    b_thick = finish_mesh(bm, "Env_Bamboo_Thick", [mat_foliage])

    # LOD2: Ultra-light distant bamboo (4-sided stalk + 4 leaf cards)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    add_bamboo_stalk(bm, uv, (0, 0), 7.8, 0.09, (0.45, 0.2), segs=4, sides=4, leaf_count=4, seed=55)
    b_lod = finish_mesh(bm, "Env_Bamboo_LOD2", [mat_foliage])

    return [b1, b2, b3, b_thick, b_lod]


# =============================================================================
# 4. PAGODA / ELDER'S SPRING SHRINE (curved tiled roof, wooden pillars, <= 3,000 tris)
# =============================================================================
def add_box(bm, uv_layer, center, size, mat_idx, uv_rect, rot=(0, 0, 0)):
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    rot_m = Euler(rot, "XYZ").to_matrix()
    for v in verts:
        p = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        v.co = (rot_m @ p) + Vector(center)
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        f.material_index = mat_idx
        set_face_uv_rect(f, uv_layer, *uv_rect)


def add_cylinder_part(bm, uv_layer, center, radius, height, segs, mat_idx, uv_rect):
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius * 0.94, depth=height)
    verts = res["verts"]
    for v in verts:
        v.co += Vector(center)
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        f.material_index = mat_idx
        set_face_uv_rect(f, uv_layer, *uv_rect)


def add_curved_pagoda_roof(bm, uv_layer, base_z, half_w, half_d, height, mat_idx, uv_rect):
    """Build a gracefully swept-up Chinese hip-and-gable curved roof."""
    u_steps = 8
    v_steps = 5
    # Create 4 slopes with upturned eaves
    grid = []
    for iy in range(v_steps + 1):
        ty = iy / v_steps  # 0 = ridge, 1 = eave
        # Sweeping concave curve + upturned tip
        z = base_z + height * ((1.0 - ty) ** 1.45) + (0.28 * (ty ** 3.2))
        row = []
        for ix in range(u_steps + 1):
            tx = (ix / u_steps) * 2.0 - 1.0  # -1..1 along X
            # Eaves flare wider at corners and turn up sharply
            corner_lift = (abs(tx) ** 2.4) * (ty ** 2.2) * 0.58
            x = tx * (half_w * (0.48 + 0.52 * ty))
            y = half_d * ty
            row.append((x, y, z + corner_lift))
        grid.append(row)

    # Front (+Y) and Back (-Y) slopes
    for sign_y in (1.0, -1.0):
        v_grid = []
        for iy in range(v_steps + 1):
            v_row = []
            for ix in range(u_steps + 1):
                x, y, z = grid[iy][ix]
                v_row.append(bm.verts.new((x, y * sign_y, z)))
            v_grid.append(v_row)
        for iy in range(v_steps):
            for ix in range(u_steps):
                a = v_grid[iy][ix]
                b = v_grid[iy][ix + 1]
                c = v_grid[iy + 1][ix + 1]
                d = v_grid[iy + 1][ix]
                verts_f = (a, b, c, d) if sign_y > 0 else (d, c, b, a)
                f = bm.faces.new(verts_f)
                f.material_index = mat_idx
                u0 = uv_rect[0] + (ix / u_steps) * (uv_rect[2] - uv_rect[0])
                u1 = uv_rect[0] + ((ix + 1) / u_steps) * (uv_rect[2] - uv_rect[0])
                v0 = uv_rect[1] + (iy / v_steps) * (uv_rect[3] - uv_rect[1])
                v1 = uv_rect[1] + ((iy + 1) / v_steps) * (uv_rect[3] - uv_rect[1])
                for l, uv_co in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    l[uv_layer].uv = uv_co

    # Left (-X) and Right (+X) hip slopes closing the gable ends
    for sign_x in (-1.0, 1.0):
        ix = 0 if sign_x < 0 else u_steps
        # Ridge tip to eave corners
        for iy in range(v_steps):
            x0, y0, z0 = grid[iy][ix]
            x1, y1, z1 = grid[iy + 1][ix]
            va = bm.verts.new((x0, y0, z0))
            vb = bm.verts.new((x0, -y0, z0))
            vc = bm.verts.new((x1, -y1, z1))
            vd = bm.verts.new((x1, y1, z1))
            verts_f = (va, vb, vc, vd) if sign_x > 0 else (vd, vc, vb, va)
            try:
                f = bm.faces.new(verts_f)
                f.material_index = mat_idx
                set_face_uv_rect(f, uv_layer, *uv_rect)
            except ValueError:
                pass

    # Ornate ridge beam along top
    add_box(bm, uv_layer, (0, 0, base_z + height + 0.08), (half_w * 1.05, 0.22, 0.22), mat_idx, uv_rect)


def build_shrine():
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Materials: 0=Mat_StoneMoss, 1=Mat_WoodRoof, 2=Mat_EmissiveLantern
    UV_WOOD = (0.02, 0.02, 0.48, 0.48)
    UV_ROOF = (0.52, 0.02, 0.98, 0.48)
    UV_SHOJI = (0.02, 0.52, 0.48, 0.98)
    UV_STONE = (0.02, 0.02, 0.98, 0.98)

    # 1. Raised mossy stone foundation plinth + front entry steps
    add_box(bm, uv, (0, 0, 0.35), (4.6, 3.8, 0.70), 0, UV_STONE)
    add_box(bm, uv, (0, -2.15, 0.24), (2.2, 0.65, 0.48), 0, UV_STONE)
    add_box(bm, uv, (0, -2.65, 0.12), (2.2, 0.55, 0.24), 0, UV_STONE)

    # 2. Wooden porch deck & 6 pillars
    add_box(bm, uv, (0, 0, 0.74), (4.4, 3.6, 0.10), 1, UV_WOOD)
    pillar_coords = [
        (-1.85, -1.45), (1.85, -1.45),
        (-1.85, 1.45), (1.85, 1.45),
        (-0.85, -1.45), (0.85, -1.45),
    ]
    for px, py in pillar_coords:
        add_cylinder_part(bm, uv, (px, py, 2.05), 0.13, 2.65, 8, 1, UV_WOOD)

    # 3. Inner sanctuary walls & warm-glowing shoji doors
    add_box(bm, uv, (0, 0.25, 2.02), (3.1, 2.1, 2.45), 1, UV_WOOD)
    # Warm glowing shoji door front + side windows
    add_box(bm, uv, (0, -0.82, 1.95), (1.45, 0.08, 1.95), 1, UV_SHOJI)
    add_box(bm, uv, (0, -0.78, 1.95), (1.28, 0.06, 1.78), 2, (0, 0, 1, 1))  # soft inner glow
    add_box(bm, uv, (-1.56, 0.25, 2.08), (0.08, 1.15, 1.15), 1, UV_SHOJI)
    add_box(bm, uv, (1.56, 0.25, 2.08), (0.08, 1.15, 1.15), 1, UV_SHOJI)

    # 4. Porch balustrade railings (left, right, front wings)
    rail_segments = [
        ((-1.95, 0.0, 1.26), (0.12, 2.9, 0.10)),
        ((1.95, 0.0, 1.26), (0.12, 2.9, 0.10)),
        ((-1.42, -1.55, 1.26), (1.10, 0.12, 0.10)),
        ((1.42, -1.55, 1.26), (1.10, 0.12, 0.10)),
    ]
    for pos, sz in rail_segments:
        add_box(bm, uv, pos, sz, 1, UV_WOOD)
        add_box(bm, uv, (pos[0], pos[1], pos[2] - 0.30), (sz[0], sz[1], 0.08), 1, UV_WOOD)

    # 5. Roof beams & bracket eaves
    add_box(bm, uv, (0, -1.45, 3.30), (4.1, 0.20, 0.22), 1, UV_WOOD)
    add_box(bm, uv, (0, 1.45, 3.30), (4.1, 0.20, 0.22), 1, UV_WOOD)
    add_box(bm, uv, (-1.85, 0, 3.30), (0.20, 3.2, 0.22), 1, UV_WOOD)
    add_box(bm, uv, (1.85, 0, 3.30), (0.20, 3.2, 0.22), 1, UV_WOOD)

    # 6. Sweeping curved tiled main roof + upper accent tier
    add_curved_pagoda_roof(bm, uv, 3.25, 3.15, 2.55, 1.55, 1, UV_ROOF)
    add_curved_pagoda_roof(bm, uv, 4.45, 1.85, 1.40, 0.95, 1, UV_ROOF)

    # 7. Two hanging glowing paper lanterns under front eaves
    for lx in (-1.75, 1.75):
        add_cylinder_part(bm, uv, (lx, -1.78, 3.12), 0.025, 0.34, 6, 1, UV_WOOD)
        res = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.22)
        for v in res["verts"]:
            v.co = Vector((v.co.x * 0.82 + lx, v.co.y * 0.82 - 1.78, v.co.z * 1.15 + 2.72))
        for f in {f for v in res["verts"] for f in v.link_faces}:
            f.material_index = 2

    return finish_mesh(bm, "Env_Shrine", [mat_stone, mat_wood_roof, mat_emissive])


# =============================================================================
# 5. WOODEN BRIDGE + RAILING & FENCE SEGMENT
# =============================================================================
def build_bridge_and_fence():
    UV_WOOD = (0.02, 0.02, 0.48, 0.48)

    # Wooden arched bridge (5.2m along Y, 2.4m wide along X)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    num_planks = 14
    length = 5.2
    for i in range(num_planks):
        t = (i / (num_planks - 1)) * 2.0 - 1.0  # -1..1
        y = t * (length * 0.5)
        arch_z = (1.0 - t * t) * 0.55 + 0.14
        slope = -t * 0.22
        add_box(bm, uv, (0, y, arch_z), (2.35, 0.34, 0.09), 0, UV_WOOD, rot=(slope, 0, 0))

    # Side posts & railings (left and right)
    for sx in (-1.12, 1.12):
        for p in range(5):
            t = (p / 4.0) * 2.0 - 1.0
            y = t * (length * 0.46)
            az = (1.0 - t * t) * 0.55 + 0.14
            add_box(bm, uv, (sx, y, az + 0.52), (0.12, 0.12, 1.08), 0, UV_WOOD)
        # Curved top & mid rail segments between posts
        for p in range(4):
            t0 = (p / 4.0) * 2.0 - 1.0
            t1 = ((p + 1) / 4.0) * 2.0 - 1.0
            tm = 0.5 * (t0 + t1)
            y0, y1 = t0 * (length * 0.46), t1 * (length * 0.46)
            z0 = (1.0 - t0 * t0) * 0.55 + 0.14
            z1 = (1.0 - t1 * t1) * 0.55 + 0.14
            seg_len = math.hypot(y1 - y0, z1 - z0) + 0.06
            ang = math.atan2(z1 - z0, y1 - y0)
            ym = 0.5 * (y0 + y1)
            zm = 0.5 * (z0 + z1)
            add_box(bm, uv, (sx, ym, zm + 0.96), (0.09, seg_len, 0.09), 0, UV_WOOD, rot=(ang, 0, 0))
            add_box(bm, uv, (sx, ym, zm + 0.54), (0.08, seg_len, 0.08), 0, UV_WOOD, rot=(ang, 0, 0))
    bridge = finish_mesh(bm, "Env_Bridge", [mat_wood_roof])

    # Rustic wooden fence segment (2.6m wide along X)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for px in (-1.22, 0.0, 1.22):
        add_cylinder_part(bm, uv, (px, 0, 0.56), 0.075, 1.15, 7, 0, UV_WOOD)
    add_box(bm, uv, (0, 0, 0.92), (2.62, 0.07, 0.08), 0, UV_WOOD, rot=(0, 0.02, 0))
    add_box(bm, uv, (0, 0, 0.52), (2.62, 0.07, 0.08), 0, UV_WOOD, rot=(0, -0.015, 0))
    fence = finish_mesh(bm, "Env_Fence", [mat_wood_roof])

    # Bamboo/timber climbable ladder (0.85m wide x 3.6m tall, bottom at Z=0)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for sx in (-0.38, 0.38):
        add_cylinder_part(bm, uv, (sx, 0, 1.80), 0.055, 3.65, 7, 0, UV_WOOD)
    for r_i in range(9):
        rz = 0.32 + r_i * 0.38
        add_box(bm, uv, (0, 0.03, rz), (0.84, 0.06, 0.06), 0, UV_WOOD)
    ladder = finish_mesh(bm, "Env_Ladder", [mat_wood_roof])

    return [bridge, fence, ladder]


# =============================================================================
# 6. STONE LANTERN, HANGING PAPER LANTERN, BANNER POLE
# =============================================================================
def build_lanterns_and_banner():
    UV_WOOD = (0.02, 0.02, 0.48, 0.48)
    UV_ROOF = (0.52, 0.02, 0.98, 0.48)
    UV_LINEN = (0.52, 0.52, 0.98, 0.98)

    # 1. Stone/wood path lantern (matching left side of concept art!)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # 0=Mat_StoneMoss, 1=Mat_WoodRoof, 2=Mat_EmissiveLantern
    add_cylinder_part(bm, uv, (0, 0, 0.14), 0.34, 0.28, 6, 0, (0.05, 0.05, 0.95, 0.45))
    add_cylinder_part(bm, uv, (0, 0, 0.65), 0.13, 0.82, 6, 0, (0.05, 0.05, 0.95, 0.45))
    add_box(bm, uv, (0, 0, 1.10), (0.48, 0.48, 0.10), 0, (0.05, 0.55, 0.95, 0.95))
    # Glowing lantern chamber + 4 corner mullions
    add_box(bm, uv, (0, 0, 1.36), (0.28, 0.28, 0.40), 2, (0, 0, 1, 1))
    for cx in (-0.16, 0.16):
        for cy in (-0.16, 0.16):
            add_box(bm, uv, (cx, cy, 1.36), (0.05, 0.05, 0.44), 1, UV_WOOD)
    # Proper grounded square pagoda stone/tile cap (no bird-wing spikes!)
    add_box(bm, uv, (0, 0, 1.62), (0.66, 0.66, 0.10), 1, UV_ROOF)
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.46, radius2=0.10, depth=0.34)
    rot45 = Matrix.Rotation(math.radians(45), 3, "Z")
    for v in res["verts"]:
        v.co = (rot45 @ v.co) + Vector((0, 0, 1.84))
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = 1
        set_face_uv_rect(f, uv, *UV_ROOF)
    # Stone lotus finial knob on top
    res_k = bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=0.075)
    for v in res_k["verts"]:
        v.co = Vector((v.co.x, v.co.y, v.co.z * 1.25 + 2.06))
    for f in {f for v in res_k["verts"] for f in v.link_faces}:
        f.material_index = 0
        set_face_uv_rect(f, uv, 0.1, 0.6, 0.9, 0.9)
    stone_lantern = finish_mesh(bm, "Env_Lantern_Stone", [mat_stone, mat_wood_roof, mat_emissive])

    # 2. Hanging glowing paper lantern (pivot at top hook Z=0 or bottom Z=0 -> use Z=0 at bottom tassel)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # 0=Mat_WoodRoof, 1=Mat_EmissiveLantern
    add_cylinder_part(bm, uv, (0, 0, 0.16), 0.03, 0.32, 6, 0, UV_WOOD)  # tassel
    add_cylinder_part(bm, uv, (0, 0, 0.35), 0.14, 0.06, 10, 0, UV_WOOD)  # bottom rim
    res = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.26)
    for v in res["verts"]:
        # Ribbed paper lantern silhouette
        rib = 1.0 + 0.04 * math.sin(math.atan2(v.co.y, v.co.x) * 8.0)
        v.co = Vector((v.co.x * 0.85 * rib, v.co.y * 0.85 * rib, v.co.z * 1.25 + 0.68))
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = 1
    add_cylinder_part(bm, uv, (0, 0, 1.02), 0.14, 0.06, 10, 0, UV_WOOD)  # top rim
    add_cylinder_part(bm, uv, (0, 0, 1.18), 0.02, 0.28, 6, 0, UV_WOOD)  # hanging cord
    hanging_lantern = finish_mesh(bm, "Env_Lantern_Hanging", [mat_wood_roof, mat_emissive])

    # 3. Banner Pole (no text or logos!)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    add_cylinder_part(bm, uv, (0, 0, 1.75), 0.06, 3.5, 8, 0, UV_WOOD)
    add_box(bm, uv, (0.42, 0, 3.22), (0.95, 0.06, 0.06), 0, UV_WOOD)
    # Gently billowing cloth banner (4 vertical segments)
    b_rows = []
    for iy in range(5):
        t = iy / 4.0
        z = 3.18 - t * 1.85
        wave = math.sin(t * math.pi * 1.4) * 0.10
        v_l = bm.verts.new((0.10, wave, z))
        v_r = bm.verts.new((0.82, wave * 1.3, z))
        b_rows.append((v_l, v_r, t))
    for iy in range(4):
        l0, r0, t0 = b_rows[iy]
        l1, r1, t1 = b_rows[iy + 1]
        f = bm.faces.new((l0, r0, r1, l1))
        f.material_index = 0
        v0 = UV_LINEN[3] - t0 * (UV_LINEN[3] - UV_LINEN[1])
        v1 = UV_LINEN[3] - t1 * (UV_LINEN[3] - UV_LINEN[1])
        for l, uv_co in zip(f.loops, [(UV_LINEN[0], v0), (UV_LINEN[2], v0), (UV_LINEN[2], v1), (UV_LINEN[0], v1)]):
            l[uv].uv = uv_co
    banner = finish_mesh(bm, "Env_Banner_Pole", [mat_wood_roof])
    mat_wood_roof.use_backface_culling = False

    return [stone_lantern, hanging_lantern, banner]


# =============================================================================
# 7. WATER PIECES: SPRING RIM STONES & WATERFALL PLANE
# =============================================================================
def build_water_pieces():
    # Spring Rim Stone arc cluster
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rim_stones = [
        (-1.05, 0.16, 0.62, 0.45, 0.36),
        (-0.35, -0.04, 0.70, 0.52, 0.42),
        (0.42, -0.02, 0.66, 0.48, 0.38),
        (1.08, 0.18, 0.58, 0.44, 0.32),
    ]
    for idx, (ox, oy, rx, ry, rz) in enumerate(rim_stones):
        res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for v in res["verts"]:
            p = v.co
            n = 1.0 + math.sin(p.x * 3.0 + idx) * math.cos(p.y * 2.7) * 0.16
            v.co = Vector((p.x * rx * n + ox, p.y * ry * n + oy, max(0.0, (p.z + 0.52) * rz * n)))
    apply_stone_moss_uv(bm, uv, scale=0.45)
    rim = finish_mesh(bm, "Env_Spring_RimStone", [mat_stone])

    # Gently curved cascading waterfall ribbon (3.2m wide x 5.2m tall, clean vertical UVs)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    cols, rows = 6, 10
    v_grid = []
    for iy in range(rows + 1):
        ty = iy / rows  # 0 = bottom pool, 1 = top cliff lip
        z = ty * 5.2
        # Curves forward gracefully at top lip and drops down
        y = -0.65 * (ty ** 2.4)
        row = []
        for ix in range(cols + 1):
            tx = (ix / cols) * 2.0 - 1.0
            x = tx * (1.65 - 0.18 * ty)
            row.append(bm.verts.new((x, y, z)))
        v_grid.append(row)
    for iy in range(rows):
        for ix in range(cols):
            f = bm.faces.new((v_grid[iy][ix], v_grid[iy][ix + 1], v_grid[iy + 1][ix + 1], v_grid[iy + 1][ix]))
            f.material_index = 0
            u0, u1 = ix / cols, (ix + 1) / cols
            v0, v1 = iy / rows, (iy + 1) / rows
            for l, uv_co in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                l[uv].uv = uv_co
    waterfall = finish_mesh(bm, "Env_Waterfall", [mat_water])

    return [rim, waterfall]


# =============================================================================
# 8. GROUND FOLIAGE CARDS: FERN TUFT, GRASS TUFT, FLOWER PATCH
# =============================================================================
def build_foliage_cards():
    def make_tuft(name: str, uv_rect, card_count: int, width: float, height: float, tilt: float):
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        u0, v0, u1, v1 = uv_rect
        for i in range(card_count):
            ang = i * (math.pi / card_count) + (0.2 if i % 2 else 0.0)
            ca, sa = math.cos(ang), math.sin(ang)
            nx, ny = -sa * tilt, ca * tilt
            hw = width * 0.5
            v_bl = bm.verts.new((-ca * hw, -sa * hw, 0.0))
            v_br = bm.verts.new((ca * hw, sa * hw, 0.0))
            v_tr = bm.verts.new((ca * hw * 1.15 + nx, sa * hw * 1.15 + ny, height))
            v_tl = bm.verts.new((-ca * hw * 1.15 + nx, -sa * hw * 1.15 + ny, height))
            f = bm.faces.new((v_bl, v_br, v_tr, v_tl))
            f.material_index = 0
            for l, uv_co in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                l[uv].uv = uv_co
        return finish_mesh(bm, name, [mat_foliage])

    # Bot-mid (UV u: 0.36..0.67, v: 0.01..0.48): Fern & grass
    fern = make_tuft("Env_Fern_Tuft", (0.36, 0.01, 0.67, 0.48), card_count=4, width=1.10, height=0.72, tilt=0.22)
    grass = make_tuft("Env_Grass_Tuft", (0.36, 0.01, 0.67, 0.48), card_count=3, width=0.85, height=0.55, tilt=0.10)
    # Bot-right (UV u: 0.69..0.99, v: 0.01..0.48): Wildflower patch
    flowers = make_tuft("Env_Flower_Patch", (0.69, 0.01, 0.99, 0.48), card_count=4, width=1.05, height=0.62, tilt=0.14)
    return [fern, grass, flowers]


# --- Build all pieces & arrange on contact-sheet grid ---
steps = build_stone_steps()
rocks = build_rocks()
bamboos = build_bamboo()
shrine = build_shrine()
bridge_fence = build_bridge_and_fence()
lanterns = build_lanterns_and_banner()
water_pieces = build_water_pieces()
foliage_cards = build_foliage_cards()

all_pieces = steps + rocks + bamboos + [shrine] + bridge_fence + lanterns + water_pieces + foliage_cards

# Arrange cleanly in 3 rows for Stop A visual inspection & contact sheet
layout = [
    # Row 0 (front, Y = -5.5): Steps, Foliage, Lanterns, Banner
    ("Env_Step_Straight", (-10.0, -5.5, 0)),
    ("Env_Step_Curved", (-6.0, -5.5, 0)),
    ("Env_Step_Landing", (-1.5, -5.5, 0)),
    ("Env_Fern_Tuft", (2.5, -5.5, 0)),
    ("Env_Grass_Tuft", (4.5, -5.5, 0)),
    ("Env_Flower_Patch", (6.5, -5.5, 0)),
    ("Env_Lantern_Stone", (8.8, -5.5, 0)),
    ("Env_Lantern_Hanging", (10.5, -5.5, 0.5)),
    ("Env_Banner_Pole", (12.2, -5.5, 0)),
    # Row 1 (middle, Y = 0.0): Rocks, Spring Rim, Fence, Bridge
    ("Env_Rock_01", (-10.0, 0.0, 0)),
    ("Env_Rock_02", (-6.5, 0.0, 0)),
    ("Env_Rock_03", (-3.0, 0.0, 0)),
    ("Env_Rock_04", (0.2, 0.0, 0)),
    ("Env_Rock_05", (2.8, 0.0, 0)),
    ("Env_Spring_RimStone", (5.8, 0.0, 0)),
    ("Env_Fence", (9.2, 0.0, 0)),
    ("Env_Bridge", (13.0, 0.0, 0)),
    # Row 2 (back, Y = 6.5): Bamboo x4, Shrine, Waterfall
    ("Env_Bamboo_01", (-10.5, 6.5, 0)),
    ("Env_Bamboo_02", (-7.5, 6.5, 0)),
    ("Env_Bamboo_03", (-4.5, 6.5, 0)),
    ("Env_Bamboo_Thick", (-2.6, 6.5, 0)),
    ("Env_Bamboo_LOD2", (-0.8, 6.5, 0)),
    ("Env_Shrine", (3.5, 6.5, 0)),
    ("Env_Waterfall", (10.5, 6.5, 0)),
]

for name, loc in layout:
    obj = bpy.data.objects.get(name)
    if obj:
        obj.location = loc

# Print per-piece triangle audit
total_tris = 0
max_tris = 0
print(f"Materials ({len(bpy.data.materials)}):", [m.name for m in bpy.data.materials])
for obj in all_pieces:
    tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
    total_tris += tris
    max_tris = max(max_tris, tris)
    print(f"  {obj.name:22s}: {tris:5d} tris")
print(f"Total kit pieces: {len(all_pieces)}, Total tris: {total_tris}, Max single piece: {max_tris} (budget <= 3000)")

bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
print("Saved:", BLEND_OUT)
