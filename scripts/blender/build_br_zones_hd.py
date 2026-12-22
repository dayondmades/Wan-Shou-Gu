import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix, Euler

OUT_DIR = "/Users/apple/Documents/wan-shou-gu/apps/web/public/models"
os.makedirs(OUT_DIR, exist_ok=True)

def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)

def get_terrain_h(x, z):
    h = 2.4 + math.sin(x * 0.032) * math.cos(z * 0.028) * 1.15 + math.sin(x * 0.075 + z * 0.06) * 0.42
    dV = math.hypot(x, z)
    vf = 1.0 - smoothstep(18.0, 38.0, dV)
    h = h * (1.0 - vf) + 2.8 * vf
    dSP = (1.0 - smoothstep(6.0, 16.0, abs(x))) if (abs(x) < 16.0 and 22.0 < z < 142.0) else 0.0
    h -= smoothstep(25.0, 125.0, z) * 1.8 * (0.4 + 0.6 * dSP)
    dPool = math.hypot(x, z - 88.0)
    if dPool < 12.0:
        h -= (1.0 - smoothstep(4.5, 12.0, dPool)) * 2.1
    dCliff = math.hypot((x + 96.0) * 0.85, (z + 86.0) * 0.85)
    h += (1.0 - smoothstep(22.0, 48.0, dCliff)) * 10.5
    dPlunge = math.hypot(x + 66.0, z + 52.0)
    if dPlunge < 16.0:
        h -= (1.0 - smoothstep(6.0, 16.0, dPlunge)) * 3.2
    dHP = math.hypot(x * 0.72, z + 118.0)
    h += (1.0 - smoothstep(24.0, 72.0, dHP)) * 14.2
    gCX = 46.0 + math.sin(z * 0.028) * 5.0
    dG = abs(x - gCX)
    gW = (1.0 - smoothstep(85.0, 130.0, abs(z))) * (1.0 - smoothstep(5.5, 16.5, dG))
    h -= gW * 6.4
    dM = math.hypot(x - 96.0, z + 8.0)
    mf = 1.0 - smoothstep(18.0, 36.0, dM)
    h = h * (1.0 - mf) + 1.8 * mf
    rE = math.hypot(x, z)
    if rE > 164.0:
        t = min(1.0, (rE - 164.0) / 34.0)
        h += t * t * 36.0 + math.sin(math.atan2(z, x) * 14.0) * t * 3.5
    return h

def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)

def make_vcol_mat(name, roughness=0.88, metallic=0.04, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    if emission > 0.0:
        bsdf.inputs["Emission Strength"].default_value = emission
        nt.links.new(vcol.outputs["Color"], bsdf.inputs["Emission Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def jitter_col(c, amt=0.04):
    return (
        max(0.0, min(1.0, c[0] + random.uniform(-amt, amt))),
        max(0.0, min(1.0, c[1] + random.uniform(-amt, amt))),
        max(0.0, min(1.0, c[2] + random.uniform(-amt, amt))),
        1.0,
    )

def add_box(bm, cl, center, size, rot=(0, 0, 0), color=(0.5, 0.5, 0.5, 1.0), vary=0.025):
    c = jitter_col(color, vary) if vary > 0 else color
    mat = Matrix.Translation(center) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            for l in f.loops:
                l[cl] = c

def add_cyl(bm, cl, center, r1, r2, depth, segs=8, rot=(0, 0, 0), color=(0.5, 0.5, 0.5, 1.0), vary=0.025):
    c = jitter_col(color, vary) if vary > 0 else color
    mat = Matrix.Translation(center) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=mat)
    verts = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            for l in f.loops:
                l[cl] = c

def add_rock(bm, cl, center, scale=(1, 1, 1), subdiv=2, seed=1, color=(0.24, 0.26, 0.28, 1.0), moss_top=True, snow_top=False):
    rng = random.Random(seed)
    ret = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    verts = ret["verts"]
    for v in verts:
        p = v.co
        n = math.sin(p.x * 3.1 + seed) * 0.18 + math.cos(p.y * 2.7 - seed) * 0.16 + math.sin(p.z * 3.5 + seed * 0.5) * 0.14
        r = 1.0 + n + rng.uniform(-0.08, 0.08)
        v.co = Vector((p.x * scale[0] * r, p.y * scale[1] * r, p.z * scale[2] * r)) + center
    vset = set(verts)
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            nz = f.normal.z
            if snow_top and nz > 0.52:
                c = jitter_col((0.76, 0.80, 0.85, 1.0), 0.03)
            elif moss_top and nz > 0.60:
                c = jitter_col((0.18, 0.26, 0.15, 1.0), 0.03)
            else:
                c = jitter_col(color, 0.04)
            for l in f.loops:
                l[cl] = c

def add_spoked_wheel(bm, cl, center, radius, thickness=0.12, spokes=8, rot=(math.pi / 2, 0, 0), color=(0.24, 0.18, 0.13, 1.0)):
    xf = Matrix.Translation(center) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    for i in range(spokes):
        a = (i / spokes) * math.pi * 2.0
        p = xf @ Vector((math.cos(a) * radius, math.sin(a) * radius, 0))
        seg_len = (2.0 * math.pi * radius / spokes) * 1.12
        r_mat = Euler(rot, 'XYZ').to_matrix().to_4x4() @ Euler((0, 0, a + math.pi / 2), 'XYZ').to_matrix().to_4x4()
        mat = Matrix.Translation(p) @ r_mat @ Matrix.Diagonal((seg_len, 0.12, thickness, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
        vs = set(ret["verts"])
        for f in bm.faces:
            if all(v in vs for v in f.verts):
                for l in f.loops:
                    l[cl] = color
        sp = xf @ Vector((math.cos(a) * radius * 0.48, math.sin(a) * radius * 0.48, 0))
        s_mat = Matrix.Translation(sp) @ (Euler(rot, 'XYZ').to_matrix().to_4x4() @ Euler((0, 0, a), 'XYZ').to_matrix().to_4x4()) @ Matrix.Diagonal((radius * 0.95, 0.06, 0.06, 1.0))
        ret2 = bmesh.ops.create_cube(bm, size=1.0, matrix=s_mat)
        vs2 = set(ret2["verts"])
        for f in bm.faces:
            if all(v in vs2 for v in f.verts):
                for l in f.loops:
                    l[cl] = color

def finish_bm_obj(name, bm, mat, loc=(0, 0, 0)):
    bmesh.ops.triangulate(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj

def to_bl(tx, ty, tz, zx, zz):
    return Vector((tx - zx, -(tz - zz), ty))

def export_zone(filename):
    path = os.path.join(OUT_DIR, filename)
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    tris = sum(len(o.data.polygons) for o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_apply=True,
        export_normals=True,
        export_attributes=True,
    )
    kb = os.path.getsize(path) / 1024.0
    print(f"EXPORTED {filename}: {tris:,} tris | {kb:.1f} KB")
    return tris, kb

STONE = (0.30, 0.30, 0.29, 1.0)
DARK_STONE = (0.19, 0.20, 0.22, 1.0)
PLASTER = (0.39, 0.36, 0.31, 1.0)
BRICK = (0.34, 0.23, 0.19, 1.0)
WOOD = (0.22, 0.16, 0.12, 1.0)
DARK_WOOD = (0.14, 0.10, 0.07, 1.0)
ROOF_SLATE = (0.16, 0.18, 0.21, 1.0)
ROPE = (0.50, 0.42, 0.30, 1.0)
GLOW = (0.98, 0.62, 0.22, 1.0)
PAPER = (0.82, 0.78, 0.70, 1.0)
CRIMSON = (0.46, 0.08, 0.09, 1.0)
HERB = (0.24, 0.34, 0.19, 1.0)
CASCADE = (0.76, 0.85, 0.90, 1.0)
SNOW = (0.76, 0.80, 0.85, 1.0)
BAMBOO_DARK = (0.15, 0.23, 0.14, 1.0)
BAMBOO_MID = (0.21, 0.31, 0.18, 1.0)
MOSS = (0.20, 0.29, 0.16, 1.0)

# ==========================================================
# 1. ZONE-VILLAGE.GLB (~11-14k tris — moodboard_3_Village)
# ==========================================================
clear_scene()
random.seed(301)
m_vs = make_vcol_mat("Mat_Village_Stone", 0.92)
m_vw = make_vcol_mat("Mat_Village_Timber", 0.86)
m_va = make_vcol_mat("Mat_Village_Accent", 0.38, emission=1.7)
bm_s, bm_w, bm_a = bmesh.new(), bmesh.new(), bmesh.new()
cs, cw, ca = bm_s.loops.layers.color.new("Col"), bm_w.loops.layers.color.new("Col"), bm_a.loops.layers.color.new("Col")
zx, zz = 0.0, 0.0

# Stone Well: 4 rings of individual masonry blocks + timber A-frame + layered shingles + pulley + lantern
wy = get_terrain_h(0, 0)
for ring in range(4):
    r_w = 1.68 if ring == 0 else 1.40
    segs = 16
    for s in range(segs):
        ang = (s / segs) * math.pi * 2.0 + (ring % 2) * 0.2
        add_box(bm_s, cs, to_bl(math.cos(ang)*r_w, wy + 0.16 + ring*0.30, math.sin(ang)*r_w, zx, zz),
                (0.58, 0.36, 0.28), rot=(0, 0, -ang + math.pi/2), color=STONE if ring > 0 else DARK_STONE)
for sx in (-1.35, 1.35):
    add_box(bm_w, cw, to_bl(sx, wy + 1.95, 0, zx, zz), (0.24, 0.24, 2.7), color=DARK_WOOD)
    add_box(bm_w, cw, to_bl(sx*0.72, wy + 2.85, 0, zx, zz), (0.16, 0.16, 0.9), rot=(0, 0.65 if sx < 0 else -0.65, 0), color=WOOD)
add_box(bm_w, cw, to_bl(0, wy + 3.2, 0, zx, zz), (3.2, 0.26, 0.26), color=DARK_WOOD)
add_spoked_wheel(bm_w, cw, to_bl(0, wy + 2.65, 0, zx, zz), 0.32, 0.08, 6, rot=(math.pi/2, 0, 0), color=WOOD)
add_cyl(bm_w, cw, to_bl(0, wy + 1.8, 0, zx, zz), 0.03, 0.03, 1.5, 5, color=ROPE)
add_cyl(bm_w, cw, to_bl(0, wy + 1.2, 0, zx, zz), 0.22, 0.28, 0.38, 8, color=WOOD)
for row in range(7):
    t = row / 6.0
    for side in (-1, 1):
        add_box(bm_w, cw, to_bl(0, wy + 3.25 + t*1.08, side*(1.38 - t*1.28), zx, zz),
                (3.55, 0.42, 0.10), rot=(side*0.68, 0, 0), color=ROOF_SLATE)
add_box(bm_w, cw, to_bl(0, wy + 4.38, 0, zx, zz), (3.65, 0.22, 0.22), color=DARK_WOOD)
add_box(bm_a, ca, to_bl(-1.12, wy + 2.45, 0.15, zx, zz), (0.24, 0.24, 0.38), color=GLOW)

def build_village_house(hx, hz, w, d, h, rz, is_bakery=False):
    hy = get_terrain_h(hx, hz) - 0.18
    xf = Matrix.Translation(to_bl(hx, hy, hz, zx, zz)) @ Euler((0, 0, rz), 'XYZ').to_matrix().to_4x4()
    def put(bm, cl, lp, sz, lr=(0,0,0), col=STONE):
        wp = xf @ Vector(lp)
        add_box(bm, cl, wp, sz, rot=(lr[0], lr[1], lr[2] + rz), color=col)

    # Stone foundation plinth + lower masonry + upper plaster
    put(bm_s, cs, (0, 0, 0.55), (w + 0.48, d + 0.48, 1.15), col=DARK_STONE)
    put(bm_s, cs, (0, 0, 1.1 + (h - 1.1)*0.5), (w, d, h - 1.0), col=STONE)
    for qx in (-w*0.5, w*0.5):
        for qy in (-d*0.5, d*0.5):
            for qz in range(6):
                put(bm_s, cs, (qx, qy, 0.65 + qz*0.72), (0.50, 0.50, 0.44), col=DARK_STONE)
    # Exposed dark timber posts, mid-beams, top plate & cross braces
    for px in (-w*0.5, -w*0.18, w*0.18, w*0.5):
        for py in (-d*0.5 - 0.04, d*0.5 + 0.04):
            put(bm_w, cw, (px, py, h*0.5), (0.22, 0.20, h), col=DARK_WOOD)
    for py in (-d*0.5 - 0.05, d*0.5 + 0.05):
        put(bm_w, cw, (0, py, h*0.52), (w + 0.22, 0.22, 0.22), col=DARK_WOOD)
        put(bm_w, cw, (0, py, h - 0.12), (w + 0.32, 0.24, 0.26), col=DARK_WOOD)
    for px in (-w*0.5 - 0.05, w*0.5 + 0.05):
        put(bm_w, cw, (px, 0, h*0.52), (0.22, d + 0.22, 0.22), col=DARK_WOOD)
        put(bm_w, cw, (px, 0, h - 0.12), (0.24, d + 0.32, 0.26), col=DARK_WOOD)
    # Recessed Door + stone steps + overhanging lintel + warm lantern
    put(bm_s, cs, (0, -d*0.5 - 0.48, 0.22), (2.3, 0.95, 0.44), col=DARK_STONE)
    put(bm_w, cw, (0, -d*0.5 - 0.08, 1.35), (1.35, 0.18, 2.25), col=WOOD)
    put(bm_w, cw, (0, -d*0.5 - 0.16, 2.54), (1.80, 0.28, 0.24), col=DARK_WOOD)
    put(bm_a, ca, (1.15, -d*0.5 - 0.32, 2.15), (0.22, 0.22, 0.36), col=GLOW)
    # Shuttered Windows (2 stories, twin louvered shutters, window sills, warm panes)
    for wx in (-w*0.30, w*0.30):
        for wz_lvl in (1.9, h - 1.15):
            for side_y in (-d*0.5 - 0.08, d*0.5 + 0.08):
                put(bm_w, cw, (wx, side_y, wz_lvl), (1.05, 0.16, 1.15), col=DARK_WOOD)
                put(bm_s, cs, (wx, side_y - (0.08 if side_y < 0 else -0.08), wz_lvl - 0.62), (1.3, 0.26, 0.14), col=DARK_STONE)
                put(bm_w, cw, (wx - 0.68, side_y, wz_lvl), (0.42, 0.10, 1.10), col=WOOD)
                put(bm_w, cw, (wx + 0.68, side_y, wz_lvl), (0.42, 0.10, 1.10), col=WOOD)
                if wz_lvl > 2.2 and side_y < 0:
                    put(bm_a, ca, (wx, side_y - 0.03, wz_lvl), (0.72, 0.08, 0.78), col=(0.78, 0.48, 0.18, 1.0))
    # Layered Slate Shingle Roof (10 courses per slope) + gable infill + exposed rafter tails + ridge beam
    roof_h = 2.75
    for row in range(10):
        t = row / 9.0
        for side in (-1, 1):
            put(bm_w, cw, (0, side*((d*0.58)*(1.0 - t) + 0.22), h - 0.16 + t*roof_h),
                (w + 1.2, 0.56, 0.13), lr=(side*0.68, 0, 0), col=ROOF_SLATE)
    for gx in (-w*0.48, w*0.48):
        for g_step in range(5):
            gt = g_step / 5.0
            put(bm_s, cs, (gx, 0, h + gt*roof_h*0.8 + 0.28), (0.35, d*(1.0 - gt*0.85), 0.58), col=PLASTER)
    put(bm_w, cw, (0, 0, h + roof_h + 0.08), (w + 1.55, 0.28, 0.30), col=DARK_WOOD)
    for rx in range(-4, 5):
        put(bm_w, cw, (rx*(w/8.2), -d*0.56, h - 0.12), (0.14, 0.58, 0.16), col=DARK_WOOD)
        put(bm_w, cw, (rx*(w/8.2), d*0.56, h - 0.12), (0.14, 0.58, 0.16), col=DARK_WOOD)
    # Stone chimney
    put(bm_s, cs, (w*0.30, d*0.22, h + 1.85), (1.08, 1.08, 3.3), col=DARK_STONE)
    put(bm_s, cs, (w*0.30, d*0.22, h + 3.55), (1.42, 1.42, 0.26), col=STONE)
    if is_bakery:
        # Glowing Arched Brick Bakery Oven + Bread Loaves + Awning + Hanging Bread Sign
        put(bm_s, cs, (-w*0.5 - 0.95, 0, 1.35), (1.95, 2.9, 2.6), col=DARK_STONE)
        put(bm_a, ca, (-w*0.5 - 1.90, 0, 1.15), (0.24, 1.50, 1.08), col=GLOW)
        for loaf in range(-2, 3):
            put(bm_w, cw, (-w*0.5 - 1.65, loaf*0.26, 0.85), (0.32, 0.20, 0.18), col=(0.55, 0.35, 0.14, 1.0))
        put(bm_w, cw, (-w*0.5 - 1.35, 0, 2.88), (2.5, 3.5, 0.14), lr=(0, 0.36, 0), col=(0.38, 0.28, 0.20, 1.0))
        put(bm_w, cw, (-w*0.5 - 0.85, -1.95, 3.4), (1.55, 0.12, 0.12), col=DARK_WOOD)
        put(bm_w, cw, (-w*0.5 - 1.18, -1.95, 2.88), (0.98, 0.14, 0.70), col=(0.56, 0.40, 0.22, 1.0))

build_village_house(14.0, 8.0, 8.2, 6.2, 4.6, 0.0, is_bakery=True)
build_village_house(-15.0, -11.0, 7.8, 6.2, 4.9, 0.08)
build_village_house(14.0, -12.0, 7.6, 6.0, 4.7, -0.06)
build_village_house(-12.0, 21.0, 7.4, 5.8, 4.4, 0.05)

# Herbalist Stall
hx, hz = -13.0, 7.0
hy = get_terrain_h(hx, hz) - 0.1
for sx in (-2.7, 0, 2.7):
    for sz in (-1.8, 1.8):
        add_box(bm_w, cw, to_bl(hx+sx, hy+1.65, hz+sz, zx, zz), (0.20, 0.20, 3.3), color=DARK_WOOD)
add_box(bm_w, cw, to_bl(hx, hy+0.95, hz+0.2, zx, zz), (5.4, 1.6, 1.05), color=WOOD)
for row in range(6):
    t = row / 5.0
    add_box(bm_w, cw, to_bl(hx, hy+3.1 + t*0.55, hz + 2.2 - t*4.2, zx, zz), (6.2, 1.05, 0.10), rot=(0.24, 0, 0), color=(0.42, 0.36, 0.29, 1.0))
for k in range(-6, 7):
    add_cyl(bm_a, ca, to_bl(hx + k*0.42, hy+2.45, hz+1.1, zx, zz), 0.13, 0.05, 0.72, 6, color=HERB)
for b in range(-2, 3):
    add_cyl(bm_w, cw, to_bl(hx + b*1.05, hy+1.62, hz+0.2, zx, zz), 0.28, 0.34, 0.35, 8, color=(0.36, 0.28, 0.18, 1.0))
add_box(bm_a, ca, to_bl(hx+2.2, hy+1.75, hz+0.5, zx, zz), (0.24, 0.24, 0.38), color=GLOW)

# Spoked Carts, Hooped Barrels, Gnarled Bare Tree, Cobble Edging, Lanterns & Paper Scraps
for cx, cz, crz in [(-5.0, 12.0, 0.38), (8.0, -4.0, -0.42)]:
    cy = get_terrain_h(cx, cz)
    add_box(bm_w, cw, to_bl(cx, cy+0.82, cz, zx, zz), (2.9, 1.65, 0.22), rot=(0.12, 0.08, crz), color=WOOD)
    for side in (-0.78, 0.78):
        add_box(bm_w, cw, to_bl(cx, cy+1.18, cz + side, zx, zz), (2.8, 0.12, 0.65), rot=(0.12, 0.08, crz), color=DARK_WOOD)
    add_spoked_wheel(bm_w, cw, to_bl(cx-1.05, cy+0.68, cz+0.92, zx, zz), 0.68, 0.11, 8, rot=(math.pi/2, 0, crz), color=DARK_WOOD)
    add_spoked_wheel(bm_w, cw, to_bl(cx+1.05, cy+0.68, cz-0.92, zx, zz), 0.68, 0.11, 8, rot=(math.pi/2, 0, crz), color=DARK_WOOD)

for bx, bz in [(4.5, 6.2), (-6.8, -5.2), (10.2, 4.5), (-9.2, 3.4), (3.2, -7.8), (-4.2, 5.5), (7.5, 11.2), (-8.5, -4.2)]:
    by = get_terrain_h(bx, bz)
    add_cyl(bm_w, cw, to_bl(bx, by+0.52, bz, zx, zz), 0.38, 0.44, 1.05, 10, color=WOOD)
    add_cyl(bm_w, cw, to_bl(bx, by+0.78, bz, zx, zz), 0.45, 0.45, 0.08, 10, color=DARK_STONE)
    add_cyl(bm_w, cw, to_bl(bx, by+0.28, bz, zx, zz), 0.42, 0.42, 0.08, 10, color=DARK_STONE)

tx, tz = -9.5, -2.5
ty = get_terrain_h(tx, tz)
add_cyl(bm_w, cw, to_bl(tx, ty+2.2, tz, zx, zz), 0.62, 0.28, 4.8, 10, rot=(0.1, -0.08, 0), color=DARK_WOOD)
for br_i in range(9):
    ba = br_i * 0.72
    add_cyl(bm_w, cw, to_bl(tx + math.cos(ba)*1.5, ty+4.3 + (br_i%3)*0.65, tz + math.sin(ba)*1.5, zx, zz),
            0.18, 0.04, 3.4, 6, rot=(math.sin(ba)*0.72, -math.cos(ba)*0.72, 0), color=DARK_WOOD)

for lx, lz in [(-7.5, 1.5), (7.5, 1.5), (0.0, 13.5), (0.0, -11.5), (10.5, -3.5), (-10.5, 12.5)]:
    ly = get_terrain_h(lx, lz)
    add_cyl(bm_s, cs, to_bl(lx, ly+1.3, lz, zx, zz), 0.14, 0.10, 2.6, 6, color=DARK_STONE)
    add_box(bm_a, ca, to_bl(lx, ly+2.7, lz, zx, zz), (0.34, 0.34, 0.44), color=GLOW)
    add_cyl(bm_s, cs, to_bl(lx, ly+3.08, lz, zx, zz), 0.54, 0.08, 0.38, 4, color=DARK_STONE)

for _ in range(42):
    px, pz = random.uniform(-16, 16), random.uniform(-13, 15)
    py = get_terrain_h(px, pz) + 0.04
    add_box(bm_a, ca, to_bl(px, py, pz, zx, zz), (0.42, 0.30, 0.02), rot=(0, 0, random.uniform(0, 6.28)), color=PAPER, vary=0.04)

finish_bm_obj("Village_Stone", bm_s, m_vs)
finish_bm_obj("Village_Timber", bm_w, m_vw)
finish_bm_obj("Village_Accents", bm_a, m_va)
export_zone("zone-village.glb")

# ==========================================================
# 2. ZONE-BRIDGE.GLB (~10-12k tris — moodboard_5_Bridge)
# ==========================================================
clear_scene()
random.seed(502)
m_bs = make_vcol_mat("Mat_Bridge_Stone", 0.94)
m_bw = make_vcol_mat("Mat_Bridge_Timber", 0.88)
m_bg = make_vcol_mat("Mat_Bridge_Glow", 0.38, emission=1.7)
bm_span, bm_hut, bm_gl = bmesh.new(), bmesh.new(), bmesh.new()
csp, cht, cgl = bm_span.loops.layers.color.new("Col"), bm_hut.loops.layers.color.new("Col"), bm_gl.loops.layers.color.new("Col")
zx, zz = 46.0, -6.0

for i in range(44):
    u = (i / 43.0) * 2.0 - 1.0
    px = zx + u * 11.8
    py = 3.1 - (1.0 - u*u) * 0.72
    add_box(bm_span, csp, to_bl(px, py - 0.08, zz + random.uniform(-0.08, 0.08), zx, zz),
            (0.46, 5.15 + random.uniform(-0.22, 0.18), 0.14), rot=(random.uniform(-0.03,0.03), 0, random.uniform(-0.04,0.04)), color=WOOD)
for side in (-2.42, 2.42):
    for i in range(24):
        u0 = (i / 24.0) * 2.0 - 1.0
        u1 = ((i + 1) / 24.0) * 2.0 - 1.0
        um = (u0 + u1) * 0.5
        y0 = 3.1 - (1.0 - u0*u0) * 0.72
        y1 = 3.1 - (1.0 - u1*u1) * 0.72
        ym = (y0 + y1) * 0.5
        tilt = math.atan2(y1 - y0, (u1 - u0) * 11.8)
        add_cyl(bm_span, csp, to_bl(zx + um*11.8, ym - 0.18, zz + side*0.85, zx, zz), 0.08, 0.08, 1.15, 6, rot=(0, math.pi/2 - tilt, 0), color=DARK_WOOD)
        add_cyl(bm_span, csp, to_bl(zx + um*11.8, ym + 1.15, zz + side, zx, zz), 0.075, 0.075, 1.15, 6, rot=(0, math.pi/2 - tilt, 0), color=ROPE)
        add_cyl(bm_span, csp, to_bl(zx + um*11.8, ym + 0.58, zz + side, zx, zz), 0.05, 0.05, 1.15, 6, rot=(0, math.pi/2 - tilt, 0), color=ROPE)
        add_cyl(bm_span, csp, to_bl(zx + u0*11.8, y0 + 0.58, zz + side, zx, zz), 0.045, 0.045, 1.24, 5, color=ROPE)

for px, pz in [(34.8, -8.3), (34.8, -3.7), (57.2, -8.3), (57.2, -3.7)]:
    py = get_terrain_h(px, pz)
    add_cyl(bm_hut, cht, to_bl(px, py + 1.25, pz, zx, zz), 0.36, 0.32, 2.8, 10, color=DARK_WOOD)
    for w_ring in range(5):
        add_cyl(bm_hut, cht, to_bl(px, py + 1.55 + w_ring*0.14, pz, zx, zz), 0.42, 0.42, 0.11, 10, color=ROPE)

hy = get_terrain_h(64.0, -6.0) - 0.22
add_box(bm_hut, cht, to_bl(64.0, hy + 2.0, -6.0, zx, zz), (5.0, 5.0, 4.0), color=STONE)
for sx in (-2.5, 2.5):
    for sz in (-2.5, 2.5):
        for k in range(6):
            add_box(bm_hut, cht, to_bl(64.0 + sx, hy + 0.45 + k*0.65, -6.0 + sz, zx, zz), (0.62, 0.62, 0.48), color=DARK_STONE)
for tier in range(7):
    t = tier / 6.0
    sz = 6.0 * (1.0 - t * 0.84)
    add_box(bm_hut, cht, to_bl(64.0, hy + 4.12 + tier*0.32, -6.0, zx, zz), (sz, sz, 0.34), color=ROOF_SLATE)
add_box(bm_gl, cgl, to_bl(61.46, hy + 1.45, -6.0, zx, zz), (0.20, 1.18, 2.15), color=GLOW)
add_cyl(bm_hut, cht, to_bl(60.5, hy + 1.35, -3.6, zx, zz), 0.14, 0.10, 2.6, 6, color=DARK_STONE)
add_box(bm_gl, cgl, to_bl(60.5, hy + 2.75, -3.6, zx, zz), (0.36, 0.36, 0.46), color=GLOW)

gorge_rocks = [
    (31.0, -10.5, (3.2, 2.6, 2.4)), (32.0, -1.2, (2.8, 2.4, 2.0)), (59.5, -10.8, (3.6, 3.0, 2.8)),
    (60.0, -1.0, (3.1, 2.8, 2.2)), (37.0, -14.0, (4.2, 3.5, 4.0)), (55.0, -15.0, (4.5, 3.8, 4.2)),
    (38.0, 4.5, (4.0, 3.2, 3.6)), (54.0, 5.0, (4.4, 3.5, 3.8)), (46.0, -16.0, (2.6, 2.2, 1.6)),
    (44.0, 6.0, (2.4, 2.0, 1.5)), (48.0, -24.0, (3.0, 2.6, 1.8)), (45.0, 15.0, (2.8, 2.4, 1.7)),
    (36.0, -22.0, (4.8, 3.8, 4.5)), (56.0, -23.0, (4.6, 3.6, 4.4)), (37.0, 12.0, (4.5, 3.4, 4.0)),
    (55.0, 14.0, (4.8, 3.8, 4.2)),
]
for idx, (rx, rz, sc) in enumerate(gorge_rocks):
    ry = get_terrain_h(rx, rz)
    add_rock(bm_hut, cht, to_bl(rx, ry + sc[2]*0.35, rz, zx, zz), scale=sc, subdiv=3 if idx < 6 else 2, seed=550+idx, color=DARK_STONE)

finish_bm_obj("Bridge_Span", bm_span, m_bw)
finish_bm_obj("Bridge_WatchHut", bm_hut, m_bs)
finish_bm_obj("Bridge_Glow", bm_gl, m_bg)
export_zone("zone-bridge.glb")

# ==========================================================
# 3. ZONE-WATERFALL.GLB (~11-13k tris — moodboard_4_Waterfall_Cliffs)
# ==========================================================
clear_scene()
random.seed(404)
m_wr = make_vcol_mat("Mat_Waterfall_Rock", 0.94)
m_wt = make_vcol_mat("Mat_Waterfall_Wood", 0.88)
m_wc = make_vcol_mat("Mat_Waterfall_Cascade", 0.22, emission=0.52)
bm_r, bm_t, bm_c = bmesh.new(), bmesh.new(), bmesh.new()
cr, ct, cc = bm_r.loops.layers.color.new("Col"), bm_t.loops.layers.color.new("Col"), bm_c.loops.layers.color.new("Col")
zx, zz = -86.0, -74.0

for lx, lz, lw, lh, ld in [(-78.0, -66.0, 12.0, 4.2, 9.0), (-92.0, -80.0, 14.0, 5.2, 10.0)]:
    ly = get_terrain_h(lx, lz)
    add_box(bm_r, cr, to_bl(lx, ly + lh*0.5 - 0.15, lz, zx, zz), (lw, ld, lh), color=(0.25, 0.27, 0.30, 1.0))
    for k in range(6):
        cx = lx - lw*0.42 + k*(lw*0.17)
        add_rock(bm_r, cr, to_bl(cx, ly + lh*0.42, lz + ld*0.48, zx, zz), scale=(1.7, 1.1, lh*0.52), subdiv=2, seed=410+k, color=DARK_STONE)
    for k in range(-3, 4):
        px = lx + k*(lw*0.14)
        add_cyl(bm_t, ct, to_bl(px, ly + lh + 0.58, lz + ld*0.47, zx, zz), 0.12, 0.10, 1.25, 6, color=DARK_WOOD)
        add_box(bm_t, ct, to_bl(px, ly + lh - 0.9, lz + ld*0.56, zx, zz), (0.18, 1.6, 0.18), rot=(0.65, 0, 0), color=WOOD)
    for k in range(-3, 3):
        x0 = lx + k*(lw*0.14)
        x1 = lx + (k + 1)*(lw*0.14)
        xm = (x0 + x1)*0.5
        add_cyl(bm_t, ct, to_bl(xm, ly + lh + 0.92, lz + ld*0.47, zx, zz), 0.055, 0.055, lw*0.15, 6, rot=(0, math.pi/2, 0), color=ROPE)

for step in range(18):
    t = step / 17.0
    sx = -68.0 - t * 5.2
    sy = get_terrain_h(-68.0, -66.0) + t * 4.2
    add_box(bm_r, cr, to_bl(sx, sy, -66.0, zx, zz), (0.65, 4.8, 0.34), color=STONE)

cliff_spires = [
    (-64.0, -72.0, (4.2, 4.0, 9.5)), (-78.0, -90.0, (6.5, 5.5, 13.5)), (-94.0, -94.0, (7.0, 5.8, 14.5)),
    (-106.0, -82.0, (5.8, 5.2, 12.5)), (-104.0, -66.0, (5.2, 4.6, 9.0)), (-58.0, -64.0, (3.8, 3.5, 6.5)),
    (-72.0, -56.0, (2.6, 2.4, 1.8)), (-62.0, -48.0, (2.8, 2.2, 1.9)), (-68.0, -60.0, (2.2, 2.0, 1.6)),
    (-86.0, -96.0, (6.0, 5.0, 15.0)), (-70.0, -86.0, (5.5, 4.8, 12.0)),
]
for idx, (rx, rz, sc) in enumerate(cliff_spires):
    ry = get_terrain_h(rx, rz)
    add_rock(bm_r, cr, to_bl(rx, ry + sc[2]*0.42, rz, zx, zz), scale=sc, subdiv=3 if idx < 7 else 2, seed=450+idx, color=DARK_STONE)

for clx, clz, min_y, max_y in [
    (-78.0, -61.3, get_terrain_h(-78.0, -61.3), get_terrain_h(-78.0, -66.0) + 4.2),
    (-92.0, -74.8, get_terrain_h(-92.0, -74.8), get_terrain_h(-92.0, -80.0) + 5.2),
]:
    lh = max(1.0, max_y - min_y)
    add_cyl(bm_t, ct, to_bl(clx - 0.45, min_y + lh*0.5, clz, zx, zz), 0.08, 0.07, lh, 6, color=WOOD)
    add_cyl(bm_t, ct, to_bl(clx + 0.45, min_y + lh*0.5, clz, zx, zz), 0.08, 0.07, lh, 6, color=WOOD)
    rungs = max(4, int(lh / 0.48))
    for r in range(rungs):
        ry = min_y + 0.3 + r * (lh / rungs)
        add_cyl(bm_t, ct, to_bl(clx, ry, clz, zx, zz), 0.05, 0.05, 0.96, 6, rot=(0, math.pi/2, 0), color=WOOD)

by = get_terrain_h(-80.0, -74.0)
for strip in range(3):
    add_box(bm_t, ct, to_bl(-80.0 + (strip-1)*0.72, by + 9.2 - strip*0.35, -72.8, zx, zz),
            (0.66, 0.10, 7.0 - strip*0.6), rot=(0.05, 0, 0.3), color=CRIMSON)
wy0 = get_terrain_h(-75.0, -70.0)
for w_i, (wx, wz, ww, wh) in enumerate([(-76.0, -68.5, 6.2, 16.5), (-72.0, -65.0, 4.4, 14.5), (-68.5, -61.5, 3.2, 11.5)]):
    add_box(bm_c, cc, to_bl(wx, wy0 + 3.0 - w_i*0.8, wz, zx, zz), (ww, 0.45, wh), rot=(0.16, 0, 0.50), color=CASCADE)
    add_rock(bm_c, cc, to_bl(wx + 2.5, wy0 - 3.6, wz + 3.5, zx, zz), scale=(2.8, 2.2, 1.4), subdiv=2, seed=490+w_i, color=CASCADE, moss_top=False)

# Ancient Carved Stone Archway at top of waterfall stairs + extra cliff shelves
ay_wf = get_terrain_h(-73.0, -66.0) + 4.2
add_box(bm_r, cr, to_bl(-73.0, ay_wf + 2.2, -68.4, zx, zz), (1.3, 1.3, 4.4), color=DARK_STONE)
add_box(bm_r, cr, to_bl(-73.0, ay_wf + 2.2, -63.6, zx, zz), (1.3, 1.3, 4.4), color=DARK_STONE)
for k in range(7):
    a = (k / 6.0) * math.pi
    add_box(bm_r, cr, to_bl(-73.0, ay_wf + 3.6 + math.sin(a)*1.6, -66.0 + math.cos(a)*2.0, zx, zz),
            (1.4, 0.85, 0.95), rot=(a - math.pi/2, 0, 0), color=STONE)
for idx, (rx, rz, sc) in enumerate([
    (-84.0, -76.0, (4.5, 4.0, 7.5)), (-98.0, -74.0, (4.8, 4.2, 8.2)), (-66.0, -80.0, (4.2, 3.8, 8.5)),
    (-76.0, -82.0, (4.6, 4.2, 10.0)), (-88.0, -88.0, (5.2, 4.6, 11.0)), (-60.0, -56.0, (3.2, 2.8, 3.5)),
]):
    ry = get_terrain_h(rx, rz)
    add_rock(bm_r, cr, to_bl(rx, ry + sc[2]*0.4, rz, zx, zz), scale=sc, subdiv=3, seed=470+idx, color=DARK_STONE)

finish_bm_obj("Waterfall_Cliffs", bm_r, m_wr)
finish_bm_obj("Waterfall_Timber", bm_t, m_wt)
finish_bm_obj("Waterfall_Cascade", bm_c, m_wc)
export_zone("zone-waterfall.glb")

# ==========================================================
# 4. ZONE-MILL.GLB (~10-12k tris — moodboard_6_Mill_Ruins)
# ==========================================================
clear_scene()
random.seed(606)
m_ms = make_vcol_mat("Mat_Mill_Stone", 0.93)
m_mw = make_vcol_mat("Mat_Mill_Timber", 0.88)
m_mp = make_vcol_mat("Mat_Mill_PaperGlow", 0.50, emission=0.45)
bm_ms, bm_mw, bm_mp = bmesh.new(), bmesh.new(), bmesh.new()
cms, cmw, cmp = bm_ms.loops.layers.color.new("Col"), bm_mw.loops.layers.color.new("Col"), bm_mp.loops.layers.color.new("Col")
zx, zz = 96.0, -8.0

# Collapsed Stone-Block Mill Walls + Broken Exposed Roof Rafters + Window Frames
for wx, wz, ww, wh, wd in [(94.0, -18.0, 14.0, 5.6, 1.6), (96.0, 4.0, 11.0, 4.2, 1.6), (105.0, -7.0, 1.6, 5.0, 12.0)]:
    wy = get_terrain_h(wx, wz)
    add_box(bm_ms, cms, to_bl(wx, wy + wh*0.5 - 0.15, wz, zx, zz), (ww, wd, wh), color=STONE)
    # Jagged ruined stone courses along top
    steps = max(4, int(max(ww, wd) / 1.8))
    for k in range(steps):
        t = (k / (steps - 1)) - 0.5
        jh = 0.6 + random.uniform(0.0, 1.6)
        px = wx + (t * ww * 0.85 if ww > wd else 0)
        pz = wz + (t * wd * 0.85 if wd >= ww else 0)
        add_box(bm_ms, cms, to_bl(px, wy + wh + jh*0.45, pz, zx, zz), (1.45, 1.45, jh), color=DARK_STONE)
# Charred broken roof rafters & crossbeams spanning the ruined hall
for rx in range(6):
    bx = 89.0 + rx * 2.6
    by = get_terrain_h(bx, -7.0)
    add_box(bm_mw, cmw, to_bl(bx, by + 5.2, -11.5, zx, zz), (0.28, 12.5, 0.30), rot=(0.12 if rx%2==0 else -0.08, 0, 0), color=DARK_WOOD)
    add_box(bm_mw, cmw, to_bl(bx, by + 6.4, -14.5, zx, zz), (0.24, 7.2, 0.24), rot=(0.48, 0, 0), color=WOOD)

# Tall Tapered Brick/Stone Kiln Chimney at (112, -16) with glowing hearth
ky = get_terrain_h(112.0, -16.0)
add_box(bm_ms, cms, to_bl(112.0, ky + 1.5, -16.0, zx, zz), (4.0, 4.0, 3.2), color=DARK_STONE)
for ring in range(8):
    t = ring / 7.0
    r_k = 1.75 * (1.0 - t * 0.42)
    add_cyl(bm_ms, cms, to_bl(112.0, ky + 3.4 + ring*1.55, -16.0, zx, zz), r_k, r_k*0.93, 1.58, 12, color=BRICK if ring%2==0 else DARK_STONE)
add_box(bm_mp, cmp, to_bl(109.95, ky + 1.15, -16.0, zx, zz), (0.26, 1.4, 1.25), color=GLOW)

# Stacked Layered Paper Bales tied with Crimson Cord + Scattered Wet Sheets
for bx, bz in [(92.0, -8.0), (98.0, -4.0), (95.0, -12.0), (90.0, -14.0), (101.0, -11.0)]:
    by = get_terrain_h(bx, bz)
    for layer in range(5):
        add_box(bm_mp, cmp, to_bl(bx + random.uniform(-0.04,0.04), by + 0.18 + layer*0.30, bz + random.uniform(-0.04,0.04), zx, zz),
                (2.05, 2.05, 0.26), rot=(0, 0, 0.15 + random.uniform(-0.04,0.04)), color=PAPER)
    add_box(bm_mp, cmp, to_bl(bx, by + 0.80, bz, zx, zz), (2.12, 0.12, 1.62), rot=(0, 0, 0.15), color=CRIMSON)
    add_box(bm_mp, cmp, to_bl(bx, by + 0.80, bz, zx, zz), (0.12, 2.12, 1.62), rot=(0, 0, 0.15), color=CRIMSON)

# Sculpted Rubble Piles & River Rocks around Mill Ruins
for idx in range(18):
    rx = 84.0 + random.uniform(-4, 28)
    rz = -8.0 + random.uniform(-16, 16)
    ry = get_terrain_h(rx, rz)
    sc = (random.uniform(1.0, 2.4), random.uniform(1.0, 2.2), random.uniform(0.7, 1.6))
    add_rock(bm_ms, cms, to_bl(rx, ry + sc[2]*0.35, rz, zx, zz), scale=sc, subdiv=2, seed=620+idx, color=DARK_STONE)

# Separate Detailed Rotating Mill_Waterwheel (16 paddles, twin curved rims, 8 spokes, hub)
ww_bm = bmesh.new()
cww = ww_bm.loops.layers.color.new("Col")
wheel_r = 3.25
for k in range(16):
    ang = (k / 16.0) * math.pi * 2.0
    add_box(ww_bm, cww, Vector((0, math.cos(ang)*wheel_r, math.sin(ang)*wheel_r)), (1.65, 0.62, 0.16), rot=(ang, 0, 0), color=WOOD)
    for side_x in (-0.72, 0.72):
        add_box(ww_bm, cww, Vector((side_x, math.cos(ang)*(wheel_r-0.18), math.sin(ang)*(wheel_r-0.18))),
                (0.14, 1.32, 0.24), rot=(ang + math.pi/2, 0, 0), color=DARK_WOOD)
    if k % 2 == 0:
        add_box(ww_bm, cww, Vector((-0.68, 0, 0)), (0.16, wheel_r*1.92, 0.22), rot=(ang, 0, 0), color=WOOD)
        add_box(ww_bm, cww, Vector((0.68, 0, 0)), (0.16, wheel_r*1.92, 0.22), rot=(ang, 0, 0), color=WOOD)
add_cyl(ww_bm, cww, Vector((0, 0, 0)), 0.42, 0.42, 2.4, 10, rot=(0, math.pi/2, 0), color=DARK_STONE)
wheel_loc = to_bl(82.0, get_terrain_h(82.0, -10.0) + 3.1, -10.0, zx, zz)

# Broken wooden window frames, interior paper worktables, wooden river jetty & extra sculpted river boulders
for wx_win in (90.0, 94.0, 98.0):
    wy_w = get_terrain_h(wx_win, -18.0)
    add_box(bm_mw, cmw, to_bl(wx_win, wy_w + 2.8, -18.0, zx, zz), (1.6, 1.85, 2.0), color=DARK_WOOD)
for tx_m, tz_m in [(93.0, -14.0), (99.0, -14.0), (96.0, -2.0)]:
    ty_m = get_terrain_h(tx_m, tz_m)
    add_box(bm_mw, cmw, to_bl(tx_m, ty_m + 0.88, tz_m, zx, zz), (3.4, 1.4, 0.16), color=WOOD)
    for lx_t in (-1.4, 1.4):
        for lz_t in (-0.55, 0.55):
            add_box(bm_mw, cmw, to_bl(tx_m + lx_t, ty_m + 0.44, tz_m + lz_t, zx, zz), (0.14, 0.14, 0.88), color=DARK_WOOD)
    add_box(bm_mp, cmp, to_bl(tx_m, ty_m + 1.22, tz_m, zx, zz), (1.6, 0.9, 0.52), color=PAPER)
# Wooden river jetty with hanging lantern
jy = get_terrain_h(80.0, -2.0)
for p_i in range(10):
    add_box(bm_mw, cmw, to_bl(80.0 - p_i*0.55, jy + 0.65, -2.0, zx, zz), (0.45, 2.8, 0.14), color=WOOD)
add_cyl(bm_mw, cmw, to_bl(75.2, jy + 1.8, -0.7, zx, zz), 0.12, 0.10, 3.2, 6, color=DARK_WOOD)
add_box(bm_mp, cmp, to_bl(75.2, jy + 3.1, -0.7, zx, zz), (0.34, 0.34, 0.44), color=GLOW)
for idx in range(16):
    rx = 76.0 + random.uniform(0, 38)
    rz = -22.0 + random.uniform(0, 32)
    ry = get_terrain_h(rx, rz)
    sc = (random.uniform(1.5, 3.2), random.uniform(1.4, 2.8), random.uniform(1.0, 2.2))
    add_rock(bm_ms, cms, to_bl(rx, ry + sc[2]*0.32, rz, zx, zz), scale=sc, subdiv=3 if idx < 8 else 2, seed=660+idx, color=DARK_STONE)

finish_bm_obj("Mill_Ruins", bm_ms, m_ms)
finish_bm_obj("Mill_Rafters", bm_mw, m_mw)
finish_bm_obj("Mill_Waterwheel", ww_bm, m_mw, loc=wheel_loc)
finish_bm_obj("Mill_PaperBales", bm_mp, m_mp)
export_zone("zone-mill.glb")

# ==========================================================
# 5. ZONE-BAMBOO.GLB (~12-14k tris — moodboard_2_Bamboo_Grove)
# ==========================================================
clear_scene()
random.seed(202)
m_bb = make_vcol_mat("Mat_Bamboo_Culms", 0.76)
m_bf = make_vcol_mat("Mat_Bamboo_WoodStone", 0.90)
m_bc = make_vcol_mat("Mat_Bamboo_Crimson", 0.74)
bm_b, bm_f, bm_fl = bmesh.new(), bmesh.new(), bmesh.new()
cb, cf, cfl = bm_b.loops.layers.color.new("Col"), bm_f.loops.layers.color.new("Col"), bm_fl.loops.layers.color.new("Col")
zx, zz = -88.0, 62.0

# Dense tall multi-segment bamboo culms with ring nodes & layered leaf fronds (3 thickness variants!)
clusters = [
    (-72, 72), (-88, 52), (-106, 58), (-92, 88), (-64, 84), (-80, 74), (-98, 70),
    (-74, 44), (-102, 46), (-68, 60), (-84, 96), (-110, 76), (-76, 86), (-94, 40),
]
for cx, cz in clusters:
    for s in range(7):
        ox = cx + random.uniform(-4.4, 4.4)
        oz = cz + random.uniform(-4.4, 4.4)
        oy = get_terrain_h(ox, oz)
        rad = random.choice([0.10, 0.16, 0.23])
        bh = random.uniform(10.5, 16.5)
        lean_x = random.uniform(-0.09, 0.09)
        lean_y = random.uniform(-0.09, 0.09)
        col = BAMBOO_DARK if s % 2 == 0 else BAMBOO_MID
        # 3 stacked culm segments with subtle bend + raised node ring
        seg_h = bh / 3.0
        for seg in range(3):
            sh_y = oy + seg_h*(seg + 0.5) - 0.2
            add_cyl(bm_b, cb, to_bl(ox + lean_x*seg*1.4, sh_y, oz + lean_y*seg*1.4, zx, zz),
                    rad*(1.0 - seg*0.12), rad*(0.88 - seg*0.12), seg_h*1.04, 6, rot=(lean_y, lean_x, 0), color=col)
            if seg > 0:
                add_cyl(bm_b, cb, to_bl(ox + lean_x*seg*1.4, oy + seg_h*seg, oz + lean_y*seg*1.4, zx, zz),
                        rad*1.12, rad*1.12, 0.08, 6, color=DARK_WOOD)
        # Drooping leaf fronds at upper third
        for lf in range(2):
            la = random.uniform(0, 6.28)
            add_box(bm_b, cb, to_bl(ox + math.cos(la)*0.85, oy + bh - 1.2 - lf*1.8, oz + math.sin(la)*0.85, zx, zz),
                    (1.9, 0.75, 0.14), rot=(0.28, 0.18, la), color=MOSS)

# Fallen bamboo trunks as cover + Broken rustic split-rail fences + Wayside Stone Lantern + Mossy Rocks
for sx, sz, sw, sd in [(-74.0, 56.0, 7.8, 0.45), (-94.0, 68.0, 0.45, 8.2)]:
    sy = get_terrain_h(sx, sz)
    for k in range(3):
        add_cyl(bm_b, cb, to_bl(sx + (0 if sw > sd else (k-1)*0.32), sy + 0.35 + (k%2)*0.22, sz + ((k-1)*0.32 if sw > sd else 0), zx, zz),
                0.24, 0.21, max(sw, sd), 7, rot=(math.pi/2 if sd > sw else 0, math.pi/2 if sw > sd else 0, 0.06*(k-1)), color=BAMBOO_DARK)

for fx, fz in [(-82.0, 48.0), (-98.0, 80.0), (-70.0, 66.0)]:
    fy = get_terrain_h(fx, fz)
    for p in range(-3, 4):
        add_cyl(bm_f, cf, to_bl(fx + p*1.1, fy + 0.72, fz, zx, zz), 0.11, 0.09, 1.55, 6, rot=(random.uniform(-0.18,0.18), 0, 0), color=WOOD)
    add_box(bm_f, cf, to_bl(fx, fy + 1.05, fz, zx, zz), (6.6, 0.14, 0.16), rot=(0, 0.08, 0), color=DARK_WOOD)
    add_box(bm_f, cf, to_bl(fx, fy + 0.52, fz, zx, zz), (6.4, 0.14, 0.16), rot=(0, -0.05, 0), color=WOOD)

# Mossy trail rocks & stone wayside shrine lantern
for idx, (rx, rz) in enumerate([(-85, 60), (-78, 52), (-92, 74), (-82, 68), (-96, 60), (-70, 54)]):
    ry = get_terrain_h(rx, rz)
    add_rock(bm_f, cf, to_bl(rx, ry + 0.65, rz, zx, zz), scale=(1.5, 1.3, 0.95), subdiv=2, seed=240+idx, color=DARK_STONE)

# Torn crimson cloth banners fluttering between bamboo stalks
for rx, rz in [(-84.0, 56.0), (-92.0, 64.0), (-78.0, 68.0), (-88.0, 74.0), (-80.0, 50.0)]:
    ry = get_terrain_h(rx, rz)
    for st in range(2):
        add_box(bm_fl, cfl, to_bl(rx + st*0.42, ry + 5.2 - st*0.4, rz, zx, zz),
                (0.45, 0.06, 3.8 - st*0.5), rot=(0.24, 0.08, 0.4), color=CRIMSON)

finish_bm_obj("Bamboo_Groves", bm_b, m_bb)
finish_bm_obj("Bamboo_FencesRocks", bm_f, m_bf)
finish_bm_obj("Bamboo_Crimson", bm_fl, m_bc)
export_zone("zone-bamboo.glb")

# ==========================================================
# 6. ZONE-HIGHPASS.GLB (~10-12k tris — moodboard_7_High_Pass)
# ==========================================================
clear_scene()
random.seed(707)
m_hs = make_vcol_mat("Mat_HighPass_StoneSnow", 0.92)
m_hw = make_vcol_mat("Mat_HighPass_Wood", 0.90)
m_hf = make_vcol_mat("Mat_HighPass_Banners", 0.76)
bm_hs, bm_hw, bm_hf = bmesh.new(), bmesh.new(), bmesh.new()
chs, chw, chf = bm_hs.loops.layers.color.new("Col"), bm_hw.loops.layers.color.new("Col"), bm_hf.loops.layers.color.new("Col")
zx, zz = 0.0, -112.0

# Monumental Stone Arch at (0, -116) with buttressed columns, voussoir arch blocks, relief cornice & snow drifts
ay = get_terrain_h(0.0, -116.0)
for sx in (-6.5, 6.5):
    add_box(bm_hs, chs, to_bl(sx, ay + 1.2, -116.0, zx, zz), (4.2, 4.4, 2.6), color=DARK_STONE)
    add_box(bm_hs, chs, to_bl(sx, ay + 6.2, -116.0, zx, zz), (3.1, 3.4, 10.6), color=STONE)
    for b_lvl in range(5):
        add_box(bm_hs, chs, to_bl(sx + (1.6 if sx < 0 else -1.6)*0.15, ay + 2.4 + b_lvl*1.9, -116.0, zx, zz),
                (3.4, 3.7, 0.32), color=DARK_STONE)
# Curved Voussoir Arch Ring (13 stone wedges spanning x = -5.2 .. +5.2)
for k in range(13):
    a = (k / 12.0) * math.pi
    ax = math.cos(a) * 5.2
    az_h = ay + 6.8 + math.sin(a) * 4.4
    add_box(bm_hs, chs, to_bl(ax, az_h, -116.0, zx, zz), (1.35, 3.5, 1.55), rot=(0, a - math.pi/2, 0), color=STONE if k != 6 else DARK_STONE)
# Upper Arch Entablature + Snow Cap
add_box(bm_hs, chs, to_bl(0.0, ay + 12.0, -116.0, zx, zz), (16.8, 3.8, 2.1), color=DARK_STONE)
add_box(bm_hs, chs, to_bl(0.0, ay + 13.3, -116.0, zx, zz), (17.4, 4.0, 0.72), color=SNOW)

# Wrecked Wooden Wagons with Spoked Wheels, Broken Boards, Crates & Snow Drifts
for wx, wz, rz in [(-12.0, -102.0, 0.45), (11.0, -124.0, -0.55), (-16.0, -122.0, 0.85)]:
    wy = get_terrain_h(wx, wz)
    add_box(bm_hw, chw, to_bl(wx, wy + 0.95, wz, zx, zz), (4.2, 2.3, 0.24), rot=(0.14, 0.16, rz), color=WOOD)
    for side in (-1.05, 1.05):
        add_box(bm_hw, chw, to_bl(wx, wy + 1.55, wz + side, zx, zz), (4.0, 0.16, 1.15), rot=(0.14, 0.16, rz), color=DARK_WOOD)
    add_box(bm_hs, chs, to_bl(wx, wy + 2.12, wz, zx, zz), (3.8, 2.1, 0.42), rot=(0.14, 0.16, rz), color=SNOW)
    add_spoked_wheel(bm_hw, chw, to_bl(wx + 1.45, wy + 0.82, wz + 1.18, zx, zz), 0.82, 0.14, 10, rot=(math.pi/2, 0, rz), color=DARK_WOOD)
    add_spoked_wheel(bm_hw, chw, to_bl(wx - 1.45, wy + 0.82, wz - 1.18, zx, zz), 0.82, 0.14, 10, rot=(math.pi/2, 0, rz), color=DARK_WOOD)

# Snow-Capped Rocky Switchback Parapets, Low Stone Wall & Boulders
for idx in range(28):
    ang = (idx / 28.0) * math.pi * 2.0
    rad = random.uniform(12.0, 36.0)
    rx = math.cos(ang) * rad
    rz = -114.0 + math.sin(ang) * rad * 0.78
    ry = get_terrain_h(rx, rz)
    sc = (random.uniform(1.8, 3.8), random.uniform(1.5, 3.2), random.uniform(1.1, 2.6))
    add_rock(bm_hs, chs, to_bl(rx, ry + sc[2]*0.35, rz, zx, zz), scale=sc, subdiv=3 if idx < 10 else 2, seed=740+idx, color=DARK_STONE, moss_top=False, snow_top=True)
# Low stone switchback parapet blocks lining the pass approach
for k in range(12):
    pz = -92.0 - k * 3.2
    for side_x in (-8.5, 8.5):
        px = side_x + math.sin(pz * 0.05) * 3.0
        py = get_terrain_h(px, pz)
        add_box(bm_hs, chs, to_bl(px, py + 0.55, pz, zx, zz), (1.1, 2.2, 1.1), color=DARK_STONE)
        add_box(bm_hs, chs, to_bl(px, py + 1.15, pz, zx, zz), (1.2, 2.3, 0.25), color=SNOW)

# Dead Twisted Mountain Pines + Tall Crimson Rug Lord War Banners
for px, pz in [(-18.0, -114.0), (19.0, -108.0), (-14.0, -128.0), (16.0, -132.0), (-24.0, -104.0), (22.0, -118.0)]:
    py = get_terrain_h(px, pz)
    add_cyl(bm_hw, chw, to_bl(px, py + 3.8, pz, zx, zz), 0.34, 0.07, 7.6, 7, rot=(0.08, -0.06, 0), color=DARK_WOOD)
    for b_i in range(6):
        ba = b_i * 1.1
        bh = 2.8 + b_i * 0.75
        add_cyl(bm_hw, chw, to_bl(px + math.cos(ba)*1.1, py + bh, pz + math.sin(ba)*1.1, zx, zz),
                0.10, 0.03, 2.4, 5, rot=(math.sin(ba)*0.8, -math.cos(ba)*0.8, 0), color=WOOD)

for bx, bz in [(-9.5, -116.0), (9.5, -116.0), (-7.0, -102.0), (7.5, -106.0), (-11.0, -126.0), (11.0, -126.0)]:
    by = get_terrain_h(bx, bz)
    add_cyl(bm_hw, chw, to_bl(bx, by + 4.4, bz, zx, zz), 0.11, 0.07, 8.8, 6, color=DARK_WOOD)
    add_box(bm_hw, chw, to_bl(bx, by + 8.3, bz, zx, zz), (1.75, 0.12, 0.12), color=DARK_WOOD)
    for st in range(3):
        add_box(bm_hf, chf, to_bl(bx + (st-1)*0.48, by + 6.2 - st*0.25, bz + 0.18, zx, zz),
                (0.42, 0.08, 4.2 - st*0.4), color=CRIMSON)

finish_bm_obj("HighPass_StoneArch", bm_hs, m_hs)
finish_bm_obj("HighPass_WagonsPines", bm_hw, m_hw)
finish_bm_obj("HighPass_Banners", bm_hf, m_hf)
export_zone("zone-highpass.glb")

# ==========================================================
# 7. ZONE-SPRING.GLB (~10-12k tris — moodboard_1_Spring_Path)
# ==========================================================
clear_scene()
random.seed(108)
m_ss = make_vcol_mat("Mat_Spring_Stone", 0.90)
m_sw = make_vcol_mat("Mat_Spring_Timber", 0.85)
m_sg = make_vcol_mat("Mat_Spring_LanternGlow", 0.35, emission=1.8)
bm_ss, bm_sw, bm_sg = bmesh.new(), bmesh.new(), bmesh.new()
css, csw, csg = bm_ss.loops.layers.color.new("Col"), bm_sw.loops.layers.color.new("Col"), bm_sg.loops.layers.color.new("Col")
zx, zz = 0.0, 92.0

# Curved Mossy Stepping Stones leading up from South Meadow to Spring & Village
for i in range(28):
    sz = 132.0 - i * 3.1
    sx = math.sin(sz * 0.07) * 3.4 + (0.65 if i % 2 == 0 else -0.65)
    sy = get_terrain_h(sx, sz)
    add_cyl(bm_ss, css, to_bl(sx, sy + 0.08, sz, zx, zz), random.uniform(0.95, 1.35), random.uniform(0.85, 1.25), 0.24, 10, color=STONE)

# Tiered Spring Shrine at (9, 88) with stone steps, wooden pillars, upturned layered roof, shide talismans & glowing altar
sy = get_terrain_h(9.0, 88.0) - 0.15
for stp in range(4):
    add_box(bm_ss, css, to_bl(6.2 + stp*0.42, sy + 0.18 + stp*0.22, 88.0, zx, zz), (0.55, 2.8, 0.24), color=DARK_STONE)
add_box(bm_ss, css, to_bl(9.0, sy + 0.55, 88.0, zx, zz), (4.8, 4.8, 1.05), color=DARK_STONE)
for px in (-1.65, 1.65):
    for pz in (-1.65, 1.65):
        add_cyl(bm_sw, csw, to_bl(9.0 + px, sy + 2.45, 88.0 + pz, zx, zz), 0.18, 0.16, 3.1, 8, color=DARK_WOOD)
for tier in range(7):
    t = tier / 6.0
    sz = 5.8 * (1.0 - t * 0.78)
    add_box(bm_sw, csw, to_bl(9.0, sy + 4.05 + tier*0.28, 88.0, zx, zz), (sz, sz, 0.28), color=ROOF_SLATE)
add_box(bm_sg, csg, to_bl(9.0, sy + 2.1, 88.0, zx, zz), (0.75, 0.75, 0.95), color=GLOW)
# Hanging white paper shide talismans under eaves
for k in range(-3, 4):
    add_box(bm_sg, csg, to_bl(6.8, sy + 3.55, 88.0 + k*0.55, zx, zz), (0.06, 0.18, 0.55), color=PAPER)

# Bamboo Water Spout & Carved Stone Basin beside Spring Pool
by = get_terrain_h(5.2, 88.0)
add_cyl(bm_ss, css, to_bl(5.2, by + 0.45, 88.0, zx, zz), 0.85, 0.95, 0.85, 12, color=DARK_STONE)
add_cyl(bm_sw, csw, to_bl(5.9, by + 0.85, 88.0, zx, zz), 0.08, 0.07, 1.35, 8, rot=(0, 1.15, 0), color=BAMBOO_MID)

# Detailed Pagoda-Capped Stone Lanterns lining Spring Path
for lx, lz in [(-4.2, 114.0), (4.8, 102.0), (-5.2, 90.0), (5.5, 76.0), (-4.5, 64.0), (4.2, 124.0), (-4.8, 78.0)]:
    ly = get_terrain_h(lx, lz)
    add_box(bm_ss, css, to_bl(lx, ly + 0.22, lz, zx, zz), (0.85, 0.85, 0.44), color=DARK_STONE)
    add_cyl(bm_ss, css, to_bl(lx, ly + 1.05, lz, zx, zz), 0.28, 0.20, 1.35, 8, color=STONE)
    add_box(bm_ss, css, to_bl(lx, ly + 1.75, lz, zx, zz), (0.72, 0.72, 0.16), color=DARK_STONE)
    add_box(bm_sg, csg, to_bl(lx, ly + 2.08, lz, zx, zz), (0.42, 0.42, 0.50), color=GLOW)
    for pt in range(3):
        add_box(bm_ss, css, to_bl(lx, ly + 2.42 + pt*0.18, lz, zx, zz), (1.05 - pt*0.32, 1.05 - pt*0.32, 0.20), color=DARK_STONE)

# Sculpted Mossy Boulders framing the Spring Pool & Path
spring_rocks = [
    (-11.0, 74.0, (2.4, 2.0, 1.8)), (12.0, 62.0, (2.1, 1.8, 1.5)), (-9.0, 108.0, (2.8, 2.2, 2.0)),
    (-10.5, 89.0, (2.2, 1.9, 1.6)), (10.5, 98.0, (2.5, 2.1, 1.7)), (-8.5, 80.0, (1.9, 1.6, 1.3)),
    (9.5, 74.0, (2.0, 1.8, 1.4)), (-12.5, 96.0, (2.6, 2.3, 1.9)), (8.5, 114.0, (2.4, 2.0, 1.6)),
    (-7.5, 120.0, (2.2, 1.9, 1.5)), (11.5, 82.0, (2.0, 1.7, 1.4)), (-11.0, 62.0, (2.3, 2.0, 1.7)),
]
for idx, (rx, rz, sc) in enumerate(spring_rocks):
    ry = get_terrain_h(rx, rz)
    add_rock(bm_ss, css, to_bl(rx, ry + sc[2]*0.38, rz, zx, zz), scale=sc, subdiv=3 if idx < 6 else 2, seed=140+idx, color=DARK_STONE, moss_top=True)

# Weathered Wooden Torii Arch Gate framing Spring Path + Rustic Bamboo Fence + Extra Mossy Boulders
ty_g = get_terrain_h(0.0, 106.0)
add_cyl(bm_sw, csw, to_bl(-3.4, ty_g + 2.8, 106.0, zx, zz), 0.26, 0.22, 5.8, 10, color=DARK_WOOD)
add_cyl(bm_sw, csw, to_bl(3.4, ty_g + 2.8, 106.0, zx, zz), 0.26, 0.22, 5.8, 10, color=DARK_WOOD)
add_box(bm_sw, csw, to_bl(0.0, ty_g + 5.65, 106.0, zx, zz), (9.2, 0.48, 0.42), color=DARK_WOOD)
add_box(bm_sw, csw, to_bl(0.0, ty_g + 4.75, 106.0, zx, zz), (7.6, 0.30, 0.28), color=WOOD)
# Rustic bamboo rail fencing lining both sides of Spring Path
for fz in range(66, 126, 6):
    for side_x in (-5.6, 5.6):
        fx = side_x + math.sin(fz * 0.07) * 3.0
        fy = get_terrain_h(fx, fz)
        add_cyl(bm_sw, csw, to_bl(fx, fy + 0.65, fz, zx, zz), 0.09, 0.08, 1.35, 6, color=WOOD)
        add_box(bm_sw, csw, to_bl(fx, fy + 0.95, fz + 3.0, zx, zz), (0.10, 5.8, 0.10), color=WOOD)
# Extra shoreline mossy rocks
for idx in range(10):
    ang = (idx / 10.0) * math.pi * 2.0
    rx = math.cos(ang) * random.uniform(10.5, 18.0)
    rz = 88.0 + math.sin(ang) * random.uniform(10.5, 22.0)
    ry = get_terrain_h(rx, rz)
    sc = (random.uniform(1.8, 3.2), random.uniform(1.6, 2.8), random.uniform(1.2, 2.2))
    add_rock(bm_ss, css, to_bl(rx, ry + sc[2]*0.35, rz, zx, zz), scale=sc, subdiv=3, seed=180+idx, color=DARK_STONE, moss_top=True)

finish_bm_obj("Spring_Stone", bm_ss, m_ss)
finish_bm_obj("Spring_Timber", bm_sw, m_sw)
finish_bm_obj("Spring_LanternGlow", bm_sg, m_sg)
export_zone("zone-spring.glb")
print("ALL_7_HD_ZONES_DONE")
